import Link from "next/link";
import { Button, EmptyState } from "@orbit/ui";

export default function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-16">
      <EmptyState
        title="Page not found (404)"
        description="The requested Orbit route does not exist. Verify the path or return to documentation and overview pages."
        action={
          <div className="flex gap-3">
            <Button asChild variant="primary" size="sm">
              <Link href="/">Return Home</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/doc">Browse Docs</Link>
            </Button>
          </div>
        }
      />
    </div>
  );
}
