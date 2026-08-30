import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true
  },
  // Keep dynamic restaurant metadata in the initial <head> for WhatsApp and similar crawlers.
  htmlLimitedBots: /.*/,
  typedRoutes: true
};

export default nextConfig;
