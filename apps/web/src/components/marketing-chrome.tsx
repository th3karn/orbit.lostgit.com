"use client";

import * as React from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { ORBIT_BRAND } from "@orbit/config";
import { Badge, Button, OrbitLogo, ThemeSwitcher } from "@orbit/ui";

const NAV_LINKS = [
  { href: "/features", label: "Features" },
  { href: "/desktop", label: "Desktop" },
  { href: "/cli", label: "CLI" },
  { href: "/performance", label: "Performance" },
  { href: "/doc", label: "Docs" },
  { href: "/download", label: "Download" },
  { href: "/pricing", label: "Pricing" },
] as const;

export function MarketingHeader() {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--orbit-border)] bg-[var(--orbit-bg)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded text-sm font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
          >
            <OrbitLogo size={24} />
            <span>{ORBIT_BRAND.name}</span>
            <Badge variant="neutral" className="hidden sm:inline-flex">
              v{ORBIT_BRAND.version}
            </Badge>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-2.5 py-1.5 text-sm text-[var(--orbit-fg-muted)] transition-colors hover:bg-[var(--orbit-surface)] hover:text-[var(--orbit-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/login">Login</Link>
          </Button>
          <Button asChild variant="primary" size="sm" className="hidden sm:inline-flex">
            <Link href="/doc/installation">Get started</Link>
          </Button>
          <button
            type="button"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] text-[var(--orbit-fg)] lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-[var(--orbit-border)] bg-[var(--orbit-bg)] px-4 py-3 lg:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-md px-3 py-2 text-sm text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-surface)] hover:text-[var(--orbit-fg)]"
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-2 flex gap-2 border-t border-[var(--orbit-border)] pt-3">
              <Button asChild variant="outline" size="sm" className="flex-1">
                <Link href="/login" onClick={() => setMobileOpen(false)}>
                  Login
                </Link>
              </Button>
              <Button asChild variant="primary" size="sm" className="flex-1">
                <Link href="/doc/installation" onClick={() => setMobileOpen(false)}>
                  Get started
                </Link>
              </Button>
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

export function MarketingFooter() {
  return (
    <footer className="border-t border-[var(--orbit-border)] bg-[var(--orbit-surface)]/40">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <OrbitLogo size={20} />
              <span>
                {ORBIT_BRAND.name} by {ORBIT_BRAND.organization}
              </span>
            </div>
            <p className="text-xs text-[var(--orbit-fg-muted)]">
              {ORBIT_BRAND.tagline} Local-first developer tooling under orbit.lostgit.com.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-[var(--orbit-fg)]">Product</p>
            <div className="flex flex-col gap-1.5 text-[var(--orbit-fg-muted)]">
              <Link href="/features" className="hover:text-[var(--orbit-fg)]">
                Features
              </Link>
              <Link href="/desktop" className="hover:text-[var(--orbit-fg)]">
                Desktop
              </Link>
              <Link href="/cli" className="hover:text-[var(--orbit-fg)]">
                CLI
              </Link>
              <Link href="/cloud" className="hover:text-[var(--orbit-fg)]">
                Orbit Cloud
              </Link>
              <Link href="/performance" className="hover:text-[var(--orbit-fg)]">
                Performance
              </Link>
              <Link href="/download" className="hover:text-[var(--orbit-fg)]">
                Download
              </Link>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-[var(--orbit-fg)]">Developers</p>
            <div className="flex flex-col gap-1.5 text-[var(--orbit-fg-muted)]">
              <Link href="/doc" className="hover:text-[var(--orbit-fg)]">
                Documentation
              </Link>
              <Link href="/architecture" className="hover:text-[var(--orbit-fg)]">
                Architecture
              </Link>
              <Link href="/blog" className="hover:text-[var(--orbit-fg)]">
                Engineering Blog
              </Link>
              <Link href="/changelog" className="hover:text-[var(--orbit-fg)]">
                Changelog
              </Link>
              <Link href="/roadmap" className="hover:text-[var(--orbit-fg)]">
                Roadmap
              </Link>
              <Link href="/api/v1/releases" className="hover:text-[var(--orbit-fg)]">
                Releases API
              </Link>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="font-semibold text-[var(--orbit-fg)]">Open Source &amp; Legal</p>
            <div className="flex flex-col gap-1.5 text-[var(--orbit-fg-muted)]">
              <Link href="/open-source" className="hover:text-[var(--orbit-fg)]">
                Open Source
              </Link>
              <Link href="/community" className="hover:text-[var(--orbit-fg)]">
                Community
              </Link>
              <Link href="/security" className="hover:text-[var(--orbit-fg)]">
                Security
              </Link>
              <Link href="/privacy" className="hover:text-[var(--orbit-fg)]">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-[var(--orbit-fg)]">
                Terms (Draft)
              </Link>
              <Link href="/license" className="hover:text-[var(--orbit-fg)]">
                License
              </Link>
              <Link href="/contact" className="hover:text-[var(--orbit-fg)]">
                Contact
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
