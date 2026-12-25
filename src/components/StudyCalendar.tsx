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

function getTodayDateParts(): { year: number; month: number; todayStr: string } {
  const d = new Date();
  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    todayStr: formatYmd(d.getFullYear(), d.getMonth(), d.getDate()),
  };
}

export function StudyCalendar() {
  const { user, uiLang, vocabDone, grammarDone, readingDone, listeningDone, speakingDone, frozenDates } =
    useLearning();
  const frozenSet = useMemo(() => new Set(frozenDates), [frozenDates]);
  const isEn = uiLang === "en";
  const [todayInfo, setTodayInfo] = useState(() => getTodayDateParts());
  const { year: todayYear, month: todayMonth, todayStr } = todayInfo;

  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth);
  const [monthLogs, setMonthLogs] = useState<Record<string, number>>({});
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const liveTodayCount = [vocabDone, grammarDone, readingDone, listeningDone, speakingDone].filter(
    Boolean
  ).length;

  // PWA 独立窗口挂后台跨午夜唤醒时，自动翻日更新“今日”高亮与可选日期
  useEffect(() => {
    const syncToday = () => {
      const next = getTodayDateParts();
      setTodayInfo((prev) => {
        if (prev.todayStr === next.todayStr) return prev;
        if (viewYear === prev.year && viewMonth === prev.month) {
          setViewYear(next.year);
          setViewMonth(next.month);
        }
        return next;
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncToday();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(syncToday, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [viewYear, viewMonth]);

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
  }, [user, viewYear, viewMonth, todayStr]);

  // 合并当天的实时内存完成度（含勾选与取消勾选），无需刷新页面即可精准同步
  const mergedLogs = useMemo(() => {
    const next = { ...monthLogs };
    if (viewYear === todayYear && viewMonth === todayMonth) {
      next[todayStr] = liveTodayCount;
    }
    return next;
  }, [monthLogs, viewYear, viewMonth, todayYear, todayMonth, todayStr, liveTodayCount]);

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
    const fresh = getTodayDateParts();
    setTodayInfo(fresh);
    setViewYear(fresh.year);
    setViewMonth(fresh.month);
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
          const isFrozen = !isFull && frozenSet.has(cell.dateStr);

          let boxStyle = "border-gray-100 bg-gray-50/70 text-gray-400";
          if (isFuture) {
            boxStyle = "border-transparent bg-white text-gray-300";
          } else if (isFull) {
            boxStyle = "border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold";
          } else if (isFrozen) {
            boxStyle = "border-sky-200 bg-sky-50 text-sky-700 font-semibold";
          } else if (isChecked) {
            boxStyle = "border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold";
          }

          const isSelected = selectedDate === cell.dateStr;
          const statusText = isFuture
            ? cell.dateStr
            : isFull
            ? isEn
              ? `${cell.dateStr}: Full check-in (5/5)`
              : `${cell.dateStr}：全勤打卡（完成 5/5 项）`
            : isFrozen
            ? isEn
              ? `${cell.dateStr}: Protected by Streak Freeze Shield`
              : `${cell.dateStr}：断签保护卡守护（连胜未中断）`
            : isChecked
            ? isEn
              ? `${cell.dateStr}: Completed ${count}/5 modules`
              : `${cell.dateStr}：已打卡（完成 ${count}/5 项）`
            : isEn
            ? `${cell.dateStr}: Not checked in`
            : `${cell.dateStr}：未打卡`;

          return (
            <button
              key={cell.dateStr}
              type="button"
              disabled={isFuture}
              onClick={() => setSelectedDate((prev) => (prev === cell.dateStr ? null : cell.dateStr || null))}
              title={statusText}
              aria-label={statusText}
              className={`flex min-h-[42px] flex-col items-center justify-center rounded-lg border text-xs transition active:scale-95 disabled:cursor-default disabled:active:scale-100 ${boxStyle} ${
                isToday ? "ring-2 ring-indigo-600 ring-offset-1" : isSelected ? "ring-2 ring-slate-400" : ""
              }`}
            >
              <span className="leading-none">{cell.day}</span>
              {!isFuture && (
                <span
                  className={`mt-1 h-1 w-1 rounded-full ${
                    isFull ? "bg-emerald-500" : isFrozen ? "bg-sky-500" : isChecked ? "bg-indigo-500" : "bg-gray-300"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 手机/平板触控点击日期查看详情条 */}
      {selectedDate && (() => {
        const count = mergedLogs[selectedDate] ?? 0;
        const isFull = count >= 5;
        const isFrozen = !isFull && frozenSet.has(selectedDate);
        const isChecked = count > 0;
        return (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <span>
              {isFull
                ? isEn
                  ? `${selectedDate} · Full check-in (5/5)`
                  : `${selectedDate} · 全勤打卡（完成 5/5 项）`
                : isFrozen
                ? isEn
                  ? `${selectedDate} · Protected by Streak Freeze Shield`
                  : `${selectedDate} · 断签保护卡守护（连胜未中断）`
                : isChecked
                ? isEn
                  ? `${selectedDate} · Completed ${count}/5 modules`
                  : `${selectedDate} · 已打卡（完成 ${count}/5 项）`
                : isEn
                ? `${selectedDate} · Not checked in`
                : `${selectedDate} · 未打卡`}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="shrink-0 text-[11px] font-medium text-slate-400 hover:text-slate-600"
            >
              {isEn ? "Close" : "收起"}
            </button>
          </div>
        );
      })()}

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
          <span className="h-2.5 w-2.5 rounded border border-sky-200 bg-sky-50" />
          {isEn ? "Shielded" : "保签日"}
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
