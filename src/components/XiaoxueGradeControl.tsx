"use client";

import { useLearning } from "@/context/LearningContext";
import { XIAOXUE_GRADES, XIAOXUE_GRADE_LABELS, type XiaoxueGrade } from "@/lib/xiaoxue-grade";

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
    xiaoxueScopeGrade,
    setXiaoxueScopeGrade,
  } = useLearning();

  if (stage !== "xiaoxue") return null;

  const isSingleGrade = xiaoxueScopeGrade !== "all";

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
              {XIAOXUE_GRADE_LABELS[g]}
            </option>
          ))}
        </select>
      </div>

      <span className="hidden text-indigo-300 sm:inline">·</span>

      <div className="flex items-center gap-1.5">
        <span className="shrink-0 font-medium text-indigo-900">题库范围</span>
        <select
          value={String(xiaoxueScopeGrade)}
          onChange={(e) => {
            const val = e.target.value;
            setXiaoxueScopeGrade(val === "all" ? "all" : (Number(val) as XiaoxueGrade));
          }}
          className={`max-w-full rounded-lg border px-2 py-1 text-xs font-medium outline-none focus:border-indigo-500 ${
            isSingleGrade
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-indigo-200 bg-white text-indigo-700"
          }`}
        >
          {XIAOXUE_GRADES.map((g) => (
            <option key={g} value={String(g)}>
              {XIAOXUE_GRADE_LABELS[g]}
            </option>
          ))}
          <option value="all">全部</option>
        </select>
      </div>

      {!compact && (
        <span className="w-full text-[11px] text-indigo-700/80 sm:ml-auto sm:w-auto">
          当前显示{" "}
          <strong>
            {xiaoxueScopeGrade === "all" ? "全部年级" : XIAOXUE_GRADE_LABELS[xiaoxueScopeGrade]}
          </strong>{" "}
          单词与题目
        </span>
      )}
    </div>
  );
}
