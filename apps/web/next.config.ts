import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  {
    key: "Content-Security-Policy-Report-Only",
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.github.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://github.com",
  },
];

const nextConfig: NextConfig = {
  transpilePackages: [
    "@orbit/ui",
    "@orbit/config",
    "@orbit/types",
    "@orbit/auth",
    "@orbit/database",
    "@orbit/github",
    "@orbit/repository-analysis",
    "@orbit/cloud-contracts",
    "@orbit/studio-contracts",
    "@orbit/build-contracts",
    "@orbit/billing",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
