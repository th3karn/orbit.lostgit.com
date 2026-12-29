"use client";

import Link from "next/link";
import { Button, ErrorState } from "@orbit/ui";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-16">
      <ErrorState
        title="Unexpected application error"
        description="An unexpected error occurred while rendering this view. No sensitive diagnostics are exposed."
        action={
          <div className="flex gap-3">
            <Button type="button" onClick={reset} variant="primary" size="sm">
              Try Again
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/">Home</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
