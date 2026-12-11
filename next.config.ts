import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Node-only libraries used by route handlers (push, mail, image resizing) stay outside the bundle.
  serverExternalPackages: ["web-push", "nodemailer", "sharp"],
  partialPrefetching: true,
  experimental: {
    // Excel/CSV imports go through a server action (the service itself caps files at 5 MB).
    serverActions: { bodySizeLimit: "6mb" },
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(process.env.NODE_ENV === "production") }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
