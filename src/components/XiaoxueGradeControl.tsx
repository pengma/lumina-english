"use client";

import { useLearning } from "@/context/LearningContext";
import { getGradeLabel } from "@/lib/i18n";
import {
  HIGH_GRADES,
  JUNIOR_GRADES,
  XIAOXUE_GRADES,
  type HighGrade,
  type JuniorGrade,
  type StageGrade,
  type XiaoxueGrade,
} from "@/lib/xiaoxue-grade";

export function StageGradeControl({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const {
    uiLang,
    stage,
    xiaoxueGrade,
    setXiaoxueGrade,
    xiaoxueScopeGrade,
    setXiaoxueScopeGrade,
    zhongkaoGrade,
    setZhongkaoGrade,
    zhongkaoScopeGrade,
    setZhongkaoScopeGrade,
    gaokaoGrade,
    setGaokaoGrade,
    gaokaoScopeGrade,
    setGaokaoScopeGrade,
  } = useLearning();

  if (stage !== "xiaoxue" && stage !== "zhongkao" && stage !== "gaokao") return null;

  const isEn = uiLang === "en";

  const config =
    stage === "xiaoxue"
      ? {
          grades: XIAOXUE_GRADES as StageGrade[],
          myGrade: xiaoxueGrade as StageGrade,
          scopeGrade: xiaoxueScopeGrade as StageGrade | "all",
          onMyGradeChange: (g: number) => setXiaoxueGrade(g as XiaoxueGrade),
          onScopeChange: (v: string) =>
            setXiaoxueScopeGrade(v === "all" ? "all" : (Number(v) as XiaoxueGrade)),
          allOptionLabel: isEn ? "All (G1–G6)" : "全部（1–6年级）",
          allActiveLabel: isEn ? "All Grades (G1–G6)" : "全部年级（1–6年级）",
        }
      : stage === "zhongkao"
      ? {
          grades: JUNIOR_GRADES as StageGrade[],
          myGrade: zhongkaoGrade as StageGrade,
          scopeGrade: zhongkaoScopeGrade as StageGrade | "all",
          onMyGradeChange: (g: number) => setZhongkaoGrade(g as JuniorGrade),
          onScopeChange: (v: string) =>
            setZhongkaoScopeGrade(v === "all" ? "all" : (Number(v) as JuniorGrade)),
          allOptionLabel: isEn ? "All (G7–G9)" : "全部（七–九年级）",
          allActiveLabel: isEn ? "All Grades (G7–G9)" : "全部年级（七–九年级）",
        }
      : {
          grades: HIGH_GRADES as StageGrade[],
          myGrade: gaokaoGrade as StageGrade,
          scopeGrade: gaokaoScopeGrade as StageGrade | "all",
          onMyGradeChange: (g: number) => setGaokaoGrade(g as HighGrade),
          onScopeChange: (v: string) =>
            setGaokaoScopeGrade(v === "all" ? "all" : (Number(v) as HighGrade)),
          allOptionLabel: isEn ? "All (G10–G12)" : "全部（高一–高三）",
          allActiveLabel: isEn ? "All Grades (G10–G12)" : "全部年级（高一–高三）",
        };

  const isSingleGrade = config.scopeGrade !== "all";

  return (
    <div
      className={`flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/60 text-xs ${
        compact ? "px-2.5 py-1.5" : "px-3 py-2 sm:px-3.5"
      } ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">
          {isEn ? "My Grade" : "我的年级"}
        </span>
        <select
          value={config.myGrade}
          onChange={(e) => config.onMyGradeChange(Number(e.target.value))}
          className="max-w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-base font-medium text-gray-800 outline-none focus:border-indigo-500 sm:text-xs"
        >
          {config.grades.map((g) => (
            <option key={g} value={g}>
              {getGradeLabel(g, uiLang)}
            </option>
          ))}
        </select>
      </div>

      <span className="hidden text-indigo-300 sm:inline">·</span>

      <div className="flex items-center gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">
          {isEn ? "Question Bank" : "题库范围"}
        </span>
        <select
          value={String(config.scopeGrade)}
          onChange={(e) => config.onScopeChange(e.target.value)}
          className={`max-w-full rounded-lg border px-2 py-1 text-base font-medium outline-none focus:border-indigo-500 sm:text-xs ${
            isSingleGrade
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-indigo-200 bg-white text-indigo-700"
          }`}
        >
          {config.grades.map((g) => (
            <option key={g} value={String(g)}>
              {getGradeLabel(g, uiLang)}
            </option>
          ))}
          <option value="all">{config.allOptionLabel}</option>
        </select>
      </div>

      {!compact && (
        <span className="w-full text-[11px] text-indigo-700/85 sm:ml-auto sm:w-auto">
          {isEn ? "Applies to all modules: " : "全模块同步生效："}
          <strong>
            {config.scopeGrade === "all"
              ? config.allActiveLabel
              : getGradeLabel(config.scopeGrade, uiLang)}
          </strong>
        </span>
      )}
    </div>
  );
}

export const XiaoxueGradeControl = StageGradeControl;
