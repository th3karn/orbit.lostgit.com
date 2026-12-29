import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@orbit/ui";
import { getBlogPostBySlug, getPublishedBlogPosts } from "@/content/blog";

export function generateStaticParams() {
  return getPublishedBlogPosts().map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPostBySlug(slug);
  if (!post) return { title: "Article not found" };
  return { title: post.title, description: post.description };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = getBlogPostBySlug(slug);
  if (!post) notFound();

  return (
    <article className="mx-auto max-w-3xl space-y-8 px-4 py-14 sm:px-6">
      <div className="space-y-3 border-b border-[var(--orbit-border)] pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--orbit-fg-muted)]">
          <Badge variant="accent">{post.category}</Badge>
          <span>{post.readingTimeMinutes} min read</span>
          {post.publishedAt ? <span>· {post.publishedAt}</span> : null}
        </div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{post.title}</h1>
        <p className="text-base text-[var(--orbit-fg-muted)]">{post.description}</p>
      </div>

      <div className="space-y-8">
        {post.sections.map((section) => (
          <section key={section.heading} className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>
            {section.body.map((para) => (
              <p
                key={para}
                className="text-sm leading-relaxed text-[var(--orbit-fg-muted)] sm:text-base"
              >
                {para}
              </p>
            ))}
          </section>
        ))}
      </div>

      <div className="border-t border-[var(--orbit-border)] pt-6 text-xs">
        <Link href="/blog" className="font-medium text-[var(--orbit-accent)] hover:underline">
          ← Back to Engineering Blog
        </Link>
      </div>
    </article>
  );
}
