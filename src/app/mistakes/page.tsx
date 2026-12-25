"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Trash2, RotateCcw, Volume2 } from "lucide-react";
import {
  deleteWrongQuestion,
  fetchWrongQuestions,
  setWrongQuestionResolved,
  type WrongQuestionRecord,
} from "@/lib/repository";
import { useLearning } from "@/context/LearningContext";
import { formatGrammarTopic, getStageMeta, hasChinese, stripChineseAnnotations } from "@/lib/i18n";
import { speakEnglish, stopSpeaking } from "@/lib/speech";

function cleanOptionText(opt: string): string {
  return opt.replace(/^[A-Da-d][.、:：\s]\s*/, "").trim() || opt;
}

export default function MistakesPage() {
  const { user, uiLang, stage } = useLearning();
  const isEn = uiLang === "en";
  const stageMeta = getStageMeta(stage, uiLang);
  const [items, setItems] = useState<WrongQuestionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterModule, setFilterModule] = useState<"all" | "grammar" | "reading">("all");
  const [onlyUnresolved, setOnlyUnresolved] = useState(true);
  const [onlyCurrentStage, setOnlyCurrentStage] = useState(false);
  const [retryChoices, setRetryChoices] = useState<Record<string, number>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!actionError) return;
    const t = window.setTimeout(() => setActionError(null), 4000);
    return () => window.clearTimeout(t);
  }, [actionError]);

  useEffect(() => {
    let active = true;
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchWrongQuestions(user.id).then((list) => {
      if (active) {
        setItems(list);
        setLoading(false);
      }
    });
    return () => {
      active = false;
      stopSpeaking();
    };
  }, [user]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (filterModule !== "all" && it.module !== filterModule) return false;
      if (onlyCurrentStage && it.stage !== stage) return false;
      if (onlyUnresolved && it.resolved) return false;
      return true;
    });
  }, [items, filterModule, onlyCurrentStage, stage, onlyUnresolved]);

  const unresolvedCount = items.filter((i) => !i.resolved).length;
  const letters = ["A", "B", "C", "D"];

  const toggleResolve = async (rec: WrongQuestionRecord) => {
    if (!user) return;
    const prevVal = rec.resolved;
    const nextVal = !prevVal;
    setActionError(null);
    setItems((prev) => prev.map((it) => (it.id === rec.id ? { ...it, resolved: nextVal } : it)));
    const ok = await setWrongQuestionResolved(user.id, rec.id, nextVal);
    if (!ok) {
      setItems((prev) => prev.map((it) => (it.id === rec.id ? { ...it, resolved: prevVal } : it)));
      setActionError(
        isEn
          ? "Sync failed — please check your network and try again."
          : "云端同步失败，已恢复原状态，请检查网络后重试。"
      );
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    setActionError(null);
    const removedIndex = items.findIndex((it) => it.id === id);
    const removedRecord = removedIndex >= 0 ? items[removedIndex] : null;
    setItems((prev) => prev.filter((it) => it.id !== id));
    const ok = await deleteWrongQuestion(user.id, id);
    if (!ok && removedRecord) {
      setItems((prev) => {
        if (prev.some((it) => it.id === removedRecord.id)) return prev;
        const next = [...prev];
        const idx = removedIndex >= 0 && removedIndex <= next.length ? removedIndex : 0;
        next.splice(idx, 0, removedRecord);
        return next;
      });
      setActionError(
        isEn
          ? "Failed to remove — please check your network and try again."
          : "移除失败，已恢复该错题，请检查网络后重试。"
      );
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl px-3.5 py-5 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/"
            className="mb-2 inline-block rounded-lg border border-gray-200 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            {isEn ? "← Back to Home" : "← 返回首页"}
          </Link>
          <h1 className="text-xl font-semibold text-gray-900">
            {isEn ? "Mistake Notebook" : "我的错题本"}
          </h1>
          <p className="mt-0.5 text-xs text-gray-500">
            {isEn
              ? `Wrong answers from Grammar & Reading are saved here and synced to the cloud (${unresolvedCount} unresolved).`
              : `语法与阅读练习中答错的题目会自动收录于此，支持原地重练与云端同步（当前待攻克 ${unresolvedCount} 题）。`}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            { id: "all" as const, label: isEn ? "All" : "全部错题" },
            { id: "grammar" as const, label: isEn ? "Grammar" : "语法错题" },
            { id: "reading" as const, label: isEn ? "Reading" : "阅读错题" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterModule(tab.id)}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                filterModule === tab.id
                  ? "bg-white text-gray-900 shadow-sm"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-gray-600">
            <input
              type="checkbox"
              checked={onlyCurrentStage}
              onChange={() => setOnlyCurrentStage((v) => !v)}
              className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
            />
            <span>
              {isEn
                ? `${stageMeta?.label ?? stage} only`
                : `仅看当前学段（${stageMeta?.label ?? stage}）`}
            </span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-gray-600">
            <input
              type="checkbox"
              checked={onlyUnresolved}
              onChange={() => setOnlyUnresolved((v) => !v)}
              className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
            />
            <span>{isEn ? "Unresolved only" : "仅显示未攻克"}</span>
          </label>
        </div>
      </div>

      {actionError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-gray-200 bg-white py-16 text-center text-sm text-gray-400">
          {isEn ? "Loading mistakes from cloud..." : "正在从云端加载错题本..."}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center">
          <p className="text-sm font-medium text-gray-700">
            {items.length === 0
              ? isEn
                ? "No mistakes recorded yet — keep it up!"
                : "目前还没有错题记录，继续保持！"
              : isEn
              ? "No unresolved mistakes under the current filter."
              : "当前筛选条件下没有待攻克错题。"}
          </p>
          <p className="mt-1 text-xs text-gray-400">
            {isEn
              ? "Incorrect questions from Grammar and Reading will appear here automatically."
              : "做语法练习或阅读理解时答错的题目会自动收录到这里，方便考前集中复盘。"}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((rec) => {
            const retried = retryChoices[rec.id];
            const showAnswer = retried !== undefined || rec.resolved;

            return (
              <div key={rec.id} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700">
                      {rec.module === "grammar"
                        ? isEn
                          ? "Grammar"
                          : "语法"
                        : isEn
                        ? "Reading"
                        : "阅读"}
                    </span>
                    <span className="rounded-full border border-gray-200 bg-[#f7f7f8] px-2.5 py-0.5 text-gray-600">
                      {getStageMeta(rec.stage, uiLang)?.label ?? rec.stage}
                    </span>
                    <span className="text-gray-400">
                      {isEn
                        ? rec.module === "grammar"
                          ? formatGrammarTopic(rec.title, "", uiLang)
                          : hasChinese(rec.title)
                          ? stripChineseAnnotations(rec.title) || "Reading Passage"
                          : rec.title
                        : rec.title}
                    </span>
                  </div>
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-600">
                    {isEn ? `Missed ${rec.wrongCount}x` : `错 ${rec.wrongCount} 次`}
                  </span>
                </div>

                <div className="mb-3 flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-serif text-base font-medium leading-relaxed text-gray-900">
                    {rec.prompt}
                  </p>
                  {showAnswer && (
                    <button
                      type="button"
                      onClick={() => {
                        const answerText = cleanOptionText(rec.options[rec.correctIndex] || "");
                        const spoken = rec.prompt.includes("___")
                          ? rec.prompt.replace(/_{2,}/g, answerText)
                          : rec.prompt;
                        speakEnglish(spoken, "en-US", { sentenceMode: true });
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-100"
                      title={isEn ? "Listen to sentence" : "朗读完整句子"}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{isEn ? "Listen" : "朗读"}</span>
                    </button>
                  )}
                </div>

                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  {rec.options.map((opt, idx) => {
                    let cls = "border-gray-200 bg-white hover:bg-gray-50";
                    if (showAnswer) {
                      if (idx === rec.correctIndex) cls = "border-emerald-500 bg-emerald-50";
                      else if (retried === idx && idx !== rec.correctIndex) cls = "border-rose-500 bg-rose-50";
                    }
                    return (
                      <button
                        key={idx}
                        onClick={() => setRetryChoices((prev) => ({ ...prev, [rec.id]: idx }))}
                        className={`flex min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition ${cls}`}
                      >
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-gray-100 font-semibold text-gray-700">
                          {letters[idx]}
                        </span>
                        <span className="min-w-0 break-words text-gray-800">{cleanOptionText(opt)}</span>
                      </button>
                    );
                  })}
                </div>

                {!rec.resolved && retried === rec.correctIndex && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                    <span className="font-semibold">
                      {isEn
                        ? "✓ Nailed it on retry! Ready to mark this mistake mastered?"
                        : "✓ 重做答对了！现在就可以把它标记为已攻克"}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleResolve(rec)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isEn ? "Mark Mastered" : "一键标为已攻克"}
                    </button>
                  </div>
                )}

                {showAnswer && (
                  <div className="mt-3 rounded-lg border-l-2 border-indigo-500 bg-[#f7f7f8] p-3 text-xs text-gray-600">
                    <strong>{isEn ? "Explanation: " : "解析："}</strong>
                    {isEn && hasChinese(rec.explanation)
                      ? stripChineseAnnotations(rec.explanation) ||
                        "Review the correct option above and compare it with the context."
                      : rec.explanation}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-gray-100 pt-3">
                  <button
                    onClick={() => toggleResolve(rec)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      rec.resolved
                        ? "border-gray-200 text-gray-600 hover:bg-gray-50"
                        : "border-emerald-500 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    }`}
                  >
                    {rec.resolved ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        {isEn ? "Mark Unresolved" : "标为未攻克"}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isEn ? "Mark Resolved" : "已攻克"}
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => handleDelete(rec.id)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs transition ${
                      confirmDeleteId === rec.id
                        ? "border-rose-500 bg-rose-600 font-semibold text-white hover:bg-rose-700"
                        : "border-gray-200 text-gray-500 hover:border-rose-400 hover:text-rose-600"
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {confirmDeleteId === rec.id
                      ? isEn
                        ? "Confirm Remove?"
                        : "再点确认移除"
                      : isEn
                      ? "Remove"
                      : "移除"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
