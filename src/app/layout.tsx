import type { Metadata, Viewport } from "next";
import "./globals.css";
import { LearningProvider } from "@/context/LearningContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Lumina English · 极简学术英语学习平台",
  description: "面向初高中生，从中考平滑过渡至雅思的极简英语学习平台",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <LearningProvider>
          <AppShell>{children}</AppShell>
        </LearningProvider>
      </body>
    </html>
  );
}
