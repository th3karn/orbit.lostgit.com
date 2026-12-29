import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_STUDIO_SHORTCUTS,
  beginDocumentSave,
  completeDocumentSave,
  createSaveTracker,
  detectLanguageFromPath,
  detectShortcutConflicts,
  markDocumentEdited,
  normalizeWorkspaceRelativePath,
  validatePreviewOriginIsolation,
  validateRealtimeOrigin,
} from "../src/index.js";

describe("@orbit/studio-contracts save tracker, isolation & shortcuts", () => {
  it("keeps newer edit B DIRTY when slower save A finishes", () => {
    let s = createSaveTracker("rev-0");
    s = markDocumentEdited(s); // version A = 1
    s = beginDocumentSave(s); // inflight = 1
    expect(s.inflightVersion).toBe(1);
    s = markDocumentEdited(s); // version B = 2 while A is saving!
    s = completeDocumentSave(s, 1, "rev-1");
    expect(s.state).toBe("DIRTY");
    expect(s.localVersion).toBe(2);
    expect(s.fileRevision).toBe("rev-1");

    s = beginDocumentSave(s);
    s = completeDocumentSave(s, 2, "rev-2");
    expect(s.state).toBe("SAVED");
    expect(s.fileRevision).toBe("rev-2");
  });

  it("enforces path safety, preview origin isolation, and realtime origin allowlist", () => {
    expect(normalizeWorkspaceRelativePath("src/index.ts")).toBe("src/index.ts");
    expect(normalizeWorkspaceRelativePath("../secret")).toBeNull();
    expect(normalizeWorkspaceRelativePath("C:/Windows/win.ini")).toBeNull();
    expect(detectLanguageFromPath("apps/web/page.tsx")).toBe("typescript");

    expect(
      validatePreviewOriginIsolation({
        controlPlaneOrigin: "https://orbit.lostgit.com",
        previewOrigin: "https://orbit.lostgit.com",
      }).safe,
    ).toBe(false);
    expect(
      validatePreviewOriginIsolation({
        controlPlaneOrigin: "https://orbit.lostgit.com",
        previewOrigin: "https://preview.orbitpreview.dev",
      }).safe,
    ).toBe(true);

    expect(
      validateRealtimeOrigin({
        requestOrigin: "https://evil.example",
        allowedOrigins: ["https://orbit.lostgit.com"],
      }),
    ).toBe(false);
    expect(detectShortcutConflicts(DEFAULT_STUDIO_SHORTCUTS)).toEqual([]);
  });

  it("verifies migration 0009 enables RLS and isolates connection grants in orbit_private", () => {
    const sqlPath = fileURLToPath(
      new URL("../../../supabase/migrations/0009_orbit_studio.sql", import.meta.url),
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("orbit_private.studio_connection_grants");
    expect(sql).toContain("alter table public.studio_preferences enable row level security");
  });
});
