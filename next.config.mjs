/** @type {import('next').NextConfig} */
const nextConfig = {
  // Guide images live on Google Drive (served via lh3.googleusercontent.com). They are routed through the
  // Next.js image optimizer so Google is fetched once per image (not once per reader, which it throttles
  // with HTTP 429) and readers get small WebP files instead of multi-megabyte PNGs.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com', pathname: '/d/**' },
      { protocol: 'https', hostname: 'placehold.co' },
    ],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  // Allow fetching Google Fonts and YouTube embeds
  async headers() {
    return [
      // The camp screens' service worker must be checked for a new version on every visit
      { source: '/camp-sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
