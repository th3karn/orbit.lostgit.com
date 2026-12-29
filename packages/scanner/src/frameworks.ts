import fs from "node:fs/promises";
import path from "node:path";
import type { ParsedPackageManifest } from "@orbit/dependencies";
import type { Framework, ProjectTechnology } from "@orbit/types";

const CONFIG_FRAMEWORK_HINTS: ReadonlyArray<{ files: readonly string[]; framework: Framework }> = [
  {
    files: ["next.config.js", "next.config.mjs", "next.config.ts", "next.config.cjs"],
    framework: "Next.js",
  },
  {
    files: ["vite.config.js", "vite.config.mjs", "vite.config.ts", "vite.config.cjs"],
    framework: "Vite",
  },
  {
    files: ["nuxt.config.js", "nuxt.config.ts", "nuxt.config.mjs"],
    framework: "Nuxt",
  },
  {
    files: ["angular.json"],
    framework: "Angular",
  },
  {
    files: ["svelte.config.js", "svelte.config.mjs", "svelte.config.ts"],
    framework: "SvelteKit",
  },
  {
    files: ["astro.config.mjs", "astro.config.ts", "astro.config.js"],
    framework: "Astro",
  },
  {
    files: ["remix.config.js", "remix.config.mjs", "remix.config.ts"],
    framework: "Remix",
  },
  {
    files: ["nest-cli.json"],
    framework: "NestJS",
  },
];

async function hasEntry(filePath: string): Promise<boolean> {
  try {
    await fs.lstat(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function detectFrameworksAndTechnologies(
  projectDir: string,
  manifest: ParsedPackageManifest | null,
): Promise<{ frameworks: Framework[]; technologies: ProjectTechnology[] }> {
  const detected = new Set<Framework>();
  const technologies = new Set<ProjectTechnology>();

  const allDeps = manifest
    ? {
        ...manifest.dependencies,
        ...manifest.devDependencies,
        ...manifest.peerDependencies,
      }
    : {};

  const hasDep = (pkg: string): boolean => Object.prototype.hasOwnProperty.call(allDeps, pkg);
  const hasAnyPrefix = (prefix: string): boolean =>
    Object.keys(allDeps).some((dep) => dep.startsWith(prefix));

  // Framework detection
  if (hasDep("next")) detected.add("Next.js");
  if (hasDep("react") || hasDep("react-dom")) detected.add("React");
  if (hasDep("vite")) detected.add("Vite");
  if (hasDep("express")) detected.add("Express");
  if (hasDep("@nestjs/core") || hasDep("@nestjs/common")) detected.add("NestJS");
  if (hasDep("vue")) detected.add("Vue");
  if (hasDep("nuxt") || hasDep("nuxt3")) detected.add("Nuxt");
  if (hasDep("@angular/core")) detected.add("Angular");
  if (hasDep("@sveltejs/kit")) detected.add("SvelteKit");
  if (hasDep("svelte")) detected.add("Svelte");
  if (hasDep("astro")) detected.add("Astro");
  if (hasDep("@remix-run/react") || hasDep("@remix-run/node") || hasDep("@remix-run/dev")) {
    detected.add("Remix");
  }
  if (hasDep("electron")) detected.add("Electron");
  if (hasDep("@tauri-apps/api") || hasDep("@tauri-apps/cli")) detected.add("Tauri");

  // Technology detection
  if (hasDep("typescript") || (await hasEntry(path.join(projectDir, "tsconfig.json")))) {
    technologies.add("TypeScript");
  }
  if (hasDep("tailwindcss") || hasDep("@tailwindcss/postcss") || hasDep("@tailwindcss/vite")) {
    technologies.add("Tailwind CSS");
  }
  if (hasDep("turbo") || (await hasEntry(path.join(projectDir, "turbo.json")))) {
    technologies.add("Turborepo");
  }
  if (hasDep("prisma") || hasDep("@prisma/client")) {
    technologies.add("Prisma");
  }
  if (hasDep("vitest")) technologies.add("Vitest");
  if (hasDep("jest")) technologies.add("Jest");
  if (hasDep("playwright") || hasDep("@playwright/test")) technologies.add("Playwright");
  if (hasDep("eslint")) technologies.add("ESLint");
  if (hasDep("webpack")) technologies.add("Webpack");
  if (hasDep("esbuild")) technologies.add("ESBuild");

  // Config-file hints
  for (const hint of CONFIG_FRAMEWORK_HINTS) {
    for (const file of hint.files) {
      if (await hasEntry(path.join(projectDir, file))) {
        if (hint.framework === "SvelteKit" && !hasDep("@sveltejs/kit")) {
          detected.add("Svelte");
        } else {
          detected.add(hint.framework);
        }
        break;
      }
    }
  }

  if (await hasEntry(path.join(projectDir, "src-tauri", "tauri.conf.json"))) {
    detected.add("Tauri");
  }

  if (
    manifest &&
    (manifest.enginesNode !== null ||
      hasDep("@types/node") ||
      hasAnyPrefix("@types/node") ||
      Object.prototype.hasOwnProperty.call(manifest.raw, "bin") ||
      (detected.size === 0 && Object.keys(manifest.scripts).length > 0))
  ) {
    detected.add("Node.js");
  }

  if (detected.size === 0) {
    detected.add("Unknown");
  }

  const priorityOrder: readonly Framework[] = [
    "Next.js",
    "Nuxt",
    "SvelteKit",
    "Remix",
    "Astro",
    "Angular",
    "NestJS",
    "Express",
    "Tauri",
    "Electron",
    "Vite",
    "React",
    "Vue",
    "Svelte",
    "Node.js",
    "Unknown",
  ];

  return {
    frameworks: priorityOrder.filter((fw) => detected.has(fw)),
    technologies: Array.from(technologies).sort(),
  };
}

export async function detectFrameworks(
  projectDir: string,
  manifest: ParsedPackageManifest | null,
): Promise<Framework[]> {
  const { frameworks } = await detectFrameworksAndTechnologies(projectDir, manifest);
  return frameworks;
}
