import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  trailingSlash: true,
  /** @dnd-kit ESM 번들 안정화 (일부 환경에서 webpack factory 오류 방지) */
  transpilePackages: ["@dnd-kit/core", "@dnd-kit/sortable", "@dnd-kit/utilities"],
  images: {
    unoptimized: true,
  },
};

/**
 * `npm run dev:webpack` 만 적용. 기본 `npm run dev`(Turbopack)에서는 webpack 훅을 넣지 않아
 * "Webpack is configured while Turbopack is not" 경고를 피합니다.
 */
if (process.env.USE_WEBPACK_DEV === "1") {
  nextConfig.webpack = (config, { dev }) => {
    if (dev && process.platform === "win32") {
      config.watchOptions = {
        ...config.watchOptions,
        poll: 1000,
        aggregateTimeout: 500,
        ignored: ["**/.next/**", "**/node_modules/**", "**/.git/**"],
      };
    }
    return config;
  };
}

export default nextConfig;
