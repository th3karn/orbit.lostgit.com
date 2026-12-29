use orbit_contracts::{
    DuplicateRequest, EngineCapabilities, EngineHealth, EngineVersion, ExecutionProfile,
    NativeDuplicateResult, NativeScanResult, ResourceBudget, ResourceMetrics, ScanRequest,
};
use orbit_core::{OrbitNativeEngine, OrbitPlatformInfo};
use orbit_scanner::{inspect_directory_markers, DirectoryMarkerInspection};
use std::path::Path;
use tauri::State;

struct DesktopEngineState(OrbitNativeEngine);

#[tauri::command]
fn get_orbit_desktop_status() -> OrbitPlatformInfo {
    OrbitPlatformInfo::detect()
}

#[tauri::command]
fn get_engine_version(state: State<'_, DesktopEngineState>) -> EngineVersion {
    state.0.version()
}

#[tauri::command]
fn get_engine_capabilities(state: State<'_, DesktopEngineState>) -> EngineCapabilities {
    state.0.health().capabilities
}

#[tauri::command]
fn get_engine_health(state: State<'_, DesktopEngineState>) -> EngineHealth {
    state.0.health()
}

#[tauri::command]
fn get_resource_metrics(state: State<'_, DesktopEngineState>) -> ResourceMetrics {
    state.0.health().metrics
}

#[tauri::command]
fn set_execution_profile(
    state: State<'_, DesktopEngineState>,
    profile: ExecutionProfile,
) -> Result<ResourceBudget, String> {
    state.0.set_profile(profile).map_err(|e| e.to_string())
}

#[tauri::command]
fn cancel_task(state: State<'_, DesktopEngineState>, task_id: String) -> Result<(), String> {
    state.0.cancel_task(&task_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn preview_directory_markers(directory_path: String) -> Result<DirectoryMarkerInspection, String> {
    let trimmed = directory_path.trim();
    if trimmed.is_empty() {
        return Err("Directory path cannot be empty.".to_string());
    }
    inspect_directory_markers(Path::new(trimmed))
}

#[tauri::command]
async fn start_project_scan(
    state: State<'_, DesktopEngineState>,
    request: ScanRequest,
) -> Result<NativeScanResult, String> {
    if request.roots.is_empty() {
        return Err("At least one scan root is required.".to_string());
    }
    state.0.scan(&request).map_err(|e| e.to_string())
}

#[tauri::command]
async fn start_duplicate_analysis(
    state: State<'_, DesktopEngineState>,
    request: DuplicateRequest,
) -> Result<NativeDuplicateResult, String> {
    if request.roots.is_empty() {
        return Err("At least one analysis root is required.".to_string());
    }
    state.0.duplicates(&request).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(DesktopEngineState(OrbitNativeEngine::default()))
        .invoke_handler(tauri::generate_handler![
            get_orbit_desktop_status,
            get_engine_version,
            get_engine_capabilities,
            get_engine_health,
            get_resource_metrics,
            set_execution_profile,
            cancel_task,
            preview_directory_markers,
            start_project_scan,
            start_duplicate_analysis
        ])
        .run(tauri::generate_context!())
        .expect("error while running Orbit desktop application");
}
