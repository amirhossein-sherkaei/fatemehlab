import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Include sharp and its pnpm-managed native binaries in the Vercel Functions.
  serverExternalPackages: ['sharp'],
  outputFileTracingIncludes: {
    '/api/admin/banners/generate-ai': [
      './node_modules/sharp/**/*',
      './node_modules/.pnpm/sharp@0.35.5*/node_modules/sharp/**/*',
      './node_modules/.pnpm/@img+sharp-linux-x64@*/node_modules/@img/sharp-linux-x64/**/*',
      './node_modules/.pnpm/@img+sharp-libvips-linux-x64@*/node_modules/@img/sharp-libvips-linux-x64/**/*',
      './node_modules/.pnpm/@img+sharp-linux-arm64@*/node_modules/@img/sharp-linux-arm64/**/*',
      './node_modules/.pnpm/@img+sharp-libvips-linux-arm64@*/node_modules/@img/sharp-libvips-linux-arm64/**/*',
    ],
    '/api/cron/home-banners': [
      './node_modules/sharp/**/*',
      './node_modules/.pnpm/sharp@0.35.5*/node_modules/sharp/**/*',
      './node_modules/.pnpm/@img+sharp-linux-x64@*/node_modules/@img/sharp-linux-x64/**/*',
      './node_modules/.pnpm/@img+sharp-libvips-linux-x64@*/node_modules/@img/sharp-libvips-linux-x64/**/*',
      './node_modules/.pnpm/@img+sharp-linux-arm64@*/node_modules/@img/sharp-linux-arm64/**/*',
      './node_modules/.pnpm/@img+sharp-libvips-linux-arm64@*/node_modules/@img/sharp-libvips-linux-arm64/**/*',
    ],
  },
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  compress: true,
  poweredByHeader: false,
  images: {
    // Responsive image delivery: AVIF where supported, WebP fallback.
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 604800,
    remotePatterns: [
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com' },
      { protocol: 'https', hostname: 'public.blob.vercel-storage.com' },
      { protocol: 'https', hostname: '*.vercel-storage.com' },
    ],
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/36668862.txt',
          destination: '/36668862.txt',
        },
      ],
    };
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;