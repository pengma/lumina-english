"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookMarked,
  PenTool,
  BookOpen,
  Headphones,
  MessageSquare,
  TrendingUp,
  Flame,
  ShieldCheck,
  Trophy,
  Gift,
  Heart,
  Sparkles,
  X,
  Plus,
  Trash2,
  Target,
  ArrowRight,
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { SEED_READING_PASSAGE, SEED_VOCAB } from "@/data/seed";
import { formatGrammarCategory, getStageMeta } from "@/lib/i18n";
import { getRewardProgress } from "@/lib/motivation";
import { getMasteredIds, getModulePrefs } from "@/lib/mastery";
import {
  fetchDashboardSummary,
  fetchWrongQuestions,
  prewarmStagePools,
  type PrewarmBatchPlan,
  type WrongQuestionRecord,
} from "@/lib/repository";
import { analyzeWeakSpots } from "@/lib/weak-spots";
import { getOralGrowthSnapshot, type OralGrowthSnapshot } from "@/lib/oral-metrics";
import { StudyCalendar } from "@/components/StudyCalendar";
import type { DataSource } from "@/types/learning";

function heatCellClass(count: number): string {
  if (count >= 5) return "bg-indigo-600";
  if (count >= 3) return "bg-indigo-400";
  if (count >= 2) return "bg-indigo-200";
  if (count >= 1) return "bg-indigo-100";
  return "bg-slate-100";
}

export default function DashboardPage() {
  const {
    user,
    uiLang,
    stage,
    stageHydrated,
    activeGradeLevel,
    getGrammarCategory,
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
    maxFreezeCards,
    daysToNextFreezeCard,
    autoProtectedDate,
    dismissAutoProtectedNotice,
    rewardGoal,
    latestCheer,
    dismissCheer,
    setSelfRewardGoal,
    clearSelfRewardGoal,
    openVictoryReport,
    heatmap14Days,
  } = useLearning();
  const [showGoalEditor, setShowGoalEditor] = useState(false);
  const [goalTitleInput, setGoalTitleInput] = useState("");
  const [goalDaysInput, setGoalDaysInput] = useState(7);
  const [showShieldTip, setShowShieldTip] = useState(false);
  const isEn = uiLang === "en";
  const meta = getStageMeta(stage, uiLang);

  const [summary, setSummary] = useState<{
    vocabCount: number;
    readingTitle: string;
    readingQuestionCount: number;
    source: DataSource;
  }>({
    vocabCount: SEED_VOCAB.length,
    readingTitle: SEED_READING_PASSAGE.title.split(":")[0],
    readingQuestionCount: SEED_READING_PASSAGE.questions.length,
    source: "seed",
  });

  const [oralGrowth, setOralGrowth] = useState<OralGrowthSnapshot | null>(null);
  const [wrongRecords, setWrongRecords] = useState<WrongQuestionRecord[]>([]);

  useEffect(() => {
    let active = true;
    fetchDashboardSummary(stage).then((res) => {
      if (active) setSummary(res);
    });
    setOralGrowth(getOralGrowthSnapshot(user?.id));
    if (user?.id) {
      fetchWrongQuestions(user.id)
        .then((list) => {
          if (active) setWrongRecords(list);
        })
        .catch(() => {
          // ignore
        });
    } else {
      setWrongRecords([]);
    }
    return () => {
      active = false;
    };
  }, [stage, user?.id]);

  const activeGrammarCategory = getGrammarCategory(stage);

  // 首页空闲 400ms 后后台静默预热题库 ID 池 + 云端已掌握进度 + 今日尚未开练的模块首批随机题目，点击模块直接秒开
  useEffect(() => {
    if (!stageHydrated) return;
    const uid = user?.id;
    const uidKey = uid || "guest";
    const isGradeStage = stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao";
    const todayDate = (() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();

    const hasTodaySessionCache = (storageKey: string): boolean => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return false;
        const parsed = JSON.parse(raw) as { date?: string; stage?: string; finished?: boolean };
        return parsed.date === todayDate && parsed.stage === stage && !parsed.finished;
      } catch {
        return false;
      }
    };

    const timer = window.setTimeout(() => {
      const batches: PrewarmBatchPlan = {};
      const gradeSuffix = isGradeStage ? `_g${activeGradeLevel ?? "all"}` : "";

      if (!vocabDone && !hasTodaySessionCache(`lumina_vocab_session_${uidKey}_${stage}${gradeSuffix}`)) {
        const vp = getModulePrefs("vocab", 30, uid);
        const vTarget = [20, 30, 50, 80, 100].includes(vp.dailyTarget) ? vp.dailyTarget : 30;
        batches.vocab = {
          dailyTarget: vTarget,
          includeMastered: vp.includeMastered,
          localMasteredIds: getMasteredIds("vocab", uid, stage),
        };
      }
      const grammarCat = activeGrammarCategory || "全部类型";
      if (
        !grammarDone &&
        !hasTodaySessionCache(
          `lumina_grammar_session_${uidKey}_${stage}${gradeSuffix}_${encodeURIComponent(grammarCat)}`
        )
      ) {
        const gp = getModulePrefs("grammar", 10, uid);
        const gTarget = [10, 20, 30].includes(gp.dailyTarget) ? gp.dailyTarget : 10;
        batches.grammar = {
          dailyTarget: gTarget,
          includeMastered: gp.includeMastered,
          category: grammarCat,
          localMasteredIds: getMasteredIds("grammar", uid, stage),
        };
      }
      if (
        !readingDone &&
        !hasTodaySessionCache(`lumina_reading_session_${uidKey}_${stage}_${activeGradeLevel ?? "all"}`)
      ) {
        const rp = getModulePrefs("reading", 3, uid);
        const rTarget = [3, 5, 7].includes(rp.dailyTarget) ? rp.dailyTarget : 3;
        batches.reading = {
          dailyTarget: rTarget,
          includeMastered: rp.includeMastered,
          localMasteredIds: getMasteredIds("reading", uid, stage),
        };
      }
      if (
        !listeningDone &&
        !hasTodaySessionCache(`lumina_listening_session_${uidKey}_${stage}_${activeGradeLevel ?? "all"}`)
      ) {
        const lp = getModulePrefs("listening", 5, uid);
        const lTarget = [5, 7, 9].includes(lp.dailyTarget) ? lp.dailyTarget : 5;
        batches.listening = {
          dailyTarget: lTarget,
          includeMastered: lp.includeMastered,
          localMasteredIds: getMasteredIds("listening", uid, stage),
        };
      }

      void prewarmStagePools({
        userId: uid,
        stage,
        maxGrade: activeGradeLevel,
        batches,
      });
    }, 400);

    return () => window.clearTimeout(timer);
  }, [stageHydrated, user?.id, stage, activeGradeLevel, activeGrammarCategory, vocabDone, grammarDone, readingDone, listeningDone]);

  const weakSpots = analyzeWeakSpots(wrongRecords, stage);

  const shortReadingTitle = summary.readingTitle.split(":")[0];

  const tasks = [
    {
      href: "/vocab",
      title: isEn ? "Vocabulary Flashcards" : "单词记忆卡片",
      meta: isEn
        ? `${summary.vocabCount} words · FSRS`
        : `当前阶段 ${summary.vocabCount} 词 · FSRS 记忆`,
      desc:
        stage === "ielts"
          ? isEn
            ? "IELTS academic word bank with custom targets, random draw, collocations, and US/UK audio."
            : "覆盖雅思核心学术词库，支持自定义词量、随机抽词、同义替换与英美音朗读。"
          : isEn
          ? `${meta.label} word bank with custom targets, random draw, textbook units, and US/UK audio.`
          : `覆盖${meta.label}核心词库，支持自定义词量、随机抽词、教材单元溯源与英美音朗读。`,
      cta: isEn ? "Study Words →" : "去背词 →",
      done: vocabDone,
      started: vocabStarted,
      icon: BookMarked,
      iconWrap: "bg-indigo-50 text-indigo-600",
      accentHover: "hover:border-indigo-300",
    },
    {
      href: "/grammar",
      title: isEn ? "Grammar: Clauses & Tenses" : "语法专项：从句与时态精练",
      meta: isEn ? "Highlighted · ~5 min" : "结构高亮 · 约 5 分钟",
      desc:
        stage === "ielts"
          ? isEn
            ? "Practice by grammar topic with key rule explanations, IELTS upgrades, and AI sentence breakdown."
            : "按语法专项分类刷题，覆盖高频考点，附核心规则解析、雅思句型进阶与 AI 拆解入口。"
          : isEn
          ? "Practice by grammar topic with key rule explanations, high-score sentence upgrades, and AI sentence breakdown."
          : "按语法专项分类刷题，覆盖高频考点，附核心规则解析、高分句型拓展与 AI 拆解入口。",
      cta: isEn ? "Practice Grammar →" : "去练语法 →",
      done: grammarDone,
      started: grammarStarted,
      icon: PenTool,
      iconWrap: "bg-violet-50 text-violet-600",
      accentHover: "hover:border-violet-300",
    },
    {
      href: "/reading",
      title: isEn ? `Reading: ${shortReadingTitle}` : `阅读理解：${shortReadingTitle}`,
      meta: isEn
        ? `Split View · ${summary.readingQuestionCount} Qs`
        : `左右分栏精读 · ${summary.readingQuestionCount} 题`,
      desc: isEn
        ? "Save words to your vocabulary book, analyze long sentences, get AI explanations, and locate evidence spans."
        : "支持划词加入生词本、长难句拆解、批改解析与原文依据句一键定位。",
      cta: isEn ? "Read Passage →" : "去精读 →",
      done: readingDone,
      started: readingStarted,
      icon: BookOpen,
      iconWrap: "bg-emerald-50 text-emerald-600",
      accentHover: "hover:border-emerald-300",
    },
    {
      href: "/listening",
      title:
        stage === "ielts"
          ? isEn
            ? "Listening: 3-Step & IELTS Section 1"
            : "听力精听：三步盲听与信息捕捉"
          : isEn
          ? "Listening: 3-Step & Info Capture"
          : "听力精听：三步盲听与信息捕捉",
      meta:
        stage === "ielts"
          ? isEn
            ? "IELTS Exam Mode · S1 Form"
            : "盲听三步 · 雅思考试模式"
          : isEn
          ? "Exam Mode · Info Capture"
          : "盲听三步 · 考试模式",
      desc:
        stage === "ielts"
          ? isEn
            ? "3-step blind-to-dictation flow, IELTS Section 1 distractor forms, exam mode, and one-click shadowing handoff."
            : "支持盲听三步法、雅思 Section 1 干扰项填表、1.0x 雅思考试模式，以及一键带入影子跟读。"
          : isEn
          ? "3-step blind-to-dictation flow, distractor info-capture forms, exam mode, and one-click shadowing handoff."
          : "支持盲听三步法、信息捕捉干扰项填表、1.0x 考试模式，以及一键带入影子跟读。",
      cta: isEn ? "Listen Now →" : "去精听 →",
      done: listeningDone,
      started: listeningStarted,
      icon: Headphones,
      iconWrap: "bg-sky-50 text-sky-600",
      accentHover: "hover:border-sky-300",
    },
    {
      href: "/speaking",
      title: isEn ? "Speaking Lab: Part 1-3 & Shadowing" : "口语实验室：情景 / 题卡 / 跟读",
      meta:
        stage === "ielts"
          ? isEn
            ? "Record & Replay · Band Score"
            : "录音回放 · 雅思口语实战"
          : isEn
          ? "Record & Replay · AI Coach"
          : "录音回放 · AI 口语教练",
      desc:
        stage === "ielts"
          ? isEn
            ? "IELTS Part 1-3 cue cards, real voice recording & playback, Idea Bank keywords, and Shadowing Studio."
            : "覆盖雅思 Part 1-3 题卡陈述、真实录音回放、灵感词库与影子跟读对比打分。"
          : isEn
          ? "Part 1-3 scenario Q&A, cue card speeches, real voice recording & playback, Idea Bank keywords, and Shadowing Studio."
          : "覆盖 Part 1-3 情景问答、题卡陈述、真实录音回放、灵感词库与影子跟读对比打分。",
      cta: isEn ? "Open Lab →" : "进入口语室 →",
      done: speakingDone,
      started: speakingStarted,
      icon: MessageSquare,
      iconWrap: "bg-amber-50 text-amber-600",
      accentHover: "hover:border-amber-300",
    },
  ];

  const doneCount = tasks.filter((t) => t.done).length;
  const nextTodoTask = tasks.find((t) => !t.done) ?? null;
  const pct = Math.round((doneCount / tasks.length) * 100);
  const activeDaysIn14 = heatmap14Days.filter((d) => d.count > 0).length;

  const skills = [
    { name: isEn ? "Vocab" : "词汇", value: vocabDone ? 85 : 65, color: "bg-indigo-500" },
    { name: isEn ? "Grammar" : "语法", value: grammarDone ? 82 : 60, color: "bg-violet-500" },
    { name: isEn ? "Reading" : "阅读", value: readingDone ? 88 : 68, color: "bg-emerald-500" },
    { name: isEn ? "Listen" : "听力", value: listeningDone ? 80 : 58, color: "bg-sky-500" },
    { name: isEn ? "Speak" : "口语", value: speakingDone ? 78 : 55, color: "bg-amber-500" },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-3.5 py-5 sm:px-6 sm:py-9">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3 sm:mb-7 sm:gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-medium text-slate-400">
              {isEn ? "Today's Study Plan" : "今日学习计划"}
            </p>
            {user && (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200/80">
                {isEn ? "Progress Synced" : "学习状态已同步"}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 break-words text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            {isEn
              ? `Hi${user ? `, ${user.username}` : ""} — stay focused today`
              : `你好${user ? `，${user.username}` : ""}，今天保持专注节奏`}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
        </div>
        {nextTodoTask ? (
          <Link
            href={nextTodoTask.href}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-violet-700"
          >
            {doneCount === 0
              ? isEn
                ? "Start First Task →"
                : "开始今日首项任务 →"
              : isEn
              ? `Continue: ${nextTodoTask.cta}`
              : `继续下一项：${nextTodoTask.cta}`}
          </Link>
        ) : (
          <button
            type="button"
            onClick={openVictoryReport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-amber-500/25 transition hover:from-amber-600 hover:to-orange-600"
          >
            <Trophy className="h-4 w-4" />
            {isEn ? "View Victory Report" : "查看今日通关战报"}
          </button>
        )}
      </div>

      {/* Parent Cheer Banner (when unseen encouragement arrives) */}
      {latestCheer && !latestCheer.seenAt && (
        <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 via-amber-50/70 to-white px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-600">
              <Heart className="h-4 w-4 fill-rose-500" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-rose-800">
                {isEn
                  ? `Encouragement from ${latestCheer.from}`
                  : `收到来自 ${latestCheer.from} 的鼓励`}
              </div>
              <p className="mt-0.5 break-words text-sm font-medium text-slate-800">{latestCheer.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissCheer}
            className="min-h-[40px] w-full shrink-0 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 active:scale-[0.98] sm:min-h-0 sm:w-auto sm:py-1.5"
          >
            {isEn ? "Got it, Thanks!" : "收下鼓励！"}
          </button>
        </div>
      )}

      {/* Auto Streak Freeze Protection Notice */}
      {autoProtectedDate && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50/85 px-4 py-3 text-xs text-sky-900">
          <div className="flex items-start gap-2 sm:items-center">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 sm:mt-0" />
            <span className="leading-relaxed">
              {isEn
                ? `Your Streak Freeze Shield automatically protected ${autoProtectedDate} so your ${consecutiveStreak}-day streak stays alive!`
                : `昨日（${autoProtectedDate}）未全勤打卡，系统已自动消耗 1 张「断签保护卡」保住你的 ${consecutiveStreak} 天连胜！`}
            </span>
          </div>
          <button
            type="button"
            onClick={dismissAutoProtectedNotice}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-sky-600 hover:bg-sky-100"
            aria-label={isEn ? "Dismiss" : "关闭提示"}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Daily Progress + Streak Freeze Shield + Victory Report CTA */}
      <div className="mb-4 rounded-2xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 px-4 py-4 shadow-sm sm:px-6 sm:py-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                {isEn
                  ? `Daily 5-Skill Completion (${doneCount} / ${tasks.length})`
                  : `今日五维学习完成度（${doneCount} / ${tasks.length}）`}
              </span>
              <span className="font-mono text-xs font-semibold text-indigo-600">{pct}%</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-200/80">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              title={isEn ? `Total full days: ${streakDays}` : `历史累计全勤 ${streakDays} 天`}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-200/80 bg-white/90 px-3 py-1.5 text-xs text-slate-600 sm:px-3.5 sm:py-2"
            >
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              {isEn ? (
                <>
                  Streak <strong className="text-slate-900">{consecutiveStreak}d</strong>
                </>
              ) : (
                <>
                  连胜 <strong className="text-slate-900">{consecutiveStreak} 天</strong>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowShieldTip((v) => !v)}
              aria-expanded={showShieldTip}
              className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200/80 bg-sky-50/85 px-3 py-1.5 text-xs text-sky-800 transition hover:bg-sky-100/80 active:scale-[0.98] sm:px-3.5 sm:py-2"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
              <span>
                {isEn ? `Shield ×${availableFreezeCards}` : `保签卡 ×${availableFreezeCards}`}
              </span>
              {availableFreezeCards < maxFreezeCards && (
                <span className="hidden text-[10px] text-sky-600 sm:inline">
                  {isEn ? `(${daysToNextFreezeCard}d to +1)` : `(差${daysToNextFreezeCard}天+1)`}
                </span>
              )}
            </button>
            {doneCount === tasks.length && (
              <button
                type="button"
                onClick={openVictoryReport}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-amber-500/25 transition hover:from-amber-600 hover:to-orange-600 active:scale-[0.98] sm:py-2"
              >
                <Trophy className="h-3.5 w-3.5" />
                {isEn ? "Victory Report" : "查看今日战报"}
              </button>
            )}
          </div>
        </div>
        {showShieldTip && (
          <div className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/90 px-3 py-2 text-xs leading-relaxed text-sky-900">
            <span>
              {availableFreezeCards >= maxFreezeCards
                ? isEn
                  ? `Max ${maxFreezeCards} Streak Freeze Shields held. If you miss a day, 1 shield auto-activates to keep your streak alive.`
                  : `已持有上限 ${maxFreezeCards} 张断签保护卡；若某天漏签，次日将自动消耗 1 张为你保住连胜。`
                : isEn
                ? `Complete ${daysToNextFreezeCard} more full day(s) to earn +1 Streak Freeze Shield (max ${maxFreezeCards}). Auto-protects a missed day.`
                : `再完成 ${daysToNextFreezeCard} 天全勤即可再获 1 张断签保护卡（最多持有 ${maxFreezeCards} 张），漏签时自动生效保住连胜。`}
            </span>
            <button
              type="button"
              onClick={() => setShowShieldTip(false)}
              className="shrink-0 text-[11px] font-medium text-sky-600 hover:text-sky-800"
            >
              {isEn ? "Close" : "收起"}
            </button>
          </div>
        )}
      </div>

      {/* Parent-Child / Milestone Reward Progress Bar */}
      {(() => {
        const rewardProg = getRewardProgress(rewardGoal, streakDays);
        return (
          <div className="mb-6 rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:mb-7 sm:px-5">
            {rewardGoal && rewardProg ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600">
                      <Gift className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900 sm:text-sm">
                          {rewardGoal.title}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                          {rewardGoal.setBy === "parent"
                            ? isEn
                              ? "Parent Agreement"
                              : "亲子奖励约定"
                            : isEn
                            ? "Personal Milestone"
                            : "自我奖励目标"}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {rewardProg.achieved ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                        <Sparkles className="h-3 w-3" />
                        {rewardGoal.claimedAt
                          ? isEn
                            ? "Claimed"
                            : "已兑现"
                          : isEn
                          ? "Unlocked! Claim Reward"
                          : "已达成！快去兑现奖励"}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {isEn
                          ? `${rewardProg.completed}/${rewardProg.targetDays} full days (${rewardProg.remaining} left)`
                          : `已全勤 ${rewardProg.completed}/${rewardProg.targetDays} 天（还差 ${rewardProg.remaining} 天）`}
                      </span>
                    )}
                    {rewardGoal.setBy === "self" && (
                      <button
                        type="button"
                        onClick={clearSelfRewardGoal}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                        title={isEn ? "Remove milestone" : "删除自定义目标"}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      rewardProg.achieved
                        ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                        : "bg-gradient-to-r from-rose-500 via-amber-500 to-indigo-500"
                    }`}
                    style={{ width: `${rewardProg.pct}%` }}
                  />
                </div>
              </div>
            ) : showGoalEditor ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!goalTitleInput.trim()) return;
                  setSelfRewardGoal(goalTitleInput.trim(), goalDaysInput);
                  setGoalTitleInput("");
                  setShowGoalEditor(false);
                }}
                className="space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Gift className="h-4 w-4 text-rose-500" />
                    {isEn ? "Set a Check-in Reward Milestone" : "设定打卡奖励小目标"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowGoalEditor(false)}
                    className="text-xs text-slate-400 hover:text-slate-600"
                  >
                    {isEn ? "Cancel" : "取消"}
                  </button>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={goalTitleInput}
                    onChange={(e) => setGoalTitleInput(e.target.value)}
                    maxLength={80}
                    placeholder={
                      stage === "xiaoxue" || stage === "zhongkao"
                        ? isEn
                          ? "e.g. Weekend movie night or a new book"
                          : "例如：周末看一场电影 / 挑一本喜欢的书"
                        : isEn
                        ? "e.g. Treat myself to a nice meal or new headphones"
                        : "例如：打卡达标奖励自己一顿大餐 / 买心仪好物"
                    }
                    className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-500"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[3, 5, 7, 14].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setGoalDaysInput(d)}
                        className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition active:scale-95 ${
                          goalDaysInput === d
                            ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {isEn ? `${d}d` : `${d}天`}
                      </button>
                    ))}
                    <button
                      type="submit"
                      disabled={!goalTitleInput.trim()}
                      className="min-h-[40px] flex-1 shrink-0 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-700 active:scale-[0.98] disabled:opacity-40 sm:flex-none"
                    >
                      {isEn ? "Save" : "保存"}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-600">
                  <Gift className="h-4 w-4 shrink-0 text-rose-500" />
                  <span>
                    {isEn
                      ? "Set a milestone reward (or ask your parent to set one in Admin) to stay motivated every day!"
                      : "还没有打卡奖励约定？设一个满 7 天的小奖励（家长也可在管理后台统一设定），每天打卡更有动力！"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGoalEditor(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isEn ? "Set Reward Goal" : "设定奖励目标"}
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Weak-Spot Recommendation Card */}
      {weakSpots.totalUnresolved > 0 && (
        <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 via-orange-50/40 to-white px-4 py-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:mb-7 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 sm:mt-0">
              <Target className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-amber-900">
                {isEn ? "Recommended Focus · Weak Spots" : "弱项突破推荐"}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                {weakSpots.topGrammarWeakSpot
                  ? isEn
                    ? `Top grammar weak spot: ${formatGrammarCategory(weakSpots.topGrammarWeakSpot.label, uiLang)} (${weakSpots.topGrammarWeakSpot.totalWrongs} misses)${weakSpots.readingWeakSpot ? ` · ${weakSpots.readingWeakSpot.questionCount} reading mistake(s)` : ""}`
                    : `语法高频薄弱考点：「${weakSpots.topGrammarWeakSpot.label}」（累计错 ${weakSpots.topGrammarWeakSpot.totalWrongs} 次）${weakSpots.readingWeakSpot ? ` · 阅读待清零 ${weakSpots.readingWeakSpot.questionCount} 题` : ""}`
                  : isEn
                  ? `You have ${weakSpots.totalUnresolved} unresolved reading/grammar mistake(s) ready to review.`
                  : `错题本中有 ${weakSpots.totalUnresolved} 道阅读/语法错题待清零，优先复盘提分最快。`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {weakSpots.topGrammarWeakSpot && (
              <Link
                href={`/grammar?focus=${encodeURIComponent(weakSpots.topGrammarWeakSpot.label)}`}
                className="inline-flex min-h-[36px] touch-manipulation items-center gap-1 rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 active:scale-[0.98]"
              >
                <span>{isEn ? "Drill Weak Spot" : "优先练薄弱考点"}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            <Link
              href="/mistakes"
              className="inline-flex min-h-[36px] touch-manipulation items-center gap-1 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 transition hover:bg-amber-50"
            >
              <span>
                {isEn
                  ? `Mistakes (${weakSpots.totalUnresolved})`
                  : `错题本清零 (${weakSpots.totalUnresolved})`}
              </span>
            </Link>
          </div>
        </div>
      )}

      {/* Tasks */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-1.5">
        <h2 className="text-[15px] font-semibold text-slate-900">
          {isEn ? "Today's Checklist" : "今日学习清单"}
        </h2>
        <span className="text-xs text-slate-400">
          {isEn
            ? "Vocabulary, Grammar, Reading, Listening & Speaking"
            : "覆盖词汇、语法、阅读、听力、口语五大模块"}
        </span>
      </div>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tasks.map((t) => {
          const Icon = t.icon;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`group flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${t.accentHover}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`grid h-7 w-7 place-items-center rounded-lg ${t.iconWrap}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      t.done
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70"
                        : t.started
                        ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200/80"
                        : "bg-indigo-50 text-indigo-700"
                    }`}
                  >
                    {t.done
                      ? isEn
                        ? "Done"
                        : "已完成"
                      : t.started
                      ? isEn
                        ? "Active"
                        : "学习中"
                      : isEn
                      ? "To Do"
                      : "待开始"}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">{t.meta}</span>
              </div>
              <h3 className="text-[15px] font-semibold text-slate-900 group-hover:text-indigo-700">
                {t.title}
              </h3>
              <p className="text-xs leading-relaxed text-slate-500">{t.desc}</p>
              <div className="mt-auto pt-2 text-right text-xs font-semibold text-indigo-600 transition-transform group-hover:translate-x-0.5">
                {t.cta}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Stats & Monthly Check-in Calendar */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {isEn ? "5-Skill Baseline" : "五维能力基线"}
              </h3>
              <span className="text-xs text-slate-400">{meta.radarLabel}</span>
            </div>
            <div className="space-y-3">
              {skills.map((s) => (
                <div key={s.name} className="grid grid-cols-[54px_1fr_36px] items-center gap-3 text-xs">
                  <span className="font-medium text-slate-600">{s.name}</span>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.value}%` }} />
                  </div>
                  <span className="text-right font-mono text-slate-500">{s.value}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <TrendingUp className="h-4 w-4 text-indigo-600" />
                {isEn ? "Listening & Speaking Growth" : "听说能力成长趋势"}
              </h3>
              <span className="text-[11px] text-slate-400">
                {isEn ? "Last 7 Days" : "近 7 天记录"}
              </span>
            </div>
            <div className="mb-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 px-2 py-2">
                <div className="text-[10px] text-slate-500">
                  {isEn ? (stage === "ielts" ? "Avg Band" : "Avg Score") : "口语均分"}
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-indigo-700">
                  {oralGrowth?.avgSpeakingScore != null ? oralGrowth.avgSpeakingScore.toFixed(1) : "--"}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-2 py-2">
                <div className="text-[10px] text-slate-500">{isEn ? "Speech WPM" : "平均语速"}</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-amber-700">
                  {oralGrowth && oralGrowth.avgWpm > 0 ? `${oralGrowth.avgWpm}` : "--"}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 px-2 py-2">
                <div className="text-[10px] text-slate-500">{isEn ? "Listen Acc" : "听力准确率"}</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-sky-700">
                  {oralGrowth?.avgListeningAccuracy != null ? `${oralGrowth.avgListeningAccuracy}%` : "--"}
                </div>
              </div>
            </div>
            {oralGrowth && (oralGrowth.speakingSessions > 0 || oralGrowth.listeningSessions > 0) ? (
              <div className="grid grid-cols-7 items-end gap-1.5 pt-1">
                {oralGrowth.recentDays.map((day) => {
                  const total = day.speakingCount + day.listeningCount;
                  const barH = total === 0 ? 8 : Math.min(48, 14 + total * 8);
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-1">
                      <div
                        title={`${day.date}: ${day.speakingCount} speaking, ${day.listeningCount} listening`}
                        className={`w-full rounded-t-md transition-all ${
                          total > 0 ? "bg-indigo-500" : "bg-slate-100"
                        }`}
                        style={{ height: `${barH}px` }}
                      />
                      <span className="font-mono text-[10px] text-slate-400">{day.label}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                {isEn
                  ? "Complete your first Speaking or Listening practice to unlock your 7-day trend."
                  : "完成首次口语对话、题卡陈述或精听后，这里将自动记录你的语速与准确率趋势。"}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {isEn ? "14-Day Heatmap" : "近 14 天热力图"}
              </h3>
              <span className="text-xs text-slate-400">
                {isEn ? `${activeDaysIn14} active days` : `活跃 ${activeDaysIn14} 天`}
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {heatmap14Days.map((d) => (
                <div
                  key={d.date}
                  title={
                    isEn ? `${d.date}: ${d.count} / 5 modules` : `${d.date}：完成 ${d.count} / 5 项`
                  }
                  className={`aspect-square rounded-md ${heatCellClass(d.count)}`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-3">
          <StudyCalendar />
        </div>
      </div>
    </div>
  );
}
