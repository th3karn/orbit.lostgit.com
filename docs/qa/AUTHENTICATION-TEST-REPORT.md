# QA — Authentication Test Report

| Flow                                                    | Environment    | Result         | Notes                                                           |
| ------------------------------------------------------- | -------------- | -------------- | --------------------------------------------------------------- |
| GitHub OAuth sign-in (`Orbit Login`)                    | Production     | **PASS**       | Verified live prior; profile row created                        |
| Session persistence across refresh                      | Production     | **PASS**       | Verified live prior                                             |
| Sign out → `/api/v1/me` `UNAUTHENTICATED`               | Production     | **PASS**       | Verified live prior                                             |
| `#hash` OAuth error sanitization & URL stripping        | Local Chromium | **PASS**       | Bug `QA-001` fixed & verified                                   |
| OAuth error unit classification (`auth-errors.test.ts`) | Local Vitest   | **PASS**       | `3/3` tests                                                     |
| Email/password login                                    | Production     | **UNVERIFIED** | Manual test recommended                                         |
| Google OAuth login                                      | Production     | **UNVERIFIED** | Provider setup & test pending                                   |
| Public registration disabled                            | Production     | **PASS**       | `/api/v1/health/ready` reports `publicRegistration: "disabled"` |
