use orbit_contracts::{
    EngineErrorCode, NativeProjectRecord, NativeScanResult, ScanRequest, TaskDiagnostic,
    ENGINE_SCHEMA_VERSION, MAX_MANIFEST_BYTES,
};
use orbit_filesystem::{inspect_entry_metadata, walk_tree_bounded};
use orbit_platform::display_clean_path;
use orbit_storage::StorageAccumulator;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeSet, HashSet, VecDeque};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

pub const EXCLUDED_DISCOVERY_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    ".next",
    ".turbo",
    "dist",
    "build",
    "coverage",
    ".cache",
    ".parcel-cache",
    ".pnpm-store",
    "target",
    ".venv",
    "vendor",
];

pub const PROJECT_MARKERS: &[&str] = &[
    "package.json",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "bun.lock",
    "bun.lockb",
];

const CACHE_DIRS: &[&str] = &[".next", ".turbo", ".vite", ".cache", ".parcel-cache"];
const BUILD_DIRS: &[&str] = &["dist", "build", "out", "coverage"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DirectoryMarkerInspection {
    pub path: String,
    pub is_directory: bool,
    pub detected_markers: Vec<String>,
    pub skipped_symlinks: usize,
}

pub fn is_excluded_dir(name: &str) -> bool {
    EXCLUDED_DISCOVERY_DIRS.contains(&name)
}

pub fn is_project_marker(name: &str) -> bool {
    PROJECT_MARKERS.contains(&name)
}

/// Read-only shallow marker inspection utility preserved from Phase 01.
pub fn inspect_directory_markers(dir: &Path) -> Result<DirectoryMarkerInspection, String> {
    let meta = std::fs::symlink_metadata(dir)
        .map_err(|_| format!("Invalid or inaccessible directory: {}", dir.display()))?;

    if meta.file_type().is_symlink() || !meta.is_dir() {
        return Err(format!(
            "Path is not a regular directory: {}",
            dir.display()
        ));
    }

    let mut detected_markers = Vec::new();
    let mut skipped_symlinks = 0usize;

    for entry_res in std::fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry_res.map_err(|e| e.to_string())?;
        let file_type = entry.file_type().map_err(|e| e.to_string())?;
        if file_type.is_symlink() {
            skipped_symlinks += 1;
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if file_type.is_file() && is_project_marker(&name) {
            detected_markers.push(name);
        }
    }

    detected_markers.sort();

    Ok(DirectoryMarkerInspection {
        path: display_clean_path(dir),
        is_directory: true,
        detected_markers,
        skipped_symlinks,
    })
}

fn read_manifest_bounded(path: &Path) -> Result<Value, String> {
    let meta = std::fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return Err("Manifest is not a regular file.".to_string());
    }
    if meta.len() > MAX_MANIFEST_BYTES {
        return Err(format!(
            "Manifest exceeds bounded read limit ({MAX_MANIFEST_BYTES} bytes)."
        ));
    }
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut buf = String::new();
    file.take(MAX_MANIFEST_BYTES + 1)
        .read_to_string(&mut buf)
        .map_err(|e| e.to_string())?;
    if buf.len() as u64 > MAX_MANIFEST_BYTES {
        return Err("Manifest exceeded max byte cap while streaming.".to_string());
    }
    serde_json::from_str::<Value>(&buf).map_err(|e| e.to_string())
}

fn detect_frameworks(manifest: &Value) -> Vec<String> {
    let mut names = BTreeSet::new();
    for section in ["dependencies", "devDependencies", "peerDependencies"] {
        if let Some(obj) = manifest.get(section).and_then(|v| v.as_object()) {
            for k in obj.keys() {
                names.insert(k.as_str());
            }
        }
    }

    let mut frameworks = BTreeSet::new();
    if names.contains("next") {
        frameworks.insert("Next.js".to_string());
    }
    if names.contains("react") {
        frameworks.insert("React".to_string());
    }
    if names.contains("vite") {
        frameworks.insert("Vite".to_string());
    }
    if names.contains("express") {
        frameworks.insert("Express".to_string());
    }
    if names.contains("@nestjs/core") {
        frameworks.insert("NestJS".to_string());
    }
    if names.contains("vue") {
        frameworks.insert("Vue".to_string());
    }
    if names.contains("nuxt") {
        frameworks.insert("Nuxt".to_string());
    }
    if names.contains("@angular/core") {
        frameworks.insert("Angular".to_string());
    }
    if names.contains("svelte") {
        frameworks.insert("Svelte".to_string());
    }
    if names.contains("@sveltejs/kit") {
        frameworks.insert("SvelteKit".to_string());
    }
    if names.contains("astro") {
        frameworks.insert("Astro".to_string());
    }
    if names.contains("electron") {
        frameworks.insert("Electron".to_string());
    }
    if names.contains("@tauri-apps/api") || names.contains("@tauri-apps/cli") {
        frameworks.insert("Tauri".to_string());
    }
    if frameworks.is_empty() {
        frameworks.insert("Node.js".to_string());
    }
    frameworks.into_iter().collect()
}

fn detect_package_manager(manifest: Option<&Value>, lockfiles: &[String]) -> String {
    if let Some(pm_str) = manifest
        .and_then(|m| m.get("packageManager"))
        .and_then(|v| v.as_str())
    {
        let lowered = pm_str.to_lowercase();
        for candidate in ["pnpm", "npm", "yarn", "bun"] {
            if lowered.starts_with(candidate) {
                return candidate.to_string();
            }
        }
    }
    let lower_locks: Vec<String> = lockfiles.iter().map(|l| l.to_lowercase()).collect();
    if lower_locks
        .iter()
        .any(|l| l.ends_with("pnpm-lock.yaml") || l.ends_with("pnpm-workspace.yaml"))
    {
        return "pnpm".to_string();
    }
    if lower_locks
        .iter()
        .any(|l| l.ends_with("package-lock.json") || l.ends_with("npm-shrinkwrap.json"))
    {
        return "npm".to_string();
    }
    if lower_locks.iter().any(|l| l.ends_with("yarn.lock")) {
        return "yarn".to_string();
    }
    if lower_locks
        .iter()
        .any(|l| l.ends_with("bun.lock") || l.ends_with("bun.lockb"))
    {
        return "bun".to_string();
    }
    "unknown".to_string()
}

fn fnv1a_project_id(path: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in path.to_lowercase().bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    format!("nproj_{hash:016x}")
}

fn measure_subdir_bytes(
    dir: &Path,
    max_queue_depth: usize,
    cancel: &AtomicBool,
    acc: &mut StorageAccumulator,
) -> (u64, u64, u64, Option<u128>, bool) {
    let mut local_logical: u128 = 0;
    let mut local_alloc: Option<u128> = None;
    let mut local_missing_alloc = false;

    let summary = walk_tree_bounded(dir, 64, max_queue_depth, cancel, |meta| {
        acc.record(meta);
        local_logical = local_logical.saturating_add(u128::from(meta.logical_bytes));
        if let Some(a) = meta.allocated_bytes {
            local_alloc = Some(local_alloc.unwrap_or(0).saturating_add(u128::from(a)));
        } else {
            local_missing_alloc = true;
        }
    });

    let clean_alloc = if local_missing_alloc {
        None
    } else {
        local_alloc
    };
    (
        local_logical.min(u128::from(u64::MAX)) as u64,
        summary.files_seen,
        summary.dirs_seen,
        clean_alloc,
        summary.cancelled,
    )
}

/// Runs a bounded, non-following, cooperatively cancellable native project scan.
/// Returns deterministic sorted projects and accurate seven-measurement storage accounting.
pub fn scan_projects_native(
    request: &ScanRequest,
    max_queue_depth: usize,
    cancel: &AtomicBool,
) -> NativeScanResult {
    let start = Instant::now();
    let exclude_set: HashSet<String> = if request.exclude_dirs.is_empty() {
        EXCLUDED_DISCOVERY_DIRS
            .iter()
            .map(|s| s.to_string())
            .collect()
    } else {
        request.exclude_dirs.iter().cloned().collect()
    };

    let mut queue: VecDeque<(PathBuf, usize)> = VecDeque::new();
    let mut diagnostics = Vec::new();
    let mut projects = Vec::new();
    let mut acc = StorageAccumulator::default();
    let mut directories_processed: u64 = 0;
    let mut files_processed: u64 = 0;
    let mut skipped_symlinks: u64 = 0;
    let mut cancelled = false;
    let mut partial = false;

    for raw_root in &request.roots {
        let root_path = PathBuf::from(raw_root);
        match inspect_entry_metadata(&root_path) {
            Ok(meta) if meta.is_dir => {
                queue.push_back((root_path, 0));
            }
            Ok(_) => {
                partial = true;
                diagnostics.push(TaskDiagnostic {
                    severity: "error".to_string(),
                    code: EngineErrorCode::PathNotDirectory,
                    message: "Scan root is not a regular directory.".to_string(),
                    path: Some(raw_root.clone()),
                });
            }
            Err(err) => {
                partial = true;
                diagnostics.push(TaskDiagnostic {
                    severity: "error".to_string(),
                    code: EngineErrorCode::PathNotFound,
                    message: err.to_string(),
                    path: Some(raw_root.clone()),
                });
            }
        }
    }

    while let Some((dir, depth)) = queue.pop_front() {
        if cancel.load(Ordering::Relaxed) {
            cancelled = true;
            partial = true;
            break;
        }
        directories_processed = directories_processed.saturating_add(1);

        let entries = match std::fs::read_dir(&dir) {
            Ok(iter) => iter,
            Err(err) => {
                partial = true;
                diagnostics.push(TaskDiagnostic {
                    severity: "warning".to_string(),
                    code: EngineErrorCode::PermissionDenied,
                    message: err.to_string(),
                    path: Some(display_clean_path(&dir)),
                });
                continue;
            }
        };

        let mut has_manifest = false;
        let mut has_git = false;
        let mut has_node_modules = false;
        let mut has_pnpm_workspace = false;
        let mut lockfile_paths: Vec<String> = Vec::new();
        let mut child_dirs: Vec<PathBuf> = Vec::new();
        let mut cache_dirs: Vec<PathBuf> = Vec::new();
        let mut build_dirs: Vec<PathBuf> = Vec::new();
        let mut node_modules_path: Option<PathBuf> = None;

        for entry_res in entries {
            let entry = match entry_res {
                Ok(e) => e,
                Err(_) => {
                    partial = true;
                    continue;
                }
            };
            let entry_path = entry.path();
            let file_type = match entry.file_type() {
                Ok(ft) => ft,
                Err(_) => {
                    partial = true;
                    continue;
                }
            };
            if file_type.is_symlink() {
                skipped_symlinks = skipped_symlinks.saturating_add(1);
                continue;
            }
            let name = entry.file_name().to_string_lossy().into_owned();

            if file_type.is_dir() {
                if name == ".git" {
                    has_git = true;
                    continue;
                }
                if name == "node_modules" {
                    has_node_modules = true;
                    node_modules_path = Some(entry_path);
                    continue;
                }
                if CACHE_DIRS.contains(&name.as_str()) {
                    cache_dirs.push(entry_path);
                    continue;
                }
                if BUILD_DIRS.contains(&name.as_str()) {
                    build_dirs.push(entry_path);
                    continue;
                }
                if !exclude_set.contains(&name) && depth < request.max_depth {
                    child_dirs.push(entry_path);
                }
            } else if file_type.is_file() {
                files_processed = files_processed.saturating_add(1);
                if name == "package.json" {
                    has_manifest = true;
                } else if name == "pnpm-workspace.yaml" {
                    has_pnpm_workspace = true;
                    lockfile_paths.push(display_clean_path(&entry_path));
                } else if PROJECT_MARKERS.contains(&name.as_str()) {
                    lockfile_paths.push(display_clean_path(&entry_path));
                }
            }
        }

        if has_manifest {
            lockfile_paths.sort();
            let clean_dir = display_clean_path(&dir);
            let mut warnings = Vec::new();
            let manifest_path = dir.join("package.json");
            let manifest = match read_manifest_bounded(&manifest_path) {
                Ok(v) => Some(v),
                Err(e) => {
                    warnings.push(format!("Manifest read warning: {e}"));
                    partial = true;
                    None
                }
            };

            let name = manifest
                .as_ref()
                .and_then(|m| m.get("name"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| {
                    dir.file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_else(|| clean_dir.clone())
                });
            let dep_count = manifest
                .as_ref()
                .and_then(|m| m.get("dependencies"))
                .and_then(|v| v.as_object())
                .map(|o| o.len())
                .unwrap_or(0);
            let dev_dep_count = manifest
                .as_ref()
                .and_then(|m| m.get("devDependencies"))
                .and_then(|v| v.as_object())
                .map(|o| o.len())
                .unwrap_or(0);
            let frameworks = manifest
                .as_ref()
                .map(detect_frameworks)
                .unwrap_or_else(|| vec!["Unknown".to_string()]);
            let pm = detect_package_manager(manifest.as_ref(), &lockfile_paths);
            let is_workspace_root = has_pnpm_workspace
                || manifest
                    .as_ref()
                    .and_then(|m| m.get("workspaces"))
                    .is_some();

            let mut dep_bytes: Option<String> = None;
            let mut cache_bytes: Option<String> = None;
            let mut build_bytes: Option<String> = None;
            let mut alloc_bytes: Option<String> = None;

            if request.measure_storage {
                if let Some(nm) = node_modules_path {
                    let (b, f, d, a, c) =
                        measure_subdir_bytes(&nm, max_queue_depth, cancel, &mut acc);
                    dep_bytes = Some(b.to_string());
                    files_processed = files_processed.saturating_add(f);
                    directories_processed = directories_processed.saturating_add(d);
                    alloc_bytes = a.map(|v| v.to_string());
                    if c {
                        cancelled = true;
                        partial = true;
                    }
                }
                if !cache_dirs.is_empty() {
                    let mut sum: u128 = 0;
                    for cd in cache_dirs {
                        let (b, f, d, _a, c) =
                            measure_subdir_bytes(&cd, max_queue_depth, cancel, &mut acc);
                        sum = sum.saturating_add(u128::from(b));
                        files_processed = files_processed.saturating_add(f);
                        directories_processed = directories_processed.saturating_add(d);
                        if c {
                            cancelled = true;
                            partial = true;
                        }
                    }
                    cache_bytes = Some(sum.to_string());
                }
                if !build_dirs.is_empty() {
                    let mut sum: u128 = 0;
                    for bd in build_dirs {
                        let (b, f, d, _a, c) =
                            measure_subdir_bytes(&bd, max_queue_depth, cancel, &mut acc);
                        sum = sum.saturating_add(u128::from(b));
                        files_processed = files_processed.saturating_add(f);
                        directories_processed = directories_processed.saturating_add(d);
                        if c {
                            cancelled = true;
                            partial = true;
                        }
                    }
                    build_bytes = Some(sum.to_string());
                }
            }

            projects.push(NativeProjectRecord {
                id: fnv1a_project_id(&clean_dir),
                name,
                path: clean_dir,
                package_manager: pm,
                frameworks,
                lockfile_paths,
                dependency_count: dep_count,
                dev_dependency_count: dev_dep_count,
                has_node_modules,
                has_git_repository: has_git,
                is_workspace_root,
                logical_dependency_bytes: dep_bytes,
                logical_cache_bytes: cache_bytes,
                logical_build_bytes: build_bytes,
                allocated_physical_bytes: alloc_bytes,
                warnings,
            });
        }

        child_dirs.sort();
        for cd in child_dirs {
            if queue.len() >= max_queue_depth {
                partial = true;
                diagnostics.push(TaskDiagnostic {
                    severity: "warning".to_string(),
                    code: EngineErrorCode::QueueCapacityExceeded,
                    message:
                        "Traversal queue capacity limit reached; remaining subdirectories skipped."
                            .to_string(),
                    path: Some(display_clean_path(&cd)),
                });
                break;
            }
            queue.push_back((cd, depth + 1));
        }
    }

    projects.sort_by(|a, b| a.path.cmp(&b.path));

    NativeScanResult {
        schema_version: ENGINE_SCHEMA_VERSION.to_string(),
        engine: "rust-native".to_string(),
        roots: request.roots.clone(),
        projects,
        directories_processed,
        files_processed,
        skipped_symlinks,
        measurements: acc.finalize(),
        duration_ms: start.elapsed().as_millis().min(u128::from(u64::MAX)) as u64,
        cancelled,
        partial,
        diagnostics,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scans_temp_project_deterministically() {
        let temp = std::env::temp_dir().join(format!("orbit-native-scan-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp);
        let app = temp.join("web-app");
        std::fs::create_dir_all(app.join("node_modules").join("next")).expect("mkdir");
        std::fs::write(
            app.join("package.json"),
            r#"{"name":"web-app","dependencies":{"next":"16.0.0","react":"19.0.0"}}"#,
        )
        .expect("pkg");
        std::fs::write(app.join("pnpm-lock.yaml"), "lockfileVersion: '9.0'\n").expect("lock");
        std::fs::write(app.join("node_modules").join("next").join("index.js"), "ok").expect("idx");

        let req = ScanRequest {
            roots: vec![temp.display().to_string()],
            max_depth: 4,
            exclude_dirs: vec![],
            measure_storage: true,
            follow_symlinks: false,
            profile: None,
        };
        let cancel = AtomicBool::new(false);
        let res = scan_projects_native(&req, 1024, &cancel);
        assert_eq!(res.projects.len(), 1);
        assert_eq!(res.projects[0].package_manager, "pnpm");
        assert!(res.projects[0].frameworks.contains(&"Next.js".to_string()));
        assert!(!res.cancelled);

        let _ = std::fs::remove_dir_all(&temp);
    }
}
