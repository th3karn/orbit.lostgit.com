use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const PROTOCOL_VERSION: &str = "1.0.0";
pub const ENGINE_SCHEMA_VERSION: &str = "5.0.0";
pub const MAX_IPC_MESSAGE_BYTES: usize = 4 * 1024 * 1024;
pub const MAX_MANIFEST_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum EngineErrorCode {
    InvalidArgument,
    InvalidConfiguration,
    InvalidPath,
    PathNotFound,
    PathNotDirectory,
    PermissionDenied,
    FilesystemError,
    UnsupportedFilesystem,
    UnsupportedPlatform,
    InvalidManifest,
    MetadataUnavailable,
    FileChanged,
    FileDisappeared,
    Cancelled,
    PartialResult,
    QueueCapacityExceeded,
    ResourceLimitReached,
    DatabaseError,
    DatabaseBusy,
    IndexUnavailable,
    WatcherError,
    WatcherOverflow,
    EngineUnavailable,
    EngineVersionMismatch,
    ProtocolError,
    IpcDisconnected,
    TaskNotFound,
    TaskConflict,
    NativeOperationFailed,
    InternalError,
}

#[derive(Debug, Clone, Serialize, Deserialize, Error)]
#[error("{code:?}: {message}")]
#[serde(rename_all = "camelCase")]
pub struct EngineError {
    pub code: EngineErrorCode,
    pub message: String,
    pub recoverable: bool,
    pub os_code: Option<i32>,
    pub context: Option<String>,
}

impl EngineError {
    pub fn new(code: EngineErrorCode, message: impl Into<String>, recoverable: bool) -> Self {
        Self {
            code,
            message: message.into(),
            recoverable,
            os_code: None,
            context: None,
        }
    }

    pub fn from_io(code: EngineErrorCode, err: &std::io::Error, context: Option<String>) -> Self {
        Self {
            code,
            message: err.to_string(),
            recoverable: matches!(
                err.kind(),
                std::io::ErrorKind::PermissionDenied | std::io::ErrorKind::NotFound
            ),
            os_code: err.raw_os_error(),
            context,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ExecutionProfile {
    Eco,
    Balanced,
    Performance,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResourceBudget {
    pub profile: ExecutionProfile,
    pub max_traversal_workers: usize,
    pub max_hashing_workers: usize,
    pub max_open_file_handles: usize,
    pub max_queue_depth: usize,
    pub streaming_buffer_bytes: usize,
    pub database_batch_size: usize,
    pub progress_interval_ms: u64,
    pub soft_memory_budget_mb: Option<u64>,
}

impl ResourceBudget {
    pub fn for_profile(profile: ExecutionProfile, logical_cpus: usize) -> Self {
        let cpus = logical_cpus.max(1);
        match profile {
            ExecutionProfile::Eco => Self {
                profile,
                max_traversal_workers: 1,
                max_hashing_workers: 1,
                max_open_file_handles: 32,
                max_queue_depth: 512,
                streaming_buffer_bytes: 32 * 1024,
                database_batch_size: 128,
                progress_interval_ms: 250,
                soft_memory_budget_mb: Some(128),
            },
            ExecutionProfile::Balanced | ExecutionProfile::Custom => Self {
                profile,
                max_traversal_workers: cpus.clamp(1, 4),
                max_hashing_workers: (cpus / 2).clamp(1, 2),
                max_open_file_handles: 64,
                max_queue_depth: 2048,
                streaming_buffer_bytes: 64 * 1024,
                database_batch_size: 512,
                progress_interval_ms: 150,
                soft_memory_budget_mb: Some(256),
            },
            ExecutionProfile::Performance => Self {
                profile,
                max_traversal_workers: cpus.clamp(2, 8),
                max_hashing_workers: cpus.clamp(2, 4),
                max_open_file_handles: 128,
                max_queue_depth: 8192,
                streaming_buffer_bytes: 128 * 1024,
                database_batch_size: 1024,
                progress_interval_ms: 100,
                soft_memory_budget_mb: Some(512),
            },
        }
    }

    pub fn validate(&self) -> Result<(), EngineError> {
        if self.max_traversal_workers == 0 || self.max_traversal_workers > 64 {
            return Err(EngineError::new(
                EngineErrorCode::InvalidConfiguration,
                "maxTraversalWorkers must be between 1 and 64.",
                false,
            ));
        }
        if self.max_hashing_workers == 0 || self.max_hashing_workers > 32 {
            return Err(EngineError::new(
                EngineErrorCode::InvalidConfiguration,
                "maxHashingWorkers must be between 1 and 32.",
                false,
            ));
        }
        if self.max_open_file_handles == 0 || self.max_open_file_handles > 4096 {
            return Err(EngineError::new(
                EngineErrorCode::InvalidConfiguration,
                "maxOpenFileHandles must be between 1 and 4096.",
                false,
            ));
        }
        if self.max_queue_depth == 0 || self.max_queue_depth > 200_000 {
            return Err(EngineError::new(
                EngineErrorCode::InvalidConfiguration,
                "maxQueueDepth must be between 1 and 200000.",
                false,
            ));
        }
        if self.streaming_buffer_bytes < 4096 || self.streaming_buffer_bytes > 8 * 1024 * 1024 {
            return Err(EngineError::new(
                EngineErrorCode::InvalidConfiguration,
                "streamingBufferBytes must be between 4096 and 8388608.",
                false,
            ));
        }
        if self.database_batch_size == 0 || self.database_batch_size > 10_000 {
            return Err(EngineError::new(
                EngineErrorCode::InvalidConfiguration,
                "databaseBatchSize must be between 1 and 10000.",
                false,
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineVersion {
    pub engine_version: String,
    pub protocol_version: String,
    pub schema_version: String,
    pub phase: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineCapabilities {
    pub supports_native_scan: bool,
    pub supports_native_storage_allocation: bool,
    pub supports_native_duplicate_hashing: bool,
    pub supports_byte_verification: bool,
    pub supports_sqlite_batch_contract: bool,
    pub supports_filesystem_watcher: bool,
    pub supports_cooperative_cancellation: bool,
    pub supports_resource_profiles: bool,
    pub requires_node_runtime: bool,
    pub telemetry_enabled: bool,
    pub limitations: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInformation {
    pub os: String,
    pub arch: String,
    pub logical_cpus: usize,
    pub physical_allocation_supported: bool,
    pub hard_link_identity_supported: bool,
    pub symlink_following_default: bool,
    pub long_paths_note: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TaskPriority {
    Maintenance,
    Background,
    Normal,
    Foreground,
    Interactive,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TaskState {
    Queued,
    Preparing,
    Running,
    Pausing,
    Paused,
    Cancelling,
    Cancelled,
    Completed,
    CompletedWithWarnings,
    Failed,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum TaskCategory {
    ProjectDiscovery,
    MetadataScan,
    StorageAnalysis,
    DuplicateAnalysis,
    ContentHashing,
    ByteVerification,
    PackageInspection,
    SqliteIndexing,
    IncrementalUpdate,
    FilesystemMonitoring,
    Diagnostics,
    ReportGeneration,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskDiagnostic {
    pub severity: String,
    pub code: EngineErrorCode,
    pub message: String,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TaskProgress {
    pub task_id: String,
    pub category: TaskCategory,
    pub state: TaskState,
    pub stage: String,
    pub projects_discovered: u64,
    pub directories_processed: u64,
    pub files_processed: u64,
    pub bytes_processed: String,
    pub elapsed_ms: u64,
    pub indeterminate: bool,
    pub warning_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResourceMetrics {
    pub active_tasks: usize,
    pub queued_tasks: usize,
    pub worker_utilization_hint: Option<String>,
    pub process_rss_bytes: Option<String>,
    pub cpu_percent: Option<String>,
    pub active_profile: ExecutionProfile,
    pub soft_memory_budget_mb: Option<u64>,
    pub throttled_events: u64,
    pub limitations: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineHealth {
    pub status: String,
    pub version: EngineVersion,
    pub platform: PlatformInformation,
    pub capabilities: EngineCapabilities,
    pub metrics: ResourceMetrics,
    pub watcher_enabled: bool,
    pub watched_roots: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScanRequest {
    pub roots: Vec<String>,
    pub max_depth: usize,
    pub exclude_dirs: Vec<String>,
    pub measure_storage: bool,
    pub follow_symlinks: bool,
    pub profile: Option<ExecutionProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeProjectRecord {
    pub id: String,
    pub name: String,
    pub path: String,
    pub package_manager: String,
    pub frameworks: Vec<String>,
    pub lockfile_paths: Vec<String>,
    pub dependency_count: usize,
    pub dev_dependency_count: usize,
    pub has_node_modules: bool,
    pub has_git_repository: bool,
    pub is_workspace_root: bool,
    pub logical_dependency_bytes: Option<String>,
    pub logical_cache_bytes: Option<String>,
    pub logical_build_bytes: Option<String>,
    pub allocated_physical_bytes: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PrecisionByteMetric {
    pub bytes: Option<String>,
    pub quality: String,
    pub method: String,
    pub limitations: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeStorageMeasurements {
    pub logical_storage: PrecisionByteMetric,
    pub unique_identity_storage: PrecisionByteMetric,
    pub allocated_storage: PrecisionByteMetric,
    pub shared_identity_storage: PrecisionByteMetric,
    pub duplicate_content_storage: PrecisionByteMetric,
    pub estimated_optimization_opportunity: PrecisionByteMetric,
    pub confirmed_recovered_storage: PrecisionByteMetric,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeScanResult {
    pub schema_version: String,
    pub engine: String,
    pub roots: Vec<String>,
    pub projects: Vec<NativeProjectRecord>,
    pub directories_processed: u64,
    pub files_processed: u64,
    pub skipped_symlinks: u64,
    pub measurements: NativeStorageMeasurements,
    pub duration_ms: u64,
    pub cancelled: bool,
    pub partial: bool,
    pub diagnostics: Vec<TaskDiagnostic>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateRequest {
    pub roots: Vec<String>,
    pub min_file_bytes: u64,
    pub verify_bytes: bool,
    pub max_files: usize,
    pub profile: Option<ExecutionProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeDuplicateGroup {
    pub group_id: String,
    pub logical_bytes: String,
    pub distinct_identity_count: usize,
    pub observed_path_count: usize,
    pub sha256: String,
    pub verification_level: String,
    pub sample_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeDuplicateResult {
    pub schema_version: String,
    pub candidates_scanned: u64,
    pub hard_linked_identities_deduplicated: u64,
    pub files_hashed: u64,
    pub files_byte_verified: u64,
    pub total_duplicate_logical_bytes: String,
    pub groups: Vec<NativeDuplicateGroup>,
    pub duration_ms: u64,
    pub cancelled: bool,
    pub diagnostics: Vec<TaskDiagnostic>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WatcherEvent {
    pub root: String,
    pub path: String,
    pub kind: String,
    pub timestamp_ms: u64,
    pub coalesced_count: u64,
    pub overflow: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcRequestEnvelope {
    pub protocol_version: String,
    pub request_id: String,
    pub command: String,
    #[serde(default)]
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IpcResponseEnvelope {
    pub protocol_version: String,
    pub request_id: String,
    pub ok: bool,
    pub result: Option<serde_json::Value>,
    pub error: Option<EngineError>,
}

impl IpcResponseEnvelope {
    pub fn ok(request_id: String, result: serde_json::Value) -> Self {
        Self {
            protocol_version: PROTOCOL_VERSION.to_string(),
            request_id,
            ok: true,
            result: Some(result),
            error: None,
        }
    }

    pub fn err(request_id: String, error: EngineError) -> Self {
        Self {
            protocol_version: PROTOCOL_VERSION.to_string(),
            request_id,
            ok: false,
            result: None,
            error: Some(error),
        }
    }
}

pub fn check_protocol_compatibility(client_protocol: &str) -> Result<(), EngineError> {
    let client_major = client_protocol.split('.').next().unwrap_or("");
    let engine_major = PROTOCOL_VERSION.split('.').next().unwrap_or("");
    if client_major.is_empty() || client_major != engine_major {
        return Err(EngineError::new(
            EngineErrorCode::EngineVersionMismatch,
            format!(
                "Incompatible protocol version: client={client_protocol}, engine={PROTOCOL_VERSION}."
            ),
            false,
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_resource_budgets() {
        let balanced = ResourceBudget::for_profile(ExecutionProfile::Balanced, 4);
        assert!(balanced.validate().is_ok());
        let mut bad = balanced;
        bad.max_traversal_workers = 0;
        assert!(bad.validate().is_err());
    }

    #[test]
    fn checks_protocol_major_compatibility() {
        assert!(check_protocol_compatibility("1.0.0").is_ok());
        assert!(check_protocol_compatibility("1.4.2").is_ok());
        assert!(check_protocol_compatibility("2.0.0").is_err());
        assert!(check_protocol_compatibility("").is_err());
    }
}
