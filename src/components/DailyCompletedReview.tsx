"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, ClipboardCheck, X, XCircle } from "lucide-react";
import type { DailyReviewRecord } from "@/lib/daily-review";
import { useLearning } from "@/context/LearningContext";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

/**
 * 将题干中的英文填空下划线（如 _ 或 ___）渲染为更清晰的加长下划线，兼容所有移动端 Safari。
 */
export function renderPromptWithLongBlanks(text: string): React.ReactNode {
  if (!text || !text.includes("_")) return text;
  const regex = /(^|[\s([{"'“‘])(_+)(?=\s|[.,?!;:'"”’)\]]|$)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    const leadChar = match[1] ?? "";
    const matchStart = match.index;
    const before = text.slice(lastIndex, matchStart);
    if (before || leadChar) {
      nodes.push(<React.Fragment key={`t-${keyIdx++}`}>{before}{leadChar}</React.Fragment>);
    }
    nodes.push(
      <span
        key={`b-${keyIdx++}`}
        className="mx-1 inline-block w-14 border-b-[1.5px] border-gray-800 align-baseline sm:w-16"
        aria-label="blank"
      >
        &nbsp;
      </span>
    );
    lastIndex = matchStart + match[0].length;
  }

  if (nodes.length === 0) return text;
  const tail = text.slice(lastIndex);
  if (tail) {
    nodes.push(<React.Fragment key={`t-${keyIdx++}`}>{tail}</React.Fragment>);
  }
  return nodes;
}

interface DailyCompletedReviewProps {
  records: DailyReviewRecord[];
  moduleLabelZh: string;
  moduleLabelEn: string;
  buttonVariant?: "compact" | "prominent";
  className?: string;
}

export function DailyCompletedReview({
  records,
  moduleLabelZh,
  moduleLabelEn,
  buttonVariant = "compact",
  className = "",
}: DailyCompletedReviewProps) {
  const { uiLang } = useLearning();
  const isEn = uiLang === "en";
  const [open, setOpen] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const count = records.length;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          buttonVariant === "prominent"
            ? `inline-flex min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 active:scale-[0.98] ${className}`
            : `inline-flex min-h-[34px] shrink-0 touch-manipulation items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 active:scale-[0.98] ${className}`
        }
      >
        <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
        <span>
          {isEn
            ? `Today's Completed (${count})`
            : `今日已打卡 (${count})`}
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50/80 px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-gray-900 sm:text-base">
                  {isEn
                    ? `Today's Completed ${moduleLabelEn} (${count})`
                    : `今日已打卡 · ${moduleLabelZh}（共 ${count} 项）`}
                </h2>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  {isEn
                    ? "All questions you completed today and your submitted answers"
                    : "展示你今天已打卡完成的所有题目及你选择的答案"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 shrink-0 touch-manipulation place-items-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:bg-gray-100 hover:text-gray-800"
                aria-label={isEn ? "Close" : "关闭"}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-5">
              {count === 0 ? (
                <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/70 px-4 py-10 text-center">
                  <ClipboardCheck className="mx-auto mb-2 h-8 w-8 text-gray-300" />
                  <p className="text-sm font-medium text-gray-600">
                    {isEn ? "No completed items yet today" : "今天还没有已打卡完成的题目"}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    {isEn
                      ? "Finish any question or task and your answers will appear here automatically."
                      : "完成任意一题打卡后，题目与你的作答记录都会自动保存在这里。"}
                  </p>
                </div>
              ) : (
                records.map((rec, idx) => {
                  const isCollapsed = !!collapsedIds[rec.id];
                  return (
                    <div
                      key={rec.id}
                      className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleCollapse(rec.id)}
                        className="flex w-full items-start justify-between gap-2 bg-gray-50/70 px-3.5 py-2.5 text-left transition hover:bg-gray-100/70 sm:px-4"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-emerald-100 px-1.5 text-[11px] font-semibold text-emerald-700">
                              {idx + 1}
                            </span>
                            <span className="break-words text-xs font-semibold text-gray-900 sm:text-sm">
                              {rec.title}
                            </span>
                            {rec.summary && (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                {rec.summary}
                              </span>
                            )}
                          </div>
                          {rec.subtitle && (
                            <p className="mt-1 break-words text-[11px] text-gray-500">
                              {rec.subtitle}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2 pt-0.5 text-[11px] text-gray-400">
                          <span className="font-mono">{rec.completedAt}</span>
                          {isCollapsed ? (
                            <ChevronDown className="h-4 w-4 text-gray-400" />
                          ) : (
                            <ChevronUp className="h-4 w-4 text-gray-400" />
                          )}
                        </div>
                      </button>

                      {!isCollapsed && (
                        <div className="divide-y divide-gray-100 px-3.5 py-2 sm:px-4">
                          {rec.items.map((item, sIdx) => (
                            <div key={sIdx} className="space-y-2 py-2.5">
                              {item.prompt && (
                                <p className="break-words text-xs font-medium leading-relaxed text-gray-900 sm:text-sm">
                                  {rec.items.length > 1 ? `${sIdx + 1}. ` : ""}
                                  {renderPromptWithLongBlanks(item.prompt)}
                                </p>
                              )}

                              {Array.isArray(item.options) && item.options.length > 0 && (
                                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                  {item.options.map((opt, oIdx) => {
                                    const isUserChoice = item.userOptionIndex === oIdx;
                                    const isCorrectOpt = item.correctOptionIndex === oIdx;
                                    let optStyle = "border-gray-200 bg-white text-gray-700";
                                    if (isUserChoice && isCorrectOpt) {
                                      optStyle = "border-emerald-400 bg-emerald-50 text-emerald-900 font-medium";
                                    } else if (isUserChoice && !isCorrectOpt) {
                                      optStyle = "border-rose-400 bg-rose-50 text-rose-900 font-medium";
                                    } else if (isCorrectOpt) {
                                      optStyle = "border-emerald-300 bg-emerald-50/50 text-emerald-800";
                                    }
                                    return (
                                      <div
                                        key={oIdx}
                                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${optStyle}`}
                                      >
                                        <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-black/5 text-[10px] font-semibold">
                                          {LETTERS[oIdx] ?? oIdx + 1}
                                        </span>
                                        <span className="min-w-0 flex-1 break-words">
                                          {opt.replace(/^[A-Fa-f][.、:：)]\s*/, "")}
                                        </span>
                                        {isUserChoice && (
                                          <span className="shrink-0 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-medium text-white">
                                            {isEn ? "Mine" : "我选"}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${
                                    item.isCorrect === false
                                      ? "bg-rose-50 text-rose-700"
                                      : item.isCorrect === true
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-indigo-50 text-indigo-700"
                                  }`}
                                >
                                  {item.isCorrect === true && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                  {item.isCorrect === false && <XCircle className="h-3.5 w-3.5 shrink-0" />}
                                  <span className="font-medium">
                                    {isEn ? "My answer: " : "我的答案："}
                                  </span>
                                  <span className="break-words">{item.userAnswer || (isEn ? "(empty)" : "（未填写）")}</span>
                                </span>

                                {item.correctAnswer && item.correctAnswer !== item.userAnswer && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2 py-1 text-gray-700">
                                    <span className="font-medium">
                                      {item.referenceLabel ?? (isEn ? "Correct: " : "参考答案：")}
                                    </span>
                                    <span className="break-words">{item.correctAnswer}</span>
                                  </span>
                                )}
                              </div>

                              {item.explanation && (
                                <p className="whitespace-pre-line break-words rounded-lg border border-gray-200/80 bg-gray-50/80 px-2.5 py-1.5 text-xs leading-relaxed text-gray-600">
                                  {item.explanation}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end border-t border-gray-200 bg-gray-50/60 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-[40px] touch-manipulation rounded-lg bg-gray-900 px-5 py-2 text-xs font-medium text-white transition hover:bg-gray-800"
              >
                {isEn ? "Close" : "关闭"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
