import { describe, expect, it } from "vitest";
import { analyzeRepositoryStatic, parsePackageManifestStatic } from "../src/index.js";

describe("@orbit/repository-analysis static analyzer", () => {
  it("detects Next.js, React, TypeScript, pnpm monorepo, and runtime requirements", () => {
    const pkg = JSON.stringify({
      name: "orbit-sample",
      packageManager: "pnpm@10.0.0",
      engines: { node: ">=20.18.0" },
      dependencies: {
        next: "16.5.3",
        react: "19.3.1",
        "@orbit/ui": "workspace:*",
      },
      devDependencies: {
        typescript: "5.9.3",
      },
      scripts: {
        dev: "echo never-execute-this",
      },
    });

    const report = analyzeRepositoryStatic({
      projectRoot: ".",
      repoPaths: [
        "package.json",
        "pnpm-lock.yaml",
        "pnpm-workspace.yaml",
        "turbo.json",
        "next.config.ts",
      ],
      packageJsonContent: pkg,
      pnpmWorkspaceYaml: "packages:\n  - apps/*\n  - packages/*\n",
    });

    expect(report.status).toBe("COMPLETE");
    expect(report.monorepo.isMonorepo).toBe(true);
    expect(report.monorepo.tools).toContain("pnpm-workspaces");
    expect(report.monorepo.tools).toContain("turborepo");
    expect(report.technologies.map((t) => t.name)).toContain("Next.js");
    expect(report.runtime.packageManager).toBe("pnpm");
    expect(report.runtime.readiness).toBe("READY_FOR_REVIEW");
    expect(report.manifest?.dependencies.workspaceProtocolCount).toBe(1);
    expect(report.manifest?.scripts).toEqual(["dev"]);
  });

  it("handles invalid JSON, conflicting lockfiles, redacted git creds, and truncated trees", () => {
    expect(parsePackageManifestStatic({ path: "package.json", content: "{bad" }).ok).toBe(false);

    const credPkg = JSON.stringify({
      dependencies: {
        private: "git+https://user:supersecret@example.com/org/repo.git",
      },
    });
    const parsed = parsePackageManifestStatic({ path: "package.json", content: credPkg });
    expect(parsed.dependencies.packages[0]?.spec).toContain("[REDACTED]");
    expect(parsed.dependencies.packages[0]?.spec).not.toContain("supersecret");

    const partial = analyzeRepositoryStatic({
      projectRoot: ".",
      repoPaths: ["package.json", "package-lock.json", "pnpm-lock.yaml"],
      packageJsonContent: JSON.stringify({ dependencies: { express: "^5.0.0" } }),
      treeTruncated: true,
    });
    expect(partial.status).toBe("PARTIAL_ANALYSIS");
    expect(partial.runtime.hasConflictingLockfiles).toBe(true);
    expect(partial.technologies.map((t) => t.name)).toContain("Express");
  });
});
