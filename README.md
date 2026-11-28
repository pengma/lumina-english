# Lumina English

面向初高中学生的极简学术风英语学习平台，支持从**中考冲刺 → 高中进阶 → 雅思备考**平滑切换。

## 目录结构

```text
lumina-english/
├── supabase/migrations/001_init_schema.sql   # PostgreSQL 建表脚本（含阶段枚举、FSRS 进度、RLS）
├── src/
│   ├── app/
│   │   ├── layout.tsx                        # 全局极简布局
│   │   ├── page.tsx                          # 首页：今日任务、能力基线、热力图
│   │   ├── vocab/page.tsx                    # 单词卡片：FSRS 记忆反馈、美英音朗读、快捷键
│   │   ├── reading/page.tsx                  # 阅读理解：左右分栏、划词收藏、长难句拆解、原文定位
│   │   └── api/ai/explain/route.ts           # 按阶段动态切换提示词的 AI 解析接口
│   ├── components/AppShell.tsx               # 侧边栏、阶段切换顶栏、生词本抽屉
│   ├── context/LearningContext.tsx           # 全局阶段与生词本状态
│   ├── data/seed.ts                          # 中考至雅思示例词库与阅读题
│   ├── lib/fsrs.ts                           # 间隔重复调度算法
│   ├── lib/supabase/client.ts                # Supabase 客户端初始化
│   └── types/learning.ts                     # 核心 TypeScript 类型定义
├── .env.example
└── package.json
```

## 快速启动（本地运行）

1. 解压后进入项目目录并安装依赖：
   ```bash
   cd lumina-english
   npm install
   npm run dev
   ```
2. 浏览器打开 `http://localhost:3000` 即可直接体验（未配置 Supabase 时自动使用内置示例数据）。

## 接入 Supabase 与部署上线

1. 在 Supabase 新建项目，打开 **SQL Editor**，粘贴运行 `supabase/migrations/001_init_schema.sql`。
2. 复制 `.env.example` 为 `.env.local`，填入 `NEXT_PUBLIC_SUPABASE_URL` 与 `NEXT_PUBLIC_SUPABASE_ANON_KEY`。
3. 推送代码到 GitHub 后导入 Vercel，配置相同环境变量即可免费上线。
