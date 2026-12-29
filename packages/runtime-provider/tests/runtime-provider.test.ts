import { describe, expect, it } from "vitest";
import { DEFAULT_RESOURCE_PROFILES } from "@orbit/cloud-contracts";
import { FixtureRuntimeProvider, buildSecureDockerSpec } from "../src/index.js";

describe("@orbit/runtime-provider secure defaults & simulated lifecycle", () => {
  const starter = DEFAULT_RESOURCE_PROFILES[0]!;

  it("builds non-root, cap-drop ALL, read-only rootfs Docker specs with zero socket mount", () => {
    const spec = buildSecureDockerSpec({
      workspaceId: "ws-1",
      tenantId: "t-1",
      runtimeGeneration: 1,
      templateId: "NODE_JS",
      resourceProfile: starter,
      volumeId: "vol-1",
      networkMode: "none",
    });
    expect(spec.user).toBe("1000:1000");
    expect(spec.privileged).toBe(false);
    expect(spec.capDrop).toEqual(["ALL"]);
    expect(spec.noNewPrivileges).toBe(true);
    expect(spec.readOnlyRootFs).toBe(true);
    expect(spec.mountsHostDockerSocket).toBe(false);
    expect(spec.memoryBytes).toBe(2048 * 1024 * 1024);
  });

  it("runs clearly labeled simulated lifecycle and injected provision faults", async () => {
    const sim = new FixtureRuntimeProvider();
    const caps = await sim.capabilities();
    expect(caps.simulated).toBe(true);

    const handle = await sim.provision({
      workspaceId: "ws-1",
      tenantId: "t-1",
      runtimeGeneration: 1,
      templateId: "NODE_JS",
      resourceProfile: starter,
      volumeId: "vol-1",
      networkMode: "none",
    });
    expect((await sim.start(handle)).state).toBe("RUNNING");
    expect((await sim.stop(handle)).state).toBe("STOPPED");
    expect((await sim.destroy(handle)).destroyed).toBe(true);

    const faulty = new FixtureRuntimeProvider({ failOn: "provision" });
    await expect(
      faulty.provision({
        workspaceId: "ws-2",
        tenantId: "t-1",
        runtimeGeneration: 1,
        templateId: "NODE_JS",
        resourceProfile: starter,
        volumeId: "vol-2",
        networkMode: "none",
      }),
    ).rejects.toThrow("Injected fixture provision failure.");
  });
});
