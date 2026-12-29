import type { MetadataRoute } from "next";
import { SITE_URL } from "@/config/site";
import { getPublishedBlogPosts } from "@/content/blog";
import { DOC_PAGES } from "@/content/docs";

const PUBLIC_MARKETING_ROUTES = [
  "/",
  "/features",
  "/desktop",
  "/cli",
  "/cloud",
  "/performance",
  "/architecture",
  "/security",
  "/download",
  "/pricing",
  "/changelog",
  "/roadmap",
  "/about",
  "/community",
  "/open-source",
  "/contact",
  "/privacy",
  "/terms",
  "/license",
  "/blog",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const marketingEntries = PUBLIC_MARKETING_ROUTES.map((route) => ({
    url: `${SITE_URL}${route}`,
    changeFrequency: route === "/" ? ("weekly" as const) : ("monthly" as const),
    priority: route === "/" ? 1 : 0.7,
  }));

  const docEntries = DOC_PAGES.map((doc) => ({
    url: `${SITE_URL}${doc.href}`,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  const blogEntries = getPublishedBlogPosts().map((post) => ({
    url: `${SITE_URL}/blog/${post.slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  return [...marketingEntries, ...docEntries, ...blogEntries];
}
