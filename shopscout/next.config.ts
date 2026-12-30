import type { NextConfig } from "next";

// Cache Components is off on purpose: every page in ShopScout is private and
// per-user, so all pages render dynamically on each request.
const nextConfig: NextConfig = {
  // Preview links must never be indexed (the page also sets a robots meta tag).
  async headers() {
    return [{ source: "/p/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] }];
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
