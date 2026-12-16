"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookMarked, PenTool, BookOpen, Headphones, MessageSquare, TrendingUp } from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { SEED_READING_PASSAGE, SEED_VOCAB } from "@/data/seed";
import { getStageMeta } from "@/lib/i18n";
import { fetchDashboardSummary } from "@/lib/repository";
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
    heatmap14Days,
  } = useLearning();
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

  useEffect(() => {
    let active = true;
    fetchDashboardSummary(stage).then((res) => {
      if (active) setSummary(res);
    });
    setOralGrowth(getOralGrowthSnapshot(user?.id));
    return () => {
      active = false;
    };
  }, [stage, user?.id]);

  const shortReadingTitle = summary.readingTitle.split(":")[0];

  const tasks = [
    {
      href: "/vocab",
      title: isEn ? "Vocabulary Flashcards" : "单词记忆卡片",
      meta: isEn
        ? `${summary.vocabCount} words · FSRS`
        : `当前阶段 ${summary.vocabCount} 词 · FSRS 记忆`,
      desc: isEn
        ? "Covers Primary, Middle, High School & IELTS word banks with custom targets, random draw, textbook units, and US/UK audio."
        : "覆盖小学、初中、高中与雅思全阶段词库，支持自定义词量、随机抽词、教材单元溯源与英美音朗读。",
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
      desc: isEn
        ? "Practice by grammar topic with key rule explanations, IELTS upgrades, and AI sentence breakdown."
        : "按语法专项分类刷题，覆盖高频考点，附核心规则解析、雅思句型进阶与 AI 拆解入口。",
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
      title: isEn ? "Listening: 3-Step & Section 1" : "听力精听：三步盲听与信息捕捉",
      meta: isEn ? "Exam Mode · S1 Form" : "盲听三步 · 雅思考试模式",
      desc: isEn
        ? "3-step blind-to-dictation flow, PEP Grade 9 & IELTS Section 1 distractor forms, exam mode, and one-click shadowing handoff."
        : "支持盲听三步法、人教九年级与雅思 Section 1 干扰项填表、1.0x 考试模式，以及一键带入影子跟读。",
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
      meta: isEn ? "Record & Replay · Band Score" : "录音回放 · 人教九年级+雅思",
      desc: isEn
        ? "PEP Grade 9 & IELTS Part 1-3 cue cards, real voice recording & playback, Idea Bank keywords, and Shadowing Studio."
        : "覆盖人教九年级与雅思 Part 1-3 题卡陈述、真实录音回放、灵感词库与影子跟读对比打分。",
      cta: isEn ? "Open Lab →" : "进入口语室 →",
      done: speakingDone,
      started: speakingStarted,
      icon: MessageSquare,
      iconWrap: "bg-amber-50 text-amber-600",
      accentHover: "hover:border-amber-300",
    },
  ];

  const doneCount = tasks.filter((t) => t.done).length;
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
        <Link
          href="/vocab"
          className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-violet-700"
        >
          {isEn ? "Start First Task →" : "开始今日首项任务 →"}
        </Link>
      </div>

      {/* Daily Progress */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70 px-4 py-4 shadow-sm sm:mb-7 sm:gap-4 sm:px-6 sm:py-5">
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
        <div className="whitespace-nowrap rounded-xl border border-slate-200/70 bg-white/80 px-3 py-1.5 text-xs text-slate-500 sm:px-3.5 sm:py-2">
          {isEn ? (
            <>
              Streak <strong className="text-slate-900">{streakDays} days</strong>
            </>
          ) : (
            <>
              连续打卡 <strong className="text-slate-900">{streakDays} 天</strong>
            </>
          )}
        </div>
      </div>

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

      <div className="mb-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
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
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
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
                <div className="text-[10px] text-slate-500">{isEn ? "Avg Band" : "口语均分"}</div>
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

        <div className="lg:col-span-3">
          <StudyCalendar />
        </div>
      </div>
    </div>
  );
}
