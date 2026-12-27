import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

const ownAddresses = Object.values(networkInterfaces())
  .flatMap((addresses) => addresses ?? [])
  .filter(({ family, internal }) => family === "IPv4" && !internal)
  .map(({ address }) => address);

const nextConfig: NextConfig = {
  output: "export",
  allowedDevOrigins: ownAddresses,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
      },
    },
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
