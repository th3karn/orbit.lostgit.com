import Link from "next/link";
import { ORBIT_BRAND } from "@orbit/config";
import { OrbitLogo, ThemeSwitcher } from "@orbit/ui";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--orbit-bg)]">
      <header className="flex h-14 items-center justify-between border-b border-[var(--orbit-border)] px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
          <OrbitLogo size={22} />
          <span>{ORBIT_BRAND.name}</span>
        </Link>
        <ThemeSwitcher />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-12">{children}</main>
    </div>
  );
}
