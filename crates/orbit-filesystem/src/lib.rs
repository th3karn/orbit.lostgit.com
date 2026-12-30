use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum OrbitContainmentError {
    #[error("Relative path cannot be empty or contain root/prefix/parent traversal")]
    InvalidRelativePath,
    #[error("Symbolic link or reparse point detected at segment: {0}")]
    SymbolicLinkDetected(String),
    #[error("Path canonicalization escaped root boundary")]
    RootBoundaryEscaped,
    #[error("Filesystem error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize)]
pub struct NativeContainmentCheck {
    pub valid: bool,
    pub canonical_root: String,
    pub resolved_target: String,
    pub is_reparse_point: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub struct FileIdentityKey {
    pub volume_id: String,
    pub file_id: String,
}

impl FileIdentityKey {
    pub fn as_key_string(&self) -> String {
        format!("{}:{}", self.volume_id, self.file_id)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FilesystemEntryMetadata {
    pub path: PathBuf,
    pub logical_bytes: u64,
    pub allocated_bytes: Option<u64>,
    pub identity: Option<FileIdentityKey>,
    pub link_count: Option<u64>,
    pub is_dir: bool,
    pub is_file: bool,
    pub is_symlink: bool,
    pub is_reparse_point: bool,
    pub is_sparse: Option<bool>,
    pub is_compressed: Option<bool>,
    pub is_cloud_placeholder: bool,
}

/// Validates lexically that a relative candidate contains only normal path segments
/// and checks each filesystem component via `symlink_metadata` without following symlinks.
pub fn verify_contained_target(
    root: &Path,
    relative: &Path,
) -> Result<NativeContainmentCheck, OrbitContainmentError> {
    if relative.is_absolute() || relative.as_os_str().is_empty() {
        return Err(OrbitContainmentError::InvalidRelativePath);
    }

    let mut segments: Vec<std::ffi::OsString> = Vec::new();
    for comp in relative.components() {
        match comp {
            Component::Normal(seg) => segments.push(seg.to_os_string()),
            _ => return Err(OrbitContainmentError::InvalidRelativePath),
        }
    }

    if segments.is_empty() {
        return Err(OrbitContainmentError::InvalidRelativePath);
    }

    let canonical_root = std::fs::canonicalize(root)?;
    let mut cursor: PathBuf = canonical_root.clone();

    for seg in segments {
        cursor.push(&seg);
        let meta = std::fs::symlink_metadata(&cursor)?;
        if meta.file_type().is_symlink() || is_windows_reparse_point(&meta) {
            return Err(OrbitContainmentError::SymbolicLinkDetected(
                cursor.display().to_string(),
            ));
        }
    }

    if !cursor.starts_with(&canonical_root) {
        return Err(OrbitContainmentError::RootBoundaryEscaped);
    }

    Ok(NativeContainmentCheck {
        valid: true,
        canonical_root: canonical_root.display().to_string(),
        resolved_target: cursor.display().to_string(),
        is_reparse_point: false,
    })
}

pub fn is_windows_reparse_point(_meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
        (_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn is_windows_cloud_placeholder(_meta: &std::fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_OFFLINE: u32 = 0x1000;
        const FILE_ATTRIBUTE_RECALL_ON_OPEN: u32 = 0x0004_0000;
        const FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;
        (_meta.file_attributes()
            & (FILE_ATTRIBUTE_OFFLINE
                | FILE_ATTRIBUTE_RECALL_ON_OPEN
                | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS))
            != 0
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Inspects metadata safely via non-following `symlink_metadata` and platform APIs
/// without opening cloud placeholder contents.
pub fn inspect_entry_metadata(path: &Path) -> Result<FilesystemEntryMetadata, std::io::Error> {
    let meta = std::fs::symlink_metadata(path)?;
    let is_symlink = meta.file_type().is_symlink();
    let is_reparse_point = is_windows_reparse_point(&meta);
    #[cfg(windows)]
    let is_cloud_placeholder = is_windows_cloud_placeholder(&meta);
    let is_dir = meta.is_dir() && !is_symlink && !is_reparse_point;
    let is_file = meta.is_file() && !is_symlink && !is_reparse_point;
    let logical_bytes = if is_file { meta.len() } else { 0 };

    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let allocated = if is_file {
            Some(meta.blocks().saturating_mul(512))
        } else {
            None
        };
        let is_sparse = allocated.map(|a| logical_bytes > 0 && a < logical_bytes);
        Ok(FilesystemEntryMetadata {
            path: path.to_path_buf(),
            logical_bytes,
            allocated_bytes: allocated,
            identity: Some(FileIdentityKey {
                volume_id: meta.dev().to_string(),
                file_id: meta.ino().to_string(),
            }),
            link_count: Some(meta.nlink()),
            is_dir,
            is_file,
            is_symlink,
            is_reparse_point: false,
            is_sparse,
            is_compressed: None,
            is_cloud_placeholder: false,
        })
    }

    #[cfg(windows)]
    {
        if is_file && !is_cloud_placeholder {
            if let Ok((id, link_count, allocated, is_sparse, is_compressed)) =
                inspect_windows_handle_metadata(path)
            {
                return Ok(FilesystemEntryMetadata {
                    path: path.to_path_buf(),
                    logical_bytes,
                    allocated_bytes: allocated,
                    identity: id,
                    link_count,
                    is_dir,
                    is_file,
                    is_symlink,
                    is_reparse_point,
                    is_sparse: Some(is_sparse),
                    is_compressed: Some(is_compressed),
                    is_cloud_placeholder: false,
                });
            }
        }
        Ok(FilesystemEntryMetadata {
            path: path.to_path_buf(),
            logical_bytes,
            allocated_bytes: None,
            identity: None,
            link_count: None,
            is_dir,
            is_file,
            is_symlink,
            is_reparse_point,
            is_sparse: None,
            is_compressed: None,
            is_cloud_placeholder,
        })
    }

    #[cfg(not(any(unix, windows)))]
    {
        Ok(FilesystemEntryMetadata {
            path: path.to_path_buf(),
            logical_bytes,
            allocated_bytes: None,
            identity: None,
            link_count: None,
            is_dir,
            is_file,
            is_symlink,
            is_reparse_point: false,
            is_sparse: None,
            is_compressed: None,
            is_cloud_placeholder: false,
        })
    }
}

#[cfg(windows)]
struct OwnedWinHandle(windows_sys::Win32::Foundation::HANDLE);

#[cfg(windows)]
impl Drop for OwnedWinHandle {
    fn drop(&mut self) {
        // SAFETY: `self.0` was obtained from CreateFileW and checked against INVALID_HANDLE_VALUE.
        // Drop runs exactly once per valid handle.
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(self.0);
        }
    }
}

#[cfg(windows)]
type WinMetadataTuple = (
    Option<FileIdentityKey>,
    Option<u64>,
    Option<u64>,
    bool,
    bool,
);

#[cfg(windows)]
fn inspect_windows_handle_metadata(path: &Path) -> Result<WinMetadataTuple, std::io::Error> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::INVALID_HANDLE_VALUE;
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FileStandardInfo, GetFileInformationByHandle, GetFileInformationByHandleEx,
        BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_COMPRESSED, FILE_ATTRIBUTE_SPARSE_FILE,
        FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_DELETE,
        FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_STANDARD_INFO, OPEN_EXISTING,
    };

    let wide: Vec<u16> = path
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    // SAFETY: `wide` is null-terminated UTF-16 valid for the call duration; dwDesiredAccess=0
    // queries metadata only without opening file contents or hydrating cloud placeholders.
    let raw = unsafe {
        CreateFileW(
            wide.as_ptr(),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    };
    if raw == INVALID_HANDLE_VALUE {
        return Err(std::io::Error::last_os_error());
    }
    let handle = OwnedWinHandle(raw);

    let mut basic_info: BY_HANDLE_FILE_INFORMATION = unsafe { std::mem::zeroed() };
    let mut std_info: FILE_STANDARD_INFO = unsafe { std::mem::zeroed() };

    // SAFETY: `handle.0` is a valid open handle; output structs match Win32 ABI layouts.
    let got_basic = unsafe { GetFileInformationByHandle(handle.0, &mut basic_info) } != 0;
    let got_std = unsafe {
        GetFileInformationByHandleEx(
            handle.0,
            FileStandardInfo,
            (&mut std_info as *mut FILE_STANDARD_INFO).cast(),
            std::mem::size_of::<FILE_STANDARD_INFO>() as u32,
        )
    } != 0;

    let (identity, link_count, is_sparse, is_compressed) = if got_basic {
        let index = ((basic_info.nFileIndexHigh as u64) << 32) | (basic_info.nFileIndexLow as u64);
        (
            Some(FileIdentityKey {
                volume_id: basic_info.dwVolumeSerialNumber.to_string(),
                file_id: index.to_string(),
            }),
            Some(basic_info.nNumberOfLinks as u64),
            (basic_info.dwFileAttributes & FILE_ATTRIBUTE_SPARSE_FILE) != 0,
            (basic_info.dwFileAttributes & FILE_ATTRIBUTE_COMPRESSED) != 0,
        )
    } else {
        (None, None, false, false)
    };

    let allocated = if got_std && std_info.AllocationSize >= 0 {
        Some(std_info.AllocationSize as u64)
    } else {
        None
    };

    Ok((identity, link_count, allocated, is_sparse, is_compressed))
}

#[derive(Debug, Default)]
pub struct WalkSummary {
    pub files_seen: u64,
    pub dirs_seen: u64,
    pub skipped_symlinks: u64,
    pub errors: u64,
    pub cancelled: bool,
}

/// Bounded iterative non-following directory walk avoiding recursion stack overflow
/// and unbounded memory growth.
pub fn walk_tree_bounded<F>(
    root: &Path,
    max_depth: usize,
    max_queue_depth: usize,
    cancel: &AtomicBool,
    mut on_file: F,
) -> WalkSummary
where
    F: FnMut(&FilesystemEntryMetadata),
{
    let mut summary = WalkSummary::default();
    let mut queue: VecDeque<(PathBuf, usize)> = VecDeque::new();
    queue.push_back((root.to_path_buf(), 0));

    while let Some((dir, depth)) = queue.pop_front() {
        if cancel.load(Ordering::Relaxed) {
            summary.cancelled = true;
            break;
        }
        summary.dirs_seen = summary.dirs_seen.saturating_add(1);

        let entries = match std::fs::read_dir(&dir) {
            Ok(iter) => iter,
            Err(_) => {
                summary.errors = summary.errors.saturating_add(1);
                continue;
            }
        };

        for entry_res in entries {
            if cancel.load(Ordering::Relaxed) {
                summary.cancelled = true;
                return summary;
            }
            let entry = match entry_res {
                Ok(e) => e,
                Err(_) => {
                    summary.errors = summary.errors.saturating_add(1);
                    continue;
                }
            };
            let path = entry.path();
            let meta = match inspect_entry_metadata(&path) {
                Ok(m) => m,
                Err(_) => {
                    summary.errors = summary.errors.saturating_add(1);
                    continue;
                }
            };
            if meta.is_symlink || meta.is_reparse_point {
                summary.skipped_symlinks = summary.skipped_symlinks.saturating_add(1);
                continue;
            }
            if meta.is_dir {
                if depth < max_depth && queue.len() < max_queue_depth {
                    queue.push_back((path, depth + 1));
                }
            } else if meta.is_file {
                summary.files_seen = summary.files_seen.saturating_add(1);
                on_file(&meta);
            }
        }
    }

    summary
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_parent_traversal_and_absolute_candidates() {
        let temp = std::env::temp_dir().join(format!("orbit-fs-contain-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp);
        std::fs::create_dir_all(temp.join("sub")).expect("mkdir");
        assert!(verify_contained_target(&temp, Path::new("../escape")).is_err());
        assert!(verify_contained_target(&temp, Path::new("sub")).is_ok());
        let _ = std::fs::remove_dir_all(&temp);
    }
}
