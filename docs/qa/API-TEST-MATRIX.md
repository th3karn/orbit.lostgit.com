# QA — API Test Matrix (Production Read-Only Smoke)

Executed against `https://orbit.lostgit.com` (`26/26` **PASS**, `0` **FAIL**):

| Method | Endpoint                                                             | Expected | Actual | Latency    | Result   |
| ------ | -------------------------------------------------------------------- | -------- | ------ | ---------- | -------- |
| GET    | `/api/v1/health`                                                     | `200`    | `200`  | `38ms`     | **PASS** |
| GET    | `/api/v1/health/live`                                                | `200`    | `200`  | `34ms`     | **PASS** |
| GET    | `/api/v1/health/ready`                                               | `200`    | `200`  | `3515ms`   | **PASS** |
| GET    | `/api/v1/version`                                                    | `200`    | `200`  | `36ms`     | **PASS** |
| GET    | `/api/v1/releases`                                                   | `200`    | `200`  | `36ms`     | **PASS** |
| GET    | `/api/v1/github/status`                                              | `200`    | `200`  | `34ms`     | **PASS** |
| GET    | `/api/v1/runtime/templates`                                          | `200`    | `200`  | `38ms`     | **PASS** |
| GET    | `/api/v1/runtime/profiles`                                           | `200`    | `200`  | `305ms`    | **PASS** |
| GET    | `/api/v1/billing/plans`                                              | `200`    | `200`  | `36ms`     | **PASS** |
| GET    | `/api/v1/me` .. `/api/v1/billing/subscription` (17 protected routes) | `401`    | `401`  | `33–294ms` | **PASS** |
