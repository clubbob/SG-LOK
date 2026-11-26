import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: true,
  /** @dnd-kit ESM 번들 안정화 (일부 환경에서 webpack factory 오류 방지) */
  transpilePackages: ["@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/utilities"],
  images: {
    unoptimized: true,
  },
  /**
   * Windows(백신·OneDrive·파일 잠금)에서 webpack dev 시 HMR/청크 쓰기가 UNKNOWN(-4094)로
   * 실패하는 경우가 있습니다. 기본은 `npm run dev`(Turbopack). webpack은 `npm run dev:webpack`.
   */
  webpack: (config, { dev }) => {
    if (dev && process.platform === "win32") {
      config.watchOptions = {
        ...config.watchOptions,
        poll: 1000,
        aggregateTimeout: 500,
        ignored: ["**/.next/**", "**/node_modules/**", "**/.git/**"],
      };
    }
    return config;
  },
};

export default nextConfig;
