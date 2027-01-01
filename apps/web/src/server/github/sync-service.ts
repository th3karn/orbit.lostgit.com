import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@orbit/database";
import { normalizeRepoRelativePath } from "@orbit/github";
import { analyzeRepositoryStatic } from "@orbit/repository-analysis";

const DEFAULT_API_VERSION = "2022-11-28";
const MAX_MANIFEST_BYTES = 512 * 1024; // 512 KiB per manifest fetch
const USER_REPO_ACCESS_TTL_MS = 24 * 60 * 60 * 1000;

export const SUPPORTED_MANIFEST_FILES = [
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "yarn.lock",
  "bun.lock",
  "Cargo.toml",
  "Cargo.lock",
  "requirements.txt",
  "pyproject.toml",
] as const;

export interface GitHubRepoSummary {
  readonly id: number;
  readonly name: string;
  readonly full_name: string;
  readonly private: boolean;
  readonly description: string | null;
  readonly default_branch: string;
  readonly language: string | null;
  readonly html_url: string;
  readonly size: number | null;
  readonly archived: boolean;
  readonly disabled: boolean;
  readonly fork: boolean;
  readonly pushed_at: string | null;
  readonly updated_at: string | null;
  readonly owner: { readonly login: string; readonly type: "User" | "Organization" };
}

/**
 * Fetches paginated repositories accessible to the authenticated user within an installation.
 * Bounded to 5 pages (500 repos) to stay safely inside Cloudflare Worker subrequest budgets.
 */
export async function syncInstallationRepositoriesForUser(params: {
  readonly admin: SupabaseClient<Database>;
  readonly userId: string;
  readonly installationRowId: string;
  readonly githubInstallationId: number;
  readonly userAccessToken: string;
  readonly apiVersion?: string;
  readonly maxPages?: number;
  readonly fetchImpl?: typeof fetch;
}): Promise<{
  readonly ok: boolean;
  readonly discoveredCount: number;
  readonly error: string | null;
}> {
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const maxPages = Math.max(1, Math.min(params.maxPages ?? 5, 5));
  const apiVersion = params.apiVersion ?? DEFAULT_API_VERSION;
  const discovered: GitHubRepoSummary[] = [];

  for (let page = 1; page <= maxPages; page++) {
    const resp = await fetchFn(
      `https://api.github.com/user/installations/${params.githubInstallationId}/repositories?per_page=100&page=${page}`,
      {
        method: "GET",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${params.userAccessToken}`,
          "X-GitHub-Api-Version": apiVersion,
          "User-Agent": "orbit-lostgit",
        },
      },
    );
    if (!resp.ok) {
      return {
        ok: false,
        discoveredCount: discovered.length,
        error: `GitHub repository discovery returned HTTP ${resp.status}.`,
      };
    }
    const json = (await resp.json()) as {
      total_count?: number;
      repositories?: GitHubRepoSummary[];
    };
    const items = json.repositories ?? [];
    for (const r of items) {
      if (typeof r.id === "number" && r.full_name && r.name) {
        discovered.push(r);
      }
    }
    if (items.length < 100) break;
    if (typeof json.total_count === "number" && page * 100 >= json.total_count) break;
  }

  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + USER_REPO_ACCESS_TTL_MS).toISOString();
  const activeRepoIds: string[] = [];

  for (const repo of discovered) {
    const { data: upserted, error: repoErr } = await params.admin
      .from("github_repositories" as never)
      .upsert(
        {
          github_repository_id: repo.id,
          installation_id: params.installationRowId,
          owner_login: repo.owner.login,
          owner_type: repo.owner.type === "Organization" ? "Organization" : "User",
          name: repo.name,
          full_name: repo.full_name,
          visibility: repo.private ? "private" : "public",
          description: repo.description,
          default_branch: repo.default_branch || "main",
          primary_language: repo.language,
          html_url: repo.html_url,
          provider_size_kb: repo.size,
          is_archived: Boolean(repo.archived),
          is_disabled: Boolean(repo.disabled),
          is_fork: Boolean(repo.fork),
          pushed_at: repo.pushed_at,
          provider_updated_at: repo.updated_at,
          connection_status: "ACTIVE",
          updated_at: nowIso,
        } as never,
        { onConflict: "github_repository_id" },
      )
      .select("id")
      .single();

    if (repoErr || !upserted) continue;
    const repoRowId = String((upserted as Record<string, unknown>)["id"]);
    activeRepoIds.push(repoRowId);

    await params.admin.from("github_installation_repositories" as never).upsert(
      {
        installation_id: params.installationRowId,
        repository_id: repoRowId,
        access_status: "SELECTED",
        updated_at: nowIso,
      } as never,
      { onConflict: "installation_id,repository_id" },
    );

    await params.admin.from("github_user_repository_access" as never).upsert(
      {
        user_id: params.userId,
        repository_id: repoRowId,
        installation_id: params.installationRowId,
        status: "ACTIVE",
        permission_level: "read",
        verified_at: nowIso,
        expires_at: expiresAtIso,
        updated_at: nowIso,
      } as never,
      { onConflict: "user_id,repository_id" },
    );
  }

  return { ok: true, discoveredCount: activeRepoIds.length, error: null };
}

/**
 * Fetches supported manifest files at a pinned commit SHA (read-only, zero code execution)
 * and runs static analysis via @orbit/repository-analysis.
 */
export async function fetchAndAnalyzeRepoManifests(params: {
  readonly fullName: string;
  readonly ref: string;
  readonly projectRoot: string;
  readonly accessToken: string;
  readonly apiVersion?: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<{
  readonly ok: boolean;
  readonly manifestsFound: string[];
  readonly report: ReturnType<typeof analyzeRepositoryStatic> | null;
  readonly error: string | null;
}> {
  const safeRoot = normalizeRepoRelativePath(params.projectRoot);
  if (safeRoot === null) {
    return {
      ok: false,
      manifestsFound: [],
      report: null,
      error: "Invalid projectRoot path.",
    };
  }

  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const apiVersion = params.apiVersion ?? DEFAULT_API_VERSION;
  const manifests: Array<{ path: string; content: string }> = [];
  const manifestPaths: string[] = [];

  for (const fileName of SUPPORTED_MANIFEST_FILES) {
    const targetPath = safeRoot === "." ? fileName : `${safeRoot}/${fileName}`;
    const url = `https://api.github.com/repos/${params.fullName}/contents/${targetPath}?ref=${encodeURIComponent(params.ref)}`;
    const resp = await fetchFn(url, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${params.accessToken}`,
        "X-GitHub-Api-Version": apiVersion,
        "User-Agent": "orbit-lostgit",
      },
    });
    if (resp.status === 404) continue;
    if (!resp.ok) {
      return {
        ok: false,
        manifestsFound: manifestPaths,
        report: null,
        error: `GitHub contents API returned HTTP ${resp.status} for ${fileName}.`,
      };
    }

    const json = (await resp.json()) as {
      type?: string;
      size?: number;
      encoding?: string;
      content?: string;
    };
    if (json.type !== "file" || typeof json.content !== "string") continue;
    if (typeof json.size === "number" && json.size > MAX_MANIFEST_BYTES) continue;
    if (json.encoding === "base64") {
      const decoded = Buffer.from(json.content.replace(/\s+/g, ""), "base64").toString("utf8");
      if (Buffer.byteLength(decoded, "utf8") > MAX_MANIFEST_BYTES) continue;
      manifests.push({ path: targetPath, content: decoded });
      manifestPaths.push(targetPath);
    }
  }

  const pkgManifest = manifests.find((m) => m.path.endsWith("package.json"))?.content ?? null;
  const workspaceYaml =
    manifests.find((m) => m.path.endsWith("pnpm-workspace.yaml"))?.content ?? null;

  const report = analyzeRepositoryStatic({
    projectRoot: safeRoot,
    repoPaths: manifestPaths,
    packageJsonContent: pkgManifest,
    pnpmWorkspaceYaml: workspaceYaml,
  });

  return { ok: true, manifestsFound: manifestPaths, report, error: null };
}
