import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import {
  ORBIT_PHASE4_SCHEMA_VERSION,
  type DependencyBackend,
  type DependencyGraphDifference,
  type DependencyGraphEdge,
  type DependencyGraphNode,
  type NormalizedDependencyGraph,
  type PackageIntegrity,
} from "@orbit/types";
import type { ParsedPackageManifest } from "../index.js";

function parseIntegrity(raw: string | null | undefined): PackageIntegrity {
  if (!raw || typeof raw !== "string") {
    return { algorithm: null, digest: null };
  }
  const idx = raw.indexOf("-");
  if (idx <= 0) {
    return { algorithm: null, digest: raw };
  }
  return {
    algorithm: raw.slice(0, idx),
    digest: raw.slice(idx + 1),
  };
}

function makeNodeId(name: string, version: string, peerContext: string | null): string {
  const key = peerContext ? `${name}@${version}(${peerContext})` : `${name}@${version}`;
  return `node_${crypto.createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
}

function extractNameFromLockPath(pkgKey: string): string {
  const marker = "node_modules/";
  const idx = pkgKey.lastIndexOf(marker);
  if (idx === -1) return pkgKey;
  return pkgKey.slice(idx + marker.length);
}

function splitPnpmPkgKey(rawKey: string): {
  name: string;
  version: string;
  peerContext: string | null;
} | null {
  const cleaned = rawKey.replace(/^\//, "").trim();
  if (!cleaned) return null;
  const peerIdx = cleaned.indexOf("(");
  const peerContext = peerIdx !== -1 ? cleaned.slice(peerIdx + 1).replace(/\)+$/, "") : null;
  const main = peerIdx !== -1 ? cleaned.slice(0, peerIdx) : cleaned;

  // Handle scoped (@scope/pkg@ver or @scope/pkg/ver) & unscoped (pkg@ver or pkg/ver)
  const atIdx = main.startsWith("@") ? main.indexOf("@", 1) : main.indexOf("@");
  if (atIdx > 0) {
    return {
      name: main.slice(0, atIdx),
      version: main.slice(atIdx + 1),
      peerContext,
    };
  }
  const slashParts = main.split("/");
  if (main.startsWith("@") && slashParts.length >= 3) {
    return {
      name: `${slashParts[0]}/${slashParts[1]}`,
      version: slashParts.slice(2).join("/"),
      peerContext,
    };
  }
  if (!main.startsWith("@") && slashParts.length >= 2) {
    return {
      name: slashParts[0] ?? main,
      version: slashParts.slice(1).join("/"),
      peerContext,
    };
  }
  return null;
}

function detectCycleCount(edges: readonly DependencyGraphEdge[]): number {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.fromNodeId);
    if (list) list.push(e.toNodeId);
    else adj.set(e.fromNodeId, [e.toNodeId]);
  }
  const visited = new Set<string>();
  const stack = new Set<string>();
  let cycles = 0;

  const dfs = (u: string): void => {
    visited.add(u);
    stack.add(u);
    for (const v of adj.get(u) ?? []) {
      if (!visited.has(v)) {
        dfs(v);
      } else if (stack.has(v)) {
        cycles += 1;
      }
    }
    stack.delete(u);
  };

  for (const node of adj.keys()) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }
  return cycles;
}

export async function buildDependencyGraphFromLockfile(params: {
  projectId: string;
  projectName: string;
  projectPath: string;
  backend: DependencyBackend;
  manifest: ParsedPackageManifest | null;
  lockfilePath: string | null;
}): Promise<NormalizedDependencyGraph> {
  const warnings: string[] = [];
  const nodeMap = new Map<string, DependencyGraphNode>();
  const edges: DependencyGraphEdge[] = [];
  const rootNodeId = `root_${params.projectId}`;

  const directProd = new Set(Object.keys(params.manifest?.dependencies ?? {}));
  const directDev = new Set(Object.keys(params.manifest?.devDependencies ?? {}));
  const directOpt = new Set(Object.keys(params.manifest?.optionalDependencies ?? {}));
  const directPeer = new Set(Object.keys(params.manifest?.peerDependencies ?? {}));

  const addNode = (node: DependencyGraphNode): DependencyGraphNode => {
    const existing = nodeMap.get(node.nodeId);
    if (existing) {
      existing.isDirect = existing.isDirect || node.isDirect;
      existing.isDev = existing.isDev || node.isDev;
      existing.isOptional = existing.isOptional || node.isOptional;
      return existing;
    }
    nodeMap.set(node.nodeId, node);
    return node;
  };

  const baseResult = (
    lockfileFormat: string | null,
    completeness: NormalizedDependencyGraph["completeness"],
  ): NormalizedDependencyGraph => ({
    schemaVersion: ORBIT_PHASE4_SCHEMA_VERSION,
    graphId: `graph_${crypto.randomBytes(6).toString("hex")}`,
    projectId: params.projectId,
    projectName: params.projectName,
    projectPath: params.projectPath,
    backend: params.backend,
    lockfilePath: params.lockfilePath,
    lockfileFormat,
    completeness,
    nodes: [...nodeMap.values()].sort((a, b) =>
      a.name === b.name ? a.version.localeCompare(b.version) : a.name.localeCompare(b.name),
    ),
    edges,
    cyclesDetected: detectCycleCount(edges),
    warnings,
    generatedAt: new Date().toISOString(),
  });

  if (!params.lockfilePath) {
    warnings.push("No lockfile provided; graph contains manifest declarations only.");
    for (const [name, spec] of Object.entries({
      ...(params.manifest?.dependencies ?? {}),
      ...(params.manifest?.devDependencies ?? {}),
      ...(params.manifest?.optionalDependencies ?? {}),
    })) {
      const n = addNode({
        nodeId: makeNodeId(name, spec, null),
        name,
        version: spec,
        resolutionSource: "manifest-declared",
        integrity: { algorithm: null, digest: null },
        peerContext: null,
        isDirect: true,
        isWorkspace: spec.startsWith("workspace:"),
        isOptional: directOpt.has(name),
        isDev: directDev.has(name),
        platformConstraints: [],
        aliasTarget: spec.startsWith("npm:") ? spec : null,
        referencingProjectIds: [params.projectId],
        installPath: null,
        sharingState: "SHARING_UNKNOWN",
      });
      edges.push({
        fromNodeId: rootNodeId,
        toNodeId: n.nodeId,
        specifier: spec,
        depType: directDev.has(name)
          ? "dev"
          : directOpt.has(name)
            ? "optional"
            : directPeer.has(name)
              ? "peer"
              : "prod",
      });
    }
    return baseResult(null, "partial");
  }

  let rawContent: string;
  try {
    rawContent = await fs.readFile(params.lockfilePath, "utf8");
  } catch (err) {
    warnings.push(`Failed reading lockfile: ${(err as Error).message}`);
    return baseResult(null, "unavailable");
  }

  const fileName = path.basename(params.lockfilePath).toLowerCase();

  // ---- npm package-lock.json / npm-shrinkwrap.json ----
  if (fileName === "package-lock.json" || fileName === "npm-shrinkwrap.json") {
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(rawContent) as Record<string, unknown>;
    } catch (err) {
      warnings.push(`Malformed JSON lockfile: ${(err as Error).message}`);
      return baseResult("npm-lock-invalid", "unavailable");
    }

    const lockVer = typeof json.lockfileVersion === "number" ? json.lockfileVersion : 1;
    const format = `package-lock-v${lockVer}`;

    if (json.packages && typeof json.packages === "object" && !Array.isArray(json.packages)) {
      const pkgs = json.packages as Record<string, Record<string, unknown>>;
      const pathToNodeId = new Map<string, string>();

      for (const [pkgPath, entry] of Object.entries(pkgs)) {
        if (pkgPath === "") continue;
        const name =
          typeof entry.name === "string" && entry.name.trim()
            ? entry.name.trim()
            : extractNameFromLockPath(pkgPath);
        const version = typeof entry.version === "string" ? entry.version : "0.0.0";
        const isWorkspace = entry.link === true;
        const resolvedStr =
          typeof entry.resolved === "string"
            ? entry.resolved
            : isWorkspace
              ? `workspace:${String(entry.resolved ?? pkgPath)}`
              : "registry";
        const isDirect =
          !pkgPath.includes("node_modules/", pkgPath.indexOf("node_modules/") + 1) &&
          (directProd.has(name) || directDev.has(name) || directOpt.has(name));

        const node = addNode({
          nodeId: makeNodeId(name, version, null),
          name,
          version,
          resolutionSource: resolvedStr,
          integrity: parseIntegrity(typeof entry.integrity === "string" ? entry.integrity : null),
          peerContext: null,
          isDirect,
          isWorkspace,
          isOptional: entry.optional === true || directOpt.has(name),
          isDev: entry.dev === true || directDev.has(name),
          platformConstraints: [
            ...(Array.isArray(entry.os) ? (entry.os as string[]).map((s) => `os:${s}`) : []),
            ...(Array.isArray(entry.cpu) ? (entry.cpu as string[]).map((s) => `cpu:${s}`) : []),
          ],
          aliasTarget: null,
          referencingProjectIds: [params.projectId],
          installPath: path.join(params.projectPath, pkgPath),
          sharingState: "SHARING_UNKNOWN",
        });
        pathToNodeId.set(pkgPath, node.nodeId);
        if (isDirect) {
          edges.push({
            fromNodeId: rootNodeId,
            toNodeId: node.nodeId,
            specifier: version,
            depType: isWorkspace
              ? "workspace"
              : directDev.has(name)
                ? "dev"
                : directOpt.has(name)
                  ? "optional"
                  : "prod",
          });
        }
      }

      // Wire transitive edges best-effort from declared dependencies maps
      const nameToFirstNode = new Map<string, string>();
      for (const n of nodeMap.values()) {
        if (!nameToFirstNode.has(n.name)) {
          nameToFirstNode.set(n.name, n.nodeId);
        }
      }
      for (const [pkgPath, entry] of Object.entries(pkgs)) {
        if (pkgPath === "") continue;
        const fromId = pathToNodeId.get(pkgPath);
        if (!fromId) continue;
        const depsObj =
          entry.dependencies && typeof entry.dependencies === "object"
            ? (entry.dependencies as Record<string, string>)
            : {};
        for (const [depName, spec] of Object.entries(depsObj)) {
          const nestedPath = `${pkgPath}/node_modules/${depName}`;
          const targetId = pathToNodeId.get(nestedPath) ?? nameToFirstNode.get(depName);
          if (targetId) {
            edges.push({
              fromNodeId: fromId,
              toNodeId: targetId,
              specifier: String(spec),
              depType: "prod",
            });
          }
        }
      }
      return baseResult(format, "complete");
    }

    // Fallback for legacy v1 `dependencies` tree
    const v1Deps = json.dependencies as Record<string, Record<string, unknown>> | undefined;
    if (v1Deps && typeof v1Deps === "object") {
      const visit = (
        fromId: string,
        tree: Record<string, Record<string, unknown>>,
        depth: number,
      ) => {
        if (depth > 32) return;
        for (const [name, info] of Object.entries(tree)) {
          const version = typeof info.version === "string" ? info.version : "0.0.0";
          const node = addNode({
            nodeId: makeNodeId(name, version, null),
            name,
            version,
            resolutionSource: typeof info.resolved === "string" ? info.resolved : "registry",
            integrity: parseIntegrity(typeof info.integrity === "string" ? info.integrity : null),
            peerContext: null,
            isDirect: depth === 0,
            isWorkspace: false,
            isOptional: info.optional === true,
            isDev: info.dev === true,
            platformConstraints: [],
            aliasTarget: null,
            referencingProjectIds: [params.projectId],
            installPath: null,
            sharingState: "SHARING_UNKNOWN",
          });
          edges.push({
            fromNodeId: fromId,
            toNodeId: node.nodeId,
            specifier: version,
            depType: info.dev === true ? "dev" : info.optional === true ? "optional" : "prod",
          });
          if (info.dependencies && typeof info.dependencies === "object") {
            visit(
              node.nodeId,
              info.dependencies as Record<string, Record<string, unknown>>,
              depth + 1,
            );
          }
        }
      };
      visit(rootNodeId, v1Deps, 0);
      return baseResult(format, "complete");
    }

    warnings.push("No packages or dependencies map found inside npm lockfile.");
    return baseResult(format, "partial");
  }

  // ---- pnpm pnpm-lock.yaml (parsed with real `yaml` package) ----
  if (fileName === "pnpm-lock.yaml") {
    let doc: Record<string, unknown>;
    try {
      const parsed = parseYaml(rawContent) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        warnings.push("Invalid pnpm-lock.yaml structure.");
        return baseResult("pnpm-lock-invalid", "unavailable");
      }
      doc = parsed as Record<string, unknown>;
    } catch (err) {
      warnings.push(`Failed parsing pnpm-lock.yaml: ${(err as Error).message}`);
      return baseResult("pnpm-lock-invalid", "unavailable");
    }

    const lockfileVer = String(doc.lockfileVersion ?? "unknown");
    const packagesSec =
      doc.packages && typeof doc.packages === "object" && !Array.isArray(doc.packages)
        ? (doc.packages as Record<string, Record<string, unknown>>)
        : {};
    const snapshotsSec =
      doc.snapshots && typeof doc.snapshots === "object" && !Array.isArray(doc.snapshots)
        ? (doc.snapshots as Record<string, Record<string, unknown>>)
        : {};
    const importersSec =
      doc.importers && typeof doc.importers === "object" && !Array.isArray(doc.importers)
        ? (doc.importers as Record<string, Record<string, unknown>>)
        : {};

    const keyToNodeId = new Map<string, string>();
    const nameToNodeId = new Map<string, string>();

    const registerKey = (
      rawKey: string,
      pkgEntry: Record<string, unknown>,
      snapEntry?: Record<string, unknown>,
    ) => {
      const split = splitPnpmPkgKey(rawKey);
      if (!split) return;
      const resolutionObj =
        pkgEntry.resolution && typeof pkgEntry.resolution === "object"
          ? (pkgEntry.resolution as Record<string, unknown>)
          : {};
      const integrityRaw =
        typeof resolutionObj.integrity === "string"
          ? resolutionObj.integrity
          : typeof pkgEntry.integrity === "string"
            ? pkgEntry.integrity
            : null;
      const tarball =
        typeof resolutionObj.tarball === "string"
          ? resolutionObj.tarball
          : typeof resolutionObj.directory === "string"
            ? `file:${resolutionObj.directory}`
            : "registry";

      const isDirect =
        directProd.has(split.name) || directDev.has(split.name) || directOpt.has(split.name);

      const node = addNode({
        nodeId: makeNodeId(split.name, split.version, split.peerContext),
        name: split.name,
        version: split.version,
        resolutionSource: tarball,
        integrity: parseIntegrity(integrityRaw),
        peerContext: split.peerContext,
        isDirect,
        isWorkspace: tarball.startsWith("workspace:") || tarball.startsWith("file:"),
        isOptional:
          pkgEntry.optional === true || snapEntry?.optional === true || directOpt.has(split.name),
        isDev: pkgEntry.dev === true || directDev.has(split.name),
        platformConstraints: [
          ...(Array.isArray(pkgEntry.os) ? (pkgEntry.os as string[]).map((s) => `os:${s}`) : []),
          ...(Array.isArray(pkgEntry.cpu) ? (pkgEntry.cpu as string[]).map((s) => `cpu:${s}`) : []),
        ],
        aliasTarget: null,
        referencingProjectIds: [params.projectId],
        installPath: null,
        sharingState: "SHARING_UNKNOWN",
      });
      keyToNodeId.set(rawKey, node.nodeId);
      if (!nameToNodeId.has(split.name)) nameToNodeId.set(split.name, node.nodeId);
    };

    for (const [k, pkgEntry] of Object.entries(packagesSec)) {
      registerKey(k, pkgEntry, snapshotsSec[k]);
    }
    for (const [k, snapEntry] of Object.entries(snapshotsSec)) {
      if (!keyToNodeId.has(k)) {
        registerKey(k, packagesSec[k] ?? {}, snapEntry);
      }
    }

    // Wire root direct edges from importers["."] (pnpm v9+) or top-level dependencies
    const rootImporter =
      importersSec["."] ??
      ({
        dependencies: doc.dependencies,
        devDependencies: doc.devDependencies,
        optionalDependencies: doc.optionalDependencies,
      } as Record<string, unknown>);

    const wireSection = (
      fromId: string,
      section: unknown,
      depType: DependencyGraphEdge["depType"],
    ) => {
      if (!section || typeof section !== "object" || Array.isArray(section)) return;
      for (const [depName, val] of Object.entries(section as Record<string, unknown>)) {
        const versionStr =
          typeof val === "string"
            ? val
            : val && typeof val === "object" && "version" in val
              ? String((val as { version?: unknown }).version ?? "")
              : "";
        const cleanVer = versionStr.replace(/\(.+$/, "");
        const candidateKey = `${depName}@${versionStr}`;
        const targetId =
          keyToNodeId.get(candidateKey) ??
          keyToNodeId.get(`/${depName}@${versionStr}`) ??
          keyToNodeId.get(`${depName}@${cleanVer}`) ??
          nameToNodeId.get(depName);
        if (targetId) {
          edges.push({ fromNodeId: fromId, toNodeId: targetId, specifier: versionStr, depType });
        }
      }
    };

    wireSection(rootNodeId, rootImporter["dependencies"], "prod");
    wireSection(rootNodeId, rootImporter["devDependencies"], "dev");
    wireSection(rootNodeId, rootImporter["optionalDependencies"], "optional");

    for (const [k, snapEntry] of Object.entries(snapshotsSec)) {
      const fromId = keyToNodeId.get(k);
      if (!fromId) continue;
      wireSection(fromId, snapEntry["dependencies"], "prod");
      wireSection(fromId, snapEntry["optionalDependencies"], "optional");
    }

    return baseResult(`pnpm-lock-v${lockfileVer}`, "complete");
  }

  warnings.push(`Lockfile format "${fileName}" has manifest-only graph support in Phase 04.`);
  return baseResult(fileName, "partial");
}

export function queryDirectDependencies(graph: NormalizedDependencyGraph): DependencyGraphNode[] {
  return graph.nodes.filter((n) => n.isDirect);
}

export function queryTransitiveDependencies(
  graph: NormalizedDependencyGraph,
  packageName: string,
): DependencyGraphNode[] {
  const byId = new Map(graph.nodes.map((n) => [n.nodeId, n]));
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const arr = adj.get(e.fromNodeId);
    if (arr) arr.push(e.toNodeId);
    else adj.set(e.fromNodeId, [e.toNodeId]);
  }
  const starts = graph.nodes.filter((n) => n.name === packageName).map((n) => n.nodeId);
  const seen = new Set<string>();
  const queue = [...starts];
  const out: DependencyGraphNode[] = [];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || seen.has(cur)) continue;
    seen.add(cur);
    for (const nxt of adj.get(cur) ?? []) {
      if (!seen.has(nxt)) {
        const node = byId.get(nxt);
        if (node) out.push(node);
        queue.push(nxt);
      }
    }
  }
  return out;
}

export function queryReverseDependencies(
  graph: NormalizedDependencyGraph,
  packageName: string,
): DependencyGraphNode[] {
  const byId = new Map(graph.nodes.map((n) => [n.nodeId, n]));
  const rev = new Map<string, string[]>();
  for (const e of graph.edges) {
    const arr = rev.get(e.toNodeId);
    if (arr) arr.push(e.fromNodeId);
    else rev.set(e.toNodeId, [e.fromNodeId]);
  }
  const targets = graph.nodes.filter((n) => n.name === packageName).map((n) => n.nodeId);
  const seen = new Set<string>();
  const queue = [...targets];
  const out: DependencyGraphNode[] = [];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur || seen.has(cur)) continue;
    seen.add(cur);
    for (const prev of rev.get(cur) ?? []) {
      if (!seen.has(prev)) {
        const node = byId.get(prev);
        if (node) out.push(node);
        queue.push(prev);
      }
    }
  }
  return out;
}

export function compareDependencyGraphs(
  fromGraph: NormalizedDependencyGraph,
  toGraph: NormalizedDependencyGraph,
): DependencyGraphDifference[] {
  const diffs: DependencyGraphDifference[] = [];

  if (fromGraph.completeness === "unavailable" || toGraph.completeness === "unavailable") {
    return [
      {
        category: "UNSUPPORTED_COMPARISON",
        packageName: "*",
        fromVersion: null,
        toVersion: null,
        fromSource: fromGraph.lockfileFormat,
        toSource: toGraph.lockfileFormat,
        fromIntegrity: null,
        toIntegrity: null,
        severity: "critical",
        explanation:
          "One or both dependency graphs could not be parsed reliably; manual review is required.",
      },
    ];
  }

  const groupByName = (g: NormalizedDependencyGraph) => {
    const map = new Map<string, DependencyGraphNode[]>();
    for (const n of g.nodes) {
      const list = map.get(n.name);
      if (list) list.push(n);
      else map.set(n.name, [n]);
    }
    return map;
  };

  const fromMap = groupByName(fromGraph);
  const toMap = groupByName(toGraph);
  const allNames = new Set([...fromMap.keys(), ...toMap.keys()]);

  for (const name of [...allNames].sort()) {
    const fromNodes = fromMap.get(name) ?? [];
    const toNodes = toMap.get(name) ?? [];
    if (fromNodes.length > 0 && toNodes.length === 0) {
      const f = fromNodes[0];
      diffs.push({
        category: "MISSING_DEPENDENCY",
        packageName: name,
        fromVersion: f?.version ?? null,
        toVersion: null,
        fromSource: f?.resolutionSource ?? null,
        toSource: null,
        fromIntegrity: f?.integrity.digest ?? null,
        toIntegrity: null,
        severity: f?.isDirect ? "critical" : "warning",
        explanation: `Package "${name}" present in source graph (${f?.version ?? "unknown"}) is missing from target graph.`,
      });
      continue;
    }

    if (fromNodes.length === 0 && toNodes.length > 0) {
      const t = toNodes[0];
      diffs.push({
        category: "STRUCTURAL_DIFFERENCE",
        packageName: name,
        fromVersion: null,
        toVersion: t?.version ?? null,
        fromSource: null,
        toSource: t?.resolutionSource ?? null,
        fromIntegrity: null,
        toIntegrity: t?.integrity.digest ?? null,
        severity: t?.isDirect ? "warning" : "info",
        explanation: `Package "${name}@${t?.version ?? "unknown"}" appears in target graph only.`,
      });
      continue;
    }

    const fromVers = [...new Set(fromNodes.map((n) => n.version))].sort();
    const toVers = [...new Set(toNodes.map((n) => n.version))].sort();
    if (fromVers.join(",") !== toVers.join(",")) {
      diffs.push({
        category: "RESOLUTION_CHANGED",
        packageName: name,
        fromVersion: fromVers.join(","),
        toVersion: toVers.join(","),
        fromSource: fromNodes[0]?.resolutionSource ?? null,
        toSource: toNodes[0]?.resolutionSource ?? null,
        fromIntegrity: fromNodes[0]?.integrity.digest ?? null,
        toIntegrity: toNodes[0]?.integrity.digest ?? null,
        severity: fromNodes.some((n) => n.isDirect) ? "critical" : "warning",
        explanation: `Resolved version(s) for "${name}" changed from [${fromVers.join(", ")}] to [${toVers.join(", ")}].`,
      });
      continue;
    }

    const fIntegrity = fromNodes[0]?.integrity.digest ?? null;
    const tIntegrity = toNodes[0]?.integrity.digest ?? null;
    if (fIntegrity && tIntegrity && fIntegrity !== tIntegrity) {
      diffs.push({
        category: "INTEGRITY_CONFLICT",
        packageName: name,
        fromVersion: fromVers.join(","),
        toVersion: toVers.join(","),
        fromSource: fromNodes[0]?.resolutionSource ?? null,
        toSource: toNodes[0]?.resolutionSource ?? null,
        fromIntegrity: fIntegrity,
        toIntegrity: tIntegrity,
        severity: "critical",
        explanation: `Integrity digest mismatch for identical package version "${name}@${fromVers[0]}".`,
      });
      continue;
    }

    const fPeers = new Set(fromNodes.map((n) => n.peerContext ?? ""));
    const tPeers = new Set(toNodes.map((n) => n.peerContext ?? ""));
    if (fPeers.size !== tPeers.size) {
      diffs.push({
        category: "PEER_CONTEXT_CHANGED",
        packageName: name,
        fromVersion: fromVers.join(","),
        toVersion: toVers.join(","),
        fromSource: null,
        toSource: null,
        fromIntegrity: fIntegrity,
        toIntegrity: tIntegrity,
        severity: "info",
        explanation: `Peer dependency context count changed for "${name}" (${fPeers.size} -> ${tPeers.size}).`,
      });
    }
  }

  return diffs;
}
