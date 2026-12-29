use orbit_contracts::WatcherEvent;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// Optional, disabled-by-default invalidation coordinator.
/// Treats filesystem notifications strictly as invalidation hints and coalesces event storms
/// (e.g. `pnpm install`, `.next` builds, git checkouts) into bounded rescan scopes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatcherConfig {
    pub enabled: bool,
    pub approved_roots: Vec<String>,
    pub debounce_ms: u64,
    pub overflow_threshold_events: usize,
}

impl Default for WatcherConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            approved_roots: vec![],
            debounce_ms: 500,
            overflow_threshold_events: 256,
        }
    }
}

#[derive(Debug, Default)]
pub struct WatcherCoordinator {
    config: WatcherConfig,
    stale_roots: HashSet<String>,
    pending_by_root: HashMap<String, u64>,
    pub overflow_count: u64,
}

impl WatcherCoordinator {
    pub fn new(config: WatcherConfig) -> Self {
        Self {
            config,
            stale_roots: HashSet::new(),
            pending_by_root: HashMap::new(),
            overflow_count: 0,
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.config.enabled
    }

    pub fn watched_roots(&self) -> Vec<String> {
        if self.config.enabled {
            self.config.approved_roots.clone()
        } else {
            vec![]
        }
    }

    pub fn ingest_event(&mut self, event: WatcherEvent) {
        if !self.config.enabled {
            return;
        }
        if !self.config.approved_roots.iter().any(|r| r == &event.root) {
            return;
        }
        let count = self.pending_by_root.entry(event.root.clone()).or_insert(0);
        *count = count.saturating_add(event.coalesced_count.max(1));

        if event.overflow || *count as usize >= self.config.overflow_threshold_events {
            self.overflow_count = self.overflow_count.saturating_add(1);
            self.stale_roots.insert(event.root);
        }
    }

    pub fn drain_stale_roots(&mut self) -> Vec<String> {
        self.pending_by_root.clear();
        let mut roots: Vec<String> = self.stale_roots.drain().collect();
        roots.sort();
        roots
    }

    pub fn is_root_stale(&self, root: &str) -> bool {
        self.stale_roots.contains(root)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coalesces_storms_and_marks_root_stale_on_overflow() {
        let mut coord = WatcherCoordinator::new(WatcherConfig {
            enabled: true,
            approved_roots: vec!["/repo".to_string()],
            debounce_ms: 250,
            overflow_threshold_events: 3,
        });
        for i in 0..4 {
            coord.ingest_event(WatcherEvent {
                root: "/repo".to_string(),
                path: format!("/repo/f{i}.ts"),
                kind: "modified".to_string(),
                timestamp_ms: i,
                coalesced_count: 1,
                overflow: false,
            });
        }
        assert!(coord.is_root_stale("/repo"));
        assert_eq!(coord.drain_stale_roots(), vec!["/repo".to_string()]);
    }
}
