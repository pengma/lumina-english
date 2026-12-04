"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Languages, Loader2, Sparkles, Shuffle, RotateCcw, Award } from "lucide-react";
import type { GrammarQuestion } from "@/data/modules";
import { formatGrammarCategory, formatGrammarTopic } from "@/lib/i18n";
import type { LearningStage } from "@/types/learning";
import {
  clearCloudMasteredIds,
  fetchCloudMasteredIds,
  fetchGrammarPoolForPractice,
  recordWrongQuestion,
  upsertCloudMasteredIds,
} from "@/lib/repository";
import {
  addMasteredIds,
  getMasteredIds,
  getModulePrefs,
  resetMasteredIds,
  saveModulePrefs,
} from "@/lib/mastery";
import { XiaoxueGradeControl } from "@/components/XiaoxueGradeControl";
import { useLearning } from "@/context/LearningContext";

const GRAMMAR_TARGETS = [10, 20, 30];

interface CachedGrammarSession {
  date: string;
  stage: LearningStage;
  category: string;
  dailyTarget: number;
  includeMastered: boolean;
  questions: GrammarQuestion[];
  index: number;
  selected: number | null;
  checked: boolean;
  score: number;
  finished: boolean;
  categories: string[];
  totalCount: number;
  masteredIds: string[];
  masteredCount: number;
  isAiMode: boolean;
  aiModelName: string | null;
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getGrammarSessionKey(
  userId: string | null | undefined,
  stage: LearningStage,
  category: string,
  maxGrade?: number
): string {
  const gradeSuffix = stage === "xiaoxue" ? `_g${maxGrade ?? "all"}` : "";
  return `lumina_grammar_session_${userId || "guest"}_${stage}${gradeSuffix}_${encodeURIComponent(category)}`;
}

function readCachedGrammarSession(
  userId: string | null | undefined,
  stage: LearningStage,
  category: string,
  maxGrade?: number
): CachedGrammarSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getGrammarSessionKey(userId, stage, category, maxGrade));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedGrammarSession;
    if (parsed.date !== getTodayDateStr() || parsed.stage !== stage || parsed.category !== category) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedGrammarSession(
  userId: string | null | undefined,
  session: CachedGrammarSession,
  maxGrade?: number
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      getGrammarSessionKey(userId, session.stage, session.category, maxGrade),
      JSON.stringify(session)
    );
  } catch {
    // ignore storage errors
  }
}

function stripOptionPrefix(opt: string): string {
  return opt.replace(/^[A-Da-d][.、:：\s]\s*/, "").trim() || opt;
}

function formatTranslateProvider(provider?: string, isEn?: boolean): string | null {
  if (provider === "youdao-official" || provider === "youdao-free") {
    return isEn ? "via Youdao Translate" : "来自有道翻译";
  }
  if (provider === "tencent-tmt") {
    return isEn ? "via Tencent Translate" : "来自腾讯翻译";
  }
  if (provider === "llm-fallback") {
    return isEn ? "via AI Live Translate" : "来自AI实时翻译";
  }
  return null;
}

function normalizeSentenceParts(parts: GrammarQuestion["sentenceParts"]): GrammarQuestion["sentenceParts"] {
  const nonBlank = parts.filter((p) => p.role !== "blank");
  if (!nonBlank.some((p) => /_{2,}/.test(p.text))) return parts;
  const combined = nonBlank.map((p) => p.text).join("");
  const segments = combined.split(/(_{2,})/);
  const normalized: GrammarQuestion["sentenceParts"] = [];
  let insertedBlank = false;
  for (const seg of segments) {
    if (!seg) continue;
    if (/^_{2,}$/.test(seg)) {
      if (!insertedBlank) {
        normalized.push({ text: "", role: "blank" });
        insertedBlank = true;
      }
    } else {
      normalized.push({ text: seg, role: "clause" });
    }
  }
  return normalized.length > 0 ? normalized : parts;
}

export default function GrammarPage() {
  const { user, stage, uiLang, activeXiaoxueGrade, getGrammarCategory, setGrammarCategory, setGrammarDone, setGrammarStarted } = useLearning();
  const isEn = uiLang === "en";
  const activeMaxGrade = stage === "xiaoxue" ? activeXiaoxueGrade : undefined;
  const selectedCategory = getGrammarCategory(stage);

  const [dailyTarget, setDailyTarget] = useState(10);
  const [includeMastered, setIncludeMastered] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>(["全部类型"]);
  const [totalCount, setTotalCount] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [sessionQuestions, setSessionQuestions] = useState<GrammarQuestion[]>([]);
  const [loadingPool, setLoadingPool] = useState(true);

  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [isAiMode, setIsAiMode] = useState(false);
  const [aiModelName, setAiModelName] = useState<string | null>(null);
  const [hasSavedAiDraft, setHasSavedAiDraft] = useState(false);
  const [showAiGen, setShowAiGen] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiDraftHint, setAiDraftHint] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [showTranslation, setShowTranslation] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [translateProviderHint, setTranslateProviderHint] = useState<string | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showProviderHint = useCallback((provider?: string) => {
    const label = formatTranslateProvider(provider, isEn);
    if (!label) return;
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    setTranslateProviderHint(label);
    hintTimerRef.current = setTimeout(() => {
      setTranslateProviderHint(null);
      hintTimerRef.current = null;
    }, 3000);
  }, [isEn]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  const aiDraftKey = `lumina_ai_grammar_draft_${user?.id || "guest"}_${stage}`;

  const loadSession = useCallback(
    async (target: number, category: string, includeOld: boolean) => {
      setLoadingPool(true);
      const localIds = getMasteredIds("grammar", user?.id, stage);
      const res = await fetchGrammarPoolForPractice({
        stage,
        category,
        dailyTarget: target,
        includeMastered: includeOld,
        localMasteredIds: localIds,
        userId: user?.id,
        maxGrade: activeMaxGrade,
      });
      if (user?.id) {
        if (res.masteredIds.length > 0) {
          addMasteredIds("grammar", res.masteredIds, user.id, stage);
        }
        const localSet = new Set(localIds);
        const missingInCloud = Array.from(localSet).filter((id) => !res.masteredIds.includes(id));
        if (missingInCloud.length > 0) {
          void upsertCloudMasteredIds(user.id, "grammar", stage, missingInCloud);
        }
      }
      setCategories(res.categories);
      setTotalCount(res.categoryTotalCount);
      setMasteredIds(res.masteredIds);
      setMasteredCount(res.categoryMasteredCount);
      setSessionQuestions(res.questions);
      setIndex(0);
      setSelected(null);
      setChecked(false);
      setScore(0);
      setFinished(false);
      setAiNote(null);
      setIsAiMode(false);
      setAiDraftHint(null);
      setShowTranslation(false);
      setTranslateError(null);
      setTranslateProviderHint(null);
      setLoadingPool(false);

      writeCachedGrammarSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          category,
          dailyTarget: target,
          includeMastered: includeOld,
          questions: res.questions,
          index: 0,
          selected: null,
          checked: false,
          score: 0,
          finished: false,
          categories: res.categories,
          totalCount: res.categoryTotalCount,
          masteredIds: res.masteredIds,
          masteredCount: res.categoryMasteredCount,
          isAiMode: false,
          aiModelName: null,
        },
        activeMaxGrade
      );
    },
    [user?.id, stage, activeMaxGrade]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(aiDraftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { questions?: GrammarQuestion[] };
        setHasSavedAiDraft(Array.isArray(parsed.questions) && parsed.questions.length > 0);
      } else {
        setHasSavedAiDraft(false);
      }
    } catch {
      setHasSavedAiDraft(false);
    }
  }, [aiDraftKey]);

  useEffect(() => {
    const prefs = getModulePrefs("grammar", 10, user?.id);
    const validTarget = GRAMMAR_TARGETS.includes(prefs.dailyTarget) ? prefs.dailyTarget : 10;
    setDailyTarget(validTarget);
    setIncludeMastered(prefs.includeMastered);

    const cached = readCachedGrammarSession(user?.id, stage, selectedCategory, activeMaxGrade);
    if (
      cached &&
      cached.dailyTarget === validTarget &&
      cached.includeMastered === prefs.includeMastered &&
      cached.questions.length > 0 &&
      !cached.finished
    ) {
      if (cached.index > 0 || cached.checked) {
        setGrammarStarted();
      }
      setCategories(cached.categories.length > 0 ? cached.categories : ["全部类型"]);
      setTotalCount(cached.totalCount);
      setMasteredIds(cached.masteredIds);
      setMasteredCount(cached.masteredCount);
      setSessionQuestions(cached.questions);
      setIndex(Math.min(cached.index, cached.questions.length - 1));
      setSelected(cached.selected);
      setChecked(cached.checked);
      setScore(cached.score);
      setFinished(cached.finished);
      setIsAiMode(cached.isAiMode);
      setAiModelName(cached.aiModelName);
      setLoadingPool(false);

      if (user?.id) {
        void fetchCloudMasteredIds(user.id, "grammar", stage).then((cloudIds) => {
          const cloudSet = new Set(cloudIds);
          const merged = Array.from(new Set([...cached.masteredIds, ...cloudIds]));
          const missingInCloud = cached.masteredIds.filter((id) => !cloudSet.has(id));
          if (missingInCloud.length > 0) {
            void upsertCloudMasteredIds(user.id, "grammar", stage, missingInCloud);
          }
          if (merged.length > 0) {
            addMasteredIds("grammar", merged, user.id, stage);
          }
          setMasteredIds(merged);
          if (selectedCategory === "全部类型" && activeMaxGrade === undefined) {
            setMasteredCount(Math.min(cached.totalCount, merged.length));
          }
        });
      }
      return;
    }

    void loadSession(validTarget, selectedCategory, prefs.includeMastered);
  }, [user?.id, stage, selectedCategory, activeMaxGrade, loadSession, setGrammarStarted]);

  const handleTargetChange = (val: number) => {
    setDailyTarget(val);
    saveModulePrefs("grammar", { dailyTarget: val, includeMastered }, user?.id);
    void loadSession(val, selectedCategory, includeMastered);
  };

  const handleToggleInclude = () => {
    const next = !includeMastered;
    setIncludeMastered(next);
    saveModulePrefs("grammar", { dailyTarget, includeMastered: next }, user?.id);
    void loadSession(dailyTarget, selectedCategory, next);
  };

  const handleResetAll = () => {
    resetMasteredIds("grammar", user?.id, stage);
    if (user?.id) {
      void clearCloudMasteredIds(user.id, "grammar", stage);
    }
    setIncludeMastered(false);
    saveModulePrefs("grammar", { dailyTarget, includeMastered: false }, user?.id);
    void loadSession(dailyTarget, selectedCategory, false);
  };

  const masteryPct = totalCount > 0 ? Math.min(100, Number(((masteredCount / totalCount) * 100).toFixed(1))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;

  const sessionTargetCount = sessionQuestions.length > 0 ? sessionQuestions.length : dailyTarget;
  const sessionDoneCount = finished
    ? sessionQuestions.length
    : Math.min(sessionQuestions.length, index + (checked ? 1 : 0));
  const sessionPct =
    sessionTargetCount > 0 ? Math.min(100, Math.round((sessionDoneCount / sessionTargetCount) * 100)) : 0;

  const q = sessionQuestions[index];
  const displaySentenceParts = q ? normalizeSentenceParts(q.sentenceParts) : [];
  const letters = ["A", "B", "C", "D"];

  const handleCheck = () => {
    if (selected === null || !q) return;
    setGrammarStarted();
    setChecked(true);
    let nextScore = score;
    let nextMasteredIds = masteredIds;
    let nextMasteredCount = masteredCount;
    if (selected === q.answer) {
      nextScore = score + 1;
      setScore(nextScore);
      const wasMastered = masteredIds.includes(q.id);
      const updated = addMasteredIds("grammar", [q.id], user?.id, stage);
      nextMasteredIds = updated;
      setMasteredIds(updated);
      if (!wasMastered && !isAiMode) {
        nextMasteredCount = Math.min(totalCount, masteredCount + 1);
        setMasteredCount(nextMasteredCount);
      }
      if (user?.id) {
        void upsertCloudMasteredIds(user.id, "grammar", stage, [q.id]);
      }
    } else if (user?.id) {
      void recordWrongQuestion(user.id, {
        module: "grammar",
        stage,
        itemId: q.id,
        title: q.topic,
        prompt: displaySentenceParts.map((p) => (p.role === "blank" ? "______" : p.text)).join(""),
        options: q.options,
        correctIndex: q.answer,
        chosenIndex: selected,
        explanation: `${q.rule} ${q.explanation}`.trim(),
      });
    }

    writeCachedGrammarSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        category: selectedCategory,
        dailyTarget,
        includeMastered,
        questions: sessionQuestions,
        index,
        selected,
        checked: true,
        score: nextScore,
        finished: false,
        categories,
        totalCount,
        masteredIds: nextMasteredIds,
        masteredCount: nextMasteredCount,
        isAiMode,
        aiModelName,
      },
      activeMaxGrade
    );
  };

  const handleNext = () => {
    if (index + 1 >= sessionQuestions.length) {
      setFinished(true);
      setGrammarDone(true);
      writeCachedGrammarSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          category: selectedCategory,
          dailyTarget,
          includeMastered,
          questions: sessionQuestions,
          index,
          selected,
          checked: true,
          score,
          finished: true,
          categories,
          totalCount,
          masteredIds,
          masteredCount,
          isAiMode,
          aiModelName,
        },
        activeMaxGrade
      );
      if (isAiMode) {
        try {
          localStorage.removeItem(aiDraftKey);
        } catch {
          // ignore
        }
        setHasSavedAiDraft(false);
      }
      return;
    }
    const nextIndex = index + 1;
    setIndex(nextIndex);
    setSelected(null);
    setChecked(false);
    setAiNote(null);
    setShowTranslation(false);
    setTranslateError(null);
    setTranslateProviderHint(null);
    writeCachedGrammarSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        category: selectedCategory,
        dailyTarget,
        includeMastered,
        questions: sessionQuestions,
        index: nextIndex,
        selected: null,
        checked: false,
        score,
        finished: false,
        categories,
        totalCount,
        masteredIds,
        masteredCount,
        isAiMode,
        aiModelName,
      },
      activeMaxGrade
    );
    if (isAiMode) {
      try {
        localStorage.setItem(
          aiDraftKey,
          JSON.stringify({ questions: sessionQuestions, index: nextIndex, score, model: aiModelName })
        );
      } catch {
        // ignore
      }
    }
  };

  const handleClickAiButton = () => {
    setAiGenError(null);
    if (!isAiMode) {
      try {
        const raw = localStorage.getItem(aiDraftKey);
        if (raw) {
          const draft = JSON.parse(raw) as {
            questions?: GrammarQuestion[];
            index?: number;
            score?: number;
            model?: string;
          };
          if (Array.isArray(draft.questions) && draft.questions.length > 0) {
            const safeIdx = Math.min(draft.index || 0, draft.questions.length - 1);
            setSessionQuestions(draft.questions);
            setIsAiMode(true);
            setAiModelName(draft.model || null);
            setIndex(safeIdx);
            setSelected(null);
            setChecked(false);
            setScore(draft.score || 0);
            setFinished(false);
            setAiNote(null);
            setHasSavedAiDraft(true);
            setAiDraftHint(
              isEn
                ? `Resumed unfinished AI questions (${safeIdx + 1}/${draft.questions.length}) to save tokens`
                : `已优先恢复上次未完成的 AI 题目（第 ${safeIdx + 1}/${draft.questions.length} 题），帮你节省 Token`
            );
            setShowAiGen(true);
            writeCachedGrammarSession(
              user?.id,
              {
                date: getTodayDateStr(),
                stage,
                category: selectedCategory,
                dailyTarget,
                includeMastered,
                questions: draft.questions,
                index: safeIdx,
                selected: null,
                checked: false,
                score: draft.score || 0,
                finished: false,
                categories,
                totalCount,
                masteredIds,
                masteredCount,
                isAiMode: true,
                aiModelName: draft.model || null,
              },
              activeMaxGrade
            );
            return;
          }
        }
      } catch {
        // ignore
      }
    }
    setAiDraftHint(null);
    setShowAiGen((v) => !v);
  };

  const handleGenerateAiQuestions = async () => {
    if (generatingAi) return;
    setGeneratingAi(true);
    setAiGenError(null);
    setAiDraftHint(null);
    try {
      const res = await fetch("/api/ai/generate-grammar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage,
          category: selectedCategory,
          count: dailyTarget,
          topic: aiTopic,
          maxGrade: activeMaxGrade,
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.questions) || data.questions.length === 0) {
        setAiGenError(data.error || (isEn ? "AI generation failed, please retry" : "AI 出题失败，请重试"));
        return;
      }
      setSessionQuestions(data.questions);
      setIsAiMode(true);
      setAiModelName(data.model || null);
      setIndex(0);
      setSelected(null);
      setChecked(false);
      setScore(0);
      setFinished(false);
      setAiNote(null);
      setShowAiGen(false);
      setHasSavedAiDraft(true);
      writeCachedGrammarSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          category: selectedCategory,
          dailyTarget,
          includeMastered,
          questions: data.questions,
          index: 0,
          selected: null,
          checked: false,
          score: 0,
          finished: false,
          categories,
          totalCount,
          masteredIds,
          masteredCount,
          isAiMode: true,
          aiModelName: data.model || null,
        },
        activeMaxGrade
      );
      try {
        localStorage.setItem(
          aiDraftKey,
          JSON.stringify({ questions: data.questions, index: 0, score: 0, model: data.model || null })
        );
      } catch {
        // ignore
      }
    } catch {
      setAiGenError(isEn ? "Network error during AI generation" : "网络异常，AI 出题失败");
    } finally {
      setGeneratingAi(false);
    }
  };

  const askAiExplain = async () => {
    if (!q) return;
    setLoadingAi(true);
    try {
      const sentence = displaySentenceParts
        .map((p) => (p.role === "blank" ? stripOptionPrefix(q.options[q.answer] || "") : p.text))
        .join("");
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "grammar",
          sentence,
          stage,
          question: q.topic,
          options: q.options,
          answer: q.options[q.answer],
          chosen: selected !== null ? q.options[selected] : undefined,
          lang: uiLang,
        }),
      });
      const data = await res.json();
      setAiNote(data.explanation || data.error || q.explanation);
    } catch {
      setAiNote(q.explanation);
    } finally {
      setLoadingAi(false);
    }
  };

  const translationKey = q ? `${q.id}-full` : "";
  const currentTranslation = q?.sentenceZh?.trim() || (translationKey ? translations[translationKey] : "");

  const handleToggleTranslate = async () => {
    if (!q) return;
    if (showTranslation) {
      setShowTranslation(false);
      return;
    }
    setTranslateError(null);
    if (q.sentenceZh?.trim() || translations[translationKey]) {
      setShowTranslation(true);
      return;
    }
    const answerText = stripOptionPrefix(q.options[q.answer] || "");
    const sentence = displaySentenceParts
      .map((p) => (p.role === "blank" ? answerText : p.text))
      .join("");
    setTranslating(true);
    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: [sentence], stage }),
      });
      const data = await res.json();
      const zh = Array.isArray(data.translations) ? data.translations[0] : "";
      if (!res.ok || !zh) {
        setTranslateError(isEn ? "Translation unavailable right now" : "当前翻译不可用");
        return;
      }
      setTranslations((prev) => ({ ...prev, [translationKey]: zh }));
      setShowTranslation(true);
      showProviderHint(data.provider);
    } catch {
      setTranslateError(isEn ? "Translation unavailable right now" : "当前翻译不可用");
    } finally {
      setTranslating(false);
    }
  };

  const displayCat = formatGrammarCategory(selectedCategory, uiLang);

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 sm:px-6 sm:py-7">
      {/* Top Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            {isEn ? "← Dashboard" : "← 返回首页"}
          </Link>
        </div>

        <div className="inline-flex items-center rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs">
          <span className="px-2 text-gray-400">{isEn ? "Questions" : "每次题量"}</span>
          {GRAMMAR_TARGETS.map((num) => (
            <button
              key={num}
              onClick={() => handleTargetChange(num)}
              className={`rounded-md px-2.5 py-1 font-mono font-medium transition ${
                dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900"
              }`}
            >
              {num}
            </button>
          ))}
        </div>
      </div>

      <XiaoxueGradeControl className="mb-4" />

      {/* Grammar Category Filter */}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setGrammarCategory(cat, stage)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              selectedCategory === cat
                ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            {formatGrammarCategory(cat, uiLang)}
          </button>
        ))}
      </div>

      {/* Mastery Bar */}
      <div className="mb-5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-gray-900">
            {isEn
              ? `Session (${displayCat}): ${sessionDoneCount} / ${sessionTargetCount} (`
              : `本组练习进度（${displayCat}）：${sessionDoneCount} / ${sessionTargetCount} 题（`}
            <span className="text-indigo-600">{sessionPct}%</span>
            {isEn ? ")" : "）"}
          </span>
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-gray-600">
              <input
                type="checkbox"
                checked={includeMastered}
                onChange={handleToggleInclude}
                className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
              />
              <span>{isEn ? "Include mastered" : "包含已掌握题目"}</span>
            </label>
            <button
              onClick={() => loadSession(dailyTarget, selectedCategory, includeMastered)}
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <Shuffle className="h-3 w-3" />
              {isEn ? "Shuffle" : "换一批"}
            </button>
            <button
              onClick={handleClickAiButton}
              className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100/70"
            >
              <Sparkles className="h-3 w-3" />
              {hasSavedAiDraft && !isAiMode
                ? isEn
                  ? "Resume AI"
                  : "继续 AI 题目"
                : isEn
                ? "AI Generate"
                : "AI 出题"}
            </button>
          </div>
        </div>
        {showAiGen && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-white p-2.5">
            {aiDraftHint && (
              <p className="w-full text-[11px] font-medium text-emerald-700">{aiDraftHint}</p>
            )}
            <input
              type="text"
              value={aiTopic}
              onChange={(e) => setAiTopic(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleGenerateAiQuestions()}
              placeholder={
                isEn
                  ? "Optional topic (e.g., relative clauses, subjunctive mood; blank for random)"
                  : "可选：输入想练的考点（如：定语从句、虚拟语气，留空则按当前学段随机）"
              }
              className="h-8 min-w-[200px] flex-1 rounded-lg border border-gray-200 px-2.5 text-xs outline-none focus:border-indigo-500"
            />
            <button
              onClick={handleGenerateAiQuestions}
              disabled={generatingAi}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {generatingAi ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {isEn ? "Generating..." : "AI 生成中..."}
                </>
              ) : isAiMode || hasSavedAiDraft ? (
                isEn ? (
                  `Regenerate ${dailyTarget}`
                ) : (
                  `重新让 AI 出 ${dailyTarget} 题`
                )
              ) : isEn ? (
                `Generate ${dailyTarget}`
              ) : (
                `生成 ${dailyTarget} 道题`
              )}
            </button>
            {aiGenError && <p className="w-full text-[11px] text-rose-600">{aiGenError}</p>}
          </div>
        )}
        <div className="mt-2.5 flex items-center gap-3 text-[11px] text-gray-500">
          <span>
            {isEn
              ? `Bank Mastery: ${masteredCount} / ${totalCount} (${masteryPct}%)`
              : `题库总掌握：${masteredCount} / ${totalCount} 题（${masteryPct}%）`}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${masteryPct}%` }} />
          </div>
        </div>
      </div>

      {loadingPool ? (
        <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-400 shadow-sm">
          {isEn ? "Drawing grammar questions from bank..." : "正在从题库随机抽取语法题目..."}
        </div>
      ) : allMastered && !includeMastered && sessionQuestions.length === 0 ? (
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-10 text-center shadow-sm">
          <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Award className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-semibold text-gray-900">
            {isEn
              ? selectedCategory === "全部类型"
                ? "All Grammar Questions Mastered (100%)"
                : `"${displayCat}" Mastered (100%)`
              : `${selectedCategory === "全部类型" ? "本阶段语法题库已全部掌握" : `「${selectedCategory}」已全部掌握`}（100%）`}
          </h2>
          <p className="mt-2 font-serif text-base italic text-indigo-600">
            &ldquo;Brilliant! Solid grammar makes every sentence shine.&rdquo;
          </p>
          <p className="mt-2 max-w-sm text-xs text-gray-500">
            {isEn
              ? `You've mastered all ${totalCount} questions in this scope. Reset progress or check "Include mastered" to review.`
              : `你已答对并掌握该范围全部 ${totalCount} 道语法专项题，可重置进度重新刷题或勾选「包含已掌握题目」继续巩固。`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              <RotateCcw className="h-4 w-4" />
              {isEn ? "Restart" : "重新开始学习"}
            </button>
            <button
              onClick={handleToggleInclude}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700"
            >
              {isEn ? "Practice Mastered" : "抽取已掌握题目"}
            </button>
          </div>
        </div>
      ) : finished || !q ? (
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Check className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold">{isEn ? "Grammar Session Complete" : "本组语法练习完成"}</h2>
          <p className="mt-2 text-sm text-gray-500">
            {isEn ? (
              <>
                Score: <strong className="text-gray-900">{score}</strong> / {sessionQuestions.length}. Correct items are
                marked as mastered.
              </>
            ) : (
              <>
                本次答对 <strong className="text-gray-900">{score}</strong> / {sessionQuestions.length}{" "}
                题，答对题目后续默认不再重复抽取。
              </>
            )}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              onClick={() => loadSession(dailyTarget, selectedCategory, includeMastered)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white"
            >
              <Shuffle className="h-4 w-4" />
              {isEn ? "Next Batch" : "再抽一组练习"}
            </button>
            <Link href="/reading" className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700">
              {isEn ? "Go to Reading →" : "继续做阅读理解 →"}
            </Link>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-gray-200 bg-white p-7 shadow-sm sm:p-9">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-gray-200 bg-[#f7f7f8] px-3 py-0.5 text-xs font-medium text-gray-600">
              {formatGrammarTopic(q.topic, q.category, uiLang)} · {isEn ? `Q ${index + 1} / ${sessionQuestions.length}` : `第 ${index + 1} / ${sessionQuestions.length} 题`}
            </span>
            <div className="flex items-center gap-1.5">
              {isAiMode && (
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-medium text-violet-700">
                  Generated by AI
                </span>
              )}
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                {formatGrammarCategory(q.category, uiLang)}
              </span>
            </div>
          </div>

          <p className="mb-4 font-serif text-xl leading-relaxed text-gray-900">
            {displaySentenceParts.map((part, i) =>
              part.role === "blank" ? (
                <span
                  key={i}
                  className="mx-1.5 inline-block min-w-[84px] border-b-2 border-indigo-600 px-2 text-center font-semibold text-indigo-600"
                >
                  {selected !== null ? stripOptionPrefix(q.options[selected]) : "\u00A0"}
                </span>
              ) : (
                <span key={i}>{part.text}</span>
              )
            )}
          </p>

          <div className="mb-6 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTranslate}
                disabled={translating}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  showTranslation
                    ? "border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200/70"
                    : "border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                } disabled:opacity-50`}
              >
                {translating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
                {translating
                  ? isEn
                    ? "Translating..."
                    : "正在翻译..."
                  : showTranslation
                  ? isEn
                    ? "Hide Chinese"
                    : "隐藏中文翻译"
                  : isEn
                  ? "Translate"
                  : "一键中文翻译"}
              </button>
              {translateProviderHint && (
                <span className="text-xs text-gray-500">{translateProviderHint}</span>
              )}
            </div>
            {translateError && <p className="text-xs font-medium text-rose-600">{translateError}</p>}
            {showTranslation && currentTranslation && (
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-bold leading-relaxed text-gray-900">
                <span className="mr-1 text-indigo-600">{isEn ? "Chinese: " : "中文参考："}</span>
                {currentTranslation}
              </div>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {q.options.map((opt, idx) => {
              let cls = "border-gray-200 bg-white hover:bg-gray-50";
              if (!checked && selected === idx) cls = "border-indigo-500 bg-indigo-50/70";
              if (checked && idx === q.answer) cls = "border-emerald-500 bg-emerald-50";
              if (checked && selected === idx && idx !== q.answer) cls = "border-rose-500 bg-rose-50";
              return (
                <button
                  key={opt}
                  onClick={() => {
                    if (checked) return;
                    setGrammarStarted();
                    setSelected(idx);
                  }}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${cls}`}
                >
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-gray-100 text-xs font-semibold text-gray-700">
                    {letters[idx]}
                  </span>
                  <span className="font-serif text-base text-gray-900">{stripOptionPrefix(opt)}</span>
                </button>
              );
            })}
          </div>

          {checked && (
            <div className="mt-6 space-y-3 rounded-xl border border-gray-200 bg-[#f7f7f8] p-4 text-xs leading-relaxed">
              <div className="font-semibold text-gray-900">
                {selected === q.answer
                  ? isEn
                    ? "✓ Correct (Marked as mastered)"
                    : "✓ 回答正确（已记为掌握）"
                  : isEn
                  ? `✗ Correct Answer: ${letters[q.answer]}. ${q.options[q.answer]}`
                  : `✗ 正确答案：${letters[q.answer]}. ${q.options[q.answer]}`}
              </div>
              <p className="text-gray-700">
                <strong>{isEn ? "Key Rule: " : "核心规则："}</strong>
                {q.rule}
              </p>
              <p className="text-gray-600">{q.explanation}</p>
              {q.ieltsUpgrade && (
                <div
                  className={`rounded-lg border p-2.5 ${
                    stage === "ielts" ? "border-indigo-300 bg-indigo-50/70 text-indigo-900" : "border-gray-200 bg-white text-gray-600"
                  }`}
                >
                  <strong>
                    {stage === "xiaoxue"
                      ? isEn
                        ? "Extended Example: "
                        : "拓展例句参考："
                      : isEn
                      ? "IELTS Upgrade: "
                      : "雅思句型进阶："}
                  </strong>
                  {q.ieltsUpgrade}
                </div>
              )}

              <div className="pt-1">
                <button
                  onClick={askAiExplain}
                  disabled={loadingAi}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {loadingAi
                    ? isEn
                      ? "Loading AI breakdown..."
                      : "正在调用 AI 解析接口..."
                    : isEn
                    ? "Ask AI to break down this sentence"
                    : "调用 AI 深度拆解此句"}
                </button>
                {aiNote && <p className="mt-2 rounded-lg bg-white p-2.5 text-gray-600">{aiNote}</p>}
              </div>
            </div>
          )}

          <div className="mt-6 flex justify-end">
            {!checked ? (
              <button
                onClick={handleCheck}
                disabled={selected === null}
                className="rounded-lg bg-gray-900 px-5 py-2 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-40"
              >
                {isEn ? "Check Answer" : "检查答案"}
              </button>
            ) : (
              <button
                onClick={handleNext}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
              >
                {index + 1 >= sessionQuestions.length
                  ? isEn
                    ? "Finish Session"
                    : "完成本组练习"
                  : isEn
                  ? "Next →"
                  : "下一题 →"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
