"use client";

import { useEffect, useMemo } from "react";
import { Award, Flame, Gift, ShieldCheck, Sparkles, Trophy, X } from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { buildVictoryReportContent, getRewardProgress } from "@/lib/motivation";
import { getOralGrowthSnapshot } from "@/lib/oral-metrics";

export function VictoryReportModal() {
  const {
    user,
    uiLang,
    stage,
    streakDays,
    consecutiveStreak,
    availableFreezeCards,
    daysToNextFreezeCard,
    rewardGoal,
    victoryReportOpen,
    closeVictoryReport,
  } = useLearning();

  const isEn = uiLang === "en";

  const report = useMemo(() => {
    if (!victoryReportOpen) return null;
    const oral = getOralGrowthSnapshot(user?.id);
    return buildVictoryReportContent({
      stage,
      lang: uiLang,
      username: user?.username || (isEn ? "Champion" : "同学"),
      consecutiveStreak: Math.max(consecutiveStreak, 1),
      totalFullDays: Math.max(streakDays, 1),
      daysToNextCard: daysToNextFreezeCard,
      availableFreezeCards,
      rewardGoal,
      oralAvgBand: oral.avgSpeakingScore ?? 0,
      oralTurnsCount: oral.speakingSessions,
    });
  }, [
    victoryReportOpen,
    stage,
    uiLang,
    user?.id,
    user?.username,
    isEn,
    consecutiveStreak,
    streakDays,
    daysToNextFreezeCard,
    availableFreezeCards,
    rewardGoal,
  ]);

  useEffect(() => {
    if (!victoryReportOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeVictoryReport();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [victoryReportOpen, closeVictoryReport]);

  if (!victoryReportOpen || !report) return null;

  const rewardProg = getRewardProgress(rewardGoal, streakDays);

  const badgeStyles = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
    indigo: "border-indigo-200 bg-indigo-50 text-indigo-700",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    sky: "border-sky-200 bg-sky-50 text-sky-700",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-slate-900/45 px-3.5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:px-4"
      onClick={closeVictoryReport}
    >
      <div
        className="relative max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-indigo-200/80 bg-white p-4 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeVictoryReport}
          aria-label={isEn ? "Close report" : "关闭战报"}
          className="absolute top-3.5 right-3.5 grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-400 transition hover:bg-slate-50 hover:text-slate-700 active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Celebratory Header */}
        <div className="mb-4 flex flex-col items-center text-center">
          <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-indigo-600 text-white shadow-lg shadow-amber-500/25">
            <Trophy className="h-7 w-7" />
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
            <Sparkles className="h-3 w-3" />
            {isEn ? "5 / 5 DAILY VICTORY REPORT" : "今日 5/5 全通关高光战报"}
          </span>
          <h2 className="mt-2.5 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            {report.headline}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{report.subline}</p>
        </div>

        {/* 3 Highlight Metrics */}
        <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-2.5">
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 px-2 py-2.5 text-center sm:p-3">
            <div className="mx-auto mb-1 grid h-7 w-7 place-items-center rounded-lg bg-amber-100 text-amber-600">
              <Flame className="h-4 w-4" />
            </div>
            <div className="text-base font-bold text-slate-900 sm:text-lg">{Math.max(consecutiveStreak, 1)}</div>
            <div className="truncate text-[10px] text-slate-500 sm:text-[11px]">{isEn ? "Day Streak" : "连胜天数"}</div>
          </div>

          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/60 px-2 py-2.5 text-center sm:p-3">
            <div className="mx-auto mb-1 grid h-7 w-7 place-items-center rounded-lg bg-indigo-100 text-indigo-600">
              <Award className="h-4 w-4" />
            </div>
            <div className="text-base font-bold text-slate-900 sm:text-lg">{Math.max(streakDays, 1)}</div>
            <div className="truncate text-[10px] text-slate-500 sm:text-[11px]">{isEn ? "Total Full" : "累计全勤"}</div>
          </div>

          <div className="rounded-2xl border border-sky-200/80 bg-sky-50/60 px-2 py-2.5 text-center sm:p-3">
            <div className="mx-auto mb-1 grid h-7 w-7 place-items-center rounded-lg bg-sky-100 text-sky-600">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="text-base font-bold text-slate-900 sm:text-lg">×{availableFreezeCards}</div>
            <div className="truncate text-[10px] text-slate-500 sm:text-[11px]">{isEn ? "Shields" : "保签护盾"}</div>
          </div>
        </div>

        {/* Unlocked Badges */}
        <div className="mb-4 flex flex-wrap justify-center gap-1.5">
          {report.badges.map((b) => (
            <span
              key={b.label}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${badgeStyles[b.tone]}`}
            >
              <Sparkles className="h-3 w-3" />
              {b.label}
            </span>
          ))}
        </div>

        {/* AI Encouragement Quote */}
        <div className="mb-4 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/70 to-violet-50/50 p-3.5 text-left">
          <p className="font-serif text-sm font-medium leading-relaxed text-slate-900">
            &ldquo;{report.praiseEn}&rdquo;
          </p>
          {!isEn && <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{report.praiseZh}</p>}
        </div>

        {/* Parent-Child / Milestone Reward Progress */}
        {rewardGoal && rewardProg && (
          <div className="mb-4 rounded-2xl border border-rose-200/70 bg-rose-50/50 p-3.5">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-900">
                <Gift className="h-3.5 w-3.5 text-rose-500" />
                {rewardGoal.title}
              </span>
              <span className="font-mono font-semibold text-rose-700">
                {rewardProg.completed}/{rewardProg.targetDays}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all"
                style={{ width: `${rewardProg.pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Tomorrow Hook */}
        <div className="mb-5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-center text-xs font-medium text-amber-900">
          {report.tomorrowHook}
        </div>

        <button
          type="button"
          onClick={closeVictoryReport}
          className="h-11 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-violet-700"
        >
          {isEn ? "Awesome! See You Tomorrow" : "太棒了！明天继续来打卡"}
        </button>
      </div>
    </div>
  );
}
