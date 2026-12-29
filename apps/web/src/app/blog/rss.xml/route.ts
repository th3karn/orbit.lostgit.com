import { SITE_CONFIG } from "@/config/site";
import { getPublishedBlogPosts } from "@/content/blog";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const posts = getPublishedBlogPosts();
  const items = posts
    .map(
      (p) => `
    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(`${SITE_CONFIG.siteUrl}/blog/${p.slug}`)}</link>
      <guid>${escapeXml(`${SITE_CONFIG.siteUrl}/blog/${p.slug}`)}</guid>
      <description>${escapeXml(p.description)}</description>
      ${p.publishedAt ? `<pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate>` : ""}
    </item>`,
    )
    .join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(`${SITE_CONFIG.name} Engineering Blog`)}</title>
    <link>${escapeXml(`${SITE_CONFIG.siteUrl}/blog`)}</link>
    <description>${escapeXml("Technical articles from LostGit Solutions on dependency storage, filesystems, Rust, and developer tooling.")}</description>
    ${items}
  </channel>
</rss>`;

  return new Response(xml, {
    status: 200,
    headers: { "content-type": "application/rss+xml; charset=utf-8" },
  });
}
