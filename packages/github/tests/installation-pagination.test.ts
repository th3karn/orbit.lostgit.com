import { describe, expect, it } from "vitest";
import {
  generateOAuthStateNonce,
  validateAndConsumeOAuthState,
  verifyUserOwnsInstallation,
} from "../src/server.js";

describe("@orbit/github/server session binding & paginated installation verification", () => {
  it("rejects cross-session OAuth state reuse", async () => {
    const nonce = generateOAuthStateNonce();
    let consumed = false;
    const store = {
      async findByHash(stateHash: string) {
        if (stateHash !== nonce.hashHex) return null;
        return {
          stateHash: nonce.hashHex,
          userId: "user-1",
          sessionId: "session-a",
          operation: "connect_account" as const,
          organizationId: null,
          returnTo: "/app/github",
          expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
          consumedAtIso: consumed ? new Date().toISOString() : null,
        };
      },
      async consumeAtomically() {
        consumed = true;
        return true;
      },
    };

    const mismatch = await validateAndConsumeOAuthState({
      rawState: nonce.raw,
      expectedUserId: "user-1",
      expectedSessionId: "session-b",
      store,
    });
    expect(mismatch).toEqual({ ok: false, code: "SESSION_MISMATCH" });

    const ok = await validateAndConsumeOAuthState({
      rawState: nonce.raw,
      expectedUserId: "user-1",
      expectedSessionId: "session-a",
      store,
    });
    expect(ok.ok).toBe(true);
  });

  it("paginates GET /user/installations and rejects wrong GitHub App ID", async () => {
    let calls = 0;
    const pageFetch: typeof fetch = async (input) => {
      calls++;
      const url = String(input);
      if (new URL(url).searchParams.get("page") === "1") {
        return new Response(
          JSON.stringify({
            total_count: 101,
            installations: Array.from({ length: 100 }, (_, i) => ({
              id: 1000 + i,
              app_id: 6453905,
              account: { id: 10 + i, login: `org-${i}`, type: "Organization" },
              repository_selection: "selected",
            })),
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          total_count: 101,
          installations: [
            {
              id: 9999,
              app_id: 6453905,
              account: { id: 500, login: "lostgit", type: "Organization" },
              repository_selection: "selected",
              permissions: { metadata: "read", contents: "read" },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const ok = await verifyUserOwnsInstallation({
      userAccessToken: "ghu_test",
      installationId: 9999,
      expectedAppId: "6453905",
      fetchImpl: pageFetch,
    });
    expect(calls).toBe(2);
    expect(ok.verified).toBe(true);
    expect(ok.installation?.accountLogin).toBe("lostgit");

    const wrongApp = await verifyUserOwnsInstallation({
      userAccessToken: "ghu_test",
      installationId: 9999,
      expectedAppId: "1234567",
      fetchImpl: pageFetch,
    });
    expect(wrongApp.verified).toBe(false);
    expect(wrongApp.error).toContain("configured Orbit GitHub App");
  });
});
