# Lumina English

全学段智能英语学习平台，覆盖**小学（一年级～六年级）→ 初中 → 高中 → 雅思**平滑切换，支持中英文双语界面一键切换与全端云端同步，全面适配电脑浏览器、平板与手机端。

## 核心功能

- **首次学段引导与跨端记忆**
  - 新账号注册后首次登录，或已有账号在新设备首次登录时，会先引导选择学习阶段（小学 / 初中 / 高中 / 雅思）并同步保存；进入主页后仍可随时在页面上方切换学段。
  - 小学学段支持选择「我的年级」（一年级～六年级）与「题库范围」（分年级或全部），所有学段、年级、语法分类与语言偏好均支持跨设备同步。
- **中英文双语界面切换**
  - 顶部导航栏支持 `中文 / EN` 一键切换并随账号同步；英文界面下全站菜单、词典释义、语法分类与考点、阅读题型、听力话题、AI 对话模版及错题本均同步英文化。
  - 各学习模块内置高对比度的「一键中文翻译 / Translate」按钮，方便英文沉浸式学习时按需对照中文。
- **五大核心学习模块 + 错题本**
  - **今日任务首页（`/`）**：展示五维学习完成度、累计全勤学习天数（每日完成全部 5 个模块才累计 1 天，中途未登录或未学完不累计也不清零）、五维能力基线、近 14 天热力图与实时月度打卡日历。
  - **单词记忆卡片（`/vocab`）**：基于 FSRS 间隔重复算法，支持自定义词量、随机抽词、小学分年级筛选、教材单元溯源、美/英音朗读、英文词典释义与生词本收藏。
  - **语法专项（`/grammar`）**：按学段与语法分类刷题（自动记住上次选择的分类），提供核心规则解析、雅思句型进阶与 AI 句子拆解。
  - **阅读理解（`/reading`）**：支持左右分栏精读、划词查词与加入生词本、长难句拆解、原文依据句定位及 AI 题库生成。
  - **听力精听（`/listening`）**：支持 0.75x–1.2x 变速播放、单句循环、美/英音切换、盲听开关与关键词挖空听写核对。
  - **AI 情景对话（`/speaking`）**：提供多场景对话模版，支持语音/文字双模交流并实时给出地道表达润色建议。
  - **错题本（`/mistakes`）**：自动汇总语法与阅读错题，支持重练、标记已掌握及移除。
- **账号系统与管理后台**
  - 支持用户名 + 密码注册登录、密保问题自助重置密码及账号安全管理。
  - 提供管理员后台（`/admin`），支持查看用户学习概览与重置用户密码。
- **国内网络与弱网响应优化**
  - 公共只读题库元数据与首页摘要通过服务端 BFF（`/api/content/summary`、`/api/content/pool-meta`）统一聚合，配合服务端内存缓存、HTTP 边缘缓存头与客户端内存缓存，大幅减少跨海往返次数。
  - 单词页按学段动态懒加载单元映射表并静默预取相邻词卡及例句音频，降低首屏体积并提升发音响应速度。

## 技术栈

- **前端框架**：Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS
- **数据库与认证**：Supabase (PostgreSQL + Auth + RLS)
- **AI 能力**：支持 Google Gemini 与 OpenAI 兼容接口（OpenAI / 豆包 Ark / DeepSeek 等）
- **语音合成**：`/api/tts` + 浏览器 Web Speech API

## 目录结构

```text
lumina-english/
├── supabase/migrations/                      # PostgreSQL 迁移脚本（001 ~ 008）
├── scripts/import-content.mjs                # 题库/词库批量导入脚本
├── data-templates/                           # 词库与阅读题库模板
├── src/
│   ├── app/
│   │   ├── page.tsx                          # 首页：今日任务、能力基线、热力图与打卡日历
│   │   ├── login/page.tsx                    # 登录、注册与密保找回密码
│   │   ├── vocab/page.tsx                    # 单词记忆卡片
│   │   ├── grammar/page.tsx                  # 语法专项练习
│   │   ├── reading/page.tsx                  # 阅读理解精读
│   │   ├── listening/page.tsx                # 听力精听与听写
│   │   ├── speaking/page.tsx                 # AI 情景对话
│   │   ├── mistakes/page.tsx                 # 错题本
│   │   ├── admin/page.tsx                    # 管理后台
│   │   └── api/
│   │       ├── ai/                           # AI 解析、翻译、出题、对话与英文释义接口
│   │       ├── auth/                         # 注册、密保与密码管理接口
│   │       ├── admin/                        # 管理员概览与重置密码接口
│   │       ├── content/                      # 首页摘要与题库元数据只读缓存接口
│   │       └── tts/                          # 语音朗读接口
│   ├── components/
│   │   ├── AppShell.tsx                      # 桌面侧边栏、移动端底部导航、生词本抽屉与学段门控
│   │   ├── StageOnboardingGate.tsx           # 首次登录/新设备学段选择引导页
│   │   ├── StudyCalendar.tsx                 # 月度学习打卡日历
│   │   ├── XiaoxueGradeControl.tsx           # 小学年级与题库范围选择器
│   │   └── AccountSecurityModal.tsx          # 修改密码与密保弹窗
│   ├── context/LearningContext.tsx           # 全局账号、学段、语言偏好与学习进度同步
│   ├── lib/
│   │   ├── i18n.ts                           # 中英文双语格式化与翻译映射
│   │   ├── repository.ts                     # Supabase 数据读写与本地回退逻辑
│   │   ├── fsrs.ts                           # FSRS 间隔重复调度算法
│   │   └── xiaoxue-grade.ts                  # 小学年级的规范化与标签工具
│   └── types/learning.ts                     # 核心 TypeScript 类型定义
├── .env.example
└── package.json
```

## 快速启动（本地运行）

1. 进入项目目录并安装依赖：
   ```bash
   cd lumina-english
   npm install
   npm run dev
   ```
2. 浏览器打开 `http://localhost:3000` 即可访问（未配置 Supabase 时自动使用内置示例数据）。

## 环境变量与 Supabase 部署

1. 复制 `.env.example` 为 `.env.local`，按需填写：
   - **Supabase**：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`
   - **AI 服务**：`AI_PROVIDER`、`AI_API_KEY`、`AI_MODEL`（如使用 OpenAI 兼容接口还需配置 `AI_BASE_URL`）
2. 在 Supabase 项目中按顺序执行 `supabase/migrations/` 目录下的迁移脚本（`001` ～ `008`）。
3. 部署上线时，在部署平台配置相同的环境变量即可。

## 常用脚本

```bash
npm run dev           # 启动本地开发服务器
npm run build         # 构建生产版本
npm run lint          # 运行代码检查
npm run import:check  # 校验示例题库导入格式（dry-run）
```
