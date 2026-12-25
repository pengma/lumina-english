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
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { getStageMeta, hasChinese, stripChineseAnnotations } from "@/lib/i18n";
import {
  clearSpeechUnavailable,
  formatSpeechProvider,
  speakEnglish,
  stopSpeaking,
  subscribeSpeechLoading,
  subscribeSpeechProvider,
  subscribeSpeechUnavailable,
  type ActiveSpeechProvider,
} from "@/lib/speech";
import { AccountSecurityModal } from "@/components/AccountSecurityModal";
import { StageOnboardingGate } from "@/components/StageOnboardingGate";
import { VictoryReportModal } from "@/components/VictoryReportModal";
import { XiaoxueGradeControl } from "@/components/XiaoxueGradeControl";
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
  const [speechUnavailable, setSpeechUnavailable] = useState(false);
  const [activeProvider, setActiveProvider] = useState<ActiveSpeechProvider | null>(null);
  const [lastProvider, setLastProvider] = useState<ActiveSpeechProvider | null>(null);
  const [showSpeechProviderBadge, setShowSpeechProviderBadge] = useState(false);

  const isEn = uiLang === "en";
  const isAdmin = Boolean(user?.isAdmin);

  useEffect(() => {
    const unsubLoad = subscribeSpeechLoading(setSpeechLoading);
    const unsubUnavailable = subscribeSpeechUnavailable(setSpeechUnavailable);
    const unsubProvider = subscribeSpeechProvider((info) => {
      setActiveProvider(info);
      if (info) setLastProvider(info);
    });
    return () => {
      unsubLoad();
      unsubUnavailable();
      unsubProvider();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const SETTINGS_CACHE_KEY = "lumina_app_settings_v1";
    const SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000;

    const loadGlobalSettings = async () => {
      try {
        const cachedRaw = window.sessionStorage.getItem(SETTINGS_CACHE_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as {
            showSpeechProviderBadge?: boolean;
            expiresAt?: number;
          };
          if (typeof parsed.expiresAt === "number" && parsed.expiresAt > Date.now()) {
            if (!cancelled) {
              setShowSpeechProviderBadge(Boolean(parsed.showSpeechProviderBadge));
            }
            return;
          }
        }
      } catch {
        // ignore storage errors
      }
      try {
        const res = await fetch("/api/app-settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { showSpeechProviderBadge?: boolean };
        const enabled = Boolean(data.showSpeechProviderBadge);
        try {
          window.sessionStorage.setItem(
            SETTINGS_CACHE_KEY,
            JSON.stringify({
              showSpeechProviderBadge: enabled,
              expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
            })
          );
        } catch {
          // ignore storage errors
        }
        if (!cancelled) {
          setShowSpeechProviderBadge(enabled);
        }
      } catch {
        // Keep default false
      }
    };
    void loadGlobalSettings();

    const onSettingsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ showSpeechProviderBadge?: boolean }>).detail;
      if (detail && typeof detail.showSpeechProviderBadge === "boolean") {
        setShowSpeechProviderBadge(detail.showSpeechProviderBadge);
        try {
          window.sessionStorage.setItem(
            SETTINGS_CACHE_KEY,
            JSON.stringify({
              showSpeechProviderBadge: detail.showSpeechProviderBadge,
              expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
            })
          );
        } catch {
          // ignore storage errors
        }
      }
    };
    window.addEventListener("lumina:app-settings-changed", onSettingsChanged);
    return () => {
      cancelled = true;
      window.removeEventListener("lumina:app-settings-changed", onSettingsChanged);
    };
  }, []);

  useEffect(() => {
    if (!speechUnavailable) return;
    const timer = window.setTimeout(() => clearSpeechUnavailable(), 4500);
    return () => window.clearTimeout(timer);
  }, [speechUnavailable]);

  useEffect(() => {
    if (!lastProvider || activeProvider || speechLoading) return;
    const timer = window.setTimeout(() => setLastProvider(null), 1500);
    return () => window.clearTimeout(timer);
  }, [lastProvider, activeProvider, speechLoading]);

  useEffect(() => {
    if (!authLoading && !user && pathname !== "/login") {
      router.replace("/login");
      return;
    }
    if (!authLoading && user && !isAdmin && pathname === "/admin") {
      router.replace("/");
    }
  }, [authLoading, user, isAdmin, pathname, router]);

  useEffect(() => {
    setPendingHref(null);
    setLastProvider(null);
  }, [pathname]);

  // 自动检测页面右下角是否存在平台注入的悬浮徽章（例如 Netlify 免费版「Powered by Netlify」），
  // 存在时动态设置 --netlify-badge-offset 以精确避让，升级关闭徽章或本地/其他平台部署时自动回落为 0px（零多余空白）。
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const IGNORED_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "NOSCRIPT", "TEMPLATE", "NEXTJS-PORTAL"]);
    let rafId: number | null = null;
    let lastApplied = "";

    const isVisibleElement = (el: Element): boolean => {
      try {
        const style = window.getComputedStyle(el);
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          parseFloat(style.opacity || "1") > 0.05
        );
      } catch {
        return false;
      }
    };

    const hasNetlifySignal = (el: Element): boolean => {
      const tag = el.tagName || "";
      const id = el.id || "";
      const cls = typeof el.className === "string" ? el.className : "";
      const aria = el.getAttribute("aria-label") || "";
      const title = el.getAttribute("title") || "";
      const href = el.getAttribute("href") || "";
      const src = el.getAttribute("src") || "";
      if (/netlify/i.test(`${tag} ${id} ${cls} ${aria} ${title} ${href} ${src}`)) {
        return true;
      }
      if (el.hasAttribute("data-netlify") || el.hasAttribute("data-netlify-badge")) {
        return true;
      }
      const txt = (el.textContent || "").trim();
      if (txt.length > 0 && txt.length <= 80 && /powered\s+by\s+netlify/i.test(txt)) {
        return true;
      }
      return false;
    };

    const measureNetlifyBadgeOffset = (): number => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      if (vh <= 0 || vw <= 0) return 0;

      const appRoot = document.querySelector("[data-lumina-root='true']");
      let maxOffset = 0;

      const inspectNode = (node: Element, isExternalToApp: boolean) => {
        if (IGNORED_TAGS.has(node.tagName)) return;
        if (!isVisibleElement(node)) return;

        const rect = node.getBoundingClientRect();
        const isReasonableSize =
          rect.width >= 60 && rect.width <= 420 && rect.height >= 18 && rect.height <= 110;
        const isNearBottom = rect.bottom >= vh - 64 && rect.top >= vh - 160 && rect.top < vh;

        if (isReasonableSize && isNearBottom) {
          const explicitSignal = hasNetlifySignal(node);
          let isFixedBottomRight = false;
          if (isExternalToApp && !explicitSignal) {
            try {
              const pos = window.getComputedStyle(node).position;
              isFixedBottomRight = pos === "fixed" && rect.right >= vw - 64;
            } catch {
              isFixedBottomRight = false;
            }
          }
          if (explicitSignal || isFixedBottomRight) {
            const occupied = Math.min(96, Math.max(52, Math.ceil(vh - rect.top) + 10));
            if (occupied > maxOffset) maxOffset = occupied;
          }
        }
      };

      const walkExternalSubtree = (root: Element) => {
        const queue: Element[] = [root];
        let visited = 0;
        while (queue.length > 0 && visited < 28) {
          const cur = queue.shift()!;
          visited += 1;
          inspectNode(cur, true);
          if (cur.shadowRoot) {
            Array.from(cur.shadowRoot.children).forEach((child) => queue.push(child));
          }
          if (cur.children.length > 0) {
            Array.from(cur.children).forEach((child) => queue.push(child));
          }
        }
      };

      // 1. 扫描挂载在 document.body 下、位于应用根节点之外的第三方节点
      Array.from(document.body.children).forEach((child) => {
        if (IGNORED_TAGS.has(child.tagName)) return;
        if (appRoot && (child === appRoot || child.contains(appRoot))) return;
        walkExternalSubtree(child);
      });

      // 2. 兜底扫描明确带有 Netlify 特征的链接或 iframe
      if (maxOffset === 0) {
        document
          .querySelectorAll(
            'a[href*="netlify" i], iframe[src*="netlify" i], [id*="netlify" i], [class*="netlify" i], [data-netlify-badge]'
          )
          .forEach((el) => {
            if (appRoot && appRoot.contains(el)) return;
            inspectNode(el, true);
          });
      }

      return maxOffset;
    };

    const applyOffset = () => {
      const next = measureNetlifyBadgeOffset();
      const val = next > 0 ? `${next}px` : "0px";
      if (val !== lastApplied) {
        lastApplied = val;
        document.documentElement.style.setProperty("--netlify-badge-offset", val);
      }
    };

    const scheduleApply = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applyOffset();
      });
    };

    applyOffset();
    const timers = [300, 1200, 3000].map((ms) => window.setTimeout(applyOffset, ms));

    const observer = new MutationObserver(scheduleApply);
    observer.observe(document.body, { childList: true });

    window.addEventListener("resize", scheduleApply);
    window.addEventListener("orientationchange", scheduleApply);

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", scheduleApply);
      window.removeEventListener("orientationchange", scheduleApply);
    };
  }, []);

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
    return (
      <div data-lumina-root="true" className="min-h-dvh bg-[#f7f7f8]">
        {children}
      </div>
    );
  }

  if (authLoading || !user || !stageHydrated || (!isAdmin && pathname === "/admin")) {
    return (
      <div
        data-lumina-root="true"
        className="flex h-dvh items-center justify-center bg-[#f7f7f8] px-4 text-center text-sm text-gray-500"
      >
        {authLoading
          ? isEn
            ? "Verifying account session..."
            : "正在验证账号登录状态..."
          : !user
          ? isEn
            ? "Not signed in, redirecting to login..."
            : "未登录，正在前往登录页面..."
          : !isAdmin && pathname === "/admin"
          ? isEn
            ? "Redirecting to Dashboard..."
            : "正在前往今日学习主页..."
          : isEn
          ? "Syncing your learning preferences..."
          : "正在同步你的学习偏好..."}
      </div>
    );
  }

  if (needsStageSelection) {
    return (
      <div data-lumina-root="true">
        <StageOnboardingGate />
        <AccountSecurityModal
          open={Boolean(user.mustChangePassword) || securityOpen}
          forcedReset={Boolean(user.mustChangePassword)}
          onClose={() => setSecurityOpen(false)}
          onPasswordChanged={clearMustChangePassword}
        />
      </div>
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
    <div
      data-lumina-root="true"
      className="flex h-dvh w-full max-w-full overflow-hidden bg-slate-50 text-slate-900"
    >
      {/* Desktop / iPad Sidebar */}
      <aside className="hidden w-48 shrink-0 flex-col overflow-y-auto overscroll-y-contain border-r border-slate-200/80 bg-slate-100/75 pt-[max(1rem,env(safe-area-inset-top))] pr-2.5 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(0.625rem,env(safe-area-inset-left))] md:flex lg:w-56 lg:pt-[max(1.25rem,env(safe-area-inset-top))] lg:pr-3 lg:pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:pl-[max(0.75rem,env(safe-area-inset-left))] xl:w-60 xl:pr-3.5 xl:pl-[max(0.875rem,env(safe-area-inset-left))]">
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
        <header className="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-1.5 gap-y-1 border-b border-slate-200/80 bg-white/90 py-1.5 pt-[max(0.35rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))] backdrop-blur-md sm:min-h-14 sm:gap-x-2 sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] md:pr-[max(1.25rem,env(safe-area-inset-right))] md:pl-5 lg:pr-[max(1.5rem,env(safe-area-inset-right))] lg:pl-6 [@media(max-height:480px)]:min-h-10 [@media(max-height:480px)]:py-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-400 sm:gap-2 sm:text-sm md:gap-2.5">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span className="hidden xl:inline">Lumina</span>
              <span className="hidden xl:inline">/</span>
              <strong className="truncate font-semibold text-slate-900">{pageTitle}</strong>
            </div>

            <div className="hidden shrink-0 rounded-full border border-slate-200/80 bg-slate-100/80 p-0.5 md:inline-flex">
              {(["xiaoxue", "zhongkao", "gaokao", "ielts"] as LearningStage[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setStage(key)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition lg:px-3 ${
                    stage === key
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {getStageMeta(key, uiLang).label}
                </button>
              ))}
            </div>

            {(stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao") && pathname !== "/admin" && (
              <XiaoxueGradeControl compact className="hidden lg:inline-flex" />
            )}
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2 md:gap-2.5">
            <div className="inline-flex shrink-0 rounded-full border border-slate-200/80 bg-slate-100/80 p-0.5 md:hidden">
              {(["xiaoxue", "zhongkao", "gaokao", "ielts"] as LearningStage[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setStage(key)}
                  className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-medium transition min-[380px]:py-1 min-[380px]:text-[11px] sm:px-3 sm:text-xs ${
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
              onClick={toggleUiLang}
              title={isEn ? "切换为中文界面" : "Switch to English UI"}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-700 min-[380px]:px-2 min-[380px]:text-[11px] sm:px-2.5 sm:text-xs"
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
              className="hidden items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-600 xl:inline-flex"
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

            {/* 移动端/折叠屏竖屏：生词本与账号快捷入口（管理后台已在顶部导航栏提供） */}
            <div className="flex shrink-0 items-center gap-1 md:hidden">
              <button
                onClick={() => setDrawerOpen(true)}
                className="relative inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-1.5 py-1 text-[11px] font-medium text-gray-700 min-[380px]:px-2 min-[380px]:text-xs"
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

        {/* Mobile / Foldable Unfolded-Portrait Top Navigation Bar */}
        <nav
          aria-label={isEn ? "Mobile navigation" : "移动端导航"}
          className={`grid shrink-0 border-b border-slate-200/80 bg-white/95 px-0.5 py-1 pr-[max(0.25rem,env(safe-area-inset-right))] pl-[max(0.25rem,env(safe-area-inset-left))] backdrop-blur-md sm:px-2 md:hidden [@media(max-height:480px)]:py-0.5 ${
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
                className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1 text-[9.5px] font-medium transition active:scale-95 min-[375px]:text-[10px] sm:flex-row sm:gap-1.5 sm:py-1.5 sm:text-xs [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-1 [@media(max-height:480px)]:py-1 ${
                  active ? "bg-indigo-50/90 font-semibold text-indigo-700" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                <div className="relative shrink-0">
                  <Icon className="h-3.5 w-3.5 min-[375px]:h-4 min-[375px]:w-4" />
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
              className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1 text-[9.5px] font-semibold transition active:scale-95 min-[375px]:text-[10px] sm:flex-row sm:gap-1.5 sm:py-1.5 sm:text-xs [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:gap-1 [@media(max-height:480px)]:py-1 ${
                activePath === "/admin"
                  ? "bg-indigo-50/90 text-indigo-700"
                  : "text-indigo-500 hover:text-indigo-700"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 min-[375px]:h-4 min-[375px]:w-4" />
              <span className="max-w-full truncate">{isEn ? "Admin" : "后台"}</span>
            </Link>
          )}
        </nav>

        {(stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao") && pathname !== "/admin" && (
          <div className="shrink-0 border-b border-indigo-100/90 bg-white/95 px-2.5 py-1.5 pr-[max(0.625rem,env(safe-area-inset-right))] pl-[max(0.625rem,env(safe-area-inset-left))] sm:px-4 md:px-5 lg:hidden [@media(max-height:480px)]:py-1">
            <XiaoxueGradeControl className="mx-auto max-w-6xl" />
          </div>
        )}

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <main className="w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-slate-50/70 pr-[env(safe-area-inset-right)] pb-[max(var(--netlify-badge-offset,0px),env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] md:pl-0">
            {children}
          </main>

          {showSpeechProviderBadge && lastProvider && !speechUnavailable && (
            <div
              role="status"
              aria-live="polite"
              className={`absolute top-2.5 left-1/2 z-40 inline-flex max-w-[calc(100%-1.25rem)] -translate-x-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium shadow-sm backdrop-blur-md transition-all md:right-5 md:left-auto md:max-w-md md:translate-x-0 md:px-3 md:py-1.5 md:text-xs ${
                lastProvider.provider.startsWith("volcengine") ||
                lastProvider.provider === "edge-neural" ||
                lastProvider.provider === "azure-neural"
                  ? "border-emerald-200/90 bg-emerald-50/95 text-emerald-800"
                  : lastProvider.provider.startsWith("fallback-") || lastProvider.provider === "browser-local"
                  ? "border-rose-200/90 bg-rose-50/95 text-rose-800"
                  : "border-amber-200/90 bg-amber-50/95 text-amber-800"
              }`}
            >
              {speechLoading ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <Volume2 className={`h-3.5 w-3.5 shrink-0 ${activeProvider ? "animate-pulse" : "opacity-70"}`} />
              )}
              <span className="truncate">
                <span className="hidden sm:inline">{isEn ? "Voice: " : "当前发音："}</span>
                <strong>{formatSpeechProvider(lastProvider, isEn)}</strong>
              </span>
              <button
                type="button"
                onClick={() => setLastProvider(null)}
                aria-label={isEn ? "Hide voice badge" : "关闭发音来源提示"}
                className="ml-0.5 inline-flex h-5 w-5 shrink-0 touch-manipulation items-center justify-center rounded-full opacity-65 transition hover:bg-black/5 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Saved Words Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-gray-900/20"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="flex h-full w-96 max-w-[90vw] flex-col bg-white pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-5 shadow-xl sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-6"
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

      {speechUnavailable && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed right-4 bottom-[calc(1rem+max(var(--netlify-badge-offset,0px),env(safe-area-inset-bottom)))] left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-white/95 px-4 py-2.5 text-xs font-medium text-rose-700 shadow-lg backdrop-blur-md md:right-6 md:bottom-[calc(1.25rem+var(--netlify-badge-offset,0px))] md:left-auto"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>
              {isEn
                ? "Sorry, voice playback is currently unavailable."
                : "抱歉，当前语音暂时不可用。"}
            </span>
          </span>
          <button
            type="button"
            onClick={clearSpeechUnavailable}
            aria-label={isEn ? "Dismiss" : "关闭提示"}
            className="rounded-md p-0.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {speechLoading && (!showSpeechProviderBadge || !lastProvider) && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 bottom-[calc(1rem+max(var(--netlify-badge-offset,0px),env(safe-area-inset-bottom)))] z-40 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-indigo-700 shadow-lg backdrop-blur-md md:right-6 md:bottom-[calc(1.25rem+var(--netlify-badge-offset,0px))]"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
          <span>{isEn ? "Loading neural voice..." : "正在加载神经语音..."}</span>
        </div>
      )}

      <VictoryReportModal />
    </div>
  );
}
