import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages already opened (or fetched on hover in the admin) are reused for a short while, so going back and forth is instant.
  // Saving anything in the admin calls router.refresh(), which clears this.
  experimental: { staleTimes: { dynamic: 30, static: 60 } },
  allowedDevOrigins: ['192.168.0.191'],
  async headers() {
    return [
      // Font files never change under the same name (a new version gets a new file name).
      { source: '/fonts/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      // Logos, icons and built-in images: keep for a week, refresh quietly in the background.
      { source: '/images/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
    ];
  },
};

export default nextConfig;
