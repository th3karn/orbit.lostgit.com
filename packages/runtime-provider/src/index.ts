import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  APPROVED_RUNTIME_TEMPLATES,
  type ObservedWorkspaceState,
  type ResourceProfileId,
  type RuntimeCapabilities,
  type RuntimeTemplateId,
  type WorkspaceResourceProfile,
} from "@orbit/cloud-contracts";

const execFileAsync = promisify(execFile);

export interface ProvisionRequest {
  readonly workspaceId: string;
  readonly tenantId: string;
  readonly runtimeGeneration: number;
  readonly templateId: RuntimeTemplateId;
  readonly resourceProfile: WorkspaceResourceProfile;
  readonly volumeId: string;
  readonly networkMode: "none" | "restricted-egress";
}

export interface RuntimeInstanceHandle {
  readonly providerId: string;
  readonly instanceId: string;
  readonly workspaceId: string;
  readonly runtimeGeneration: number;
  readonly simulated: boolean;
}

export interface RuntimeStatus {
  readonly state: ObservedWorkspaceState;
  readonly healthy: boolean;
  readonly detail: string;
}

export interface ResourceMetrics {
  readonly cpuMillis: number | null;
  readonly memoryMiB: number | null;
  readonly storageUsedMiB: number | null;
  readonly quality: "MEASURED" | "ESTIMATED" | "UNAVAILABLE";
}

export interface RuntimeProvider {
  readonly id: string;
  capabilities(): Promise<RuntimeCapabilities>;
  validate(spec: {
    readonly templateId: RuntimeTemplateId;
    readonly profileId: ResourceProfileId;
  }): Promise<{ readonly valid: boolean; readonly issues: readonly string[] }>;
  provision(request: ProvisionRequest): Promise<RuntimeInstanceHandle>;
  start(instance: RuntimeInstanceHandle): Promise<RuntimeStatus>;
  stop(instance: RuntimeInstanceHandle): Promise<RuntimeStatus>;
  restart(instance: RuntimeInstanceHandle): Promise<RuntimeStatus>;
  inspect(instance: RuntimeInstanceHandle): Promise<RuntimeStatus>;
  metrics(instance: RuntimeInstanceHandle): Promise<ResourceMetrics>;
  destroy(
    instance: RuntimeInstanceHandle,
  ): Promise<{ readonly destroyed: boolean; readonly pendingCleanup: boolean }>;
}

export interface DockerContainerSecuritySpec {
  readonly user: "1000:1000";
  readonly privileged: false;
  readonly capDrop: readonly ["ALL"];
  readonly noNewPrivileges: true;
  readonly readOnlyRootFs: true;
  readonly networkMode: "none" | "restricted-egress";
  readonly nanoCpus: number;
  readonly memoryBytes: number;
  readonly pidsLimit: number;
  readonly mountsHostDockerSocket: false;
}

export function buildSecureDockerSpec(req: ProvisionRequest): DockerContainerSecuritySpec {
  return {
    user: "1000:1000",
    privileged: false,
    capDrop: ["ALL"],
    noNewPrivileges: true,
    readOnlyRootFs: true,
    networkMode: req.networkMode,
    nanoCpus: Math.round(req.resourceProfile.vcpu * 1_000_000_000),
    memoryBytes: req.resourceProfile.memoryMiB * 1024 * 1024,
    pidsLimit: req.resourceProfile.pidsLimit,
    mountsHostDockerSocket: false,
  };
}

export class LocalDockerRuntimeProvider implements RuntimeProvider {
  readonly id = "docker-local";

  async capabilities(): Promise<RuntimeCapabilities> {
    try {
      const { stdout } = await execFileAsync(
        "docker",
        ["version", "--format", "{{.Server.Version}}"],
        {
          timeout: 4_000,
          windowsHide: true,
        },
      );
      const version = stdout.trim();
      const isLinux = process.platform === "linux";
      return {
        providerId: this.id,
        available: Boolean(version),
        simulated: false,
        isolationModel: "docker-runc",
        cpuEnforcement: true,
        memoryEnforcement: true,
        pidsLimitEnforcement: true,
        storageQuotaEnforcement: isLinux,
        persistentStorage: true,
        networkIsolationEnforced: isLinux,
        snapshotSupport: false,
        healthMonitoring: true,
        architectures: [process.arch === "arm64" ? "arm64" : "amd64"],
        reason: version
          ? `Docker Engine ${version} detected.`
          : "Docker server version unavailable.",
      };
    } catch {
      return {
        providerId: this.id,
        available: false,
        simulated: false,
        isolationModel: "docker-runc",
        cpuEnforcement: false,
        memoryEnforcement: false,
        pidsLimitEnforcement: false,
        storageQuotaEnforcement: false,
        persistentStorage: false,
        networkIsolationEnforced: false,
        snapshotSupport: false,
        healthMonitoring: false,
        architectures: [],
        reason: "Docker CLI/daemon is not installed or unreachable on this host.",
      };
    }
  }

  async validate(spec: {
    readonly templateId: RuntimeTemplateId;
    readonly profileId: ResourceProfileId;
  }) {
    const issues: string[] = [];
    const caps = await this.capabilities();
    if (!caps.available) issues.push(caps.reason ?? "Docker is unavailable.");
    const tpl = APPROVED_RUNTIME_TEMPLATES.find((t) => t.id === spec.templateId);
    if (!tpl || !tpl.supported) issues.push(`Template ${spec.templateId} is unsupported.`);
    return { valid: issues.length === 0, issues };
  }

  async provision(_request: ProvisionRequest): Promise<RuntimeInstanceHandle> {
    const caps = await this.capabilities();
    if (!caps.available) {
      throw new Error(caps.reason ?? "Local Docker runtime is unavailable.");
    }
    throw new Error(
      "Direct container creation requires the trusted Linux runtime worker and pinned runtime image digests.",
    );
  }

  async start(): Promise<RuntimeStatus> {
    throw new Error("LocalDockerRuntimeProvider start requires an active Linux Docker worker.");
  }
  async stop(): Promise<RuntimeStatus> {
    throw new Error("LocalDockerRuntimeProvider stop requires an active Linux Docker worker.");
  }
  async restart(): Promise<RuntimeStatus> {
    throw new Error("LocalDockerRuntimeProvider restart requires an active Linux Docker worker.");
  }
  async inspect(): Promise<RuntimeStatus> {
    return { state: "UNKNOWN", healthy: false, detail: "Docker daemon unavailable." };
  }
  async metrics(): Promise<ResourceMetrics> {
    return { cpuMillis: null, memoryMiB: null, storageUsedMiB: null, quality: "UNAVAILABLE" };
  }
  async destroy() {
    return { destroyed: false, pendingCleanup: true };
  }
}

export interface FixtureFaultConfig {
  readonly failOn?: "provision" | "start" | "stop" | "metrics";
}

/**
 * TEST-ONLY SIMULATED PROVIDER.
 * NEVER register this provider for real user workspaces or production execution.
 */
export class FixtureRuntimeProvider implements RuntimeProvider {
  readonly id = "fixture-simulated";
  private readonly instances = new Map<
    string,
    { state: ObservedWorkspaceState; files: Set<string> }
  >();
  private readonly faults: FixtureFaultConfig;

  constructor(faults: FixtureFaultConfig = {}) {
    this.faults = faults;
  }

  async capabilities(): Promise<RuntimeCapabilities> {
    return {
      providerId: this.id,
      available: true,
      simulated: true,
      isolationModel: "none-simulated",
      cpuEnforcement: true,
      memoryEnforcement: true,
      pidsLimitEnforcement: true,
      storageQuotaEnforcement: true,
      persistentStorage: true,
      networkIsolationEnforced: true,
      snapshotSupport: true,
      healthMonitoring: true,
      architectures: ["amd64", "arm64"],
      reason: "Simulated test fixture provider only (NOT real container execution).",
    };
  }

  async validate(spec: {
    readonly templateId: RuntimeTemplateId;
    readonly profileId: ResourceProfileId;
  }) {
    const tpl = APPROVED_RUNTIME_TEMPLATES.find((t) => t.id === spec.templateId);
    if (!tpl || !tpl.supported) {
      return { valid: false, issues: [`Template ${spec.templateId} is unsupported.`] };
    }
    return { valid: true, issues: [] };
  }

  async provision(request: ProvisionRequest): Promise<RuntimeInstanceHandle> {
    if (this.faults.failOn === "provision") {
      throw new Error("Injected fixture provision failure.");
    }
    const instanceId = `sim-${request.workspaceId}-g${request.runtimeGeneration}`;
    this.instances.set(instanceId, { state: "READY", files: new Set() });
    return {
      providerId: this.id,
      instanceId,
      workspaceId: request.workspaceId,
      runtimeGeneration: request.runtimeGeneration,
      simulated: true,
    };
  }

  async start(instance: RuntimeInstanceHandle): Promise<RuntimeStatus> {
    if (this.faults.failOn === "start") {
      throw new Error("Injected fixture start failure.");
    }
    const rec = this.instances.get(instance.instanceId);
    if (!rec) return { state: "FAILED", healthy: false, detail: "Instance missing." };
    rec.state = "RUNNING";
    return { state: "RUNNING", healthy: true, detail: "Simulated instance running." };
  }

  async stop(instance: RuntimeInstanceHandle): Promise<RuntimeStatus> {
    if (this.faults.failOn === "stop") {
      throw new Error("Injected fixture stop failure.");
    }
    const rec = this.instances.get(instance.instanceId);
    if (!rec) return { state: "STOPPED", healthy: false, detail: "Already stopped." };
    rec.state = "STOPPED";
    return {
      state: "STOPPED",
      healthy: true,
      detail: "Simulated instance stopped; volume preserved.",
    };
  }

  async restart(instance: RuntimeInstanceHandle): Promise<RuntimeStatus> {
    await this.stop(instance);
    return this.start(instance);
  }

  async inspect(instance: RuntimeInstanceHandle): Promise<RuntimeStatus> {
    const rec = this.instances.get(instance.instanceId);
    if (!rec) return { state: "DELETED", healthy: false, detail: "Instance not found." };
    return {
      state: rec.state,
      healthy: rec.state === "RUNNING" || rec.state === "READY",
      detail: "Simulated.",
    };
  }

  async metrics(instance: RuntimeInstanceHandle): Promise<ResourceMetrics> {
    if (this.faults.failOn === "metrics" || !this.instances.has(instance.instanceId)) {
      return { cpuMillis: null, memoryMiB: null, storageUsedMiB: null, quality: "UNAVAILABLE" };
    }
    return { cpuMillis: 120, memoryMiB: 256, storageUsedMiB: 64, quality: "ESTIMATED" };
  }

  async destroy(instance: RuntimeInstanceHandle) {
    this.instances.delete(instance.instanceId);
    return { destroyed: true, pendingCleanup: false };
  }
}
