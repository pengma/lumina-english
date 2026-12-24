"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Crown,
  Headphones,
  Home,
  Loader2,
  Mic,
  PenTool,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { stopSpeaking } from "@/lib/speech";
import {
  getGrandScopeLabel,
  getModuleBankCelebrationCopy,
  getModuleShortLabel,
  getNextLevelTarget,
  type BankModuleKey,
} from "@/lib/bank-celebration";

export interface BankCompletionCardProps {
  module: BankModuleKey;
  totalCount: number;
  onReplay: () => void | Promise<void>;
  onIncludeMastered?: () => void;
  includeMasteredLabel?: string;
  reviewSlot?: ReactNode;
  allFiveMastered?: boolean;
  onOpenGrand?: () => void;
  className?: string;
}

export interface GrandStageCelebrationOverlayProps {
  open: boolean;
  module: BankModuleKey;
  onClose: () => void;
  onReplayAllFive: () => void | Promise<void>;
}

interface ConfettiPiece {
  left: string;
  delay: string;
  duration: string;
  size: number;
  color: string;
  rotate: string;
  shape: "rect" | "circle" | "ribbon";
}

const MODULE_CONFETTI: ConfettiPiece[] = [
  { left: "6%", delay: "0s", duration: "2.8s", size: 8, color: "#6366f1", rotate: "18deg", shape: "rect" },
  { left: "14%", delay: "0.25s", duration: "3.1s", size: 7, color: "#f59e0b", rotate: "-24deg", shape: "circle" },
  { left: "23%", delay: "0.1s", duration: "2.6s", size: 9, color: "#10b981", rotate: "35deg", shape: "ribbon" },
  { left: "34%", delay: "0.4s", duration: "3.0s", size: 7, color: "#ec4899", rotate: "-15deg", shape: "rect" },
  { left: "46%", delay: "0.15s", duration: "2.9s", size: 8, color: "#3b82f6", rotate: "42deg", shape: "circle" },
  { left: "58%", delay: "0.35s", duration: "2.7s", size: 9, color: "#8b5cf6", rotate: "-30deg", shape: "ribbon" },
  { left: "69%", delay: "0.05s", duration: "3.2s", size: 7, color: "#f97316", rotate: "20deg", shape: "rect" },
  { left: "79%", delay: "0.3s", duration: "2.8s", size: 8, color: "#14b8a6", rotate: "-40deg", shape: "circle" },
  { left: "89%", delay: "0.2s", duration: "3.0s", size: 9, color: "#eab308", rotate: "28deg", shape: "ribbon" },
  { left: "95%", delay: "0.45s", duration: "2.7s", size: 7, color: "#6366f1", rotate: "-18deg", shape: "rect" },
];

const GRAND_CONFETTI: ConfettiPiece[] = [
  ...MODULE_CONFETTI,
  { left: "4%", delay: "0.6s", duration: "3.4s", size: 10, color: "#fbbf24", rotate: "25deg", shape: "ribbon" },
  { left: "18%", delay: "0.55s", duration: "3.0s", size: 8, color: "#f43f5e", rotate: "-32deg", shape: "circle" },
  { left: "29%", delay: "0.7s", duration: "3.2s", size: 9, color: "#34d399", rotate: "12deg", shape: "rect" },
  { left: "41%", delay: "0.5s", duration: "2.8s", size: 11, color: "#f59e0b", rotate: "-22deg", shape: "ribbon" },
  { left: "52%", delay: "0.65s", duration: "3.3s", size: 8, color: "#a855f7", rotate: "38deg", shape: "circle" },
  { left: "63%", delay: "0.48s", duration: "2.9s", size: 9, color: "#38bdf8", rotate: "-26deg", shape: "rect" },
  { left: "74%", delay: "0.75s", duration: "3.1s", size: 11, color: "#facc15", rotate: "16deg", shape: "ribbon" },
  { left: "84%", delay: "0.62s", duration: "2.9s", size: 8, color: "#fb7185", rotate: "-35deg", shape: "circle" },
  { left: "93%", delay: "0.8s", duration: "3.2s", size: 10, color: "#22d3ee", rotate: "22deg", shape: "rect" },
];

const ALL_FIVE_MODULES: BankModuleKey[] = ["vocab", "grammar", "reading", "listening", "speaking"];

interface TitleRaySpec {
  angle: string;
  dist: string;
  length: number;
  thickness: number;
  color: string;
  delay: string;
  duration: string;
}

// 14 道五彩光芒围绕“恭喜”标题向外放射，呈现节日礼花般的散射辉光
const TITLE_RAYS: TitleRaySpec[] = [
  { angle: "-165deg", dist: "122px", length: 34, thickness: 3.5, color: "#f43f5e", delay: "0s", duration: "1.9s" },
  { angle: "-142deg", dist: "94px", length: 28, thickness: 3, color: "#f59e0b", delay: "0.25s", duration: "2.1s" },
  { angle: "-118deg", dist: "68px", length: 24, thickness: 3, color: "#eab308", delay: "0.45s", duration: "1.8s" },
  { angle: "-90deg", dist: "56px", length: 22, thickness: 3, color: "#10b981", delay: "0.15s", duration: "2.0s" },
  { angle: "-62deg", dist: "68px", length: 24, thickness: 3, color: "#06b6d4", delay: "0.35s", duration: "1.85s" },
  { angle: "-38deg", dist: "94px", length: 28, thickness: 3, color: "#6366f1", delay: "0.1s", duration: "2.1s" },
  { angle: "-15deg", dist: "122px", length: 34, thickness: 3.5, color: "#ec4899", delay: "0.3s", duration: "1.95s" },
  { angle: "12deg", dist: "124px", length: 34, thickness: 3.5, color: "#f97316", delay: "0.5s", duration: "1.9s" },
  { angle: "36deg", dist: "96px", length: 28, thickness: 3, color: "#a855f7", delay: "0.2s", duration: "2.05s" },
  { angle: "62deg", dist: "66px", length: 24, thickness: 3, color: "#3b82f6", delay: "0.4s", duration: "1.85s" },
  { angle: "90deg", dist: "54px", length: 22, thickness: 3, color: "#14b8a6", delay: "0.05s", duration: "2.0s" },
  { angle: "118deg", dist: "66px", length: 24, thickness: 3, color: "#f59e0b", delay: "0.55s", duration: "1.9s" },
  { angle: "144deg", dist: "96px", length: 28, thickness: 3, color: "#ec4899", delay: "0.18s", duration: "2.1s" },
  { angle: "168deg", dist: "124px", length: 34, thickness: 3.5, color: "#8b5cf6", delay: "0.38s", duration: "1.95s" },
];

const THEME_STYLES = {
  indigo: {
    border: "border-indigo-200/90",
    headerBg: "from-indigo-50 via-violet-50/70 to-white",
    iconBg: "from-indigo-500 via-violet-500 to-purple-600 shadow-indigo-500/30",
    badge: "bg-indigo-100/90 text-indigo-700 ring-indigo-200/80",
    quoteBg: "border-indigo-100 bg-indigo-50/55",
    primaryBtn: "from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-indigo-500/25",
    titleGradient: "linear-gradient(95deg, #4f46e5 0%, #c026d3 36%, #f59e0b 70%, #4f46e5 100%)",
  },
  violet: {
    border: "border-violet-200/90",
    headerBg: "from-violet-50 via-fuchsia-50/60 to-white",
    iconBg: "from-violet-500 via-purple-500 to-fuchsia-600 shadow-violet-500/30",
    badge: "bg-violet-100/90 text-violet-700 ring-violet-200/80",
    quoteBg: "border-violet-100 bg-violet-50/55",
    primaryBtn: "from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 shadow-violet-500/25",
    titleGradient: "linear-gradient(95deg, #7c3aed 0%, #ec4899 38%, #f97316 72%, #7c3aed 100%)",
  },
  emerald: {
    border: "border-emerald-200/90",
    headerBg: "from-emerald-50 via-teal-50/60 to-white",
    iconBg: "from-emerald-500 via-teal-500 to-cyan-600 shadow-emerald-500/30",
    badge: "bg-emerald-100/90 text-emerald-700 ring-emerald-200/80",
    quoteBg: "border-emerald-100 bg-emerald-50/55",
    primaryBtn: "from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-emerald-500/25",
    titleGradient: "linear-gradient(95deg, #059669 0%, #0284c7 38%, #8b5cf6 72%, #059669 100%)",
  },
  sky: {
    border: "border-sky-200/90",
    headerBg: "from-sky-50 via-indigo-50/60 to-white",
    iconBg: "from-sky-500 via-blue-500 to-indigo-600 shadow-sky-500/30",
    badge: "bg-sky-100/90 text-sky-700 ring-sky-200/80",
    quoteBg: "border-sky-100 bg-sky-50/55",
    primaryBtn: "from-sky-600 to-indigo-600 hover:from-sky-700 hover:to-indigo-700 shadow-sky-500/25",
    titleGradient: "linear-gradient(95deg, #0284c7 0%, #6366f1 36%, #ec4899 70%, #0284c7 100%)",
  },
  rose: {
    border: "border-rose-200/90",
    headerBg: "from-rose-50 via-amber-50/60 to-white",
    iconBg: "from-rose-500 via-pink-500 to-amber-500 shadow-rose-500/30",
    badge: "bg-rose-100/90 text-rose-700 ring-rose-200/80",
    quoteBg: "border-rose-100 bg-rose-50/55",
    primaryBtn: "from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 shadow-rose-500/25",
    titleGradient: "linear-gradient(95deg, #e11d48 0%, #f59e0b 38%, #7c3aed 72%, #e11d48 100%)",
  },
};

const GRAND_TITLE_GRADIENT =
  "linear-gradient(95deg, #ea580c 0%, #e11d48 25%, #a21caf 50%, #2563eb 75%, #ea580c 100%)";

function ModuleIcon({ module, className }: { module: BankModuleKey; className?: string }) {
  switch (module) {
    case "vocab":
      return <BookMarked className={className} />;
    case "grammar":
      return <PenTool className={className} />;
    case "reading":
      return <BookOpen className={className} />;
    case "listening":
      return <Headphones className={className} />;
    case "speaking":
      return <Mic className={className} />;
  }
}

function RadiantTitle({
  text,
  gradient,
  isGrand,
  id,
}: {
  text: string;
  gradient: string;
  isGrand: boolean;
  id?: string;
}) {
  return (
    <div className="relative mx-auto mt-2.5 flex w-full items-center justify-center overflow-x-clip py-3 sm:mt-3.5 sm:py-4 [@media(max-height:560px)]:mt-1.5 [@media(max-height:560px)]:py-2">
      {/* 柔和旋转五彩光晕 */}
      <div
        aria-hidden="true"
        className={`celebration-halo pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-2xl ${
          isGrand ? "h-32 w-72 sm:h-40 sm:w-[460px]" : "h-24 w-64 sm:h-28 sm:w-80"
        }`}
      />

      {/* 14 道五彩光芒向外散射 */}
      <div aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 h-0 w-0">
        {TITLE_RAYS.map((ray, idx) => (
          <span
            key={idx}
            className="celebration-ray absolute top-0 left-0 block rounded-full"
            style={
              {
                width: `${isGrand ? ray.length + 10 : ray.length}px`,
                height: `${isGrand ? ray.thickness + 0.5 : ray.thickness}px`,
                marginTop: `${-(isGrand ? ray.thickness + 0.5 : ray.thickness) / 2}px`,
                background: `linear-gradient(90deg, transparent 0%, ${ray.color} 55%, #ffffff 100%)`,
                boxShadow: `0 0 12px ${ray.color}`,
                animationDelay: ray.delay,
                animationDuration: ray.duration,
                "--ray-angle": ray.angle,
                "--ray-dist": isGrand ? `calc(${ray.dist} + 36px)` : ray.dist,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* 四角闪烁彩星 */}
      <Sparkles
        aria-hidden="true"
        className="celebration-twinkle pointer-events-none absolute top-0 left-2 h-4 w-4 text-rose-500 sm:left-6 sm:h-5 sm:w-5"
      />
      <Star
        aria-hidden="true"
        className="celebration-twinkle pointer-events-none absolute top-0.5 right-2 h-4 w-4 fill-amber-400 text-amber-400 [animation-delay:0.35s] sm:right-6 sm:h-5 sm:w-5"
      />
      <Star
        aria-hidden="true"
        className="celebration-twinkle pointer-events-none absolute bottom-0 left-6 h-3.5 w-3.5 fill-sky-400 text-sky-400 [animation-delay:0.65s] sm:left-12"
      />
      <Sparkles
        aria-hidden="true"
        className="celebration-twinkle pointer-events-none absolute bottom-0 right-6 h-3.5 w-3.5 text-emerald-500 [animation-delay:0.2s] sm:right-12"
      />

      <h2
        id={id}
        className={`celebration-title-gradient relative z-10 max-w-2xl px-3 font-extrabold tracking-tight drop-shadow-[0_2px_10px_rgba(244,63,94,0.18)] ${
          isGrand
            ? "text-[26px] leading-tight sm:text-[34px] md:text-[40px] [@media(max-height:560px)]:text-2xl"
            : "text-[22px] leading-snug sm:text-[26px] md:text-[30px] [@media(max-height:560px)]:text-xl"
        }`}
        style={{ backgroundImage: gradient }}
      >
        {text}
      </h2>
    </div>
  );
}

/**
 * 单模块 100% 通关内联动画卡片：
 * - 占据当前学习内容区域（不遮挡侧边栏与顶部导航）
 * - 只要用户不点击“再学一遍”或“去更高年级”，即使从其他模块切回来依然持续显示
 */
export function BankCompletionCard({
  module,
  totalCount,
  onReplay,
  onIncludeMastered,
  includeMasteredLabel,
  reviewSlot,
  allFiveMastered = false,
  onOpenGrand,
  className = "",
}: BankCompletionCardProps) {
  const router = useRouter();
  const {
    user,
    uiLang,
    stage,
    activeGradeLevel,
    setStage,
    setXiaoxueGrade,
    setXiaoxueScopeGrade,
    setZhongkaoGrade,
    setZhongkaoScopeGrade,
    setGaokaoGrade,
    setGaokaoScopeGrade,
  } = useLearning();

  const [busyAction, setBusyAction] = useState<"replay" | "levelup" | null>(null);
  const isEn = uiLang === "en";

  useEffect(() => {
    setBusyAction(null);
  }, [stage, activeGradeLevel, module]);

  const copy = getModuleBankCelebrationCopy(module, stage, activeGradeLevel, totalCount, user?.username);
  const theme = THEME_STYLES[copy.theme];
  const nextTarget = getNextLevelTarget(stage, activeGradeLevel);

  const handleLevelUp = () => {
    if (!nextTarget || busyAction) return;
    stopSpeaking();
    setBusyAction("levelup");
    nextTarget.apply({
      setStage,
      setXiaoxueGrade,
      setXiaoxueScopeGrade,
      setZhongkaoGrade,
      setZhongkaoScopeGrade,
      setGaokaoGrade,
      setGaokaoScopeGrade,
    });
    window.setTimeout(() => setBusyAction(null), 350);
  };

  const handleReplayClick = async () => {
    if (busyAction) return;
    stopSpeaking();
    setBusyAction("replay");
    try {
      await onReplay();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className={`celebration-pop relative overflow-hidden rounded-3xl border bg-white shadow-sm ${theme.border} ${className}`}
    >
      {/* 彩色飘带纸屑 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-60 overflow-hidden rounded-t-3xl"
      >
        {MODULE_CONFETTI.map((piece, idx) => (
          <span
            key={idx}
            className="celebration-confetti absolute -top-4 block"
            style={{
              left: piece.left,
              width: piece.shape === "ribbon" ? `${piece.size + 4}px` : `${piece.size}px`,
              height: piece.shape === "ribbon" ? `${Math.max(4, piece.size - 4)}px` : `${piece.size}px`,
              backgroundColor: piece.color,
              borderRadius: piece.shape === "circle" ? "9999px" : "2px",
              animationDelay: piece.delay,
              animationDuration: piece.duration,
              transform: `rotate(${piece.rotate})`,
            }}
          />
        ))}
      </div>

      {/* 顶部发光头部 */}
      <div
        className={`relative overflow-hidden bg-gradient-to-b px-4 pt-7 pb-4 text-center sm:px-8 sm:pt-9 sm:pb-5 ${theme.headerBg}`}
      >
        <div className="relative mx-auto mb-3.5 flex h-16 w-16 items-center justify-center sm:h-[74px] sm:w-[74px]">
          <span
            aria-hidden="true"
            className="celebration-pulse-ring absolute inset-0 rounded-full bg-indigo-400/20"
          />
          <div
            className={`celebration-float relative grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-xl sm:h-[74px] sm:w-[74px] ${theme.iconBg}`}
          >
            <Trophy className="h-8 w-8 sm:h-9 sm:w-9" />
          </div>
          <Star className="celebration-twinkle absolute -top-1 -right-2 h-5 w-5 fill-amber-400 text-amber-400" />
          <Sparkles className="celebration-twinkle absolute -bottom-1 -left-2 h-4 w-4 text-indigo-500 [animation-delay:0.4s]" />
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold ring-1 ${theme.badge}`}
        >
          <ModuleIcon module={module} className="h-3.5 w-3.5" />
          {isEn ? copy.badgeEn : copy.badgeZh}
        </span>

        <RadiantTitle
          text={isEn ? copy.headlineEn : copy.headlineZh}
          gradient={theme.titleGradient}
          isGrand={false}
        />
      </div>

      {/* 正文鼓励与按钮区 */}
      <div className="mx-auto max-w-2xl px-4 pb-6 sm:px-8 sm:pb-8">
        <div className={`mb-5 rounded-2xl border p-4 text-left sm:p-5 ${theme.quoteBg}`}>
          <p className="text-sm leading-relaxed font-medium text-slate-800 sm:text-[15px]">
            {isEn ? copy.messageEn : copy.messageZh}
          </p>
          <p className="mt-2.5 font-serif text-xs italic text-indigo-700/90 sm:text-sm">
            &ldquo;{copy.quoteEn}&rdquo;
          </p>
          {!isEn && <p className="mt-1 text-xs text-slate-500">{copy.quoteZh}</p>}
        </div>

        {allFiveMastered && onOpenGrand && (
          <button
            type="button"
            onClick={onOpenGrand}
            className="mb-3.5 inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 px-4 py-2.5 text-sm font-bold text-amber-800 shadow-sm transition hover:from-amber-100 hover:to-rose-100 active:scale-[0.99]"
          >
            <Crown className="h-4 w-4 text-amber-500" />
            <span>
              {isEn
                ? "All 5 Banks Complete! Replay Full-Screen Grand Celebration"
                : "五大题库已全部大满贯！点击重温全屏荣光时刻"}
            </span>
          </button>
        )}

        <div className="flex flex-col gap-2.5">
          {nextTarget && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleLevelUp}
              className={`inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-gradient-to-r px-5 py-2.5 text-sm font-semibold text-white shadow-md transition active:scale-[0.99] disabled:opacity-60 ${theme.primaryBtn}`}
            >
              {busyAction === "levelup" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0" />
              )}
              <span>
                {isEn
                  ? `Level Up · ${nextTarget.labelEn}`
                  : `进阶挑战 · 去学${nextTarget.labelZh}`}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleReplayClick()}
              className={`inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] disabled:opacity-60 ${
                !nextTarget
                  ? "border-transparent bg-slate-900 text-white hover:bg-slate-800"
                  : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
              }`}
            >
              {busyAction === "replay" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4 shrink-0" />
              )}
              <span>{isEn ? "Replay This Bank" : "再学一遍 · 巩固满分"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                stopSpeaking();
                router.push("/");
              }}
              className="inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60"
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>{isEn ? "Try Another Module" : "去练其他模块"}</span>
            </button>
          </div>

          {(reviewSlot || onIncludeMastered) && (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-100 pt-3">
              {reviewSlot}
              {onIncludeMastered && (
                <button
                  type="button"
                  onClick={onIncludeMastered}
                  className="min-h-[40px] touch-manipulation rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 sm:text-sm"
                >
                  {includeMasteredLabel || (isEn ? "Review Mastered Items" : "抽取已学内容复习")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 五大题库 100% 全部通关时的全屏沉浸式超级大满贯恭喜画面：
 * - 占据整个屏幕（fixed inset-0 z-[70]）
 * - 恭喜前自动显示当前用户的用户名（如 “Mark，恭喜你学完整个初中英语！”）
 * - 点击“返回”按钮后立刻关闭并恢复正常页面操作
 */
export function GrandStageCelebrationOverlay({
  open,
  module,
  onClose,
  onReplayAllFive,
}: GrandStageCelebrationOverlayProps) {
  const router = useRouter();
  const {
    user,
    uiLang,
    stage,
    activeGradeLevel,
    setStage,
    setXiaoxueGrade,
    setXiaoxueScopeGrade,
    setZhongkaoGrade,
    setZhongkaoScopeGrade,
    setGaokaoGrade,
    setGaokaoScopeGrade,
  } = useLearning();

  const [busyAction, setBusyAction] = useState<"replay" | "levelup" | null>(null);
  const isEn = uiLang === "en";

  useEffect(() => {
    if (!open) {
      setBusyAction(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const cleanName = (user?.username || "").trim();
  const grandScopeLabel = getGrandScopeLabel(stage, activeGradeLevel, uiLang);
  const justFinishedLabel = getModuleShortLabel(module, uiLang);
  const nextTarget = getNextLevelTarget(stage, activeGradeLevel);

  const grandHeadline = isEn
    ? cleanName
      ? `${cleanName}, Congratulations! You've Mastered All of ${grandScopeLabel}!`
      : `Congratulations! You've Mastered All of ${grandScopeLabel}!`
    : cleanName
    ? `${cleanName}，恭喜你学完${grandScopeLabel}！`
    : `恭喜你学完${grandScopeLabel}！`;

  const handleLevelUp = () => {
    if (!nextTarget || busyAction) return;
    stopSpeaking();
    setBusyAction("levelup");
    nextTarget.apply({
      setStage,
      setXiaoxueGrade,
      setXiaoxueScopeGrade,
      setZhongkaoGrade,
      setZhongkaoScopeGrade,
      setGaokaoGrade,
      setGaokaoScopeGrade,
    });
    onClose();
  };

  const handleReplayAllClick = async () => {
    if (busyAction) return;
    stopSpeaking();
    setBusyAction("replay");
    try {
      await onReplayAllFive();
      onClose();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="grand-celebration-title"
      className="fixed inset-0 z-[70] flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-gradient-to-br from-amber-50 via-rose-50/90 to-indigo-50 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]"
    >
      {/* 全屏漫天彩屑层 */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        {GRAND_CONFETTI.map((piece, idx) => (
          <span
            key={idx}
            className="celebration-confetti absolute -top-4 block"
            style={{
              left: piece.left,
              width: piece.shape === "ribbon" ? `${piece.size + 5}px` : `${piece.size}px`,
              height: piece.shape === "ribbon" ? `${Math.max(4, piece.size - 4)}px` : `${piece.size}px`,
              backgroundColor: piece.color,
              borderRadius: piece.shape === "circle" ? "9999px" : "2px",
              animationDelay: piece.delay,
              animationDuration: piece.duration,
              transform: `rotate(${piece.rotate})`,
            }}
          />
        ))}
      </div>

      {/* 顶部返回栏 */}
      <div className="relative z-20 mx-auto flex w-full max-w-3xl shrink-0 items-center justify-between py-1 sm:py-2">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-full border border-amber-200/90 bg-white/90 px-4 py-1.5 text-sm font-semibold text-slate-700 shadow-sm backdrop-blur transition hover:border-amber-300 hover:bg-white hover:text-slate-900 active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isEn ? "Back" : "返回"}</span>
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/95 px-3.5 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-300/90">
          <Crown className="h-3.5 w-3.5 text-amber-600" />
          {isEn ? "5 / 5 GRAND MASTERY" : "五大题库 100% 大满贯"}
        </span>
      </div>

      {/* 全屏居中主体内容 */}
      <div className="celebration-pop relative z-10 mx-auto my-auto flex w-full max-w-2xl flex-col items-center py-3 text-center sm:py-6 [@media(max-height:560px)]:py-2">
        {/* 皇冠主徽章 */}
        <div className="relative mb-3 flex h-20 w-20 items-center justify-center sm:mb-4 sm:h-24 sm:w-24 [@media(max-height:560px)]:mb-2 [@media(max-height:560px)]:h-16 [@media(max-height:560px)]:w-16">
          <span
            aria-hidden="true"
            className="celebration-pulse-ring absolute inset-0 rounded-full bg-amber-400/30"
          />
          <div className="celebration-float relative grid h-20 w-20 place-items-center rounded-3xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 text-white shadow-2xl shadow-amber-500/40 sm:h-24 sm:w-24 [@media(max-height:560px)]:h-16 [@media(max-height:560px)]:w-16">
            <Crown className="h-10 w-10 sm:h-12 sm:w-12 [@media(max-height:560px)]:h-8 [@media(max-height:560px)]:w-8" />
          </div>
          <Star className="celebration-twinkle absolute -top-1.5 -right-2.5 h-6 w-6 fill-amber-400 text-amber-400" />
          <Sparkles className="celebration-twinkle absolute -bottom-1 -left-2.5 h-5 w-5 text-rose-500 [animation-delay:0.4s]" />
        </div>

        {/* 带用户名 + 五彩散射光芒 + 流光彩虹大字 */}
        <RadiantTitle
          id="grand-celebration-title"
          text={grandHeadline}
          gradient={GRAND_TITLE_GRADIENT}
          isGrand={true}
        />

        <p className="mt-1 text-xs font-semibold text-amber-700 sm:text-sm">
          {isEn
            ? `Final piece unlocked: ${justFinishedLabel}`
            : `刚刚点亮最后一块拼图：${justFinishedLabel}`}
        </p>

        {/* 五科全部点亮勋章墙 */}
        <div className="mt-4 grid w-full grid-cols-5 gap-2 sm:mt-5 sm:gap-3">
          {ALL_FIVE_MODULES.map((m, i) => (
            <div
              key={m}
              className="celebration-badge-in flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-amber-200/90 bg-white/90 px-1.5 py-2.5 text-center shadow-sm backdrop-blur sm:py-3"
              style={{ animationDelay: `${0.12 + i * 0.08}s` }}
            >
              <div className="relative grid h-8 w-8 place-items-center rounded-xl bg-amber-100/90 text-amber-700 sm:h-10 sm:w-10">
                <ModuleIcon module={m} className="h-4 w-4 sm:h-5 sm:w-5" />
                <CheckCircle2 className="absolute -right-1 -bottom-1 h-4 w-4 fill-emerald-500 text-white" />
              </div>
              <span className="max-w-full truncate text-[11px] font-semibold text-slate-700 sm:text-xs">
                {getModuleShortLabel(m, uiLang)}
              </span>
            </div>
          ))}
        </div>

        {/* 走心祝福信卡片 */}
        <div className="mt-4 w-full rounded-3xl border border-amber-200/90 bg-white/90 p-4 text-left shadow-lg shadow-amber-500/10 backdrop-blur sm:mt-5 sm:p-6">
          <p className="text-sm leading-relaxed font-medium text-slate-800 sm:text-base">
            {isEn
              ? `${cleanName ? `${cleanName}, y` : "Y"}ou are truly amazing! Every single bank — Vocabulary, Grammar, Reading, Listening, and Speaking — is now 100% mastered! Thank you to the persistent, brave you who kept learning and never gave up. This shining moment belongs completely to you!`
              : `${cleanName ? `${cleanName}，` : ""}你简直太棒了！单词、语法、阅读、听力、口语五大题库全部 100% 通关！感谢这个每天坚持学习、遇到难题永不放弃的自己——一路走来的每一次积累，都在今天绽放出最耀眼的光芒！`}
          </p>
          <p className="mt-3 font-serif text-xs italic text-indigo-700 sm:text-sm">
            &ldquo;Thank you to the unstoppable you who kept learning and never gave up.&rdquo;
          </p>
        </div>

        {/* 底部大按钮区（手机竖排、iPad/桌面优雅排列） */}
        <div className="mt-5 flex w-full flex-col gap-2.5 sm:mt-6 sm:gap-3">
          {nextTarget && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleLevelUp}
              className="inline-flex min-h-[50px] w-full touch-manipulation items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-5 py-3 text-base font-bold text-white shadow-lg shadow-amber-500/30 transition hover:from-amber-600 hover:via-orange-600 hover:to-rose-600 active:scale-[0.99] disabled:opacity-60"
            >
              {busyAction === "levelup" ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Sparkles className="h-5 w-5 shrink-0" />
              )}
              <span>
                {isEn
                  ? `Start Next Journey · ${nextTarget.labelEn}`
                  : `开启更高阶旅程 · 去学${nextTarget.labelZh}`}
              </span>
              <ArrowRight className="h-5 w-5 shrink-0" />
            </button>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleReplayAllClick()}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-800 shadow-sm transition hover:bg-amber-50 active:scale-[0.99] disabled:opacity-60"
            >
              {busyAction === "replay" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4 shrink-0" />
              )}
              <span>{isEn ? "Replay All 5 Banks" : "全科重刷 · 再来一遍"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onClose}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{isEn ? "Back to Page" : "返回当前页面"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                stopSpeaking();
                onClose();
                router.push("/");
              }}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white/85 px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-white active:scale-[0.99] disabled:opacity-60"
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>{isEn ? "Back to Dashboard" : "回到学习首页"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
