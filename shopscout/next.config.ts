import type { NextConfig } from "next";

// Cache Components is off on purpose: every page in ShopScout is private and
// per-user, so all pages render dynamically on each request.
const nextConfig: NextConfig = {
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
