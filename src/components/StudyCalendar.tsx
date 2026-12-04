"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { fetchMonthStudyLogs } from "@/lib/repository";

const WEEKDAYS_ZH = ["一", "二", "三", "四", "五", "六", "日"];
const WEEKDAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatYmd(year: number, monthZero: number, day: number): string {
  return `${year}-${String(monthZero + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function StudyCalendar() {
  const { user, uiLang, vocabDone, grammarDone, readingDone, listeningDone, speakingDone } =
    useLearning();
  const isEn = uiLang === "en";
  const now = useMemo(() => new Date(), []);
  const todayStr = formatYmd(now.getFullYear(), now.getMonth(), now.getDate());

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [monthLogs, setMonthLogs] = useState<Record<string, number>>({});

  const liveTodayCount = [vocabDone, grammarDone, readingDone, listeningDone, speakingDone].filter(
    Boolean
  ).length;

  useEffect(() => {
    let active = true;
    if (!user) {
      setMonthLogs({});
      return;
    }
    fetchMonthStudyLogs(user.id, viewYear, viewMonth).then((map) => {
      if (active) setMonthLogs(map);
    });
    return () => {
      active = false;
    };
  }, [user, viewYear, viewMonth, liveTodayCount]);

  // 合并当天的实时内存完成度，无需刷新页面即可看到最新打卡状态
  const mergedLogs = useMemo(() => {
    const next = { ...monthLogs };
    if (viewYear === now.getFullYear() && viewMonth === now.getMonth()) {
      next[todayStr] = Math.max(next[todayStr] ?? 0, liveTodayCount);
    }
    return next;
  }, [monthLogs, viewYear, viewMonth, now, todayStr, liveTodayCount]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  // getDay(): 0(周日)..6(周六) -> 转换为周一为首列 (0..6)
  const firstWeekday = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;

  const cells: Array<{ day: number | null; dateStr?: string }> = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, dateStr: formatYmd(viewYear, viewMonth, d) });
  }

  const checkedDaysCount = Object.entries(mergedLogs).filter(
    ([date, cnt]) => date.startsWith(`${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`) && cnt > 0
  ).length;

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const weekdays = isEn ? WEEKDAYS_EN : WEEKDAYS_ZH;

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">
            {isEn
              ? `${MONTH_NAMES_EN[viewMonth]} ${viewYear} Check-in Calendar`
              : `${viewYear} 年 ${viewMonth + 1} 月打卡日历`}
          </h3>
          <p className="mt-0.5 text-xs text-gray-400">
            {isEn ? (
              <>
                Checked in <strong className="text-indigo-600">{checkedDaysCount}</strong> days this month
              </>
            ) : (
              <>
                本月已打卡 <strong className="text-indigo-600">{checkedDaysCount}</strong> 天
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={goPrevMonth}
            className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50"
            title={isEn ? "Previous month" : "上个月"}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={goToday}
            className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
          >
            {isEn ? "This Month" : "本月"}
          </button>
          <button
            onClick={goNextMonth}
            className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50"
            title={isEn ? "Next month" : "下个月"}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Weekday headers */}
      <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-gray-400">
        {weekdays.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (!cell.day || !cell.dateStr) {
            return <div key={`empty-${idx}`} className="h-10" />;
          }

          const count = mergedLogs[cell.dateStr] ?? 0;
          const isToday = cell.dateStr === todayStr;
          const isFuture = cell.dateStr > todayStr;
          const isFull = count >= 5;
          const isChecked = count > 0;

          let boxStyle = "border-gray-100 bg-gray-50/70 text-gray-400";
          if (isFuture) {
            boxStyle = "border-transparent bg-white text-gray-300";
          } else if (isFull) {
            boxStyle = "border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold";
          } else if (isChecked) {
            boxStyle = "border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold";
          }

          return (
            <div
              key={cell.dateStr}
              title={
                isFuture
                  ? `${cell.dateStr}`
                  : isChecked
                  ? isEn
                    ? `${cell.dateStr}: Completed ${count}/5 modules`
                    : `${cell.dateStr}：已打卡（完成 ${count}/5 项）`
                  : isEn
                  ? `${cell.dateStr}: Not checked in`
                  : `${cell.dateStr}：未打卡`
              }
              className={`flex h-10 flex-col items-center justify-center rounded-lg border text-xs transition ${boxStyle} ${
                isToday ? "ring-2 ring-indigo-600 ring-offset-1" : ""
              }`}
            >
              <span className="leading-none">{cell.day}</span>
              {!isFuture && (
                <span
                  className={`mt-1 h-1 w-1 rounded-full ${
                    isFull ? "bg-emerald-500" : isChecked ? "bg-indigo-500" : "bg-gray-300"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-gray-100 pt-3 text-[11px] text-gray-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-indigo-200 bg-indigo-50" />
          {isEn ? "Partial (1–4)" : "已打卡 (1–4项)"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-emerald-200 bg-emerald-50" />
          {isEn ? "Full (5/5)" : "全勤 (5/5)"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-gray-200 bg-gray-50" />
          {isEn ? "Missed" : "未打卡"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded ring-2 ring-indigo-600" />
          {isEn ? "Today" : "今日"}
        </span>
      </div>
    </div>
  );
}
