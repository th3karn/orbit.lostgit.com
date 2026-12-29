use orbit_contracts::{NativeStorageMeasurements, PrecisionByteMetric};
use orbit_filesystem::{inspect_entry_metadata, FilesystemEntryMetadata};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("invalid or symlink path: {0}")]
    InvalidPath(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FileIdentityRecord {
    pub volume_id: Option<String>,
    pub file_id: Option<String>,
    pub link_count: Option<u64>,
    pub logical_bytes: u64,
    pub allocated_physical_bytes: Option<u64>,
    pub is_sparse: Option<bool>,
    pub is_compressed: Option<bool>,
    pub is_reparse_point: bool,
    pub is_cloud_placeholder: bool,
    pub filesystem_type: Option<String>,
    pub allocation_note: Option<String>,
}

/// Platform boundary for querying file identity and physical allocation without following symlinks
/// or hydrating cloud placeholder files.
pub trait FileAllocationProvider {
    fn inspect_file(&self, path: &Path) -> Result<FileIdentityRecord, StorageError>;
}

#[derive(Debug, Default)]
pub struct PlatformStorageProvider;

impl FileAllocationProvider for PlatformStorageProvider {
    fn inspect_file(&self, path: &Path) -> Result<FileIdentityRecord, StorageError> {
        let meta = inspect_entry_metadata(path)?;
        if meta.is_symlink || !meta.is_file {
            return Err(StorageError::InvalidPath(path.display().to_string()));
        }

        let allocation_note = if meta.is_cloud_placeholder {
            Some(
                "Skipped opening cloud-backed placeholder file to avoid remote hydration."
                    .to_string(),
            )
        } else if cfg!(target_os = "macos") {
            Some(
                "APFS copy-on-write clones may share physical extents across distinct inode numbers."
                    .to_string(),
            )
        } else {
            None
        };

        Ok(FileIdentityRecord {
            volume_id: meta.identity.as_ref().map(|k| k.volume_id.clone()),
            file_id: meta.identity.as_ref().map(|k| k.file_id.clone()),
            link_count: meta.link_count,
            logical_bytes: meta.logical_bytes,
            allocated_physical_bytes: meta.allocated_bytes,
            is_sparse: meta.is_sparse,
            is_compressed: meta.is_compressed,
            is_reparse_point: meta.is_reparse_point,
            is_cloud_placeholder: meta.is_cloud_placeholder,
            filesystem_type: None,
            allocation_note,
        })
    }
}

/// Checked-arithmetic storage accumulator matching Orbit Phase 02 seven-measurement semantics.
/// Never conflates logical byte sums with unique identity or physical block allocation.
#[derive(Debug, Default)]
pub struct StorageAccumulator {
    seen_identities: HashSet<String>,
    pub logical_bytes: u128,
    pub unique_identity_bytes: u128,
    pub allocated_bytes: Option<u128>,
    pub shared_identity_bytes: u128,
    pub duplicate_content_bytes: u128,
    pub observed_files: u64,
    pub hard_linked_identities: u64,
    pub missing_allocation_count: u64,
}

impl StorageAccumulator {
    pub fn record(&mut self, entry: &FilesystemEntryMetadata) {
        if !entry.is_file {
            return;
        }
        self.observed_files = self.observed_files.saturating_add(1);
        let size = u128::from(entry.logical_bytes);
        self.logical_bytes = self.logical_bytes.saturating_add(size);

        if let Some(id) = &entry.identity {
            let key = id.as_key_string();
            if self.seen_identities.insert(key) {
                self.unique_identity_bytes = self.unique_identity_bytes.saturating_add(size);
                if entry.link_count.unwrap_or(1) > 1 {
                    self.hard_linked_identities = self.hard_linked_identities.saturating_add(1);
                    self.shared_identity_bytes = self.shared_identity_bytes.saturating_add(size);
                }
                if let Some(alloc) = entry.allocated_bytes {
                    self.allocated_bytes = Some(
                        self.allocated_bytes
                            .unwrap_or(0)
                            .saturating_add(u128::from(alloc)),
                    );
                } else {
                    self.missing_allocation_count = self.missing_allocation_count.saturating_add(1);
                }
            }
        } else {
            self.unique_identity_bytes = self.unique_identity_bytes.saturating_add(size);
            self.missing_allocation_count = self.missing_allocation_count.saturating_add(1);
        }
    }

    pub fn add_duplicate_logical_bytes(&mut self, bytes: u128) {
        self.duplicate_content_bytes = self.duplicate_content_bytes.saturating_add(bytes);
    }

    pub fn finalize(&self) -> NativeStorageMeasurements {
        let alloc_quality = if self.missing_allocation_count == 0 && self.allocated_bytes.is_some()
        {
            "filesystem-reported"
        } else if self.allocated_bytes.is_some() {
            "partial"
        } else {
            "unavailable"
        };

        let mut alloc_limitations = Vec::new();
        if self.missing_allocation_count > 0 {
            alloc_limitations.push(format!(
                "{} file(s) lacked reliable filesystem block allocation metadata.",
                self.missing_allocation_count
            ));
        }
        if cfg!(target_os = "macos") {
            alloc_limitations.push(
                "APFS copy-on-write clones prevent inferring unique physical blocks from inode numbers alone."
                    .to_string(),
            );
        }

        NativeStorageMeasurements {
            logical_storage: PrecisionByteMetric {
                bytes: Some(self.logical_bytes.to_string()),
                quality: "exact".to_string(),
                method: "rust-iterative-symlink-metadata-sum".to_string(),
                limitations: vec![],
            },
            unique_identity_storage: PrecisionByteMetric {
                bytes: Some(self.unique_identity_bytes.to_string()),
                quality: if self.seen_identities.is_empty() && self.observed_files > 0 {
                    "unavailable".to_string()
                } else {
                    "filesystem-reported".to_string()
                },
                method: "rust-volume-file-id-deduplication".to_string(),
                limitations: vec![],
            },
            allocated_storage: PrecisionByteMetric {
                bytes: self.allocated_bytes.map(|v| v.to_string()),
                quality: alloc_quality.to_string(),
                method: "rust-native-platform-allocation-query".to_string(),
                limitations: alloc_limitations,
            },
            shared_identity_storage: PrecisionByteMetric {
                bytes: Some(self.shared_identity_bytes.to_string()),
                quality: "filesystem-reported".to_string(),
                method: "rust-link-count-and-identity-tracking".to_string(),
                limitations: vec![],
            },
            duplicate_content_storage: PrecisionByteMetric {
                bytes: Some(self.duplicate_content_bytes.to_string()),
                quality: "filesystem-reported".to_string(),
                method: "rust-streaming-sha256-dedup".to_string(),
                limitations: vec![],
            },
            estimated_optimization_opportunity: PrecisionByteMetric {
                bytes: None,
                quality: "unavailable".to_string(),
                method: "requires-overlap-aware-policy-analysis".to_string(),
                limitations: vec![
                    "Use Orbit insights/cleanup planning to estimate safe optimization opportunities."
                        .to_string(),
                ],
            },
            confirmed_recovered_storage: PrecisionByteMetric {
                bytes: None,
                quality: "unavailable".to_string(),
                method: "read-only-native-analysis".to_string(),
                limitations: vec![
                    "Native engine scanning and storage analysis are strictly read-only."
                        .to_string(),
                ],
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use orbit_filesystem::FileIdentityKey;

    #[test]
    fn deduplicates_hard_linked_identities_without_double_counting() {
        let mut acc = StorageAccumulator::default();
        let shared = FilesystemEntryMetadata {
            path: std::path::PathBuf::from("a"),
            logical_bytes: 4096,
            allocated_bytes: Some(4096),
            identity: Some(FileIdentityKey {
                volume_id: "1".to_string(),
                file_id: "99".to_string(),
            }),
            link_count: Some(2),
            is_dir: false,
            is_file: true,
            is_symlink: false,
            is_reparse_point: false,
            is_sparse: Some(false),
            is_compressed: Some(false),
            is_cloud_placeholder: false,
        };
        let mut second = shared.clone();
        second.path = std::path::PathBuf::from("b");

        acc.record(&shared);
        acc.record(&second);
        let out = acc.finalize();
        assert_eq!(out.logical_storage.bytes.as_deref(), Some("8192"));
        assert_eq!(out.unique_identity_storage.bytes.as_deref(), Some("4096"));
        assert_eq!(out.allocated_storage.bytes.as_deref(), Some("4096"));
        assert_eq!(out.confirmed_recovered_storage.bytes, None);
    }

    #[test]
    fn inspects_regular_file_logical_size() {
        let temp_file =
            std::env::temp_dir().join(format!("orbit-rust-storage-{}.txt", std::process::id()));
        std::fs::write(&temp_file, "orbit-storage").expect("write temp file");
        let record = PlatformStorageProvider
            .inspect_file(&temp_file)
            .expect("inspect");
        assert_eq!(record.logical_bytes, 13);
        let _ = std::fs::remove_file(&temp_file);
    }
}
