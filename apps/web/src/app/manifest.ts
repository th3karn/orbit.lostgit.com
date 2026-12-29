import type { MetadataRoute } from "next";
import { ORBIT_BRAND } from "@orbit/config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${ORBIT_BRAND.name} by ${ORBIT_BRAND.organization}`,
    short_name: ORBIT_BRAND.name,
    description: ORBIT_BRAND.tagline,
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#8b5cf6",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
