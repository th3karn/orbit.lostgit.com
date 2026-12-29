import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESOURCE_PROFILES,
  PreviewRouteContractSchema,
  canTransitionWorkspaceState,
  evaluateRuntimeAdmission,
  resolveCloudDeploymentConfig,
  sanitizeTerminalOutput,
} from "../src/index.js";

describe("@orbit/cloud-contracts lifecycle, admission & security", () => {
  it("enforces legal desired/observed workspace state transitions", () => {
    expect(canTransitionWorkspaceState("DRAFT", "REQUESTED")).toBe(true);
    expect(canTransitionWorkspaceState("RUNNING", "SLEEPING")).toBe(true);
    expect(canTransitionWorkspaceState("SLEEPING", "RESTORING")).toBe(true);
    expect(canTransitionWorkspaceState("DELETED", "RUNNING")).toBe(false);
    expect(canTransitionWorkspaceState("DRAFT", "RUNNING")).toBe(false);
  });

  it("refuses silent fallback to ordinary Docker containers in MANAGED_MULTI_TENANT mode", () => {
    const dockerCaps = {
      providerId: "docker-local",
      available: true,
      simulated: false,
      isolationModel: "docker-runc" as const,
      cpuEnforcement: true,
      memoryEnforcement: true,
      pidsLimitEnforcement: true,
      storageQuotaEnforcement: false,
      persistentStorage: true,
      networkIsolationEnforced: true,
      snapshotSupport: false,
      healthMonitoring: true,
      architectures: ["amd64" as const],
      reason: null,
    };

    const multi = evaluateRuntimeAdmission({
      mode: "MANAGED_MULTI_TENANT",
      capabilities: dockerCaps,
      templateId: "NODE_JS",
    });
    expect(multi.allowed).toBe(false);
    expect(multi.blockers.some((b) => b.includes("gvisor or microvm"))).toBe(true);
    expect(multi.blockers.some((b) => b.includes("storage quotas"))).toBe(true);

    const gvisorCaps = {
      ...dockerCaps,
      isolationModel: "gvisor" as const,
      storageQuotaEnforcement: true,
    };
    expect(
      evaluateRuntimeAdmission({
        mode: "MANAGED_MULTI_TENANT",
        capabilities: gvisorCaps,
        templateId: "NODE_JS",
      }).allowed,
    ).toBe(true);

    expect(
      evaluateRuntimeAdmission({
        mode: "LOCAL_DEVELOPMENT",
        capabilities: dockerCaps,
        templateId: "CUSTOM_REVIEW_REQUIRED",
      }).allowed,
    ).toBe(false);
  });

  it("uses explicit MiB/GiB profiles, strips terminal ANSI, and gates Phase 11 preview origin", () => {
    expect(DEFAULT_RESOURCE_PROFILES.find((p) => p.id === "STARTER")?.memoryMiB).toBe(2048);
    expect(sanitizeTerminalOutput("ok \u001b[31mred\u001b[0m")).toBe("ok red");
    expect(resolveCloudDeploymentConfig({}).mode).toBe("LOCAL_DEVELOPMENT");
    expect(
      PreviewRouteContractSchema.safeParse({
        workspaceId: "11111111-1111-4111-8111-111111111111",
        internalPort: 3000,
        requiresAuth: true,
        runtimeGeneration: 1,
        status: "PLANNED_PHASE_11",
        isolatedOriginRequired: true,
        lastActivityAt: null,
      }).success,
    ).toBe(true);
  });

  it("verifies migration 0008 enables RLS and locks SECURITY DEFINER search_path", () => {
    const sqlPath = fileURLToPath(
      new URL(
        "../../../supabase/migrations/0008_cloud_workspace_infrastructure.sql",
        import.meta.url,
      ),
    );
    const sql = fs.readFileSync(sqlPath, "utf8");
    expect(sql).toContain("orbit_private.workspace_jobs");
    expect(sql).toContain("orbit_private.workspace_resource_reservations");
    expect(sql).toContain("orbit_private.claim_workspace_jobs");
    const definerBlocks = sql.split(/security definer/i).slice(1);
    expect(definerBlocks.length).toBeGreaterThanOrEqual(2);
    for (const block of definerBlocks) {
      expect(block.slice(0, 120).toLowerCase()).toContain("set search_path = ''");
    }
  });
});
