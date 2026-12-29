use orbit_contracts::{
    DuplicateRequest, EngineErrorCode, NativeDuplicateGroup, NativeDuplicateResult, TaskDiagnostic,
    ENGINE_SCHEMA_VERSION,
};
use orbit_filesystem::walk_tree_bounded;
use orbit_platform::display_clean_path;
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

const SHA256_K: [u32; 64] = [
    0x428a_2f98,
    0x7137_4491,
    0xb5c0_fbcf,
    0xe9b5_dba5,
    0x3956_c25b,
    0x59f1_11f1,
    0x923f_82a4,
    0xab1c_5ed5,
    0xd807_aa98,
    0x1283_5b01,
    0x2431_85be,
    0x550c_7dc3,
    0x72be_5d74,
    0x80de_b1fe,
    0x9bdc_06a7,
    0xc19b_f174,
    0xe49b_69c1,
    0xefbe_4786,
    0x0fc1_9dc6,
    0x240c_a1cc,
    0x2de9_2c6f,
    0x4a74_84aa,
    0x5cb0_a9dc,
    0x76f9_88da,
    0x983e_5152,
    0xa831_c66d,
    0xb003_27c8,
    0xbf59_7fc7,
    0xc6e0_0bf3,
    0xd5a7_9147,
    0x06ca_6351,
    0x1429_2967,
    0x27b7_0a85,
    0x2e1b_2138,
    0x4d2c_6dfc,
    0x5338_0d13,
    0x650a_7354,
    0x766a_0abb,
    0x81c2_c92e,
    0x9272_2c85,
    0xa2bf_e8a1,
    0xa81a_664b,
    0xc24b_8b70,
    0xc76c_51a3,
    0xd192_e819,
    0xd699_0624,
    0xf40e_3585,
    0x106a_a070,
    0x19a4_c116,
    0x1e37_6c08,
    0x2748_774c,
    0x34b0_bcb5,
    0x391c_0cb3,
    0x4ed8_aa4a,
    0x5b9c_ca4f,
    0x682e_6ff3,
    0x748f_82ee,
    0x78a5_636f,
    0x84c8_7814,
    0x8cc7_0208,
    0x90be_fffa,
    0xa450_6ceb,
    0xbef9_a3f7,
    0xc671_78f2,
];

/// Standard NIST FIPS 180-4 SHA-256 streaming hasher (zero external crate downloads).
pub struct Sha256Hasher {
    state: [u32; 8],
    bit_len: u64,
    buffer: [u8; 64],
    buf_len: usize,
}

impl Default for Sha256Hasher {
    fn default() -> Self {
        Self::new()
    }
}

impl Sha256Hasher {
    pub fn new() -> Self {
        Self {
            state: [
                0x6a09_e667,
                0xbb67_ae85,
                0x3c6e_f372,
                0xa54f_f53a,
                0x510e_527f,
                0x9b05_688c,
                0x1f83_d9ab,
                0x5be0_cd19,
            ],
            bit_len: 0,
            buffer: [0u8; 64],
            buf_len: 0,
        }
    }

    pub fn update(&mut self, mut data: &[u8]) {
        self.bit_len = self.bit_len.wrapping_add((data.len() as u64) << 3);
        while !data.is_empty() {
            let take = (64 - self.buf_len).min(data.len());
            self.buffer[self.buf_len..self.buf_len + take].copy_from_slice(&data[..take]);
            self.buf_len += take;
            data = &data[take..];
            if self.buf_len == 64 {
                let block = self.buffer;
                self.compress(&block);
                self.buf_len = 0;
            }
        }
    }

    fn compress(&mut self, block: &[u8; 64]) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                block[i * 4],
                block[i * 4 + 1],
                block[i * 4 + 2],
                block[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = self.state;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = h
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(SHA256_K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        self.state[0] = self.state[0].wrapping_add(a);
        self.state[1] = self.state[1].wrapping_add(b);
        self.state[2] = self.state[2].wrapping_add(c);
        self.state[3] = self.state[3].wrapping_add(d);
        self.state[4] = self.state[4].wrapping_add(e);
        self.state[5] = self.state[5].wrapping_add(f);
        self.state[6] = self.state[6].wrapping_add(g);
        self.state[7] = self.state[7].wrapping_add(h);
    }

    pub fn finalize_hex(mut self) -> String {
        let bit_len = self.bit_len;
        self.buffer[self.buf_len] = 0x80;
        self.buf_len += 1;
        if self.buf_len > 56 {
            for b in &mut self.buffer[self.buf_len..64] {
                *b = 0;
            }
            let block = self.buffer;
            self.compress(&block);
            self.buf_len = 0;
        }
        for b in &mut self.buffer[self.buf_len..56] {
            *b = 0;
        }
        self.buffer[56..64].copy_from_slice(&bit_len.to_be_bytes());
        let block = self.buffer;
        self.compress(&block);

        let mut out = String::with_capacity(64);
        for word in self.state {
            use std::fmt::Write;
            let _ = write!(&mut out, "{word:08x}");
        }
        out
    }
}

fn hash_file_streaming(
    path: &Path,
    buffer: &mut [u8],
    cancel: &AtomicBool,
) -> Result<Option<String>, std::io::Error> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256Hasher::new();
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(None);
        }
        let n = file.read(buffer)?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }
    Ok(Some(hasher.finalize_hex()))
}

fn files_byte_equal(
    a: &Path,
    b: &Path,
    buf_a: &mut [u8],
    buf_b: &mut [u8],
    cancel: &AtomicBool,
) -> Result<bool, std::io::Error> {
    let mut fa = File::open(a)?;
    let mut fb = File::open(b)?;
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Ok(false);
        }
        let na = fa.read(buf_a)?;
        let nb = fb.read(buf_b)?;
        if na != nb {
            return Ok(false);
        }
        if na == 0 {
            return Ok(true);
        }
        if buf_a[..na] != buf_b[..nb] {
            return Ok(false);
        }
    }
}

/// Staged duplicate detection pipeline matching Phase 02 semantics:
/// size grouping -> hard-link identity dedup -> streaming SHA-256 -> optional byte verification.
pub fn find_duplicates_native(
    request: &DuplicateRequest,
    buffer_bytes: usize,
    max_queue_depth: usize,
    cancel: &AtomicBool,
) -> NativeDuplicateResult {
    let start = Instant::now();
    let mut size_groups: HashMap<u64, Vec<(PathBuf, Option<String>)>> = HashMap::new();
    let mut seen_identities: HashSet<String> = HashSet::new();
    let mut candidates_scanned: u64 = 0;
    let mut hard_linked_dedup: u64 = 0;
    let mut diagnostics = Vec::new();
    let mut cancelled = false;

    for raw_root in &request.roots {
        let root = PathBuf::from(raw_root);
        let summary = walk_tree_bounded(&root, 64, max_queue_depth, cancel, |meta| {
            if candidates_scanned >= request.max_files as u64 {
                return;
            }
            if meta.is_cloud_placeholder || meta.logical_bytes < request.min_file_bytes {
                return;
            }
            candidates_scanned = candidates_scanned.saturating_add(1);
            let id_key = meta.identity.as_ref().map(|k| k.as_key_string());
            if let Some(ref k) = id_key {
                if !seen_identities.insert(k.clone()) {
                    hard_linked_dedup = hard_linked_dedup.saturating_add(1);
                    return;
                }
            }
            size_groups
                .entry(meta.logical_bytes)
                .or_default()
                .push((meta.path.clone(), id_key));
        });
        if summary.cancelled {
            cancelled = true;
            break;
        }
    }

    let clamped_buf = buffer_bytes.clamp(4096, 1024 * 1024);
    let mut buf_a = vec![0u8; clamped_buf];
    let mut buf_b = vec![0u8; clamped_buf];
    let mut files_hashed: u64 = 0;
    let mut files_byte_verified: u64 = 0;
    let mut total_dup_bytes: u128 = 0;
    let mut groups: Vec<NativeDuplicateGroup> = Vec::new();

    for (size, items) in size_groups {
        if items.len() < 2 {
            continue;
        }
        if cancel.load(Ordering::Relaxed) {
            cancelled = true;
            break;
        }

        let mut by_hash: HashMap<String, Vec<PathBuf>> = HashMap::new();
        for (path, _id) in items {
            match hash_file_streaming(&path, &mut buf_a, cancel) {
                Ok(Some(hash)) => {
                    files_hashed = files_hashed.saturating_add(1);
                    by_hash.entry(hash).or_default().push(path);
                }
                Ok(None) => {
                    cancelled = true;
                    break;
                }
                Err(err) => {
                    diagnostics.push(TaskDiagnostic {
                        severity: "warning".to_string(),
                        code: EngineErrorCode::PermissionDenied,
                        message: err.to_string(),
                        path: Some(display_clean_path(&path)),
                    });
                }
            }
        }

        for (hash, mut paths) in by_hash {
            if paths.len() < 2 {
                continue;
            }
            paths.sort();

            let mut verification_level = "hash-matched".to_string();
            if request.verify_bytes {
                let anchor = &paths[0];
                let mut verified_paths = vec![anchor.clone()];
                for candidate in &paths[1..] {
                    match files_byte_equal(anchor, candidate, &mut buf_a, &mut buf_b, cancel) {
                        Ok(true) => {
                            files_byte_verified = files_byte_verified.saturating_add(1);
                            verified_paths.push(candidate.clone());
                        }
                        Ok(false) => {}
                        Err(_) => {}
                    }
                }
                if verified_paths.len() < 2 {
                    continue;
                }
                paths = verified_paths;
                verification_level = "byte-verified".to_string();
            }

            let redundant = (paths.len() - 1) as u128 * u128::from(size);
            total_dup_bytes = total_dup_bytes.saturating_add(redundant);
            let sample_paths: Vec<String> = paths
                .iter()
                .take(8)
                .map(|p| display_clean_path(p))
                .collect();

            groups.push(NativeDuplicateGroup {
                group_id: format!("ndup_{}", &hash[..12]),
                logical_bytes: size.to_string(),
                distinct_identity_count: paths.len(),
                observed_path_count: paths.len(),
                sha256: hash,
                verification_level,
                sample_paths,
            });
        }
    }

    groups.sort_by(|a, b| a.group_id.cmp(&b.group_id));

    NativeDuplicateResult {
        schema_version: ENGINE_SCHEMA_VERSION.to_string(),
        candidates_scanned,
        hard_linked_identities_deduplicated: hard_linked_dedup,
        files_hashed,
        files_byte_verified,
        total_duplicate_logical_bytes: total_dup_bytes.to_string(),
        groups,
        duration_ms: start.elapsed().as_millis().min(u128::from(u64::MAX)) as u64,
        cancelled,
        diagnostics,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_nist_sha256_vectors() {
        let h_empty = Sha256Hasher::new().finalize_hex();
        assert_eq!(
            h_empty,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        let mut h_abc = Sha256Hasher::new();
        h_abc.update(b"abc");
        assert_eq!(
            h_abc.finalize_hex(),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn detects_identical_files_and_skips_different_equal_size() {
        let temp = std::env::temp_dir().join(format!("orbit-native-dup-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&temp);
        std::fs::create_dir_all(&temp).expect("mkdir");
        std::fs::write(temp.join("a.bin"), vec![0x41u8; 4096]).expect("a");
        std::fs::write(temp.join("b.bin"), vec![0x41u8; 4096]).expect("b");
        std::fs::write(temp.join("c.bin"), vec![0x42u8; 4096]).expect("c");

        let req = DuplicateRequest {
            roots: vec![temp.display().to_string()],
            min_file_bytes: 1024,
            verify_bytes: true,
            max_files: 100,
            profile: None,
        };
        let cancel = AtomicBool::new(false);
        let res = find_duplicates_native(&req, 8192, 100, &cancel);
        assert_eq!(res.groups.len(), 1);
        assert_eq!(res.groups[0].verification_level, "byte-verified");
        assert_eq!(res.total_duplicate_logical_bytes, "4096");

        let _ = std::fs::remove_dir_all(&temp);
    }
}
