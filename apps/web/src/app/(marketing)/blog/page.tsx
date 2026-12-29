import type { Metadata } from "next";
import Link from "next/link";
import { Rss } from "lucide-react";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@orbit/ui";
import { getPublishedBlogPosts } from "@/content/blog";

export const metadata: Metadata = {
  title: "Engineering Blog",
  description:
    "Technical writing from LostGit Solutions on dependency storage, filesystems, Rust, and package managers.",
};

export default function BlogIndexPage() {
  const posts = getPublishedBlogPosts();
  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-14 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <Badge variant="accent">Engineering Blog</Badge>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Technical Notes &amp; Architecture
          </h1>
          <p className="max-w-2xl text-sm text-[var(--orbit-fg-muted)] sm:text-base">
            Honest engineering write-ups covering dependency duplication, hard-link filesystems,
            project hibernation, and safe npm-to-pnpm migration.
          </p>
        </div>
        <Link
          href="/blog/rss.xml"
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-3 py-1.5 text-xs font-medium hover:border-[var(--orbit-accent)]"
        >
          <Rss className="h-3.5 w-3.5 text-[var(--orbit-accent)]" />
          <span>RSS Feed</span>
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {posts.map((post) => (
          <Card key={post.slug}>
            <CardHeader>
              <div className="flex items-center justify-between text-xs text-[var(--orbit-fg-muted)]">
                <Badge variant="neutral">{post.category}</Badge>
                <span>{post.readingTimeMinutes} min read</span>
              </div>
              <CardTitle className="mt-2">
                <Link href={`/blog/${post.slug}`} className="hover:text-[var(--orbit-accent)]">
                  {post.title}
                </Link>
              </CardTitle>
              <CardDescription>{post.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href={`/blog/${post.slug}`}
                className="text-xs font-medium text-[var(--orbit-accent)] hover:underline"
              >
                Read article →
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
