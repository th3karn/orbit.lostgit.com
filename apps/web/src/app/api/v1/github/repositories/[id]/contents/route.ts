import { isSensitiveRepoFilePath, normalizeRepoRelativePath } from "@orbit/github";
import { githubErrorResponse, requireGitHubConfiguredAndAuth } from "@/server/github/config";

export async function GET(request: Request) {
  const gate = await requireGitHubConfiguredAndAuth(request);
  if (!gate.ok) return gate.response;
  const normalized = normalizeRepoRelativePath(new URL(request.url).searchParams.get("path"));
  if (!normalized || normalized === ".") {
    return githubErrorResponse(
      "VALIDATION_ERROR",
      "Valid file path is required.",
      gate.ctx.requestId,
    );
  }
  if (isSensitiveRepoFilePath(normalized)) {
    return githubErrorResponse(
      "FORBIDDEN",
      "Preview blocked by Orbit sensitive-file policy (.env, keys, certificates, credentials).",
      gate.ctx.requestId,
    );
  }
  return githubErrorResponse(
    "REPOSITORY_ACCESS_DENIED",
    "Repository not authorized.",
    gate.ctx.requestId,
  );
}
