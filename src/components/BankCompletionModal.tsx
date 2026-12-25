"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FireworksCanvas } from "@/components/FireworksCanvas";
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Crown,
  Download,
  Headphones,
  Home,
  Loader2,
  Mic,
  PenTool,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Trophy,
  X,
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { stopSpeaking } from "@/lib/speech";
import { captureAndShareCelebration } from "@/lib/share-celebration";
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

function PosterPreviewModal({
  preview,
  isEn,
  onClose,
}: {
  preview: { url: string; filename: string; isMobile: boolean } | null;
  isEn: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, onClose]);

  if (!preview) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[80] flex items-center justify-center overscroll-contain bg-slate-900/75 px-3.5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-slate-200 bg-white p-4 text-center shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 sm:text-sm">
            {isEn ? "Achievement Poster Ready" : "高清喜报已生成"}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close preview" : "关闭预览"}
            className="grid h-8 w-8 touch-manipulation place-items-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 允许 iPhone / iPad / Android 长按保存图片或转发给微信好友 */}
        <img
          src={preview.url}
          alt={isEn ? "Lumina English Achievement Poster" : "Lumina English 通关喜报"}
          className="mx-auto w-full rounded-2xl border border-slate-200 shadow-sm select-auto [-webkit-touch-callout:default]"
        />

        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium leading-relaxed text-emerald-800">
          {preview.isMobile
            ? isEn
              ? "Long-press the image above to Save to Photos or Share directly to WeChat!"
              : "长按上方喜报图片，即可「存储到相册」或直接转发给微信好友 / 朋友圈！"
            : isEn
            ? "Image downloaded! You can also right-click to copy and paste into WeChat."
            : "高清喜报已保存，也可右键复制直接粘贴到微信发送！"}
        </p>

        <div className="mt-3 flex gap-2">
          <a
            href={preview.url}
            download={preview.filename}
            className="inline-flex min-h-[42px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isEn ? "Download PNG" : "下载原图"}</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[42px] touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {isEn ? "Done" : "完成"}
          </button>
        </div>
      </div>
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

  const [busyAction, setBusyAction] = useState<"replay" | "levelup" | "share" | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [posterPreview, setPosterPreview] = useState<{
    url: string;
    filename: string;
    isMobile: boolean;
  } | null>(null);
  const posterPreviewUrlRef = useRef<string | null>(null);
  posterPreviewUrlRef.current = posterPreview?.url ?? null;
  const isEn = uiLang === "en";

  const closePosterPreview = () => {
    setPosterPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  useEffect(() => {
    setBusyAction(null);
    setShareToast(null);
  }, [stage, activeGradeLevel, module]);

  useEffect(() => {
    return () => {
      if (posterPreviewUrlRef.current) {
        URL.revokeObjectURL(posterPreviewUrlRef.current);
        posterPreviewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!shareToast) return;
    const t = window.setTimeout(() => setShareToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [shareToast]);

  const copy = getModuleBankCelebrationCopy(module, stage, activeGradeLevel, totalCount, user?.username);
  const theme = THEME_STYLES[copy.theme];
  const nextTarget = getNextLevelTarget(stage, activeGradeLevel);

  const handleShareClick = async () => {
    if (busyAction) return;
    setBusyAction("share");
    setShareToast(null);
    try {
      const res = await captureAndShareCelebration({
        variant: "module",
        module,
        stage,
        activeGradeLevel,
        totalCount,
        username: user?.username,
        lang: uiLang,
      });
      if (res.status === "shared") {
        setShareToast(
          isEn
            ? "Share sheet opened! Choose WeChat or Save Image."
            : "已调起系统分享，可直接发送到微信或保存相册！"
        );
      } else if (res.status === "preview") {
        setPosterPreview((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { url: res.previewUrl, filename: res.filename, isMobile: res.isMobile };
        });
      } else if (res.status === "downloaded") {
        URL.revokeObjectURL(res.previewUrl);
        setShareToast(
          res.copiedToClipboard
            ? isEn
              ? "Achievement poster saved & copied to clipboard! Paste into WeChat to share."
              : "已保存高清喜报图并复制到剪贴板，打开微信粘贴即可直接发送！"
            : isEn
            ? "Achievement poster saved to your device!"
            : "已保存高清喜报图到设备，可直接发到微信分享！"
        );
      } else if (res.status === "error") {
        setShareToast(
          isEn ? "Could not generate image. Please try again." : "生成截图失败，请稍后重试。"
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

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
      className={`celebration-pop relative overflow-hidden rounded-3xl border bg-gradient-to-b shadow-sm ${theme.border} ${theme.headerBg} ${className}`}
    >
      {/* 覆盖整张恭喜卡片的震撼五彩烟花画布（大范围绽放、不阻挡点击） */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-3xl">
        <FireworksCanvas mode="card" />
      </div>

      {/* 彩色飘带纸屑 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-0 h-64 overflow-hidden rounded-t-3xl"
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
      <div className="relative z-20 overflow-hidden px-4 pt-8 pb-4 text-center sm:px-8 sm:pt-10 sm:pb-5">
        <div className="relative z-10 mx-auto mb-3.5 flex h-16 w-16 items-center justify-center sm:h-[74px] sm:w-[74px]">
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
          className={`relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold ring-1 ${theme.badge}`}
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
      <div className="relative z-20 mx-auto max-w-2xl px-4 pb-6 sm:px-8 sm:pb-8">
        <div className={`mb-5 rounded-2xl border bg-white/85 p-4 text-left shadow-sm backdrop-blur-sm sm:p-5 ${theme.quoteBg}`}>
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

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-2.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleShareClick()}
              className="inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100/90 active:scale-[0.99] disabled:opacity-60"
            >
              {busyAction === "share" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4 shrink-0" />
              )}
              <span>{isEn ? "Screenshot & Share" : "截图并分享"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleReplayClick()}
              className={`inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold transition active:scale-[0.99] disabled:opacity-60 ${
                !nextTarget
                  ? "border-transparent bg-slate-900 text-white hover:bg-slate-800"
                  : "border-slate-200 bg-white/95 text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40 hover:text-indigo-700"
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
              className="inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/85 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-white active:scale-[0.99] disabled:opacity-60"
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>{isEn ? "Study Other Modules" : "学习其它模块"}</span>
            </button>
          </div>

          {shareToast && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50/95 px-3.5 py-2 text-center text-xs font-medium text-emerald-800">
              {shareToast}
            </p>
          )}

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
      <PosterPreviewModal preview={posterPreview} isEn={isEn} onClose={closePosterPreview} />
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

  const [busyAction, setBusyAction] = useState<"replay" | "levelup" | "share" | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [posterPreview, setPosterPreview] = useState<{
    url: string;
    filename: string;
    isMobile: boolean;
  } | null>(null);
  const grandPreviewUrlRef = useRef<string | null>(null);
  grandPreviewUrlRef.current = posterPreview?.url ?? null;
  const isEn = uiLang === "en";

  const closePosterPreview = () => {
    setPosterPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  useEffect(() => {
    return () => {
      if (grandPreviewUrlRef.current) {
        URL.revokeObjectURL(grandPreviewUrlRef.current);
        grandPreviewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setBusyAction(null);
      setShareToast(null);
      setPosterPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return null;
      });
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (posterPreview) {
          closePosterPreview();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, posterPreview]);

  useEffect(() => {
    if (!shareToast) return;
    const t = window.setTimeout(() => setShareToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [shareToast]);

  if (!open) return null;

  const cleanName = (user?.username || "").trim();
  const grandScopeLabel = getGrandScopeLabel(stage, activeGradeLevel, uiLang);
  const justFinishedLabel = getModuleShortLabel(module, uiLang);
  const nextTarget = getNextLevelTarget(stage, activeGradeLevel);

  const handleGrandShare = async () => {
    if (busyAction) return;
    setBusyAction("share");
    setShareToast(null);
    try {
      const res = await captureAndShareCelebration({
        variant: "grand",
        module,
        stage,
        activeGradeLevel,
        totalCount: 0,
        username: user?.username,
        lang: uiLang,
      });
      if (res.status === "shared") {
        setShareToast(
          isEn
            ? "Share sheet opened! Choose WeChat or Save Image."
            : "已调起系统分享，可直接发送到微信或保存相册！"
        );
      } else if (res.status === "preview") {
        setPosterPreview((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { url: res.previewUrl, filename: res.filename, isMobile: res.isMobile };
        });
      } else if (res.status === "downloaded") {
        URL.revokeObjectURL(res.previewUrl);
        setShareToast(
          res.copiedToClipboard
            ? isEn
              ? "Grand Mastery poster saved & copied to clipboard! Paste into WeChat to share."
              : "已保存高清大满贯喜报图并复制到剪贴板，打开微信粘贴即可直接发送！"
            : isEn
            ? "Grand Mastery poster saved to your device!"
            : "已保存高清大满贯喜报图到设备，可直接发到微信分享！"
        );
      } else if (res.status === "error") {
        setShareToast(
          isEn ? "Could not generate image. Please try again." : "生成截图失败，请稍后重试。"
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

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
      {/* 全屏漫天绚丽五彩烟花 + 飘落彩屑 */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        <FireworksCanvas mode="fullscreen" />
      </div>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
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
      <div className="celebration-pop relative z-20 mx-auto my-auto flex w-full max-w-2xl flex-col items-center py-3 text-center sm:py-6 [@media(max-height:560px)]:py-2">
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

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleGrandShare()}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-emerald-300 bg-emerald-50/95 px-3 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100 active:scale-[0.99] disabled:opacity-60"
            >
              {busyAction === "share" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4 shrink-0" />
              )}
              <span>{isEn ? "Share Poster" : "截图并分享"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleReplayAllClick()}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-white px-3 py-2.5 text-sm font-semibold text-amber-800 shadow-sm transition hover:bg-amber-50 active:scale-[0.99] disabled:opacity-60"
            >
              {busyAction === "replay" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="h-4 w-4 shrink-0" />
              )}
              <span>{isEn ? "Replay All 5" : "再来一遍"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onClose}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{isEn ? "Back" : "返回页面"}</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                stopSpeaking();
                onClose();
                router.push("/");
              }}
              className="inline-flex min-h-[46px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white/85 px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-white active:scale-[0.99] disabled:opacity-60"
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>{isEn ? "Dashboard" : "回到首页"}</span>
            </button>
          </div>

          {shareToast && (
            <p className="rounded-2xl border border-emerald-200 bg-emerald-50/95 px-4 py-2.5 text-center text-xs font-semibold text-emerald-800 shadow-sm">
              {shareToast}
            </p>
          )}
        </div>
      </div>
      <PosterPreviewModal preview={posterPreview} isEn={isEn} onClose={closePosterPreview} />
    </div>
  );
}
