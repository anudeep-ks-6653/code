import type { NextConfig } from "next";

// Every page depends on the signed-in account, so the app renders dynamically.
const nextConfig: NextConfig = {
  experimental: {
    // GEDCOM uploads go through a Server Action.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
