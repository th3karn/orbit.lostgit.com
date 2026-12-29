export type ReleasePlatform = "windows" | "macos" | "linux";
export type ReleaseArch = "x64" | "arm64";
export type ReleaseChannel = "stable" | "beta" | "canary";

export interface ReleaseArtifact {
  platform: ReleasePlatform;
  arch: ReleaseArch;
  format: "exe" | "msi" | "dmg" | "app" | "appimage" | "deb" | "rpm" | "tar.gz" | "zip";
  url: string;
  sizeBytes: number | null;
  sha256: string | null;
  signed: boolean;
  signingNote: string;
}

export interface OrbitRelease {
  id: string;
  version: string;
  channel: ReleaseChannel;
  publishedAt: string | null;
  draft: boolean;
  prerelease: boolean;
  notes: string[];
  artifacts: ReleaseArtifact[];
}

/**
 * Validated public release registry.
 * Intentionally empty until signed/authorized installers are published to a verified release host.
 * Never fabricate downloadable URLs, checksums, or release dates.
 */
export const PUBLIC_RELEASES: readonly OrbitRelease[] = [];

export const PLATFORM_TARGETS: ReadonlyArray<{
  platform: ReleasePlatform;
  arch: ReleaseArch;
  label: string;
  formats: string[];
  status:
    | "Planned (blocked on local MSVC / signing)"
    | "Planned (requires macOS runner & notarization)"
    | "Planned (requires Linux runner)";
  minRequirements: string;
}> = [
  {
    platform: "windows",
    arch: "x64",
    label: "Windows (x64)",
    formats: ["NSIS .exe", "MSI"],
    status: "Planned (blocked on local MSVC / signing)",
    minRequirements: "Windows 10/11 64-bit",
  },
  {
    platform: "windows",
    arch: "arm64",
    label: "Windows (ARM64)",
    formats: ["NSIS .exe", "MSI"],
    status: "Planned (blocked on local MSVC / signing)",
    minRequirements: "Windows 11 ARM64",
  },
  {
    platform: "macos",
    arch: "arm64",
    label: "macOS (Apple Silicon)",
    formats: [".dmg", ".app"],
    status: "Planned (requires macOS runner & notarization)",
    minRequirements: "macOS 13+ (Apple Silicon)",
  },
  {
    platform: "macos",
    arch: "x64",
    label: "macOS (Intel)",
    formats: [".dmg", ".app"],
    status: "Planned (requires macOS runner & notarization)",
    minRequirements: "macOS 13+ (Intel x64)",
  },
  {
    platform: "linux",
    arch: "x64",
    label: "Linux (x64)",
    formats: ["AppImage", ".deb", ".rpm"],
    status: "Planned (requires Linux runner)",
    minRequirements: "Modern Linux with WebKitGTK",
  },
  {
    platform: "linux",
    arch: "arm64",
    label: "Linux (ARM64)",
    formats: ["AppImage", ".deb"],
    status: "Planned (requires Linux runner)",
    minRequirements: "Modern Linux ARM64 with WebKitGTK",
  },
] as const;

export function isTrustedArtifactUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return (
      parsed.hostname === "orbit.lostgit.com" ||
      parsed.hostname === "github.com" ||
      parsed.hostname === "objects.githubusercontent.com"
    );
  } catch {
    return false;
  }
}
