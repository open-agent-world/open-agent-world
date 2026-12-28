import { existsSync, readFileSync, readdirSync } from 'node:fs';

const avatars = readdirSync('public/assets/agents').filter((dir) =>
  existsSync(`public/assets/agents/${dir}/model.vrm`),
);
const { dances } = JSON.parse(readFileSync('public/assets/market/dances/index.json', 'utf8'));
const availableDances = dances.filter(({ src, audio }) =>
  [src, audio].every((url) => existsSync('public' + decodeURIComponent(url))),
);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_AVATAR_DIRS: avatars.join(','),
    NEXT_PUBLIC_DANCE_IDS: availableDances.map(({ danceId }) => danceId).join(','),
  },
  reactStrictMode: true,
  distDir: process.env.DIVA_DIST_DIR || '.next',
  experimental: { optimizePackageImports: ['@lobehub/ui'] },
  webpack(config) {
    config.module.rules.push({
      test: /\.m?js$/,
      type: 'javascript/auto',
      resolve: { fullySpecified: false },
    });
    return config;
  },
};

export default nextConfig;
