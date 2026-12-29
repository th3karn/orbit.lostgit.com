use orbit_contracts::{EngineCapabilities, PlatformInformation};
use std::path::Path;

pub fn logical_cpu_count() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(1)
}

pub fn detect_platform_information() -> PlatformInformation {
    let os = std::env::consts::OS.to_string();
    let arch = std::env::consts::ARCH.to_string();
    let long_paths_note = if cfg!(windows) {
        "Windows extended-length paths (\\\\?\\) supported via canonicalize; NTFS allocation probes use Win32 metadata-only handles."
    } else if cfg!(target_os = "macos") {
        "POSIX metadata available; APFS copy-on-write clones may share physical extents across distinct inode identifiers."
    } else {
        "POSIX stat device/inode and 512-byte block allocation available on Linux/Unix."
    };

    PlatformInformation {
        os,
        arch,
        logical_cpus: logical_cpu_count(),
        physical_allocation_supported: cfg!(any(unix, windows)),
        hard_link_identity_supported: cfg!(any(unix, windows)),
        symlink_following_default: false,
        long_paths_note: long_paths_note.to_string(),
    }
}

pub fn detect_engine_capabilities() -> EngineCapabilities {
    let mut limitations = vec![
        "Filesystem watcher is an optional invalidation coordinator; persistent OS background services are not installed.".to_string(),
        "Package manager installs and npm -> pnpm migrations remain orchestrated by TypeScript Phase 04 adapters.".to_string(),
    ];
    if cfg!(target_os = "macos") {
        limitations.push(
            "APFS copy-on-write clones prevent inferring unique physical blocks solely from distinct inode numbers.".to_string(),
        );
    }
    if cfg!(windows) {
        limitations.push(
            "Cloud placeholder files are detected via attributes and never opened for content hashing.".to_string(),
        );
    }

    EngineCapabilities {
        supports_native_scan: true,
        supports_native_storage_allocation: cfg!(any(unix, windows)),
        supports_native_duplicate_hashing: true,
        supports_byte_verification: true,
        supports_sqlite_batch_contract: true,
        supports_filesystem_watcher: false,
        supports_cooperative_cancellation: true,
        supports_resource_profiles: true,
        requires_node_runtime: false,
        telemetry_enabled: false,
        limitations,
    }
}

/// Normalizes a path for display while stripping Windows verbatim prefix (`\\?\`) when safe.
pub fn display_clean_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    #[cfg(windows)]
    {
        if let Some(stripped) = raw.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{stripped}");
        }
        if let Some(stripped) = raw.strip_prefix(r"\\?\") {
            return stripped.to_string();
        }
    }
    raw.into_owned()
}

/// Best-effort process RSS lookup without external crate dependencies.
/// Returns `None` honestly on platforms where direct stdlib inspection is unavailable.
pub fn read_process_rss_bytes() -> Option<u64> {
    #[cfg(target_os = "linux")]
    {
        let content = std::fs::read_to_string("/proc/self/statm").ok()?;
        let rss_pages: u64 = content.split_whitespace().nth(1)?.parse().ok()?;
        return rss_pages.checked_mul(4096);
    }
    #[cfg(not(target_os = "linux"))]
    {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_platform_and_capabilities_honestly() {
        let info = detect_platform_information();
        assert!(info.logical_cpus >= 1);
        assert!(!info.symlink_following_default);
        let caps = detect_engine_capabilities();
        assert!(!caps.requires_node_runtime);
        assert!(!caps.telemetry_enabled);
    }
}
