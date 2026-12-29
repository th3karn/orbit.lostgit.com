import { NextResponse } from "next/server";
import {
  GITHUB_ERROR_HTTP_STATUS,
  describeGitHubConfigState,
  resolveGitHubAppEnv,
  toPublicGitHubEnvStatus,
  type GitHubAppEnvStatus,
  type GitHubAppServerConfig,
  type GitHubErrorCode,
} from "@orbit/github";
import { createRequestId, requireAuthenticatedContext } from "@/server/api-context";

export function getGitHubServerConfig(): GitHubAppServerConfig {
  if (typeof window !== "undefined") {
    throw new Error("getGitHubServerConfig() must only run on the server.");
  }
  return resolveGitHubAppEnv({
    GITHUB_APP_ID: process.env.GITHUB_APP_ID,
    GITHUB_APP_SLUG: process.env.GITHUB_APP_SLUG,
    GITHUB_APP_CLIENT_ID: process.env.GITHUB_APP_CLIENT_ID,
    GITHUB_APP_CLIENT_SECRET: process.env.GITHUB_APP_CLIENT_SECRET,
    GITHUB_APP_PRIVATE_KEY: process.env.GITHUB_APP_PRIVATE_KEY,
    GITHUB_APP_WEBHOOK_SECRET: process.env.GITHUB_APP_WEBHOOK_SECRET,
    GITHUB_API_VERSION: process.env.GITHUB_API_VERSION,
    NEXT_PUBLIC_GITHUB_APP_PRIVATE_KEY: process.env.NEXT_PUBLIC_GITHUB_APP_PRIVATE_KEY,
    NEXT_PUBLIC_GITHUB_APP_CLIENT_SECRET: process.env.NEXT_PUBLIC_GITHUB_APP_CLIENT_SECRET,
    NEXT_PUBLIC_GITHUB_APP_WEBHOOK_SECRET: process.env.NEXT_PUBLIC_GITHUB_APP_WEBHOOK_SECRET,
  });
}

export function getPublicGitHubStatus(): GitHubAppEnvStatus {
  return toPublicGitHubEnvStatus(getGitHubServerConfig());
}

export function githubErrorResponse(
  code: GitHubErrorCode,
  message: string,
  requestId: string,
  details?: Readonly<Record<string, unknown>>,
) {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        requestId,
        ...(details ? { details } : {}),
      },
    },
    {
      status: GITHUB_ERROR_HTTP_STATUS[code],
      headers: {
        "x-request-id": requestId,
        "cache-control": "no-store",
      },
    },
  );
}

export function githubJsonOk<T>(data: T, requestId: string, status = 200) {
  return NextResponse.json(
    { ok: true, data, requestId },
    {
      status,
      headers: {
        "x-request-id": requestId,
        "cache-control": "private, no-store",
      },
    },
  );
}

export async function requireGitHubConfiguredAndAuth(request: Request) {
  const requestId = createRequestId(request);
  const ghConfig = getGitHubServerConfig();

  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) {
    return { ok: false as const, response: auth.response };
  }

  if (ghConfig.state !== "CONFIGURED") {
    return {
      ok: false as const,
      response: githubErrorResponse(
        "GITHUB_NOT_CONFIGURED",
        describeGitHubConfigState(ghConfig.state),
        requestId,
        { githubState: ghConfig.state, missing: ghConfig.missing },
      ),
    };
  }

  return {
    ok: true as const,
    ctx: auth.ctx,
    ghConfig,
  };
}
