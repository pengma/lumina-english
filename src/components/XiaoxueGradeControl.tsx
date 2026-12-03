"use client";

import { useLearning } from "@/context/LearningContext";
import { getDefaultMaxGrade, XIAOXUE_GRADES, type XiaoxueGrade } from "@/lib/xiaoxue-grade";

export function XiaoxueGradeControl({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const {
    stage,
    xiaoxueGrade,
    setXiaoxueGrade,
    xiaoxueMaxGradeOverride,
    setXiaoxueMaxGradeOverride,
    effectiveXiaoxueMaxGrade,
  } = useLearning();

  if (stage !== "xiaoxue") return null;

  const defaultMax = getDefaultMaxGrade(xiaoxueGrade);
  const isManualOverride = xiaoxueMaxGradeOverride !== null && xiaoxueMaxGradeOverride !== defaultMax;

  return (
    <div
      className={`flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl border border-indigo-200/80 bg-indigo-50/60 text-xs ${
        compact ? "px-2.5 py-1.5" : "mb-4 px-3 py-2.5 sm:px-3.5"
      } ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">我的年级</span>
        <select
          value={xiaoxueGrade}
          onChange={(e) => setXiaoxueGrade(Number(e.target.value) as XiaoxueGrade)}
          className="max-w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs font-medium text-gray-800 outline-none focus:border-indigo-500"
        >
          {XIAOXUE_GRADES.map((g) => (
            <option key={g} value={g}>
              小学{g}年级
            </option>
          ))}
        </select>
      </div>

      <span className="hidden text-indigo-300 sm:inline">·</span>

      <div className="flex items-center gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">题库范围</span>
        <select
          value={xiaoxueMaxGradeOverride === null ? "auto" : String(xiaoxueMaxGradeOverride)}
          onChange={(e) => {
            const val = e.target.value;
            setXiaoxueMaxGradeOverride(val === "auto" ? null : (Number(val) as XiaoxueGrade));
          }}
          className={`max-w-full rounded-lg border px-2 py-1 text-xs font-medium outline-none focus:border-indigo-500 ${
            isManualOverride
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-indigo-200 bg-white text-indigo-700"
          }`}
        >
          <option value="auto">默认推荐（1-{defaultMax}年级）</option>
          {XIAOXUE_GRADES.filter((g) => g >= 2).map((g) => (
            <option key={g} value={g}>
              手动选择：1-{g}年级
            </option>
          ))}
        </select>
      </div>

      {!compact && (
        <span className="w-full text-[11px] text-indigo-700/80 sm:ml-auto sm:w-auto">
          当前显示 <strong>1-{effectiveXiaoxueMaxGrade}年级</strong> 单词与题目
          {isManualOverride ? "（已手动拓展）" : ""}
        </span>
      )}
    </div>
  );
}
