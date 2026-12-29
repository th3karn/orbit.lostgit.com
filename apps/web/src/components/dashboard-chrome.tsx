"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  Boxes,
  Building2,
  Cloud,
  FolderGit2,
  GitBranch,
  HardDrive,
  LayoutDashboard,
  Menu,
  Server,
  Settings,
  Terminal,
  User,
  Users,
  X,
} from "lucide-react";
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
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarItem,
  ThemeSwitcher,
  cn,
} from "@orbit/ui";

const DASHBOARD_NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/projects", label: "Projects", icon: FolderGit2 },
  { href: "/app/workspaces", label: "Workspaces", icon: Cloud },
  { href: "/app/storage", label: "Storage", icon: HardDrive },
  { href: "/app/dependencies", label: "Dependencies", icon: Boxes },
  { href: "/app/github", label: "GitHub", icon: GitBranch },
  { href: "/app/organizations", label: "Organizations", icon: Building2 },
  { href: "/app/teams", label: "Teams", icon: Users },
  { href: "/app/notifications", label: "Notifications", icon: Bell },
  { href: "/app/activity", label: "Activity", icon: Activity },
  { href: "/app/admin/infrastructure", label: "Infrastructure", icon: Server },
  { href: "/app/profile", label: "Profile", icon: User },
  { href: "/app/settings", label: "Settings", icon: Settings },
] as const;

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [filter, setFilter] = React.useState("");
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const activeItem = DASHBOARD_NAV.find((item) => item.href === pathname);
  const filteredNav = filter.trim()
    ? DASHBOARD_NAV.filter((item) => item.label.toLowerCase().includes(filter.trim().toLowerCase()))
    : DASHBOARD_NAV;

  return (
    <div className="flex min-h-screen bg-[var(--orbit-bg)]">
      <Sidebar className="hidden md:flex">
        <SidebarHeader>
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
            <OrbitLogo size={22} />
            <span>{ORBIT_BRAND.name}</span>
          </Link>
          <Badge variant="neutral">Preview</Badge>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <nav aria-label="Dashboard navigation" className="space-y-1">
              {filteredNav.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link key={item.href} href={item.href} className="block">
                    <SidebarItem active={active}>
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </SidebarItem>
                  </Link>
                );
              })}
            </nav>
          </SidebarGroup>

          <SidebarGroup>
            <SidebarGroupLabel>Local Tooling</SidebarGroupLabel>
            <Link href="/doc/cli" className="block">
              <SidebarItem>
                <Terminal className="h-4 w-4 shrink-0" />
                <span>CLI Reference</span>
              </SidebarItem>
            </Link>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="flex items-center justify-between text-xs text-[var(--orbit-fg-muted)]">
          <span>v{ORBIT_BRAND.version}</span>
          <Badge variant="warning">Local Only</Badge>
        </SidebarFooter>
      </Sidebar>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-3 border-b border-[var(--orbit-border)] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label={mobileOpen ? "Close dashboard menu" : "Open dashboard menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((p) => !p)}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Breadcrumb className="truncate">
              <BreadcrumbList>
                <BreadcrumbItem>
                  <Link href="/" className="hover:text-[var(--orbit-fg)]">
                    Orbit
                  </Link>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <Link href="/app" className="hover:text-[var(--orbit-fg)]">
                    Dashboard
                  </Link>
                </BreadcrumbItem>
                {activeItem && activeItem.href !== "/app" ? (
                  <>
                    <BreadcrumbSeparator />
                    <BreadcrumbItem>
                      <BreadcrumbPage>{activeItem.label}</BreadcrumbPage>
                    </BreadcrumbItem>
                  </>
                ) : null}
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="flex items-center gap-2">
            <SearchInput
              aria-label="Filter dashboard sections"
              placeholder="Filter sections..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onClear={() => setFilter("")}
              className="hidden sm:flex w-44"
            />
            <ThemeSwitcher />
            <Link
              href="/login"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--orbit-border)] px-2.5 text-xs text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)]"
            >
              <User className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Not signed in</span>
            </Link>
          </div>
        </header>

        {mobileOpen ? (
          <nav
            aria-label="Mobile dashboard navigation"
            className="border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-3 md:hidden"
          >
            <div className="grid grid-cols-2 gap-1">
              {DASHBOARD_NAV.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2.5 py-2 text-xs font-medium",
                      active
                        ? "bg-[var(--orbit-elevated)] text-[var(--orbit-fg)]"
                        : "text-[var(--orbit-fg-muted)]",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        ) : null}

        <main className="flex-1 p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
