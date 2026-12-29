import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ORBIT_BRAND } from "@orbit/config";
import { ThemeProvider } from "@orbit/ui";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: `${ORBIT_BRAND.name} — ${ORBIT_BRAND.tagline}`,
    template: `%s · ${ORBIT_BRAND.name}`,
  },
  description:
    "Open-source developer workspace and dependency storage platform by LostGit Solutions. Discover local projects, measure node_modules and build caches accurately, and prepare for shared dependency workflows.",
  metadataBase: new URL(ORBIT_BRAND.domain),
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[var(--orbit-bg)] font-sans text-[var(--orbit-fg)] antialiased">
        <ThemeProvider defaultTheme="dark">{children}</ThemeProvider>
      </body>
    </html>
  );
}
