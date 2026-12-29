export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  category: string;
  readingTimeMinutes: number;
  draft: boolean;
  publishedAt: string | null;
  tags: readonly string[];
  sections: ReadonlyArray<{ heading: string; body: readonly string[] }>;
}

export const BLOG_POSTS: readonly BlogPost[] = [
  {
    slug: "why-node-modules-consumes-so-much-disk-space",
    title: "Why node_modules Consumes So Much Disk Space",
    description:
      "Understanding how independent package copies, transitive dependencies, and build caches multiply across developer workspaces.",
    category: "Storage Engineering",
    readingTimeMinutes: 4,
    draft: false,
    publishedAt: "2026-12-28",
    tags: ["node_modules", "storage", "javascript"],
    sections: [
      {
        heading: "Independent copies scale linearly with project count",
        body: [
          "When every repository installs its own flattened node_modules tree with traditional copy-based installers, common frameworks such as React, Next.js, TypeScript, and ESLint are written to disk separately for every project.",
          "Across dozens or hundreds of repositories, logical dependency storage climbs rapidly even when projects share large portions of the exact same package versions.",
        ],
      },
      {
        heading: "Build caches compound the footprint",
        body: [
          "Modern frameworks also maintain local build outputs and incremental compilation caches (.next, .turbo, .vite, dist, coverage) alongside node_modules. Orbit measures dependency, cache, and build directories separately so developers see where bytes actually accumulate.",
        ],
      },
    ],
  },
  {
    slug: "hard-links-copies-and-cow-filesystems",
    title: "Hard Links, Copies, and Copy-on-Write Filesystems",
    description:
      "Why two projects reporting 1 GB of node_modules might share physical blocks — or occupy completely separate extents.",
    category: "Filesystems",
    readingTimeMinutes: 5,
    draft: false,
    publishedAt: "2026-12-28",
    tags: ["hard-links", "ntfs", "apfs", "ext4"],
    sections: [
      {
        heading: "Logical size is not physical allocation",
        body: [
          "Standard directory explorers sum logical file lengths for every path they encounter. With pnpm's content-addressable store, multiple projects hard-link identical immutable files on the same filesystem volume — meaning multiple paths point to one file identity.",
        ],
      },
      {
        heading: "Cross-volume and CoW limitations",
        body: [
          "Hard links only work inside a single filesystem volume. If your projects live on D:\\ while your package store sits on C:\\, package managers must fall back to copies. On APFS (macOS), copy-on-write clones can also share physical blocks across distinct inode numbers.",
        ],
      },
    ],
  },
  {
    slug: "safe-project-hibernation-without-losing-work",
    title: "Safe Project Hibernation Without Losing Work",
    description:
      "How Orbit separates reversible same-volume quarantine from permanent deletion and preserves lockfile-pinned restoration.",
    category: "Architecture",
    readingTimeMinutes: 4,
    draft: false,
    publishedAt: "2026-12-28",
    tags: ["hibernation", "recovery", "quarantine"],
    sections: [
      {
        heading: "Quarantine is reversible, not immediate space recovery",
        body: [
          "Moving a node_modules directory into a same-volume quarantine folder preserves instant recoverability but frees zero physical disk space until the user explicitly purges that entry.",
        ],
      },
      {
        heading: "Source code and secrets remain untouched",
        body: [
          "Orbit blocks cleanup on protected project roots (src, .git, .env*, lockfiles, databases) and generates secret-free hibernation manifests. Default restoration keeps --ignore-scripts enabled until a developer explicitly opts in.",
        ],
      },
    ],
  },
  {
    slug: "migrating-npm-projects-to-pnpm-carefully",
    title: "Migrating npm Projects to pnpm Without Surprises",
    description:
      "Why Orbit stages pnpm import in isolation, diffs semantic lockfile graphs, and guards rollbacks against post-migration edits.",
    category: "Dependencies",
    readingTimeMinutes: 5,
    draft: false,
    publishedAt: "2026-12-28",
    tags: ["pnpm", "npm", "migration"],
    sections: [
      {
        heading: "Never mutate the live repository first",
        body: [
          "Orbit copies only package.json and package-lock.json (never .env* files) into an isolated staging directory, runs pnpm import plus a frozen install with scripts disabled, and compares semantic dependency graphs before asking for approval.",
        ],
      },
      {
        heading: "Edit-conflict-safe rollback",
        body: [
          "Original configuration files are backed up with SHA-256 checksums inside Orbit AppData while original node_modules moves to same-volume quarantine. If the user edits pnpm-lock.yaml after migration, Orbit blocks rollback rather than silently overwriting their work.",
        ],
      },
    ],
  },
] as const;

export function getPublishedBlogPosts(): BlogPost[] {
  return BLOG_POSTS.filter((p) => !p.draft);
}

export function getBlogPostBySlug(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((p) => !p.draft && p.slug === slug);
}
