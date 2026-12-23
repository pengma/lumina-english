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
  const allOptionLabel = isEn ? "All" : "全部";

  const config =
    stage === "xiaoxue"
      ? {
          grades: XIAOXUE_GRADES as StageGrade[],
          myGrade: xiaoxueGrade as StageGrade,
          scopeGrade: xiaoxueScopeGrade as StageGrade | "all",
          onMyGradeChange: (g: number) => setXiaoxueGrade(g as XiaoxueGrade),
          onScopeChange: (v: string) =>
            setXiaoxueScopeGrade(v === "all" ? "all" : (Number(v) as XiaoxueGrade)),
        }
      : stage === "zhongkao"
      ? {
          grades: JUNIOR_GRADES as StageGrade[],
          myGrade: zhongkaoGrade as StageGrade,
          scopeGrade: zhongkaoScopeGrade as StageGrade | "all",
          onMyGradeChange: (g: number) => setZhongkaoGrade(g as JuniorGrade),
          onScopeChange: (v: string) =>
            setZhongkaoScopeGrade(v === "all" ? "all" : (Number(v) as JuniorGrade)),
        }
      : {
          grades: HIGH_GRADES as StageGrade[],
          myGrade: gaokaoGrade as StageGrade,
          scopeGrade: gaokaoScopeGrade as StageGrade | "all",
          onMyGradeChange: (g: number) => setGaokaoGrade(g as HighGrade),
          onScopeChange: (v: string) =>
            setGaokaoScopeGrade(v === "all" ? "all" : (Number(v) as HighGrade)),
        };

  const isSingleGrade = config.scopeGrade !== "all";

  return (
    <div
      className={`flex flex-wrap items-center text-[11px] min-[375px]:text-xs ${
        compact
          ? "gap-x-2 gap-y-1 rounded-full border border-indigo-200/80 bg-indigo-50/70 px-2.5 py-0.5"
          : "gap-x-2 gap-y-1 rounded-xl border border-indigo-200/80 bg-indigo-50/60 px-2 py-1 min-[375px]:gap-x-2.5 min-[375px]:px-2.5 min-[375px]:py-1.5"
      } ${className}`}
    >
      <div className="flex min-w-0 items-center gap-1 min-[375px]:gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">
          {isEn ? "Grade" : "我的年级"}
        </span>
        <select
          value={config.myGrade}
          onChange={(e) => config.onMyGradeChange(Number(e.target.value))}
          className={`max-w-full touch-manipulation border border-indigo-200 bg-white font-medium text-gray-800 outline-none focus:border-indigo-500 ${
            compact
              ? "rounded-full px-2 py-0.5 text-xs"
              : "min-h-[32px] rounded-lg px-1.5 py-0.5 text-base min-[375px]:min-h-[34px] min-[375px]:px-2 min-[375px]:py-1 sm:min-h-0 sm:text-xs"
          }`}
        >
          {config.grades.map((g) => (
            <option key={g} value={g}>
              {getGradeLabel(g, uiLang)}
            </option>
          ))}
        </select>
      </div>

      <span className="hidden text-indigo-300 min-[375px]:inline">·</span>

      <div className="flex min-w-0 items-center gap-1 min-[375px]:gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">
          {isEn ? "Bank" : "题库范围"}
        </span>
        <select
          value={String(config.scopeGrade)}
          onChange={(e) => config.onScopeChange(e.target.value)}
          className={`max-w-full touch-manipulation border font-medium outline-none focus:border-indigo-500 ${
            compact
              ? "rounded-full px-2 py-0.5 text-xs"
              : "min-h-[32px] rounded-lg px-1.5 py-0.5 text-base min-[375px]:min-h-[34px] min-[375px]:px-2 min-[375px]:py-1 sm:min-h-0 sm:text-xs"
          } ${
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
          <option value="all">{allOptionLabel}</option>
        </select>
      </div>
    </div>
  );
}

export const XiaoxueGradeControl = StageGradeControl;
