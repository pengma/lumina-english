"use client";

import { useLearning } from "@/context/LearningContext";
import { getGradeLabel } from "@/lib/i18n";
import { XIAOXUE_GRADES, type XiaoxueGrade } from "@/lib/xiaoxue-grade";

export function XiaoxueGradeControl({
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
  } = useLearning();

  if (stage !== "xiaoxue") return null;

  const isEn = uiLang === "en";
  const isSingleGrade = xiaoxueScopeGrade !== "all";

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
          value={xiaoxueGrade}
          onChange={(e) => setXiaoxueGrade(Number(e.target.value) as XiaoxueGrade)}
          className="max-w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-base font-medium text-gray-800 outline-none focus:border-indigo-500 sm:text-xs"
        >
          {XIAOXUE_GRADES.map((g) => (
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
          value={String(xiaoxueScopeGrade)}
          onChange={(e) => {
            const val = e.target.value;
            setXiaoxueScopeGrade(val === "all" ? "all" : (Number(val) as XiaoxueGrade));
          }}
          className={`max-w-full rounded-lg border px-2 py-1 text-base font-medium outline-none focus:border-indigo-500 sm:text-xs ${
            isSingleGrade
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-indigo-200 bg-white text-indigo-700"
          }`}
        >
          {XIAOXUE_GRADES.map((g) => (
            <option key={g} value={String(g)}>
              {getGradeLabel(g, uiLang)}
            </option>
          ))}
          <option value="all">{isEn ? "All (G1–G6)" : "全部（1–6年级）"}</option>
        </select>
      </div>

      {!compact && (
        <span className="w-full text-[11px] text-indigo-700/85 sm:ml-auto sm:w-auto">
          {isEn ? "Applies to all modules: " : "全模块同步生效："}
          <strong>
            {xiaoxueScopeGrade === "all"
              ? isEn
                ? "All Grades (G1–G6)"
                : "全部年级（1–6年级）"
              : getGradeLabel(xiaoxueScopeGrade, uiLang)}
          </strong>
        </span>
      )}
    </div>
  );
}
