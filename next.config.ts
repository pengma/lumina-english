import type { NextConfig } from "next";

const isCloudBuild = Boolean(
  process.env.CI || process.env.NETLIFY || process.env.VERCEL || process.env.ZEABUR
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 避免 Next.js/Netlify Serverless 打包 msedge-tts 与 ws 时破坏原生 Node WebSocket 握手
  serverExternalPackages: ["msedge-tts", "ws"],
  // 本地生产构建与开发模式隔离目录，避免后台残留 dev 进程覆盖 .next；云端构建使用标准 .next 供 Netlify 等平台识别
  distDir: !isCloudBuild && process.env.NODE_ENV === "production" ? ".next-prod" : ".next",
};

export default nextConfig;
