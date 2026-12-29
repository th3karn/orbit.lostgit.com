use orbit_bridge::{dispatch_ipc_request, parse_ipc_request_line};
use orbit_contracts::{
    DuplicateRequest, EngineError, EngineErrorCode, ExecutionProfile, IpcResponseEnvelope,
    ScanRequest,
};
use orbit_core::OrbitNativeEngine;
use std::io::{self, BufRead, Write};

fn parse_profile(raw: &str) -> ExecutionProfile {
    match raw.to_ascii_lowercase().as_str() {
        "eco" => ExecutionProfile::Eco,
        "performance" => ExecutionProfile::Performance,
        _ => ExecutionProfile::Balanced,
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut profile = ExecutionProfile::Balanced;
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--profile" {
            if let Some(val) = args.get(i + 1) {
                profile = parse_profile(val);
            }
            i += 2;
        } else {
            i += 1;
        }
    }

    let engine = OrbitNativeEngine::new(profile);
    let first = args.first().map(|s| s.as_str()).unwrap_or("--help");

    match first {
        "--version" => {
            println!(
                "{}",
                serde_json::to_string_pretty(&engine.version()).unwrap_or_default()
            );
        }
        "--doctor" | "--status" => {
            println!(
                "{}",
                serde_json::to_string_pretty(&engine.health()).unwrap_or_default()
            );
        }
        "--capabilities" => {
            println!(
                "{}",
                serde_json::to_string_pretty(&engine.health().capabilities).unwrap_or_default()
            );
        }
        "--scan" => {
            let target = args.get(1).cloned().unwrap_or_else(|| ".".to_string());
            let req = ScanRequest {
                roots: vec![target],
                max_depth: 6,
                exclude_dirs: vec![],
                measure_storage: true,
                follow_symlinks: false,
                profile: Some(profile),
            };
            match engine.scan(&req) {
                Ok(res) => println!("{}", serde_json::to_string(&res).unwrap_or_default()),
                Err(err) => {
                    eprintln!("orbit-engine error: {err}");
                    std::process::exit(1);
                }
            }
        }
        "--duplicates" => {
            let target = args.get(1).cloned().unwrap_or_else(|| ".".to_string());
            let req = DuplicateRequest {
                roots: vec![target],
                min_file_bytes: 1024,
                verify_bytes: true,
                max_files: 100_000,
                profile: Some(profile),
            };
            match engine.duplicates(&req) {
                Ok(res) => println!("{}", serde_json::to_string(&res).unwrap_or_default()),
                Err(err) => {
                    eprintln!("orbit-engine error: {err}");
                    std::process::exit(1);
                }
            }
        }
        "--stdio" => {
            let stdin = io::stdin();
            let mut stdout = io::stdout().lock();
            for line_res in stdin.lock().lines() {
                let line = match line_res {
                    Ok(l) => l,
                    Err(e) => {
                        eprintln!("orbit-engine stdio read error: {e}");
                        break;
                    }
                };
                if line.trim().is_empty() {
                    continue;
                }
                let resp = match parse_ipc_request_line(&line) {
                    Ok(req) => dispatch_ipc_request(&engine, req),
                    Err(err) => IpcResponseEnvelope::err("unknown".to_string(), err),
                };
                let serialized = match serde_json::to_string(&resp) {
                    Ok(s) => s,
                    Err(e) => serde_json::to_string(&IpcResponseEnvelope::err(
                        resp.request_id,
                        EngineError::new(
                            EngineErrorCode::InternalError,
                            format!("Serialization failed: {e}"),
                            false,
                        ),
                    ))
                    .unwrap_or_default(),
                };
                if writeln!(stdout, "{serialized}").is_err() || stdout.flush().is_err() {
                    break;
                }
            }
        }
        _ => {
            eprintln!("orbit-engine — Orbit Rust Native Performance Engine");
            eprintln!("Usage:");
            eprintln!("  orbit-engine --version");
            eprintln!("  orbit-engine --doctor");
            eprintln!("  orbit-engine --capabilities");
            eprintln!("  orbit-engine --scan <dir> [--profile eco|balanced|performance]");
            eprintln!("  orbit-engine --duplicates <dir> [--profile eco|balanced|performance]");
            eprintln!("  orbit-engine --stdio [--profile eco|balanced|performance]");
        }
    }
}
