use orbit_contracts::{
    check_protocol_compatibility, DuplicateRequest, EngineError, EngineErrorCode, ExecutionProfile,
    IpcRequestEnvelope, IpcResponseEnvelope, ScanRequest, MAX_IPC_MESSAGE_BYTES,
};
use orbit_core::OrbitNativeEngine;

/// Validates framed NDJSON message length before parsing to protect against oversized IPC payloads.
pub fn parse_ipc_request_line(line: &str) -> Result<IpcRequestEnvelope, EngineError> {
    if line.len() > MAX_IPC_MESSAGE_BYTES {
        return Err(EngineError::new(
            EngineErrorCode::ProtocolError,
            format!("IPC request exceeds max size ({MAX_IPC_MESSAGE_BYTES} bytes)."),
            false,
        ));
    }
    serde_json::from_str::<IpcRequestEnvelope>(line).map_err(|e| {
        EngineError::new(
            EngineErrorCode::ProtocolError,
            format!("Malformed IPC JSON request: {e}"),
            false,
        )
    })
}

/// Dispatches a validated, version-checked IPC request against `OrbitNativeEngine`.
/// Never exposes arbitrary shell execution or unrestricted file deletion.
pub fn dispatch_ipc_request(
    engine: &OrbitNativeEngine,
    req: IpcRequestEnvelope,
) -> IpcResponseEnvelope {
    if let Err(err) = check_protocol_compatibility(&req.protocol_version) {
        return IpcResponseEnvelope::err(req.request_id, err);
    }

    match req.command.as_str() {
        "engine.version" => {
            let v = serde_json::to_value(engine.version()).unwrap_or(serde_json::Value::Null);
            IpcResponseEnvelope::ok(req.request_id, v)
        }
        "engine.health" | "engine.status" => {
            let v = serde_json::to_value(engine.health()).unwrap_or(serde_json::Value::Null);
            IpcResponseEnvelope::ok(req.request_id, v)
        }
        "engine.capabilities" => {
            let v = serde_json::to_value(engine.health().capabilities)
                .unwrap_or(serde_json::Value::Null);
            IpcResponseEnvelope::ok(req.request_id, v)
        }
        "engine.tasks" => {
            let v = serde_json::to_value(engine.list_tasks()).unwrap_or(serde_json::Value::Null);
            IpcResponseEnvelope::ok(req.request_id, v)
        }
        "engine.profile" => {
            let profile: ExecutionProfile = match req.payload.get("profile") {
                Some(p) => match serde_json::from_value(p.clone()) {
                    Ok(val) => val,
                    Err(e) => {
                        return IpcResponseEnvelope::err(
                            req.request_id,
                            EngineError::new(
                                EngineErrorCode::InvalidArgument,
                                format!("Invalid execution profile: {e}"),
                                false,
                            ),
                        )
                    }
                },
                None => {
                    return IpcResponseEnvelope::err(
                        req.request_id,
                        EngineError::new(
                            EngineErrorCode::InvalidArgument,
                            "Missing 'profile' field.",
                            false,
                        ),
                    )
                }
            };
            match engine.set_profile(profile) {
                Ok(budget) => IpcResponseEnvelope::ok(
                    req.request_id,
                    serde_json::to_value(budget).unwrap_or(serde_json::Value::Null),
                ),
                Err(err) => IpcResponseEnvelope::err(req.request_id, err),
            }
        }
        "engine.cancel" => {
            let task_id = req
                .payload
                .get("taskId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if task_id.is_empty() {
                return IpcResponseEnvelope::err(
                    req.request_id,
                    EngineError::new(
                        EngineErrorCode::InvalidArgument,
                        "Missing 'taskId' field.",
                        false,
                    ),
                );
            }
            match engine.cancel_task(task_id) {
                Ok(()) => IpcResponseEnvelope::ok(
                    req.request_id,
                    serde_json::json!({ "cancelled": true, "taskId": task_id }),
                ),
                Err(err) => IpcResponseEnvelope::err(req.request_id, err),
            }
        }
        "scan.run" => {
            let scan_req: ScanRequest = match serde_json::from_value(req.payload) {
                Ok(r) => r,
                Err(e) => {
                    return IpcResponseEnvelope::err(
                        req.request_id,
                        EngineError::new(
                            EngineErrorCode::InvalidArgument,
                            format!("Invalid ScanRequest: {e}"),
                            false,
                        ),
                    )
                }
            };
            match engine.scan(&scan_req) {
                Ok(res) => IpcResponseEnvelope::ok(
                    req.request_id,
                    serde_json::to_value(res).unwrap_or(serde_json::Value::Null),
                ),
                Err(err) => IpcResponseEnvelope::err(req.request_id, err),
            }
        }
        "duplicates.run" => {
            let dup_req: DuplicateRequest = match serde_json::from_value(req.payload) {
                Ok(r) => r,
                Err(e) => {
                    return IpcResponseEnvelope::err(
                        req.request_id,
                        EngineError::new(
                            EngineErrorCode::InvalidArgument,
                            format!("Invalid DuplicateRequest: {e}"),
                            false,
                        ),
                    )
                }
            };
            match engine.duplicates(&dup_req) {
                Ok(res) => IpcResponseEnvelope::ok(
                    req.request_id,
                    serde_json::to_value(res).unwrap_or(serde_json::Value::Null),
                ),
                Err(err) => IpcResponseEnvelope::err(req.request_id, err),
            }
        }
        other => IpcResponseEnvelope::err(
            req.request_id,
            EngineError::new(
                EngineErrorCode::InvalidArgument,
                format!("Unsupported native engine command: '{other}'."),
                false,
            ),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use orbit_contracts::PROTOCOL_VERSION;

    #[test]
    fn rejects_protocol_mismatch_and_unknown_commands() {
        let engine = OrbitNativeEngine::default();
        let bad_ver = dispatch_ipc_request(
            &engine,
            IpcRequestEnvelope {
                protocol_version: "9.0.0".to_string(),
                request_id: "r1".to_string(),
                command: "engine.version".to_string(),
                payload: serde_json::Value::Null,
            },
        );
        assert!(!bad_ver.ok);
        assert_eq!(
            bad_ver.error.map(|e| e.code),
            Some(EngineErrorCode::EngineVersionMismatch)
        );

        let unknown = dispatch_ipc_request(
            &engine,
            IpcRequestEnvelope {
                protocol_version: PROTOCOL_VERSION.to_string(),
                request_id: "r2".to_string(),
                command: "shell.exec".to_string(),
                payload: serde_json::Value::Null,
            },
        );
        assert!(!unknown.ok);
    }
}
