"use client";

import * as React from "react";
import {
  getSafeAuthErrorMessage,
  isAuthErrorReason,
  parseHashErrorReason,
} from "@/lib/auth/oauth-errors";

interface AuthErrorBannerProps {
  readonly serverReason: string | null;
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readClientReason(fallback: string | null): string | null {
  const hashReason = parseHashErrorReason(window.location.hash);
  if (hashReason) {
    return hashReason;
  }
  const queryReason = new URLSearchParams(window.location.search).get("reason");
  if (isAuthErrorReason(queryReason)) {
    return queryReason;
  }
  return fallback;
}

/**
 * Safely resolves URL fragment OAuth errors (which servers cannot read),
 * replaces raw provider strings with static user-friendly messages, and strips
 * sensitive callback parameters from the browser address bar.
 */
export function AuthErrorBanner({ serverReason }: AuthErrorBannerProps) {
  const resolvedReason = React.useSyncExternalStore(
    subscribe,
    () => readClientReason(serverReason),
    () => serverReason,
  );

  React.useEffect(() => {
    const hash = window.location.hash;
    const parsedHashReason = parseHashErrorReason(hash);
    if (parsedHashReason) {
      const cleanUrl = `${window.location.pathname}?reason=${encodeURIComponent(parsedHashReason)}`;
      window.history.replaceState(null, "", cleanUrl);
      for (const listener of listeners) listener();
      return;
    }

    // Strip unexpected query params (such as leaked code/token) while preserving sanitized reason.
    const url = new URL(window.location.href);
    const allowedKeys = new Set(["reason"]);
    let dirty = Boolean(hash);
    for (const key of [...url.searchParams.keys()]) {
      if (!allowedKeys.has(key)) {
        url.searchParams.delete(key);
        dirty = true;
      }
    }
    if (dirty) {
      const nextSearch = url.searchParams.toString();
      window.history.replaceState(null, "", `${url.pathname}${nextSearch ? `?${nextSearch}` : ""}`);
      for (const listener of listeners) listener();
    }
  }, [serverReason]);

  return <>{getSafeAuthErrorMessage(resolvedReason)}</>;
}
