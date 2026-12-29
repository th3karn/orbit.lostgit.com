"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "../utils.js";

export type OrbitTheme = "dark" | "light" | "system";

interface ThemeContextValue {
  theme: OrbitTheme;
  resolvedTheme: "dark" | "light";
  setTheme: (theme: OrbitTheme) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = "orbit-theme-preference";

export function ThemeProvider({
  children,
  defaultTheme = "dark",
}: {
  children: React.ReactNode;
  defaultTheme?: OrbitTheme;
}) {
  const [theme, setThemeState] = React.useState<OrbitTheme>(defaultTheme);
  const [resolvedTheme, setResolvedTheme] = React.useState<"dark" | "light">(
    defaultTheme === "light" ? "light" : "dark",
  );

  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "dark" || stored === "light" || stored === "system") {
        setThemeState(stored);
      }
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }, []);

  React.useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = (pref: OrbitTheme) => {
      const target = pref === "system" ? (media.matches ? "dark" : "light") : pref;
      setResolvedTheme(target);
      const root = document.documentElement;
      if (target === "dark") {
        root.classList.add("dark");
      } else {
        root.classList.remove("dark");
      }
    };

    applyTheme(theme);

    const listener = () => {
      if (theme === "system") {
        applyTheme("system");
      }
    };
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, [theme]);

  const setTheme = React.useCallback((next: OrbitTheme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = React.useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useOrbitTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) {
    return {
      theme: "dark",
      resolvedTheme: "dark",
      setTheme: () => undefined,
    };
  }
  return ctx;
}

export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useOrbitTheme();

  const cycleTheme = () => {
    const next: OrbitTheme = theme === "dark" ? "light" : theme === "light" ? "system" : "dark";
    setTheme(next);
  };

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={`Switch theme (current: ${theme})`}
      title={`Theme: ${theme}`}
      className={cn(
        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--orbit-border)] bg-[var(--orbit-surface)] px-2.5 text-xs font-medium text-[var(--orbit-fg-muted)] transition-colors hover:bg-[var(--orbit-elevated)] hover:text-[var(--orbit-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--orbit-accent)]",
        className,
      )}
    >
      {theme === "dark" ? (
        <Moon className="h-3.5 w-3.5" />
      ) : theme === "light" ? (
        <Sun className="h-3.5 w-3.5" />
      ) : (
        <Monitor className="h-3.5 w-3.5" />
      )}
      <span className="capitalize">{theme}</span>
    </button>
  );
}
