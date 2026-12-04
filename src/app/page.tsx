"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookMarked, PenTool, BookOpen, Headphones, MessageSquare } from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { SEED_READING_PASSAGE, SEED_VOCAB } from "@/data/seed";
import { getStageMeta } from "@/lib/i18n";
import { fetchDashboardSummary } from "@/lib/repository";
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

  useEffect(() => {
    let active = true;
    fetchDashboardSummary(stage).then((res) => {
      if (active) setSummary(res);
    });
    return () => {
      active = false;
    };
  }, [stage]);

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
      title: isEn ? "Listening: Intensive Dictation" : "听力精听：Science Fair 对话",
      meta: isEn ? "0.75x–1.2x Loop · ~6 min" : "变速单句循环 · 约 6 分钟",
      desc: isEn
        ? "Adjust playback speed (0.75x–1.2x), switch US/UK accents, toggle blind listening, and check keyword dictation."
        : "支持 0.75x–1.2x 变速、美英音切换、盲听开关与关键词挖空听写核对。",
      cta: isEn ? "Listen Now →" : "去精听 →",
      done: listeningDone,
      started: listeningStarted,
      icon: Headphones,
      iconWrap: "bg-sky-50 text-sky-600",
      accentHover: "hover:border-sky-300",
    },
    {
      href: "/speaking",
      title: isEn ? "AI Roleplay & Speaking Polish" : "AI 情景对话与表达润色",
      meta: isEn ? "Voice / Text · ~5 min" : "语音/文字双模 · 约 5 分钟",
      desc: isEn
        ? "Covers school speaking tests and IELTS Part 1 topics with mic input and instant native-style expression tips."
        : "覆盖中考人机听说与雅思 Part 1 话题，支持麦克风输入并实时给出地道表达建议。",
      cta: isEn ? "Start Speaking →" : "开始对话 →",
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
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                summary.source === "supabase"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {summary.source === "supabase"
                ? isEn
                  ? "Cloud Bank"
                  : "云端题库"
                : isEn
                ? "Local Seed"
                : "本地示例数据"}
            </span>
            {user && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-medium text-indigo-700 ring-1 ring-indigo-200/70">
                {isEn ? "Cloud Sync Active" : "账号进度云端同步中"}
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
