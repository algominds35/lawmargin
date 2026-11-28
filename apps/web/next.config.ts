import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@lawmargin/clio",
    "@lawmargin/sync",
    "@lawmargin/compensation",
    "@lawmargin/db",
  ],
};

export default nextConfig;
