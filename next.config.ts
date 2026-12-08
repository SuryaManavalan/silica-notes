import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    serverActions: {
      // Behind CloudFront the origin sees Host: origin.silicanotes.com while browsers send
      // Origin: https://silicanotes.com; trust the public hostnames.
      allowedOrigins: ["silicanotes.com", "www.silicanotes.com"],
    },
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
