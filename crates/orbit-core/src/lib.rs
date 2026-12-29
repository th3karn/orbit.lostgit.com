use orbit_contracts::{
    DuplicateRequest, EngineError, EngineHealth, EngineVersion, ExecutionProfile,
    NativeDuplicateResult, NativeScanResult, ResourceBudget, ScanRequest, TaskCategory,
    TaskPriority, TaskState, ENGINE_SCHEMA_VERSION, PROTOCOL_VERSION,
};
use orbit_duplicates::find_duplicates_native;
use orbit_indexer::IndexOwnershipSummary;
use orbit_platform::{detect_engine_capabilities, detect_platform_information, logical_cpu_count};
use orbit_runtime::{RuntimeController, TaskRecord};
use orbit_scanner::scan_projects_native;
use orbit_watcher::{WatcherConfig, WatcherCoordinator};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum OrbitCoreError {
    #[error("filesystem path does not exist or cannot be accessed: {0}")]
    InvalidPath(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OrbitPlatformInfo {
    pub os: &'static str,
    pub arch: &'static str,
    pub version: &'static str,
    pub protocol_version: &'static str,
    pub logical_cpus: usize,
    pub native_engine_phase: &'static str,
}

impl OrbitPlatformInfo {
    pub fn detect() -> Self {
        Self {
            os: std::env::consts::OS,
            arch: std::env::consts::ARCH,
            version: env!("CARGO_PKG_VERSION"),
            protocol_version: PROTOCOL_VERSION,
            logical_cpus: logical_cpu_count(),
            native_engine_phase: "phase-5-native-engine",
        }
    }
}

/// Formats byte counts using IEC binary units matching @orbit/storage.
pub fn format_iec_bytes(bytes: u64) -> String {
    const KIB: f64 = 1024.0;
    const UNITS: [&str; 5] = ["B", "KiB", "MiB", "GiB", "TiB"];

    if bytes < 1024 {
        return format!("{bytes} B");
    }

    let mut value = bytes as f64;
    let mut unit_idx = 0usize;
    while value >= KIB && unit_idx < UNITS.len() - 1 {
        value /= KIB;
        unit_idx += 1;
    }

    format!("{value:.2} {}", UNITS[unit_idx])
}

/// Reusable, standalone native engine orchestrator shared by `orbit-engine` CLI binary
/// and `apps/desktop/src-tauri`. Contains zero Tauri or HTTP dependencies.
pub struct OrbitNativeEngine {
    runtime: RuntimeController,
    watcher: Mutex<WatcherCoordinator>,
}

impl Default for OrbitNativeEngine {
    fn default() -> Self {
        Self::new(ExecutionProfile::Balanced)
    }
}

impl OrbitNativeEngine {
    pub fn new(profile: ExecutionProfile) -> Self {
        Self {
            runtime: RuntimeController::new(profile),
            watcher: Mutex::new(WatcherCoordinator::new(WatcherConfig::default())),
        }
    }

    pub fn version(&self) -> EngineVersion {
        EngineVersion {
            engine_version: env!("CARGO_PKG_VERSION").to_string(),
            protocol_version: PROTOCOL_VERSION.to_string(),
            schema_version: ENGINE_SCHEMA_VERSION.to_string(),
            phase: "phase-5-native-engine".to_string(),
        }
    }

    pub fn health(&self) -> EngineHealth {
        let (watcher_enabled, watched_roots) = self
            .watcher
            .lock()
            .map(|w| (w.is_enabled(), w.watched_roots()))
            .unwrap_or((false, vec![]));

        EngineHealth {
            status: "ok".to_string(),
            version: self.version(),
            platform: detect_platform_information(),
            capabilities: detect_engine_capabilities(),
            metrics: self.runtime.metrics(),
            watcher_enabled,
            watched_roots,
        }
    }

    pub fn index_ownership(&self) -> IndexOwnershipSummary {
        IndexOwnershipSummary::default()
    }

    pub fn set_profile(&self, profile: ExecutionProfile) -> Result<ResourceBudget, EngineError> {
        let budget = ResourceBudget::for_profile(profile, logical_cpu_count());
        self.runtime.set_budget(budget.clone())?;
        Ok(budget)
    }

    pub fn list_tasks(&self) -> Vec<TaskRecord> {
        self.runtime.list_tasks()
    }

    pub fn cancel_task(&self, task_id: &str) -> Result<(), EngineError> {
        self.runtime.cancel_task(task_id)
    }

    pub fn scan(&self, request: &ScanRequest) -> Result<NativeScanResult, EngineError> {
        let budget = match request.profile {
            Some(p) => ResourceBudget::for_profile(p, logical_cpu_count()),
            None => self.runtime.get_budget(),
        };
        let (task, token) = self.runtime.register_task(
            TaskCategory::ProjectDiscovery,
            TaskPriority::Foreground,
            "native project scan",
        )?;
        let res = scan_projects_native(request, budget.max_queue_depth, token.flag());
        let final_state = if res.cancelled {
            TaskState::Cancelled
        } else if res.partial {
            TaskState::CompletedWithWarnings
        } else {
            TaskState::Completed
        };
        self.runtime.complete_task(&task.task_id, final_state);
        Ok(res)
    }

    pub fn duplicates(
        &self,
        request: &DuplicateRequest,
    ) -> Result<NativeDuplicateResult, EngineError> {
        let budget = match request.profile {
            Some(p) => ResourceBudget::for_profile(p, logical_cpu_count()),
            None => self.runtime.get_budget(),
        };
        let (task, token) = self.runtime.register_task(
            TaskCategory::DuplicateAnalysis,
            TaskPriority::Normal,
            "native duplicate analysis",
        )?;
        let res = find_duplicates_native(
            request,
            budget.streaming_buffer_bytes,
            budget.max_queue_depth,
            token.flag(),
        );
        let final_state = if res.cancelled {
            TaskState::Cancelled
        } else if !res.diagnostics.is_empty() {
            TaskState::CompletedWithWarnings
        } else {
            TaskState::Completed
        };
        self.runtime.complete_task(&task.task_id, final_state);
        Ok(res)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_iec_units() {
        assert_eq!(format_iec_bytes(0), "0 B");
        assert_eq!(format_iec_bytes(1024), "1.00 KiB");
        assert_eq!(format_iec_bytes(1024 * 1024), "1.00 MiB");
    }

    #[test]
    fn reports_engine_health() {
        let engine = OrbitNativeEngine::default();
        let health = engine.health();
        assert_eq!(health.status, "ok");
        assert!(!health.capabilities.telemetry_enabled);
        assert!(!health.capabilities.requires_node_runtime);
    }
}
