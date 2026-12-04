"use client";

import React, { useEffect, useState } from "react";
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
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { STAGE_CONFIG } from "@/data/seed";
import { speakEnglish } from "@/lib/speech";
import { isAdminUser } from "@/lib/username-auth";
import { AccountSecurityModal } from "@/components/AccountSecurityModal";
import type { LearningStage } from "@/types/learning";

const NAV_ITEMS = [
  { href: "/", label: "今日任务", shortLabel: "今日", icon: LayoutGrid },
  { href: "/vocab", label: "单词卡片", shortLabel: "单词", icon: BookMarked },
  { href: "/grammar", label: "语法练习", shortLabel: "语法", icon: PenTool },
  { href: "/reading", label: "阅读理解", shortLabel: "阅读", icon: BookOpen },
  { href: "/listening", label: "听力精听", shortLabel: "听力", icon: Headphones },
  { href: "/speaking", label: "AI 对话", shortLabel: "对话", icon: MessageSquare },
  { href: "/mistakes", label: "错题本", shortLabel: "错题", icon: AlertCircle },
];

const SHORT_STAGE_LABEL: Record<LearningStage, string> = {
  xiaoxue: "小学",
  zhongkao: "初中",
  gaokao: "高中",
  ielts: "雅思",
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
    stage,
    setStage,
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
  } = useLearning();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);

  // 未登录时强制跳转到 /login，不允许免登录使用
  useEffect(() => {
    if (!authLoading && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [authLoading, user, pathname, router]);

  if (pathname === "/login") {
    return <div className="min-h-screen bg-[#f7f7f8]">{children}</div>;
  }

  if (authLoading || !user) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#f7f7f8] text-sm text-gray-500">
        {authLoading ? "正在验证账号登录状态..." : "未登录，正在前往登录页面..."}
      </div>
    );
  }

  const handleSignOut = async () => {
    await signOut();
    router.replace("/login");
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
  const isAdmin = isAdminUser(user.username);
  const pageTitle =
    pathname === "/admin"
      ? "管理后台"
      : NAV_ITEMS.find((n) => n.href === pathname)?.label ?? "学习空间";

  const speak = (text: string) => {
    speakEnglish(text, "en-US");
  };

  return (
    <div className="flex h-dvh w-full max-w-full overflow-hidden bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200/80 bg-slate-100/75 px-3.5 py-5 md:flex">
        <div className="mb-5 flex items-center gap-2.5 px-2">
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 font-serif text-base font-bold text-white shadow-sm shadow-indigo-500/25">
            L
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900">Lumina English</span>
        </div>

        <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          核心学习模块
        </div>
        <nav className="space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            const isDone = statusMap[href];
            const isStarted = startedMap[href];
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                  active
                    ? "border border-indigo-200/80 bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
                {href === "/" ? (
                  <span className="ml-auto rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-600">
                    {doneCount}/5
                  </span>
                ) : isDone ? (
                  <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                    已完成
                  </span>
                ) : isStarted ? (
                  <span className="ml-auto rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">
                    学习中
                  </span>
                ) : null}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              className={`mt-2 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition ${
                pathname === "/admin"
                  ? "border border-indigo-200 bg-indigo-50 text-indigo-700 shadow-sm"
                  : "text-indigo-600 hover:bg-indigo-50/70"
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>管理后台</span>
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
            <span>我的生词本</span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
              {savedWords.length}
            </span>
          </button>

          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
            <div className="min-w-0">
              <div className="truncate font-medium text-gray-800">{user.username}</div>
              <div className="text-[10px] text-emerald-600">云端同步已开启</div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                onClick={() => setSecurityOpen(true)}
                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-indigo-600"
                title="修改密码与密保"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleSignOut}
                className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                title="退出登录"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex w-full min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/90 px-2.5 backdrop-blur-md sm:gap-2 sm:px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-400 sm:gap-2 sm:text-sm md:gap-4">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span className="hidden sm:inline">Lumina</span>
              <span className="hidden sm:inline">/</span>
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
                  {STAGE_CONFIG[key].label}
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
                  <span className="sm:hidden">{SHORT_STAGE_LABEL[key]}</span>
                  <span className="hidden sm:inline">{STAGE_CONFIG[key].label}</span>
                </button>
              ))}
            </div>

            <div
              title="每日学完全部 5 个模块才累计 1 天；中途未登录或未学完不累计，也不清零"
              className="hidden items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 lg:inline-flex"
            >
              <span className={`h-2 w-2 rounded-full ${streakDays > 0 ? "bg-emerald-500" : "bg-gray-300"}`} />
              <span>已连续学习 {streakDays} 天</span>
              <span className="text-gray-300">·</span>
              <span className="font-serif italic text-indigo-600">{getStreakEncouragement(streakDays)}</span>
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
                  title="管理后台"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>后台</span>
                </Link>
              )}
              <button
                onClick={() => setDrawerOpen(true)}
                className="relative inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700"
                title="我的生词本"
              >
                <Bookmark className="h-3.5 w-3.5 text-indigo-600" />
                <span>{savedWords.length}</span>
              </button>
              <button
                onClick={() => setSecurityOpen(true)}
                className="rounded-full border border-gray-200 bg-white p-1.5 text-gray-500 hover:text-indigo-600"
                title="修改密码与密保"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={handleSignOut}
                className="rounded-full border border-gray-200 bg-white p-1.5 text-gray-500 hover:text-gray-800"
                title="退出登录"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-slate-50/70">{children}</main>

        {/* Mobile / Tablet Bottom Navigation Bar */}
        <nav
          aria-label="移动端底部导航"
          className={`grid shrink-0 border-t border-slate-200/80 bg-white/95 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden ${
            isAdmin ? "grid-cols-8" : "grid-cols-7"
          }`}
        >
          {NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => {
            const active = pathname === href;
            const isDone = statusMap[href];
            const isStarted = startedMap[href];
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition ${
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
                <span>{shortLabel}</span>
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold transition ${
                pathname === "/admin" ? "text-indigo-600" : "text-indigo-500 hover:text-indigo-700"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>后台</span>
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
            className="flex h-full w-96 max-w-[90vw] flex-col bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-gray-200 pb-4">
              <div>
                <h3 className="text-base font-semibold">我的生词本</h3>
                <p className="text-xs text-gray-400">已实时同步至你的云端账号</p>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto">
              {savedWords.length === 0 ? (
                <p className="py-10 text-center text-xs text-gray-400">暂无生词，在单词或阅读中点击收藏即可添加。</p>
              ) : (
                savedWords.map((w) => (
                  <div
                    key={w.word}
                    className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 p-3"
                  >
                    <div>
                      <div className="font-serif text-base font-bold text-gray-900">
                        {w.word}{" "}
                        <span className="font-mono text-xs font-normal text-gray-400">{w.ipa}</span>
                      </div>
                      <p className="mt-1 text-xs text-gray-600">{w.meaning}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => speak(w.word)}
                        className="rounded-full border border-gray-200 p-1.5 text-gray-600 hover:border-indigo-500 hover:text-indigo-600"
                        title="朗读"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => removeSavedWord(w.word)}
                        className="rounded-full border border-gray-200 p-1.5 text-gray-400 hover:border-rose-400 hover:text-rose-600"
                        title="移除"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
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
    </div>
  );
}
