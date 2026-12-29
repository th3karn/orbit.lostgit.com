"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowRight, Menu, X } from "lucide-react";
import { ORBIT_BRAND } from "@orbit/config";
import {
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  OrbitLogo,
  SearchInput,
  ThemeSwitcher,
  cn,
} from "@orbit/ui";
import { DOC_PAGES, getDocNeighbors } from "@/content/docs";

export function DocsLayoutChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [query, setQuery] = React.useState("");
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredPages = normalizedQuery
    ? DOC_PAGES.filter(
        (item) =>
          item.title.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery) ||
          item.keywords.some((k) => k.includes(normalizedQuery)),
      )
    : DOC_PAGES;

  const { current, prev, next } = getDocNeighbors(pathname);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-[var(--orbit-border)] bg-[var(--orbit-bg)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label={mobileOpen ? "Close docs navigation" : "Open docs navigation"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((p) => !p)}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
              <OrbitLogo size={22} />
              <span>{ORBIT_BRAND.name} Docs</span>
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <ThemeSwitcher />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
        <aside
          className={cn(
            "w-full border-b border-[var(--orbit-border)] p-4 md:block md:w-64 md:shrink-0 md:border-b-0 md:border-r",
            mobileOpen ? "block" : "hidden",
          )}
        >
          <SearchInput
            aria-label="Filter documentation topics"
            placeholder="Filter docs..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
            className="mb-4"
          />
          <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--orbit-fg-muted)]">
            Documentation
          </p>
          <nav aria-label="Documentation sections" className="space-y-1">
            {filteredPages.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm transition-colors",
                    active
                      ? "border border-[var(--orbit-border)] bg-[var(--orbit-surface)] font-medium text-[var(--orbit-fg)]"
                      : "border border-transparent text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-surface)]/60 hover:text-[var(--orbit-fg)]",
                  )}
                >
                  <span className="truncate">{item.title}</span>
                  <Badge
                    variant={
                      item.status === "Available"
                        ? "success"
                        : item.status === "Foundation"
                          ? "warning"
                          : "neutral"
                    }
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {item.status}
                  </Badge>
                </Link>
              );
            })}
            {filteredPages.length === 0 ? (
              <p className="px-2 py-2 text-xs text-[var(--orbit-fg-muted)]">No matching topics.</p>
            ) : null}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-8 sm:px-8">
          <Breadcrumb className="mb-6">
            <BreadcrumbList>
              <BreadcrumbItem>
                <Link href="/" className="hover:text-[var(--orbit-fg)]">
                  Orbit
                </Link>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <Link href="/doc" className="hover:text-[var(--orbit-fg)]">
                  Docs
                </Link>
              </BreadcrumbItem>
              {current && current.href !== "/doc" ? (
                <>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>{current.title}</BreadcrumbPage>
                  </BreadcrumbItem>
                </>
              ) : null}
            </BreadcrumbList>
          </Breadcrumb>

          {children}

          {(prev || next) && (
            <nav
              aria-label="Article navigation"
              className="mt-12 grid gap-4 border-t border-[var(--orbit-border)] pt-6 sm:grid-cols-2"
            >
              <div>
                {prev ? (
                  <Link
                    href={prev.href}
                    className="group flex flex-col gap-1 rounded-lg border border-[var(--orbit-border)] p-4 hover:border-[var(--orbit-accent)]/50"
                  >
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--orbit-fg-muted)]">
                      <ArrowLeft className="h-3 w-3" /> Previous
                    </span>
                    <span className="text-sm font-medium group-hover:text-[var(--orbit-accent)]">
                      {prev.title}
                    </span>
                  </Link>
                ) : null}
              </div>
              <div>
                {next ? (
                  <Link
                    href={next.href}
                    className="group flex flex-col items-end gap-1 rounded-lg border border-[var(--orbit-border)] p-4 text-right hover:border-[var(--orbit-accent)]/50"
                  >
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--orbit-fg-muted)]">
                      Next <ArrowRight className="h-3 w-3" />
                    </span>
                    <span className="text-sm font-medium group-hover:text-[var(--orbit-accent)]">
                      {next.title}
                    </span>
                  </Link>
                ) : null}
              </div>
            </nav>
          )}
        </main>
      </div>
    </div>
  );
}
