import path from 'path';
import { fileURLToPath } from 'url';

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    config.resolve.alias['@'] = root;
    return config;
  },
  experimental: {
    serverComponentsExternalPackages: ['tiktok-live-connector', 'protobufjs'],
  },
  async headers() {
    return [
      {
        source: '/games/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
        ],
      },
    ];
  },
};

export default nextConfig;
