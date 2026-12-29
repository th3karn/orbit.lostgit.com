use serde::{Deserialize, Serialize};

/// Non-destructive SQLite table definitions owned strictly by the native metadata layer.
/// Never touches or resets Phase 02-04 operational tables owned by TypeScript `@orbit/indexer`.
pub const NATIVE_INDEX_SCHEMA_VERSION: u32 = 1;

pub const NATIVE_INDEX_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS native_scan_runs (
  run_id TEXT PRIMARY KEY,
  root_path TEXT NOT NULL,
  generation INTEGER NOT NULL,
  status TEXT NOT NULL,
  files_processed INTEGER NOT NULL DEFAULT 0,
  dirs_processed INTEGER NOT NULL DEFAULT 0,
  started_at_ms INTEGER NOT NULL,
  completed_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS native_file_metadata (
  path_key TEXT PRIMARY KEY,
  root_path TEXT NOT NULL,
  scan_generation INTEGER NOT NULL,
  volume_id TEXT,
  file_id TEXT,
  link_count INTEGER,
  logical_bytes TEXT NOT NULL,
  allocated_bytes TEXT,
  modified_ms INTEGER,
  sha256 TEXT
);

CREATE TABLE IF NOT EXISTS native_invalidation_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  root_path TEXT NOT NULL,
  affected_path TEXT NOT NULL,
  reason TEXT NOT NULL,
  queued_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_native_meta_root ON native_file_metadata(root_path, scan_generation);
CREATE INDEX IF NOT EXISTS idx_native_meta_size ON native_file_metadata(logical_bytes);
"#;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativeMetadataBatchItem {
    pub path_key: String,
    pub root_path: String,
    pub scan_generation: u64,
    pub logical_bytes: String,
    pub allocated_bytes: Option<String>,
    pub identity_key: Option<String>,
    pub link_count: Option<u64>,
}

/// Bounded accumulator flushing metadata rows in controlled transaction batches.
/// Avoids issuing one SQLite transaction per file.
#[derive(Debug)]
pub struct MetadataBatchBuffer {
    max_batch_size: usize,
    buffer: Vec<NativeMetadataBatchItem>,
    pub total_flushed: u64,
    pub flush_count: u64,
}

impl MetadataBatchBuffer {
    pub fn new(max_batch_size: usize) -> Self {
        let cap = max_batch_size.clamp(1, 10_000);
        Self {
            max_batch_size: cap,
            buffer: Vec::with_capacity(cap),
            total_flushed: 0,
            flush_count: 0,
        }
    }

    pub fn push(&mut self, item: NativeMetadataBatchItem) -> Option<Vec<NativeMetadataBatchItem>> {
        self.buffer.push(item);
        if self.buffer.len() >= self.max_batch_size {
            return Some(self.drain());
        }
        None
    }

    pub fn drain(&mut self) -> Vec<NativeMetadataBatchItem> {
        let drained = std::mem::take(&mut self.buffer);
        if !drained.is_empty() {
            self.total_flushed = self.total_flushed.saturating_add(drained.len() as u64);
            self.flush_count = self.flush_count.saturating_add(1);
        }
        drained
    }

    pub fn pending(&self) -> usize {
        self.buffer.len()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct IndexOwnershipSummary {
    pub native_schema_version: u32,
    pub authoritative_operational_owner: String,
    pub direct_rust_writer_enabled: bool,
    pub notes: Vec<String>,
}

impl Default for IndexOwnershipSummary {
    fn default() -> Self {
        Self {
            native_schema_version: NATIVE_INDEX_SCHEMA_VERSION,
            authoritative_operational_owner: "typescript:@orbit/indexer".to_string(),
            direct_rust_writer_enabled: false,
            notes: vec![
                "Phase 05 avoids competing SQLite writers by emitting bounded metadata batches while TypeScript @orbit/indexer remains authoritative for Phases 02-04 tables.".to_string(),
            ],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flushes_bounded_metadata_batches() {
        let mut buf = MetadataBatchBuffer::new(2);
        let mk = |i: usize| NativeMetadataBatchItem {
            path_key: format!("p{i}"),
            root_path: "r".to_string(),
            scan_generation: 1,
            logical_bytes: "100".to_string(),
            allocated_bytes: None,
            identity_key: None,
            link_count: Some(1),
        };
        assert!(buf.push(mk(1)).is_none());
        let batch = buf.push(mk(2)).expect("flush on cap");
        assert_eq!(batch.len(), 2);
        assert_eq!(buf.pending(), 0);
        assert_eq!(buf.total_flushed, 2);
        assert_eq!(buf.flush_count, 1);
    }
}
