import { ORBIT_BRAND } from "@orbit/config";

const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
export const SITE_URL =
  rawSiteUrl && /^https?:\/\//i.test(rawSiteUrl)
    ? rawSiteUrl.replace(/\/+$/, "")
    : ORBIT_BRAND.domain;

export const SITE_CONFIG = {
  name: ORBIT_BRAND.name,
  organization: ORBIT_BRAND.organization,
  tagline: ORBIT_BRAND.tagline,
  version: ORBIT_BRAND.version,
  siteUrl: SITE_URL,
  productionOrigin: "https://orbit.lostgit.com",
  repositoryUrl: process.env.NEXT_PUBLIC_GITHUB_REPO_URL?.trim() || null,
  licenseStatus: "Pending owner approval (Apache-2.0 vs AGPL-3.0 under review)",
  telemetryEnabled: false,
  analyticsEnabled: false,
  npmPackagePublished: false,
  signedDesktopReleasesAvailable: false,
} as const;
