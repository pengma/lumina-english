"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Compass, GraduationCap, Globe, Check, Languages, ArrowRight } from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import type { LearningStage } from "@/types/learning";

interface StageOption {
  id: LearningStage;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  tagZh: string;
  tagEn: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
}

const STAGE_OPTIONS: StageOption[] = [
  {
    id: "xiaoxue",
    titleZh: "小学",
    titleEn: "Primary School",
    descZh: "覆盖 1–6 年级核心词汇、基础语法句型与日常听说启蒙。",
    descEn: "Grades 1–6 core vocabulary, basic sentence patterns, and listening starters.",
    tagZh: "1–6 年级",
    tagEn: "Grades 1–6",
    icon: BookOpen,
    iconBg: "bg-emerald-50 text-emerald-600",
  },
  {
    id: "zhongkao",
    titleZh: "初中",
    titleEn: "Middle School",
    descZh: "夯实 1,987 核心词汇，系统突破语法专题与阅读细节定位。",
    descEn: "1,987 core words, systematic grammar drills, and reading detail location.",
    tagZh: "初中阶段",
    tagEn: "Middle",
    icon: Compass,
    iconBg: "bg-sky-50 text-sky-600",
  },
  {
    id: "gaokao",
    titleZh: "高中",
    titleEn: "High School",
    descZh: "强化 1,924 进阶词汇，训练长难句拆解与逻辑推理能力。",
    descEn: "1,924 advanced words, complex sentence analysis, and logical inference.",
    tagZh: "高中阶段",
    tagEn: "High",
    icon: GraduationCap,
    iconBg: "bg-indigo-50 text-indigo-600",
  },
  {
    id: "ielts",
    titleZh: "雅思",
    titleEn: "IELTS",
    descZh: "学术同义替换、阅读快速定位与高频听说读写高分训练。",
    descEn: "Academic paraphrasing, fast reading location, and Band 6.5+ training.",
    tagZh: "IELTS",
    tagEn: "Academic",
    icon: Globe,
    iconBg: "bg-amber-50 text-amber-600",
  },
];

export function StageOnboardingGate() {
  const { user, uiLang, setUiLang, syncedRemoteStage, confirmInitialStage } = useLearning();
  const isEn = uiLang === "en";

  const [selected, setSelected] = useState<LearningStage | null>(syncedRemoteStage);
  const [hasInteracted, setHasInteracted] = useState(false);

  useEffect(() => {
    if (!hasInteracted && syncedRemoteStage) {
      setSelected(syncedRemoteStage);
    }
  }, [syncedRemoteStage, hasInteracted]);

  const handleSelect = (id: LearningStage) => {
    setHasInteracted(true);
    setSelected(id);
  };

  const handleConfirm = () => {
    if (!selected) return;
    confirmInitialStage(selected);
  };

  return (
    <div className="min-h-dvh w-full overflow-y-auto bg-gradient-to-br from-slate-50 via-indigo-50/45 to-emerald-50/35 pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:pt-[max(2.5rem,env(safe-area-inset-top))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))]">
      <div className="mx-auto flex w-full max-w-3xl flex-col">
        {/* Top bar */}
        <div className="mb-5 flex items-center justify-between gap-3 sm:mb-7">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 font-serif text-base font-bold text-white shadow-sm shadow-indigo-500/25">
              L
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900">
              Lumina English
            </span>
          </div>

          <button
            type="button"
            onClick={() => setUiLang(isEn ? "zh" : "en")}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur transition hover:border-indigo-300 hover:text-indigo-700"
            title={isEn ? "切换到中文界面" : "Switch to English UI"}
          >
            <Languages className="h-3.5 w-3.5 text-indigo-600" />
            <span>{isEn ? "中文" : "EN"}</span>
          </button>
        </div>

        {/* Main Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-lg shadow-slate-200/60 backdrop-blur sm:p-8">
          <div className="mb-6 text-center sm:mb-7">
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200/70">
              {syncedRemoteStage
                ? isEn
                  ? "New device detected · Confirm your stage"
                  : "新设备首次登录 · 请确认学习阶段"
                : isEn
                ? "Welcome · Choose your learning stage"
                : "欢迎加入 · 请先选择学习阶段"}
            </span>
            <h1 className="mt-3 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              {isEn
                ? `Hi${user ? `, ${user.username}` : ""}! Which stage are you studying for?`
                : `你好${user ? `，${user.username}` : ""}，请选择你当前的学习阶段`}
            </h1>
            <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-slate-500 sm:text-sm">
              {isEn
                ? "Your choice will sync across all your devices. You can still switch stages anytime from the top bar."
                : "选择后将自动同步到你的云端账号并记住当前设备偏好，之后依然可以随时在页面上方切换学段。"}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
            {STAGE_OPTIONS.map((item) => {
              const Icon = item.icon;
              const isSelected = selected === item.id;
              const isCloudSynced = syncedRemoteStage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  aria-pressed={isSelected}
                  className={`group relative flex flex-col items-start rounded-2xl border p-4 text-left transition sm:p-5 ${
                    isSelected
                      ? "border-indigo-600 bg-indigo-50/55 ring-2 ring-indigo-600/20"
                      : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60"
                  }`}
                >
                  <div className="mb-3 flex w-full items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${item.iconBg}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-slate-900">
                            {isEn ? item.titleEn : item.titleZh}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {isEn ? item.tagEn : item.tagZh}
                          </span>
                        </div>
                        {isCloudSynced && (
                          <span className="mt-0.5 inline-block text-[11px] font-medium text-indigo-600">
                            {isEn ? "Synced from your account" : "云端账号当前学段"}
                          </span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border transition ${
                        isSelected
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-300 bg-white text-transparent"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-500 sm:text-[13px]">
                    {isEn ? item.descEn : item.descZh}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-5 sm:mt-7 sm:flex-row">
            <p className="text-center text-xs text-slate-400 sm:text-left">
              {selected
                ? isEn
                  ? `Selected: ${STAGE_OPTIONS.find((s) => s.id === selected)?.titleEn}`
                  : `已选择：${STAGE_OPTIONS.find((s) => s.id === selected)?.titleZh}`
                : isEn
                ? "Tap a stage card above to continue"
                : "请点击上方任意学段卡片以继续"}
            </p>
            <button
              type="button"
              disabled={!selected}
              onClick={handleConfirm}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 text-sm font-medium text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto sm:min-w-[220px]"
            >
              <span>{isEn ? "Confirm & Enter Home" : "确认并进入主页"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
