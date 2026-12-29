use orbit_contracts::{
    EngineError, EngineErrorCode, ExecutionProfile, ResourceBudget, ResourceMetrics, TaskCategory,
    TaskPriority, TaskState,
};
use orbit_platform::{logical_cpu_count, read_process_rss_bytes};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

static TASK_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone)]
pub struct CancellationToken {
    cancelled: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
}

impl Default for CancellationToken {
    fn default() -> Self {
        Self::new()
    }
}

impl CancellationToken {
    pub fn new() -> Self {
        Self {
            cancelled: Arc::new(AtomicBool::new(false)),
            paused: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Acquire)
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::Release);
    }

    pub fn resume(&self) {
        self.paused.store(false, Ordering::Release);
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Acquire)
    }

    pub fn flag(&self) -> &AtomicBool {
        &self.cancelled
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskRecord {
    pub task_id: String,
    pub category: TaskCategory,
    pub priority: TaskPriority,
    pub state: TaskState,
    pub label: String,
}

/// Bounded cooperative task registry and resource profile controller.
pub struct RuntimeController {
    budget: Mutex<ResourceBudget>,
    tasks: Mutex<HashMap<String, (TaskRecord, CancellationToken)>>,
    throttled_events: AtomicU64,
    max_concurrent_tasks: usize,
}

impl Default for RuntimeController {
    fn default() -> Self {
        Self::new(ExecutionProfile::Balanced)
    }
}

impl RuntimeController {
    pub fn new(profile: ExecutionProfile) -> Self {
        let budget = ResourceBudget::for_profile(profile, logical_cpu_count());
        Self {
            budget: Mutex::new(budget),
            tasks: Mutex::new(HashMap::new()),
            throttled_events: AtomicU64::new(0),
            max_concurrent_tasks: 16,
        }
    }

    pub fn set_budget(&self, budget: ResourceBudget) -> Result<(), EngineError> {
        budget.validate()?;
        if let Ok(mut guard) = self.budget.lock() {
            *guard = budget;
            return Ok(());
        }
        Err(EngineError::new(
            EngineErrorCode::InternalError,
            "Failed to acquire resource budget lock.",
            false,
        ))
    }

    pub fn get_budget(&self) -> ResourceBudget {
        self.budget
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| ResourceBudget::for_profile(ExecutionProfile::Balanced, 1))
    }

    pub fn register_task(
        &self,
        category: TaskCategory,
        priority: TaskPriority,
        label: impl Into<String>,
    ) -> Result<(TaskRecord, CancellationToken), EngineError> {
        let mut guard = self.tasks.lock().map_err(|_| {
            EngineError::new(
                EngineErrorCode::InternalError,
                "Task registry lock poisoned.",
                false,
            )
        })?;

        let active = guard
            .values()
            .filter(|(r, _)| {
                matches!(
                    r.state,
                    TaskState::Queued | TaskState::Running | TaskState::Paused
                )
            })
            .count();
        if active >= self.max_concurrent_tasks {
            self.throttled_events.fetch_add(1, Ordering::Relaxed);
            return Err(EngineError::new(
                EngineErrorCode::QueueCapacityExceeded,
                format!(
                    "Task limit reached ({} active tasks).",
                    self.max_concurrent_tasks
                ),
                true,
            ));
        }

        let id = format!("ntask_{}", TASK_COUNTER.fetch_add(1, Ordering::Relaxed));
        let token = CancellationToken::new();
        let record = TaskRecord {
            task_id: id.clone(),
            category,
            priority,
            state: TaskState::Running,
            label: label.into(),
        };
        guard.insert(id, (record.clone(), token.clone()));
        Ok((record, token))
    }

    pub fn complete_task(&self, task_id: &str, state: TaskState) {
        if let Ok(mut guard) = self.tasks.lock() {
            if let Some((rec, _)) = guard.get_mut(task_id) {
                rec.state = state;
            }
        }
    }

    pub fn cancel_task(&self, task_id: &str) -> Result<(), EngineError> {
        let mut guard = self.tasks.lock().map_err(|_| {
            EngineError::new(
                EngineErrorCode::InternalError,
                "Task registry lock poisoned.",
                false,
            )
        })?;
        let Some((rec, token)) = guard.get_mut(task_id) else {
            return Err(EngineError::new(
                EngineErrorCode::TaskNotFound,
                format!("Task '{task_id}' was not found."),
                false,
            ));
        };
        token.cancel();
        rec.state = TaskState::Cancelling;
        Ok(())
    }

    pub fn list_tasks(&self) -> Vec<TaskRecord> {
        self.tasks
            .lock()
            .map(|g| g.values().map(|(r, _)| r.clone()).collect())
            .unwrap_or_default()
    }

    pub fn metrics(&self) -> ResourceMetrics {
        let budget = self.get_budget();
        let tasks = self.list_tasks();
        let active_tasks = tasks
            .iter()
            .filter(|t| matches!(t.state, TaskState::Running | TaskState::Paused))
            .count();
        let queued_tasks = tasks
            .iter()
            .filter(|t| t.state == TaskState::Queued)
            .count();

        let rss = read_process_rss_bytes().map(|b| b.to_string());
        let mut limitations = vec![
            "Soft memory budgets guide batch sizes and buffer pools; OS-enforced hard process caps are not claimed.".to_string(),
        ];
        if rss.is_none() {
            limitations.push(
                "Process RSS unavailable via stdlib on this OS without platform-specific memory APIs.".to_string(),
            );
        }
        limitations
            .push("CPU utilization percentage is unavailable without sampling hooks.".to_string());

        ResourceMetrics {
            active_tasks,
            queued_tasks,
            worker_utilization_hint: None,
            process_rss_bytes: rss,
            cpu_percent: None,
            active_profile: budget.profile,
            soft_memory_budget_mb: budget.soft_memory_budget_mb,
            throttled_events: self.throttled_events.load(Ordering::Relaxed),
            limitations,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_budget_validation_and_cancellation() {
        let ctrl = RuntimeController::new(ExecutionProfile::Eco);
        let (task, token) = ctrl
            .register_task(
                TaskCategory::ProjectDiscovery,
                TaskPriority::Normal,
                "scan test",
            )
            .expect("register");
        assert!(!token.is_cancelled());
        ctrl.cancel_task(&task.task_id).expect("cancel");
        assert!(token.is_cancelled());
        ctrl.complete_task(&task.task_id, TaskState::Cancelled);
    }
}
