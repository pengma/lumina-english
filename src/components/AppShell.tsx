"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  BookMarked,
  Bookmark,
  LayoutGrid,
  PenTool,
  Headphones,
  MessageSquare,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  Volume2,
  X,
  LogOut,
  Trash2,
  Languages,
  Search,
  Loader2,
  Sparkles,
  Smartphone,
  Cloud,
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { getStageMeta, hasChinese, stripChineseAnnotations } from "@/lib/i18n";
import {
  formatSpeechProvider,
  setPreferLocalVoice,
  speakEnglish,
  stopSpeaking,
  subscribePreferLocalVoice,
  subscribeSpeechLoading,
  subscribeSpeechProvider,
  type ActiveSpeechProvider,
} from "@/lib/speech";
import { isAdminUser } from "@/lib/username-auth";
import { AccountSecurityModal } from "@/components/AccountSecurityModal";
import { StageOnboardingGate } from "@/components/StageOnboardingGate";
import { VictoryReportModal } from "@/components/VictoryReportModal";
import type { LearningStage } from "@/types/learning";

const NAV_ITEMS = [
  { href: "/", labelZh: "今日任务", labelEn: "Today", shortZh: "今日", shortEn: "Today", icon: LayoutGrid },
  { href: "/vocab", labelZh: "单词卡片", labelEn: "Vocabulary", shortZh: "单词", shortEn: "Vocab", icon: BookMarked },
  { href: "/grammar", labelZh: "语法练习", labelEn: "Grammar", shortZh: "语法", shortEn: "Grammar", icon: PenTool },
  { href: "/reading", labelZh: "阅读理解", labelEn: "Reading", shortZh: "阅读", shortEn: "Read", icon: BookOpen },
  { href: "/listening", labelZh: "听力精听", labelEn: "Listening", shortZh: "听力", shortEn: "Listen", icon: Headphones },
  { href: "/speaking", labelZh: "AI 对话", labelEn: "AI Speaking", shortZh: "对话", shortEn: "Speak", icon: MessageSquare },
  { href: "/mistakes", labelZh: "错题本", labelEn: "Mistakes", shortZh: "错题", shortEn: "Mistakes", icon: AlertCircle },
];

const SHORT_STAGE_LABEL_ZH: Record<LearningStage, string> = {
  xiaoxue: "小学",
  zhongkao: "初中",
  gaokao: "高中",
  ielts: "雅思",
};

const SHORT_STAGE_LABEL_EN: Record<LearningStage, string> = {
  xiaoxue: "Primary",
  zhongkao: "Middle",
  gaokao: "High",
  ielts: "IELTS",
};

function getStreakEncouragement(days: number): string {
  if (days <= 0) return "Start today!";
  if (days <= 2) return "Great start!";
  if (days <= 6) return "Keep going!";
  if (days <= 13) return "Solid habit!";
  if (days <= 29) return "Unstoppable!";
  return "True mastery!";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    authLoading,
    clearMustChangePassword,
    signOut,
    uiLang,
    setUiLang,
    stage,
    setStage,
    stageHydrated,
    needsStageSelection,
    savedWords,
    removeSavedWord,
    vocabDone,
    grammarDone,
    readingDone,
    listeningDone,
    speakingDone,
    vocabStarted,
    grammarStarted,
    readingStarted,
    listeningStarted,
    speakingStarted,
    streakDays,
    consecutiveStreak,
    availableFreezeCards,
  } = useLearning();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [savedWordSearch, setSavedWordSearch] = useState("");
  const [securityOpen, setSecurityOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [speechLoading, setSpeechLoading] = useState(false);
  const [preferLocalVoice, setPreferLocalVoiceState] = useState(false);
  const [speechProvider, setSpeechProvider] = useState<ActiveSpeechProvider | null>(null);
  const [voiceModeToast, setVoiceModeToast] = useState<string | null>(null);

  const isEn = uiLang === "en";
  const isAdmin = isAdminUser(user?.username);
  const speechProviderLabel = preferLocalVoice
    ? isEn
      ? "Local Voice"
      : "本机语音"
    : formatSpeechProvider(speechProvider, isEn);

  useEffect(() => {
    const unsubLoad = subscribeSpeechLoading(setSpeechLoading);
    const unsubLocal = subscribePreferLocalVoice(setPreferLocalVoiceState);
    const unsubProvider = subscribeSpeechProvider(setSpeechProvider);
    return () => {
      unsubLoad();
      unsubLocal();
      unsubProvider();
    };
  }, []);

  useEffect(() => {
    if (!voiceModeToast) return;
    const timer = window.setTimeout(() => setVoiceModeToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [voiceModeToast]);

  useEffect(() => {
    if (!authLoading && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [authLoading, user, pathname, router]);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!pendingHref) return;
    const timer = window.setTimeout(() => setPendingHref(null), 4000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  // 空闲时预加载所有导航路由，保证点击左侧列表或底部栏即刻响应
  useEffect(() => {
    if (authLoading || !user || !stageHydrated || needsStageSelection) return;
    const targets = NAV_ITEMS.map((item) => item.href);
    if (isAdmin) targets.push("/admin");
    const timer = window.setTimeout(() => {
      targets.forEach((href) => {
        if (href !== pathname) router.prefetch(href);
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [authLoading, user, stageHydrated, needsStageSelection, isAdmin, pathname, router]);

  const prefetchRoute = useCallback(
    (href: string) => {
      if (href !== pathname) router.prefetch(href);
    },
    [pathname, router]
  );

  const handleNavIntent = useCallback(
    (href: string) => {
      if (href === pathname) return;
      stopSpeaking();
      setPendingHref(href);
    },
    [pathname]
  );

  if (pathname === "/login") {
    return <div className="min-h-dvh bg-[#f7f7f8]">{children}</div>;
  }

  if (authLoading || !user || !stageHydrated) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#f7f7f8] px-4 text-center text-sm text-gray-500">
        {authLoading
          ? isEn
            ? "Verifying account session..."
            : "正在验证账号登录状态..."
          : !user
          ? isEn
            ? "Not signed in, redirecting to login..."
            : "未登录，正在前往登录页面..."
          : isEn
          ? "Syncing your learning preferences..."
          : "正在同步你的学习偏好..."}
      </div>
    );
  }

  if (needsStageSelection) {
    return (
      <>
        <StageOnboardingGate />
        <AccountSecurityModal
          open={Boolean(user.mustChangePassword) || securityOpen}
          forcedReset={Boolean(user.mustChangePassword)}
          onClose={() => setSecurityOpen(false)}
          onPasswordChanged={clearMustChangePassword}
        />
      </>
    );
  }

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/login");
    } finally {
      setSigningOut(false);
    }
  };

  const statusMap: Record<string, boolean> = {
    "/vocab": vocabDone,
    "/grammar": grammarDone,
    "/reading": readingDone,
    "/listening": listeningDone,
    "/speaking": speakingDone,
  };

  const startedMap: Record<string, boolean> = {
    "/vocab": vocabStarted,
    "/grammar": grammarStarted,
    "/reading": readingStarted,
    "/listening": listeningStarted,
    "/speaking": speakingStarted,
  };

  const doneCount = Object.values(statusMap).filter(Boolean).length;
  const activePath = pendingHref || pathname;
  const matchedNav = NAV_ITEMS.find((n) => n.href === activePath);
  const pageTitle =
    pathname === "/admin"
      ? isEn
        ? "Admin"
        : "管理后台"
      : matchedNav
      ? isEn
        ? matchedNav.labelEn
        : matchedNav.labelZh
      : isEn
      ? "Workspace"
      : "学习空间";

  const speak = (text: string) => {
    speakEnglish(text, "en-US");
  };

  const toggleUiLang = () => {
    setUiLang(isEn ? "zh" : "en");
  };

  const handleToggleLocalVoice = () => {
    const next = !preferLocalVoice;
    stopSpeaking();
    setPreferLocalVoice(next);
    setVoiceModeToast(
      next
        ? isEn
          ? "Local HD Voice enabled (0-latency offline; on iPad, download Enhanced English voices in Settings → Accessibility → Spoken Content)"
          : "已开启「本机高清语音」（0 延迟离线可用；iPad 可在 设置→辅助功能→朗读内容 下载增强版英语人声）"
        : isEn
        ? "Switched to Cloud Voice (with offline IndexedDB cache)"
        : "已切换为「云端语音」（听过的音频会自动持久化缓存，刷新秒播）"
    );
  };

  const handleStartSavedVocabQuiz = () => {
    if (savedWords.length === 0) return;
    setDrawerOpen(false);
    if (pathname === "/vocab") {
      window.dispatchEvent(new CustomEvent("lumina:start-saved-vocab"));
    } else {
      stopSpeaking();
      setPendingHref("/vocab");
      router.push("/vocab?mode=saved");
    }
  };

  return (
    <div className="flex h-dvh w-full max-w-full overflow-hidden bg-slate-50 text-slate-900">
      {/* Desktop / iPad Sidebar */}
      <aside className="hidden w-52 shrink-0 flex-col overflow-y-auto overscroll-y-contain border-r border-slate-200/80 bg-slate-100/75 py-4 pr-3 pl-[max(0.75rem,env(safe-area-inset-left))] md:flex lg:w-60 lg:px-3.5 lg:py-5">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 font-serif text-base font-bold text-white shadow-sm shadow-indigo-500/25">
            L
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900">Lumina English</span>
        </div>

        <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          {isEn ? "Learning Modules" : "核心学习模块"}
        </div>
        <nav className="space-y-1">
          {NAV_ITEMS.map(({ href, labelZh, labelEn, icon: Icon }) => {
            const active = activePath === href;
            const isPending = pendingHref === href && pathname !== href;
            const isDone = statusMap[href];
            const isStarted = startedMap[href];
            return (
              <Link
                key={href}
                href={href}
                prefetch={true}
                onMouseEnter={() => prefetchRoute(href)}
                onTouchStart={() => prefetchRoute(href)}
                onFocus={() => prefetchRoute(href)}
                onClick={() => handleNavIntent(href)}
                className={`flex min-h-[40px] items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition active:scale-[0.99] ${
                  active
                    ? "border border-indigo-200/80 bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isPending ? "animate-pulse text-indigo-600" : ""}`} />
                <span>{isEn ? labelEn : labelZh}</span>
                {href === "/" ? (
                  <span className="ml-auto rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-600">
                    {doneCount}/5
                  </span>
                ) : isDone ? (
                  <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                    {isEn ? "Done" : "已完成"}
                  </span>
                ) : isStarted ? (
                  <span className="ml-auto rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">
                    {isEn ? "Active" : "学习中"}
                  </span>
                ) : null}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              prefetch={true}
              onMouseEnter={() => prefetchRoute("/admin")}
              onTouchStart={() => prefetchRoute("/admin")}
              onFocus={() => prefetchRoute("/admin")}
              onClick={() => handleNavIntent("/admin")}
              className={`mt-2 flex min-h-[40px] items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition active:scale-[0.99] ${
                activePath === "/admin"
                  ? "border border-indigo-200 bg-indigo-50 text-indigo-700 shadow-sm"
                  : "text-indigo-600 hover:bg-indigo-50/70"
              }`}
            >
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${
                  pendingHref === "/admin" && pathname !== "/admin" ? "animate-pulse" : ""
                }`}
              />
              <span>{isEn ? "Admin Console" : "管理后台"}</span>
              <span className="ml-auto rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                Admin
              </span>
            </Link>
          )}
        </nav>

        <div className="mt-auto space-y-2 border-t border-gray-200 pt-3.5">
          <button
            onClick={() => setDrawerOpen(true)}
            className="flex w-full items-center justify-between rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-[13px] font-medium text-gray-800 transition hover:border-gray-300"
          >
            <span>{isEn ? "Vocabulary Book" : "我的生词本"}</span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
              {savedWords.length}
            </span>
          </button>

          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="truncate font-medium text-gray-800">{user.username}</div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                onClick={() => setSecurityOpen(true)}
                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-indigo-600"
                title={isEn ? "Account Security" : "修改密码与密保"}
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleSignOut}
                disabled={signingOut}
                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
                title={signingOut ? (isEn ? "Syncing & signing out..." : "正在同步进度并退出...") : isEn ? "Sign Out" : "退出登录"}
              >
                <LogOut className={`h-3.5 w-3.5 ${signingOut ? "animate-pulse text-indigo-600" : ""}`} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative flex w-full min-w-0 flex-1 flex-col">
        {pendingHref && pendingHref !== pathname && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 right-0 left-0 z-40 h-0.5 overflow-hidden bg-indigo-100"
          >
            <div className="h-full w-2/3 animate-pulse rounded-r-full bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-600" />
          </div>
        )}
        <header className="flex min-h-14 shrink-0 items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/90 pt-[env(safe-area-inset-top)] pr-[max(0.625rem,env(safe-area-inset-right))] pl-[max(0.625rem,env(safe-area-inset-left))] backdrop-blur-md sm:gap-2 sm:px-4 md:px-5 lg:px-6">
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-400 sm:gap-2 sm:text-sm md:gap-3 lg:gap-4">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span className="hidden lg:inline">Lumina</span>
              <span className="hidden lg:inline">/</span>
              <strong className="truncate font-semibold text-slate-900">{pageTitle}</strong>
            </div>

            <div className="hidden shrink-0 rounded-full border border-slate-200/80 bg-slate-100/80 p-0.5 md:inline-flex">
              {(["xiaoxue", "zhongkao", "gaokao", "ielts"] as LearningStage[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setStage(key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    stage === key
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {getStageMeta(key, uiLang).label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2 md:gap-3">
            <div className="inline-flex rounded-full border border-slate-200/80 bg-slate-100/80 p-0.5 md:hidden">
              {(["xiaoxue", "zhongkao", "gaokao", "ielts"] as LearningStage[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setStage(key)}
                  className={`rounded-full px-1.5 py-1 text-[11px] font-medium transition sm:px-3 sm:text-xs ${
                    stage === key
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  <span className="sm:hidden">
                    {isEn ? SHORT_STAGE_LABEL_EN[key] : SHORT_STAGE_LABEL_ZH[key]}
                  </span>
                  <span className="hidden sm:inline">{getStageMeta(key, uiLang).label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleToggleLocalVoice}
              title={
                preferLocalVoice
                  ? isEn
                    ? "Local HD Voice ON (iPad Recommended) — click to switch to Cloud Voice"
                    : "当前：本机高清语音（iPad 推荐，0 延迟）— 点击切回云端语音"
                  : isEn
                  ? "Cloud Voice (with IndexedDB cache) — click to enable Local HD Voice (iPad Recommended)"
                  : "当前：云端语音（含本地持久缓存）— 点击开启本机高清语音（iPad 推荐）"
              }
              className={`inline-flex touch-manipulation items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium shadow-xs transition sm:px-2.5 sm:text-xs ${
                preferLocalVoice
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70"
                  : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
              }`}
            >
              {preferLocalVoice ? (
                <Smartphone className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Cloud className="h-3.5 w-3.5 text-indigo-500" />
              )}
              <span className="hidden sm:inline">
                {preferLocalVoice
                  ? isEn
                    ? "Local HD"
                    : "本机语音"
                  : isEn
                  ? "Cloud TTS"
                  : "云端语音"}
              </span>
            </button>

            {speechProviderLabel && (
              <span
                title={
                  isEn
                    ? `Current voice engine: ${speechProviderLabel}`
                    : `当前语音来源：${speechProviderLabel}`
                }
                className={`inline-flex max-w-[116px] items-center truncate rounded-full border px-2 py-0.5 text-[11px] font-medium sm:max-w-none sm:px-2.5 ${
                  speechProvider?.provider.startsWith("volcengine")
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : speechProvider?.provider.startsWith("edge-") ||
                      speechProvider?.provider.startsWith("azure-")
                    ? "border-sky-200 bg-sky-50 text-sky-700"
                    : speechProvider?.provider.startsWith("fallback-")
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                <span className="truncate">
                  {isEn ? `Voice: ${speechProviderLabel}` : `语音：${speechProviderLabel}`}
                </span>
              </span>
            )}

            <button
              type="button"
              onClick={toggleUiLang}
              title={isEn ? "切换为中文界面" : "Switch to English UI"}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 shadow-xs transition hover:border-indigo-300 hover:text-indigo-700 sm:px-2.5 sm:text-xs"
            >
              <Languages className="h-3.5 w-3.5 text-indigo-600" />
              <span>{isEn ? "中文" : "EN"}</span>
            </button>

            <div
              title={
                isEn
                  ? `Consecutive streak: ${consecutiveStreak}d · Total full days: ${streakDays} · Freeze Shields: ${availableFreezeCards}`
                  : `当前连胜 ${consecutiveStreak} 天 · 历史累计全勤 ${streakDays} 天 · 断签保护卡 ×${availableFreezeCards}`
              }
              className="hidden items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 lg:inline-flex"
            >
              <span className={`h-2 w-2 rounded-full ${consecutiveStreak > 0 ? "bg-emerald-500" : "bg-gray-300"}`} />
              <span>{isEn ? `${consecutiveStreak}-day streak` : `连胜 ${consecutiveStreak} 天`}</span>
              {availableFreezeCards > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                  <ShieldCheck className="h-3 w-3" />
                  ×{availableFreezeCards}
                </span>
              )}
              <span className="text-gray-300">·</span>
              <span className="font-serif italic text-indigo-600">{getStreakEncouragement(consecutiveStreak)}</span>
            </div>

            {/* 移动端/平板端：管理员、生词本与退出登录快捷入口 */}
            <div className="flex items-center gap-1 md:hidden">
              {isAdmin && (
                <Link
                  href="/admin"
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${
                    pathname === "/admin"
                      ? "border-indigo-400 bg-indigo-50 text-indigo-700"
                      : "border-indigo-200 bg-indigo-50/70 text-indigo-700"
                  }`}
                  title={isEn ? "Admin Console" : "管理后台"}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{isEn ? "Admin" : "后台"}</span>
                </Link>
              )}
              <button
                onClick={() => setDrawerOpen(true)}
                className="relative inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700"
                title={isEn ? "Vocabulary Book" : "我的生词本"}
              >
                <Bookmark className="h-3.5 w-3.5 text-indigo-600" />
                <span>{savedWords.length}</span>
              </button>
              <button
                onClick={() => setSecurityOpen(true)}
                className="rounded-full border border-gray-200 bg-white p-1.5 text-gray-500 hover:text-indigo-600"
                title={isEn ? "Account Security" : "修改密码与密保"}
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleSignOut}
                disabled={signingOut}
                className="rounded-full border border-gray-200 bg-white p-1.5 text-gray-500 hover:text-gray-800 disabled:opacity-50"
                title={signingOut ? (isEn ? "Syncing & signing out..." : "正在同步进度并退出...") : isEn ? "Sign Out" : "退出登录"}
              >
                <LogOut className={`h-3.5 w-3.5 ${signingOut ? "animate-pulse text-indigo-600" : ""}`} />
              </button>
            </div>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-slate-50/70">
          {children}
        </main>

        {/* Mobile / Tablet Bottom Navigation Bar */}
        <nav
          aria-label={isEn ? "Mobile bottom navigation" : "移动端底部导航"}
          className={`grid shrink-0 border-t border-slate-200/80 bg-white/95 pt-1 pr-[env(safe-area-inset-right)] pb-[max(0.35rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] backdrop-blur-md md:hidden ${
            isAdmin ? "grid-cols-8" : "grid-cols-7"
          }`}
        >
          {NAV_ITEMS.map(({ href, shortZh, shortEn, icon: Icon }) => {
            const active = activePath === href;
            const isDone = statusMap[href];
            const isStarted = startedMap[href];
            return (
              <Link
                key={href}
                href={href}
                prefetch={true}
                onTouchStart={() => prefetchRoute(href)}
                onClick={() => handleNavIntent(href)}
                className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium transition active:scale-95 sm:text-[11px] ${
                  active ? "text-indigo-600" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                <div className="relative">
                  <Icon className="h-4 w-4" />
                  {isDone ? (
                    <span className="absolute -top-0.5 -right-1 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  ) : isStarted ? (
                    <span className="absolute -top-0.5 -right-1 h-1.5 w-1.5 rounded-full bg-amber-400" />
                  ) : null}
                </div>
                <span className="max-w-full truncate">{isEn ? shortEn : shortZh}</span>
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              prefetch={true}
              onTouchStart={() => prefetchRoute("/admin")}
              onClick={() => handleNavIntent("/admin")}
              className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-semibold transition active:scale-95 sm:text-[11px] ${
                activePath === "/admin" ? "text-indigo-600" : "text-indigo-500 hover:text-indigo-700"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              <span className="max-w-full truncate">{isEn ? "Admin" : "后台"}</span>
            </Link>
          )}
        </nav>
      </div>

      {/* Saved Words Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-gray-900/20"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-96 max-w-[90vw] flex-col bg-white px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-gray-200 pb-4">
              <div>
                <h3 className="text-base font-semibold">{isEn ? "Vocabulary Book" : "我的生词本"}</h3>
                <p className="text-xs text-gray-400">
                  {isEn ? "Synced in real time to your cloud account" : "已实时同步至你的云端账号"}
                </p>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {savedWords.length > 0 && (
              <button
                type="button"
                onClick={handleStartSavedVocabQuiz}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:from-indigo-500 hover:to-violet-500 active:scale-[0.99]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {isEn
                    ? `Quiz Saved Words (${savedWords.length})`
                    : `用生词本开启抽测复习（${savedWords.length} 词）`}
                </span>
              </button>
            )}

            {savedWords.length >= 6 && (
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={savedWordSearch}
                  onChange={(e) => setSavedWordSearch(e.target.value)}
                  placeholder={isEn ? "Search saved words..." : "搜索生词或释义..."}
                  className="h-9 w-full rounded-lg border border-gray-200 bg-slate-50 pr-8 pl-8 text-xs outline-none focus:border-indigo-400 focus:bg-white"
                />
                {savedWordSearch && (
                  <button
                    type="button"
                    onClick={() => setSavedWordSearch("")}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-600"
                    aria-label={isEn ? "Clear search" : "清空搜索"}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 space-y-2.5 overflow-y-auto">
              {(() => {
                const kw = savedWordSearch.trim().toLowerCase();
                const visibleWords = kw
                  ? savedWords.filter(
                      (w) =>
                        w.word.toLowerCase().includes(kw) ||
                        w.meaning.toLowerCase().includes(kw)
                    )
                  : savedWords;
                if (savedWords.length === 0) {
                  return (
                    <p className="py-10 text-center text-xs text-gray-400">
                      {isEn
                        ? "No saved words yet. Bookmark words in Vocabulary or Reading."
                        : "暂无生词，在单词或阅读中点击收藏即可添加。"}
                    </p>
                  );
                }
                if (visibleWords.length === 0) {
                  return (
                    <p className="py-10 text-center text-xs text-gray-400">
                      {isEn ? "No matching words found." : "未找到匹配的生词。"}
                    </p>
                  );
                }
                return visibleWords.map((w) => (
                  <div
                    key={w.word}
                    className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 p-3"
                  >
                    <div>
                      <div className="font-serif text-base font-bold text-gray-900">
                        {w.word}{" "}
                        <span className="font-mono text-xs font-normal text-gray-400">{w.ipa}</span>
                      </div>
                      <p className="mt-1 text-xs text-gray-600">
                        {isEn && hasChinese(w.meaning)
                          ? stripChineseAnnotations(w.meaning) || "Saved vocabulary item"
                          : w.meaning}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => speak(w.word)}
                        className="rounded-full border border-gray-200 p-1.5 text-gray-600 hover:border-indigo-500 hover:text-indigo-600"
                        title={isEn ? "Pronounce" : "朗读"}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => removeSavedWord(w.word)}
                        className="rounded-full border border-gray-200 p-1.5 text-gray-400 hover:border-rose-400 hover:text-rose-600"
                        title={isEn ? "Remove" : "移除"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}

      <AccountSecurityModal
        open={Boolean(user.mustChangePassword) || securityOpen}
        forcedReset={Boolean(user.mustChangePassword)}
        onClose={() => setSecurityOpen(false)}
        onPasswordChanged={clearMustChangePassword}
      />

      {voiceModeToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-4 z-50 mx-auto max-w-md rounded-2xl border border-emerald-200 bg-white/95 px-4 py-2.5 text-center text-xs font-medium text-slate-800 shadow-lg backdrop-blur-md md:right-6 md:bottom-16 md:left-auto"
        >
          {voiceModeToast}
        </div>
      )}

      {speechLoading && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-indigo-700 shadow-lg backdrop-blur-md md:right-6 md:bottom-5"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
          <span>{isEn ? "Loading neural voice..." : "正在加载神经语音..."}</span>
        </div>
      )}

      <VictoryReportModal />
    </div>
  );
}
