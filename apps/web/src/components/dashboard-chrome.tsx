"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  BookOpen,
  Boxes,
  Building2,
  ChevronDown,
  Download,
  FolderGit2,
  GitBranch,
  HardDrive,
  KeyRound,
  Laptop,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Terminal,
  User,
  UserCircle,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import type { CloudRuntimeState } from "@orbit/auth";
import { ORBIT_BRAND } from "@orbit/config";
import {
  Badge,
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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
import { createOrbitBrowserClient, type BrowserSupabasePublicConfig } from "@/lib/supabase/client";

export interface DashboardShellUser {
  readonly id: string;
  readonly email: string | null;
  readonly displayName: string;
  readonly username: string | null;
  readonly accountStatus: "ACTIVE" | "DELETION_PENDING" | "SUSPENDED";
}

interface DashboardShellProps {
  readonly children: React.ReactNode;
  readonly cloudState?: CloudRuntimeState;
  readonly publicConfig?: BrowserSupabasePublicConfig | null;
  readonly sessionUser?: DashboardShellUser | null;
  readonly unreadNotifications?: number;
}

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

interface NavGroup {
  readonly label: string;
  readonly items: readonly NavItem[];
}

const NAV_GROUPS: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/app", label: "Overview", icon: LayoutDashboard },
      { href: "/app/projects", label: "Projects", icon: FolderGit2 },
      { href: "/app/github/repositories", label: "Repositories", icon: GitBranch },
      { href: "/app/dependencies", label: "Dependencies", icon: Boxes },
      { href: "/app/storage", label: "Storage", icon: HardDrive },
      { href: "/app/activity", label: "Activity", icon: Activity },
    ],
  },
  {
    label: "Collaboration",
    items: [
      { href: "/app/organizations", label: "Organizations", icon: Building2 },
      { href: "/app/teams", label: "Teams", icon: Users },
    ],
  },
  {
    label: "Integrations",
    items: [
      { href: "/app/github", label: "GitHub", icon: GitBranch },
      { href: "/app/settings/devices", label: "Devices", icon: Laptop },
      { href: "/app/settings/tokens", label: "Access Tokens", icon: KeyRound },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/app/profile", label: "Profile", icon: UserCircle },
      { href: "/app/notifications", label: "Notifications", icon: Bell },
      { href: "/app/settings", label: "Settings", icon: Settings },
    ],
  },
];

const RESOURCE_LINKS: readonly NavItem[] = [
  { href: "/doc", label: "Documentation", icon: BookOpen },
  { href: "/doc/cli", label: "CLI Reference", icon: Terminal },
  { href: "/download", label: "Downloads", icon: Download },
];

const ALL_NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

const SIDEBAR_STORAGE_KEY = "orbit.sidebar.collapsed";
const sidebarListeners = new Set<() => void>();

function subscribeSidebar(listener: () => void): () => void {
  sidebarListeners.add(listener);
  return () => {
    sidebarListeners.delete(listener);
  };
}

function getSidebarSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function computeInitials(label: string): string {
  const parts = label
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "OD";
  if (parts.length === 1) return (parts[0] ?? "OD").slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
}

export function DashboardShell({
  children,
  cloudState = "CLOUD_NOT_CONFIGURED",
  publicConfig = null,
  sessionUser = null,
  unreadNotifications = 0,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [filter, setFilter] = React.useState("");
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const collapsed = React.useSyncExternalStore(subscribeSidebar, getSidebarSnapshot, () => false);
  const [signingOut, setSigningOut] = React.useState(false);

  function toggleCollapsed() {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(!getSidebarSnapshot()));
    } catch {
      // Ignore storage restrictions.
    }
    for (const listener of sidebarListeners) {
      listener();
    }
  }

  const activeItem =
    ALL_NAV_ITEMS.find((item) => item.href === pathname) ??
    ALL_NAV_ITEMS.find((item) => item.href !== "/app" && pathname.startsWith(`${item.href}/`));

  const normalizedFilter = filter.trim().toLowerCase();

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createOrbitBrowserClient(publicConfig);
      if (supabase) {
        await supabase.auth.signOut();
      }
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const footerBadge = sessionUser ? (
    <Badge variant="success">Cloud Connected</Badge>
  ) : cloudState === "CLOUD_CONFIGURED" ? (
    <Badge variant="neutral">Cloud Ready</Badge>
  ) : (
    <Badge variant="warning">Local Only</Badge>
  );

  return (
    <div className="flex min-h-screen bg-[var(--orbit-bg)]">
      <Sidebar
        className={cn("hidden transition-[width] duration-150 md:flex", collapsed && "w-16")}
      >
        <SidebarHeader className={cn(collapsed && "justify-center px-2")}>
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
            <OrbitLogo size={22} />
            {!collapsed ? <span>{ORBIT_BRAND.name}</span> : null}
          </Link>
          {!collapsed ? (
            <button
              type="button"
              aria-label="Collapse sidebar"
              onClick={toggleCollapsed}
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          ) : null}
        </SidebarHeader>

        <SidebarContent>
          {collapsed ? (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={toggleCollapsed}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)]"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {NAV_GROUPS.map((group) => {
            const visibleItems = normalizedFilter
              ? group.items.filter((i) => i.label.toLowerCase().includes(normalizedFilter))
              : group.items;
            if (visibleItems.length === 0) return null;
            return (
              <SidebarGroup key={group.label}>
                {!collapsed ? <SidebarGroupLabel>{group.label}</SidebarGroupLabel> : null}
                <nav aria-label={`${group.label} navigation`} className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active =
                      pathname === item.href ||
                      (item.href !== "/app" &&
                        pathname.startsWith(`${item.href}/`) &&
                        !(
                          item.href === "/app/github" &&
                          pathname.startsWith("/app/github/repositories")
                        ));
                    return (
                      <Link key={item.href} href={item.href} title={item.label} className="block">
                        <SidebarItem
                          active={active}
                          className={cn(collapsed && "justify-center px-0")}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {!collapsed ? (
                            <span className="flex flex-1 items-center justify-between gap-2 truncate">
                              <span>{item.label}</span>
                              {item.href === "/app/notifications" && unreadNotifications > 0 ? (
                                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--orbit-accent)] px-1 text-[10px] font-semibold text-white">
                                  {unreadNotifications > 99 ? "99+" : unreadNotifications}
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </SidebarItem>
                      </Link>
                    );
                  })}
                </nav>
              </SidebarGroup>
            );
          })}

          {!collapsed ? (
            <SidebarGroup>
              <SidebarGroupLabel>Resources</SidebarGroupLabel>
              <nav aria-label="Resources navigation" className="space-y-0.5">
                {RESOURCE_LINKS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} className="block">
                      <SidebarItem>
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </SidebarItem>
                    </Link>
                  );
                })}
              </nav>
            </SidebarGroup>
          ) : null}
        </SidebarContent>

        {!collapsed ? (
          <SidebarFooter className="flex items-center justify-between text-xs text-[var(--orbit-fg-muted)]">
            <span>v{ORBIT_BRAND.version}</span>
            {footerBadge}
          </SidebarFooter>
        ) : null}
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
            {sessionUser ? (
              <Link
                href="/app/notifications"
                aria-label={`Notifications (${unreadNotifications} unread)`}
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] text-[var(--orbit-fg-muted)] hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)]"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 ? (
                  <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--orbit-accent)] px-1 text-[10px] font-semibold text-white">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                ) : null}
              </Link>
            ) : null}
            <ThemeSwitcher />
            {sessionUser ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Open user profile menu"
                    className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-2 text-xs text-[var(--orbit-fg)] transition-colors hover:bg-[var(--orbit-elevated)]"
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--orbit-accent)] text-[10px] font-semibold text-white">
                      {computeInitials(sessionUser.displayName)}
                    </span>
                    <span className="hidden max-w-[120px] truncate font-medium sm:inline">
                      {sessionUser.displayName}
                    </span>
                    <ChevronDown className="h-3 w-3 text-[var(--orbit-fg-muted)]" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="space-y-0.5 font-normal">
                    <p className="truncate text-xs font-semibold text-[var(--orbit-fg)]">
                      {sessionUser.displayName}
                    </p>
                    {sessionUser.email ? (
                      <p className="truncate text-[11px] text-[var(--orbit-fg-muted)]">
                        {sessionUser.email}
                      </p>
                    ) : null}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/app/profile">
                      <UserCircle className="h-4 w-4" />
                      <span>Profile</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/app/organizations">
                      <Building2 className="h-4 w-4" />
                      <span>Organizations</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/app/github">
                      <GitBranch className="h-4 w-4" />
                      <span>GitHub</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/app/settings">
                      <Settings className="h-4 w-4" />
                      <span>Settings</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={signingOut}
                    onSelect={(e) => {
                      e.preventDefault();
                      void handleSignOut();
                    }}
                    className="text-[var(--orbit-error)] focus:text-[var(--orbit-error)]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--orbit-border)] px-2.5 text-xs text-[var(--orbit-fg-muted)] hover:text-[var(--orbit-fg)]"
              >
                <User className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Not signed in</span>
              </Link>
            )}
          </div>
        </header>

        {mobileOpen ? (
          <nav
            aria-label="Mobile dashboard navigation"
            className="space-y-3 border-b border-[var(--orbit-border)] bg-[var(--orbit-surface)] p-3 md:hidden"
          >
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="space-y-1">
                <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--orbit-fg-muted)]">
                  {group.label}
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {group.items.map((item) => {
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
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        ) : null}

        <main className="flex-1 p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
