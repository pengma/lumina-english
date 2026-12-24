"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Languages, Loader2, Lock, Sparkles, Shuffle, RotateCcw, Award, Volume2, Target, ArrowRight } from "lucide-react";
import { speakEnglish, stopSpeaking } from "@/lib/speech";
import type { GrammarQuestion } from "@/data/modules";
import { formatGrammarCategory, hasChinese, localizeApiError, stripChineseAnnotations } from "@/lib/i18n";
import type { LearningStage } from "@/types/learning";
import {
  clearCloudMasteredIds,
  clearCloudMasteredItemIds,
  fetchCloudMasteredIds,
  fetchGrammarPoolForPractice,
  fetchWrongQuestions,
  recordWrongQuestion,
  upsertCloudMasteredIds,
  type WrongQuestionRecord,
} from "@/lib/repository";
import { analyzeWeakSpots } from "@/lib/weak-spots";
import {
  addMasteredIds,
  getMasteredIds,
  getModulePrefs,
  removeMasteredIds,
  resetMasteredIds,
  saveModulePrefs,
} from "@/lib/mastery";
import { DailyCompletedReview } from "@/components/DailyCompletedReview";
import { BankCompletionCard, GrandStageCelebrationOverlay } from "@/components/BankCompletionModal";
import { useBankCelebration } from "@/hooks/useBankCelebration";
import {
  getLocalTimeHHMM,
  readDailyReviewRecords,
  upsertDailyReviewRecord,
  type DailyReviewRecord,
} from "@/lib/daily-review";
import { hydrateDailyReviewRecords } from "@/lib/daily-review-sync";
import { useLearning } from "@/context/LearningContext";

const GRAMMAR_TARGETS = [10, 20, 30];

interface CachedGrammarSession {
  date: string;
  stage: LearningStage;
  category: string;
  dailyTarget: number;
  includeMastered: boolean;
  questions: GrammarQuestion[];
  batchTotalCount?: number;
  passedIds?: string[];
  checkedQuestionIds?: string[];
  index: number;
  selected: number | null;
  checked: boolean;
  answers?: Record<number, number>;
  score: number;
  finished: boolean;
  categories: string[];
  totalCount: number;
  masteredIds: string[];
  masteredCount: number;
  isAiMode: boolean;
  aiModelName: string | null;
  aiNotes?: Record<string, string>;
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
  const gradeSuffix =
    stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao"
      ? `_g${maxGrade ?? "all"}`
      : "";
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

function getGrammarAiNotesKey(userId: string | null | undefined, stage: LearningStage): string {
  return `lumina_grammar_ai_notes_${userId || "guest"}_${stage}`;
}

function readCachedGrammarAiNotes(
  userId: string | null | undefined,
  stage: LearningStage
): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(getGrammarAiNotesKey(userId, stage));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v.trim()) { cleaned[k] = v; }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeCachedGrammarAiNotes(
  userId: string | null | undefined,
  stage: LearningStage,
  notes: Record<string, string>
): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(notes).slice(-200);
    localStorage.setItem(getGrammarAiNotesKey(userId, stage), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage errors
  }
}

function stripOptionPrefix(opt: string): string {
  return opt.replace(/^[A-Da-d][.、:：\s]\s*/, "").trim() || opt;
}

function normalizeSentenceParts(parts: GrammarQuestion["sentenceParts"]): GrammarQuestion["sentenceParts"] {
  const filtered = parts.filter((p) => (p.role as string) !== "zh");
  const nonBlank = filtered.filter((p) => p.role !== "blank");
  if (!nonBlank.some((p) => /_{2,}/.test(p.text))) return filtered;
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
  return normalized.length > 0 ? normalized : filtered;
}

function getGrammarBlankTransKey(stage: LearningStage): string {
  return `lumina_grammar_trans_blank_${stage}`;
}

function readCachedGrammarBlankTrans(stage: LearningStage): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(getGrammarBlankTransKey(stage));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function writeCachedGrammarBlankTrans(stage: LearningStage, map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map).slice(-200);
    localStorage.setItem(getGrammarBlankTransKey(stage), JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore
  }
}

export default function GrammarPage() {
  const { user, stage, uiLang, activeGradeLevel, getGrammarCategory, setGrammarCategory, setGrammarDone, setGrammarStarted } = useLearning();
  const isEn = uiLang === "en";
  const activeMaxGrade = activeGradeLevel;
  const selectedCategory = getGrammarCategory(stage);

  const [dailyTarget, setDailyTarget] = useState(10);
  const [includeMastered, setIncludeMastered] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [categoryItemIds, setCategoryItemIds] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>(["全部类型"]);
  const [totalCount, setTotalCount] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [sessionQuestions, setSessionQuestions] = useState<GrammarQuestion[]>([]);
  const [batchTotalCount, setBatchTotalCount] = useState(0);
  const [passedIds, setPassedIds] = useState<string[]>([]);
  const [checkedQuestionIds, setCheckedQuestionIds] = useState<string[]>([]);
  const [dailyReviewRecords, setDailyReviewRecords] = useState<DailyReviewRecord[]>([]);
  const [loadingPool, setLoadingPool] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setDailyReviewRecords(readDailyReviewRecords(user?.id, stage, "grammar"));
    void hydrateDailyReviewRecords({ userId: user?.id, stage, module: "grammar", uiLang }).then((recs) => {
      if (!cancelled) setDailyReviewRecords(recs);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, stage, uiLang]);

  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [aiNotes, setAiNotes] = useState<Record<string, string>>({});
  const [aiExplainError, setAiExplainError] = useState<string | null>(null);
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
  const [translatePending, setTranslatePending] = useState(false);
  const [translateLockedNotice, setTranslateLockedNotice] = useState(false);

  useEffect(() => {
    if (!translateLockedNotice) return;
    const timer = setTimeout(() => setTranslateLockedNotice(false), 5000);
    return () => clearTimeout(timer);
  }, [translateLockedNotice]);
  const [wrongRecords, setWrongRecords] = useState<WrongQuestionRecord[]>([]);
  const pendingFocusRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);

  const aiDraftKey = `lumina_ai_grammar_draft_${user?.id || "guest"}_${stage}`;

  const loadSession = useCallback(
    async (target: number, category: string, includeOld: boolean) => {
      const reqSeq = ++loadSeqRef.current;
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
      if (reqSeq !== loadSeqRef.current) return;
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
      const persistedAiNotes = readCachedGrammarAiNotes(user?.id, stage);
      setCategories(res.categories);
      setCategoryItemIds(res.categoryItemIds);
      setTotalCount(res.categoryTotalCount);
      setMasteredIds(res.masteredIds);
      setMasteredCount(res.categoryMasteredCount);
      setSessionQuestions(res.questions);
      setBatchTotalCount(res.questions.length);
      setPassedIds([]);
      setCheckedQuestionIds([]);
      setSelected(null);
      setChecked(false);
      setScore(0);
      setFinished(false);
      setAiNotes(persistedAiNotes);
      setAiExplainError(null);
      setIsAiMode(false);
      setAiDraftHint(null);
      setShowTranslation(false);
      setTranslatePending(false);
      setTranslateLockedNotice(false);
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
          batchTotalCount: res.questions.length,
          passedIds: [],
          checkedQuestionIds: [],
          index: 0,
          selected: null,
          checked: false,
          answers: {},
          score: 0,
          finished: false,
          categories: res.categories,
          totalCount: res.categoryTotalCount,
          masteredIds: res.masteredIds,
          masteredCount: res.categoryMasteredCount,
          isAiMode: false,
          aiModelName: null,
          aiNotes: persistedAiNotes,
        },
        activeMaxGrade
      );
    },
    [user?.id, stage, activeMaxGrade]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const focus = params.get("focus")?.trim();
    if (focus) {
      pendingFocusRef.current = focus;
      window.history.replaceState({}, "", "/grammar");
    }
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setWrongRecords([]);
      return;
    }
    let active = true;
    fetchWrongQuestions(user.id)
      .then((list) => {
        if (active) setWrongRecords(list);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [user?.id, stage]);

  const weakSpots = useMemo(
    () => analyzeWeakSpots(wrongRecords, stage, categories),
    [wrongRecords, stage, categories]
  );

  const handleFocusWeakSpot = useCallback(
    (label: string, matchedCategory: string | null) => {
      const targetCat =
        matchedCategory ||
        categories.find((c) => c !== "全部类型" && (c === label || c.includes(label) || label.includes(c))) ||
        null;
      if (targetCat) {
        if (selectedCategory === targetCat) {
          void loadSession(dailyTarget, targetCat, includeMastered);
        } else {
          setGrammarCategory(targetCat, stage);
        }
      } else {
        setAiTopic(label);
        setShowAiGen(true);
      }
    },
    [categories, selectedCategory, loadSession, dailyTarget, includeMastered, setGrammarCategory, stage]
  );

  useEffect(() => {
    const focus = pendingFocusRef.current;
    if (!focus || loadingPool) return;
    pendingFocusRef.current = null;
    handleFocusWeakSpot(focus, null);
  }, [loadingPool, handleFocusWeakSpot]);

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
      const restoreSeq = ++loadSeqRef.current;
      const restoredPassedIds = Array.isArray(cached.passedIds) ? cached.passedIds : [];
      const restoredTotal =
        cached.batchTotalCount && cached.batchTotalCount > 0 ? cached.batchTotalCount : cached.questions.length;
      if (restoredPassedIds.length > 0 || cached.checked) {
        setGrammarStarted();
      }
      const mergedAiNotes = {
        ...readCachedGrammarAiNotes(user?.id, stage),
        ...(cached.aiNotes ?? {}),
      };
      setCategories(cached.categories.length > 0 ? cached.categories : ["全部类型"]);
      setTotalCount(cached.totalCount);
      setMasteredIds(cached.masteredIds);
      setMasteredCount(cached.masteredCount);
      setSessionQuestions(cached.questions);
      setBatchTotalCount(restoredTotal);
      setPassedIds(restoredPassedIds);
      setCheckedQuestionIds(
        Array.isArray(cached.checkedQuestionIds)
          ? cached.checkedQuestionIds
          : cached.checked && cached.questions[0]
          ? [cached.questions[0].id]
          : restoredPassedIds
      );
      setSelected(cached.selected);
      setChecked(cached.checked);
      setScore(cached.score);
      setFinished(cached.finished);
      setAiNotes(mergedAiNotes);
      setAiExplainError(null);
      setIsAiMode(cached.isAiMode);
      setAiModelName(cached.aiModelName);
      setLoadingPool(false);

      if (user?.id) {
        void fetchCloudMasteredIds(user.id, "grammar", stage).then((cloudIds) => {
          if (restoreSeq !== loadSeqRef.current) return;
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

  const handleResetAll = async () => {
    const isScopedReset = selectedCategory !== "全部类型" || activeMaxGrade !== undefined;
    if (isScopedReset) {
      let targetIds = categoryItemIds;
      if (targetIds.length === 0) {
        const fresh = await fetchGrammarPoolForPractice({
          stage,
          category: selectedCategory,
          dailyTarget,
          includeMastered: true,
          localMasteredIds: getMasteredIds("grammar", user?.id, stage),
          userId: user?.id,
          maxGrade: activeMaxGrade,
        });
        targetIds = fresh.categoryItemIds;
      }
      if (targetIds.length > 0) {
        removeMasteredIds("grammar", targetIds, user?.id, stage);
        if (user?.id) {
          await clearCloudMasteredItemIds(user.id, "grammar", stage, targetIds);
        }
      }
    } else {
      resetMasteredIds("grammar", user?.id, stage);
      if (user?.id) {
        await clearCloudMasteredIds(user.id, "grammar", stage);
      }
    }
    setIncludeMastered(false);
    saveModulePrefs("grammar", { dailyTarget, includeMastered: false }, user?.id);
    void loadSession(dailyTarget, selectedCategory, false);
  };

  const handleResetCurrentCategoryWithConfirm = () => {
    const label = isEn ? displayCat : selectedCategory;
    const ok = window.confirm(
      isEn
        ? `Reset mastery progress ONLY for "${label}" (${totalCount} questions)? Your mastery in other grammar topics will NOT be affected.`
        : `确定仅重置「${label}」这 ${totalCount} 道题的进度吗？其他语法类型的已掌握进度不会被清空。`
    );
    if (!ok) return;
    void handleResetAll();
  };

  const remainingCount = Math.max(0, totalCount - masteredCount);
  const remainingPct =
    totalCount > 0 ? Math.max(0, Math.min(100, Number(((remainingCount / totalCount) * 100).toFixed(1)))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;
  const showGrammarBankCompletion =
    selectedCategory === "全部类型" &&
    allMastered &&
    !includeMastered &&
    (finished || sessionQuestions.length === 0);

  const {
    grandOpen,
    allFiveMastered,
    closeGrandCelebration,
    openGrandCelebration,
    handleReplayModule,
    handleReplayAllFive,
  } = useBankCelebration({
    module: "grammar",
    userId: user?.id,
    stage,
    activeGradeLevel: activeMaxGrade,
    loading: loadingPool,
    totalCount,
    isBankComplete: showGrammarBankCompletion,
    onResetModule: handleResetAll,
  });

  const sessionTargetCount = batchTotalCount > 0 ? batchTotalCount : sessionQuestions.length || dailyTarget;
  const sessionDoneCount = finished
    ? sessionTargetCount
    : Math.min(sessionTargetCount, passedIds.length);
  const sessionPct =
    sessionTargetCount > 0 ? Math.min(100, Math.round((sessionDoneCount / sessionTargetCount) * 100)) : 0;

  const q = sessionQuestions[0];
  const aiNoteKey = q ? `${q.id}_${uiLang}` : "";
  const currentAiNote = aiNoteKey ? aiNotes[aiNoteKey] ?? null : null;
  const displaySentenceParts = q ? normalizeSentenceParts(q.sentenceParts) : [];
  const letters = ["A", "B", "C", "D"];

  const handleCheck = () => {
    if (selected === null || !q || checked) return;
    setGrammarStarted();
    setChecked(true);
    setTranslateLockedNotice(false);
    const nextCheckedQuestionIds = checkedQuestionIds.includes(q.id)
      ? checkedQuestionIds
      : [...checkedQuestionIds, q.id];
    setCheckedQuestionIds(nextCheckedQuestionIds);
    let nextPassedIds = passedIds;
    let nextScore = score;
    let nextMasteredIds = masteredIds;
    let nextMasteredCount = masteredCount;
    const isCorrect = selected === q.answer;
    if (isCorrect) {
      nextPassedIds = passedIds.includes(q.id) ? passedIds : [...passedIds, q.id];
      setPassedIds(nextPassedIds);
      nextScore = nextPassedIds.length;
      setScore(nextScore);
      const cleanOptions = q.options.map(
        (opt) => opt.replace(/^[A-Fa-f][.、:：)]\s*/, "").trim() || opt
      );
      const ruleText = isEn && hasChinese(q.rule) ? stripChineseAnnotations(q.rule) : q.rule;
      const expText =
        isEn && hasChinese(q.explanation) ? stripChineseAnnotations(q.explanation) : q.explanation;
      const reviewExplanation = [ruleText, expText].filter(Boolean).join(" · ") || undefined;
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "grammar", {
          id: q.id,
          title: formatGrammarCategory(q.category, uiLang),
          subtitle: isEn && hasChinese(q.topic) ? undefined : q.topic,
          completedAt: getLocalTimeHHMM(),
          summary: isEn ? "Correct" : "答对通过",
          items: [
            {
              prompt: displaySentenceParts.map((p) => (p.role === "blank" ? "______" : p.text)).join(""),
              userAnswer: `${letters[selected]}. ${cleanOptions[selected] ?? ""}`,
              correctAnswer: `${letters[q.answer]}. ${cleanOptions[q.answer] ?? ""}`,
              explanation: reviewExplanation,
              isCorrect: true,
              options: cleanOptions,
              userOptionIndex: selected,
              correctOptionIndex: q.answer,
            },
          ],
        })
      );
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
        batchTotalCount: sessionTargetCount,
        passedIds: nextPassedIds,
        checkedQuestionIds: nextCheckedQuestionIds,
        index: 0,
        selected,
        checked: true,
        answers: {},
        score: nextScore,
        finished: false,
        categories,
        totalCount,
        masteredIds: nextMasteredIds,
        masteredCount: nextMasteredCount,
        isAiMode,
        aiModelName,
        aiNotes,
      },
      activeMaxGrade
    );
  };

  const handleNext = () => {
    if (!q) return;
    stopSpeaking();
    const isCorrect = selected === q.answer;
    const rest = sessionQuestions.slice(1);
    const nextQueue = isCorrect ? rest : [...rest, q];

    if (nextQueue.length === 0) {
      setSessionQuestions([]);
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
          questions: [],
          batchTotalCount: sessionTargetCount,
          passedIds,
          checkedQuestionIds,
          index: 0,
          selected: null,
          checked: false,
          answers: {},
          score,
          finished: true,
          categories,
          totalCount,
          masteredIds,
          masteredCount,
          isAiMode,
          aiModelName,
          aiNotes,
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

    setSessionQuestions(nextQueue);
    setSelected(null);
    setChecked(false);
    setAiExplainError(null);
    setShowTranslation(false);
    setTranslatePending(false);
    setTranslateLockedNotice(false);
    writeCachedGrammarSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        category: selectedCategory,
        dailyTarget,
        includeMastered,
        questions: nextQueue,
        batchTotalCount: sessionTargetCount,
        passedIds,
        checkedQuestionIds,
        index: 0,
        selected: null,
        checked: false,
        answers: {},
        score,
        finished: false,
        categories,
        totalCount,
        masteredIds,
        masteredCount,
        isAiMode,
        aiModelName,
        aiNotes,
      },
      activeMaxGrade
    );
    if (isAiMode) {
      try {
        localStorage.setItem(
          aiDraftKey,
          JSON.stringify({
            questions: nextQueue,
            batchTotalCount: sessionTargetCount,
            passedIds,
            score,
            model: aiModelName,
          })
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
            batchTotalCount?: number;
            passedIds?: string[];
            score?: number;
            model?: string;
          };
          if (Array.isArray(draft.questions) && draft.questions.length > 0) {
            loadSeqRef.current += 1;
            const restoredPassed = Array.isArray(draft.passedIds) ? draft.passedIds : [];
            const restoredTotal =
              draft.batchTotalCount && draft.batchTotalCount > 0 ? draft.batchTotalCount : draft.questions.length;
            const persistedAiNotes = readCachedGrammarAiNotes(user?.id, stage);
            setSessionQuestions(draft.questions);
            setBatchTotalCount(restoredTotal);
            setPassedIds(restoredPassed);
            setCheckedQuestionIds(restoredPassed);
            setTranslateLockedNotice(false);
            setIsAiMode(true);
            setAiModelName(draft.model || null);
            setSelected(null);
            setChecked(false);
            setScore(restoredPassed.length || draft.score || 0);
            setFinished(false);
            setAiNotes(persistedAiNotes);
            setAiExplainError(null);
            setHasSavedAiDraft(true);
            setAiDraftHint(
              isEn
                ? `Resumed unfinished AI questions (${draft.questions.length} left) to save tokens`
                : `已优先恢复上次未完成的 AI 题目（还剩 ${draft.questions.length} 题），帮你节省 Token`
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
                batchTotalCount: restoredTotal,
                passedIds: restoredPassed,
                index: 0,
                selected: null,
                checked: false,
                answers: {},
                score: restoredPassed.length || draft.score || 0,
                finished: false,
                categories,
                totalCount,
                masteredIds,
                masteredCount,
                isAiMode: true,
                aiModelName: draft.model || null,
                aiNotes: persistedAiNotes,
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
        setAiGenError(localizeApiError(data.error, uiLang, "AI generation failed, please retry", "AI 出题失败，请重试"));
        return;
      }
      loadSeqRef.current += 1;
      const persistedAiNotes = readCachedGrammarAiNotes(user?.id, stage);
      setSessionQuestions(data.questions);
      setBatchTotalCount(data.questions.length);
      setPassedIds([]);
      setCheckedQuestionIds([]);
      setTranslateLockedNotice(false);
      setIsAiMode(true);
      setAiModelName(data.model || null);
      setSelected(null);
      setChecked(false);
      setScore(0);
      setFinished(false);
      setAiNotes(persistedAiNotes);
      setAiExplainError(null);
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
          batchTotalCount: data.questions.length,
          passedIds: [],
          index: 0,
          selected: null,
          checked: false,
          answers: {},
          score: 0,
          finished: false,
          categories,
          totalCount,
          masteredIds,
          masteredCount,
          isAiMode: true,
          aiModelName: data.model || null,
          aiNotes: persistedAiNotes,
        },
        activeMaxGrade
      );
      try {
        localStorage.setItem(
          aiDraftKey,
          JSON.stringify({
            questions: data.questions,
            batchTotalCount: data.questions.length,
            passedIds: [],
            score: 0,
            model: data.model || null,
          })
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
    if (!q || !aiNoteKey || loadingAi || aiNotes[aiNoteKey]) return;
    setLoadingAi(true);
    setAiExplainError(null);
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
      const noteText = typeof data.explanation === "string" ? data.explanation.trim() : "";
      if (!res.ok || !noteText) {
        setAiExplainError(
          localizeApiError(data.error, uiLang, "AI breakdown unavailable right now, please retry", "AI 深度拆解暂时不可用，请重试")
        );
        return;
      }
      const nextAiNotes = { ...aiNotes, [aiNoteKey]: noteText };
      setAiNotes(nextAiNotes);
      writeCachedGrammarAiNotes(user?.id, stage, nextAiNotes);
      writeCachedGrammarSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          category: selectedCategory,
          dailyTarget,
          includeMastered,
          questions: sessionQuestions,
          batchTotalCount: sessionTargetCount,
          passedIds,
          index: 0,
          selected,
          checked,
          answers: {},
          score,
          finished,
          categories,
          totalCount,
          masteredIds,
          masteredCount,
          isAiMode,
          aiModelName,
          aiNotes: nextAiNotes,
        },
        activeMaxGrade
      );
    } catch {
      setAiExplainError(isEn ? "Network error, please retry" : "网络异常，请重试");
    } finally {
      setLoadingAi(false);
    }
  };

  useEffect(() => {
    setTranslations(readCachedGrammarBlankTrans(stage));
  }, [stage]);

  const canUseTranslation = Boolean(q && (checked || checkedQuestionIds.includes(q.id)));
  const translationKey = q ? `${q.id}-full` : "";
  const currentTranslation = q
    ? translations[`${q.id}-full`] || translations[`${q.id}-blank`] || ""
    : "";

  const handleToggleTranslate = async () => {
    if (!q || !translationKey) return;
    if (!canUseTranslation) {
      setTranslateLockedNotice(true);
      return;
    }
    setTranslateLockedNotice(false);
    if (showTranslation) {
      setShowTranslation(false);
      setTranslatePending(false);
      return;
    }
    setTranslatePending(false);
    if (translations[translationKey]) {
      setShowTranslation(true);
      return;
    }
    const targetKey = translationKey;
    const sentence = displaySentenceParts
      .map((p) => (p.role === "blank" ? stripOptionPrefix(q.options[q.answer] || "") : p.text))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    setTranslating(true);
    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts: [sentence], stage }),
      });
      const data = await res.json();
      const zh = Array.isArray(data.translations) ? String(data.translations[0] || "").trim() : "";
      if (!res.ok || !zh) {
        setTranslatePending(true);
        return;
      }
      setTranslations((prev) => {
        const next = { ...prev, [targetKey]: zh };
        writeCachedGrammarBlankTrans(stage, next);
        return next;
      });
      setShowTranslation(true);
      setTranslatePending(false);
    } catch {
      setTranslatePending(true);
    } finally {
      setTranslating(false);
    }
  };

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || loadingPool || finished || !q || grandOpen || showGrammarBankCompletion) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
    const k = e.key.toLowerCase();
    if (!checked) {
      const optMap: Record<string, number> = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
      if (k in optMap && optMap[k] < q.options.length) {
        e.preventDefault();
        setGrammarStarted();
        setSelected(optMap[k]);
        return;
      }
      if (e.key === "Enter" && selected !== null) {
        e.preventDefault();
        handleCheck();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      handleNext();
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      stopSpeaking();
    };
  }, []);

  const handleSpeakCompletedSentence = () => {
    if (!q) return;
    const completed = displaySentenceParts
      .map((p) => (p.role === "blank" ? stripOptionPrefix(q.options[q.answer] || "") : p.text))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (completed) {
      speakEnglish(completed, "en-US", { sentenceMode: true });
    }
  };

  const displayCat = formatGrammarCategory(selectedCategory, uiLang);

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl px-3.5 py-4 sm:px-6 sm:py-7">
      {/* Top Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="hidden items-center gap-2 md:flex">
          <Link
            href="/"
            className="inline-flex min-h-[36px] touch-manipulation items-center rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            {isEn ? "← Dashboard" : "← 返回首页"}
          </Link>
        </div>

        <div className="inline-flex min-h-[36px] items-center rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs">
          <span className="px-2 text-gray-400">{isEn ? "Questions" : "每次题量"}</span>
          {GRAMMAR_TARGETS.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleTargetChange(num)}
              className={`min-h-[30px] touch-manipulation rounded-md px-2.5 py-1 font-mono font-medium transition ${
                dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900"
              }`}
            >
              {num}
            </button>
          ))}
        </div>
        <DailyCompletedReview
          records={dailyReviewRecords}
          moduleLabelZh="语法专项"
          moduleLabelEn="Grammar"
        />
      </div>


      {weakSpots.topGrammarWeakSpot && (
        <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/90 via-orange-50/50 to-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 sm:mt-0">
              <Target className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-amber-900">
                {isEn ? "Weak-Spot Recommendation" : "薄弱考点智能推荐"}
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                {isEn
                  ? `Top mistake area: ${formatGrammarCategory(weakSpots.topGrammarWeakSpot.label, uiLang)} (${weakSpots.topGrammarWeakSpot.questionCount} unresolved · ${weakSpots.topGrammarWeakSpot.totalWrongs} misses)`
                  : `错题本高频薄弱项：「${weakSpots.topGrammarWeakSpot.label}」（${weakSpots.topGrammarWeakSpot.questionCount} 道未清零 · 累计错 ${weakSpots.topGrammarWeakSpot.totalWrongs} 次）`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleFocusWeakSpot(
                  weakSpots.topGrammarWeakSpot!.label,
                  weakSpots.topGrammarWeakSpot!.matchedCategory
                )
              }
              className="inline-flex min-h-[34px] touch-manipulation items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 active:scale-[0.98]"
            >
              <span>{isEn ? "Practice Weak Spot" : "优先练我的薄弱考点"}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <Link
              href="/mistakes"
              className="inline-flex min-h-[34px] touch-manipulation items-center rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 transition hover:bg-amber-50"
            >
              {isEn ? "Mistakes" : "错题本"}
            </Link>
          </div>
        </div>
      )}

      {/* Grammar Category Filter */}
      <div className="mb-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [-webkit-overflow-scrolling:touch] sm:flex-wrap sm:overflow-visible sm:pb-0">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setGrammarCategory(cat, stage)}
            className={`min-h-[34px] shrink-0 touch-manipulation whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition ${
              selectedCategory === cat
                ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            {formatGrammarCategory(cat, uiLang)}
          </button>
        ))}
      </div>

      {/* Total Remaining Progress (Countdown) + Session Progress (Left-to-Right) */}
      <div className="mb-5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-gray-900">
            {isEn ? `Bank Remaining (${displayCat}): ` : `题库剩余待学（${displayCat}）：`}
            <span className="font-mono text-indigo-600">{remainingCount}</span> / {totalCount} {isEn ? "Qs" : "题"}（
            {isEn ? `${masteredCount} mastered · ${remainingPct}% left` : `已掌握 ${masteredCount} 题 · 剩余 ${remainingPct}%`}）
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
              type="button"
              onClick={() => loadSession(dailyTarget, selectedCategory, includeMastered)}
              className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded-md border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 sm:min-h-0 sm:px-2"
            >
              <Shuffle className="h-3 w-3" />
              {isEn ? "Shuffle" : "换一批"}
            </button>
            <button
              type="button"
              onClick={handleClickAiButton}
              className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100/70 sm:min-h-0"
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
        <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-gray-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${remainingPct}%` }} />
        </div>
        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-gray-600">
            <span className="font-medium text-gray-700">
              {isEn
                ? `Passed: ${sessionDoneCount} / ${sessionTargetCount} Qs${!finished && sessionQuestions.length > 0 ? ` (${sessionQuestions.length} left)` : ""}`
                : `本组一次性通过 ${sessionDoneCount} / ${sessionTargetCount} 题${!finished && sessionQuestions.length > 0 ? `（待重测 ${sessionQuestions.length} 题）` : ""}`}
              {!includeMastered && !isAiMode && sessionTargetCount > 0 && sessionTargetCount < dailyTarget && (
                isEn
                  ? ` (only ${sessionTargetCount} left in bank)`
                  : `（题库仅剩 ${sessionTargetCount} 题，已按剩余题量抽取）`
              )}
            </span>
            <span className="font-mono text-indigo-600">{sessionPct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${sessionPct}%` }} />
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
              className="h-10 w-full min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-base outline-none focus:border-indigo-500 sm:h-8 sm:w-auto sm:min-w-[200px] sm:text-xs"
            />
            <button
              type="button"
              onClick={handleGenerateAiQuestions}
              disabled={generatingAi}
              className="inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 sm:h-8 sm:min-h-0"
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
      </div>

      {loadingPool ? (
        <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-400 shadow-sm">
          {isEn ? "Drawing grammar questions from bank..." : "正在从题库随机抽取语法题目..."}
        </div>
      ) : showGrammarBankCompletion ? (
        <BankCompletionCard
          module="grammar"
          totalCount={totalCount}
          onReplay={handleReplayModule}
          onIncludeMastered={handleToggleInclude}
          includeMasteredLabel={isEn ? "Practice Mastered" : "抽取已掌握题目复习"}
          reviewSlot={
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="语法专项"
              moduleLabelEn="Grammar"
              buttonVariant="prominent"
            />
          }
          allFiveMastered={allFiveMastered}
          onOpenGrand={openGrandCelebration}
        />
      ) : allMastered && !includeMastered && sessionQuestions.length === 0 ? (
        <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-10 text-center shadow-sm">
          <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Award className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-semibold text-gray-900">
            {isEn
              ? `"${displayCat}" Mastered (100%)`
              : `「${selectedCategory}」已全部掌握（100%）`}
          </h2>
          <p className="mt-2 font-serif text-base italic text-indigo-600">
            &ldquo;Brilliant! Solid grammar makes every sentence shine.&rdquo;
          </p>
          <p className="mt-2 max-w-sm text-xs text-gray-500">
            {isEn
              ? `You've mastered all ${totalCount} questions in this topic. Reset progress or check "Include mastered" to review.`
              : `你已答对并掌握该专项全部 ${totalCount} 道语法题，可切换「全部类型」继续通关，或勾选「包含已掌握题目」巩固。`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setGrammarCategory("全部类型", stage)}
              className="inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700"
            >
              {isEn ? "Back to All Topics" : "切回「全部类型」继续刷题"}
            </button>
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="语法专项"
              moduleLabelEn="Grammar"
              buttonVariant="prominent"
            />
            <button
              type="button"
              onClick={handleToggleInclude}
              className="min-h-[40px] touch-manipulation rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {isEn ? "Review Mastered" : "复习本专项已掌握题"}
            </button>
            <button
              type="button"
              onClick={handleResetCurrentCategoryWithConfirm}
              className="inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-lg border border-gray-200 px-4 py-2 text-xs font-medium text-gray-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isEn ? "Reset This Topic Only" : "仅重刷本专项"}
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
                All <strong className="text-gray-900">{sessionTargetCount}</strong> questions passed on first try!
                Mastered items won&apos;t repeat by default.
              </>
            ) : (
              <>
                本组全部 <strong className="text-gray-900">{sessionTargetCount}</strong>{" "}
                道题均已通过自己作答一次性答对，已记为掌握，后续默认不再重复抽取。
              </>
            )}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="语法专项"
              moduleLabelEn="Grammar"
              buttonVariant="prominent"
            />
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
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7 lg:p-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
            <span className="rounded-full border border-gray-200 bg-[#f7f7f8] px-3 py-0.5 text-xs font-medium text-gray-600">
              {formatGrammarCategory(q.category, uiLang)} ·{" "}
              {isEn
                ? `Passed ${passedIds.length}/${sessionTargetCount} · ${sessionQuestions.length} left`
                : `待通过 ${sessionQuestions.length} 题 · 已过 ${passedIds.length}/${sessionTargetCount}`}
            </span>
            {isAiMode && (
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-medium text-violet-700">
                  Generated by AI
                </span>
              </div>
            )}
          </div>

          <div
            className={
              checked
                ? "grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.95fr)] lg:items-start lg:gap-7"
                : "flex flex-col"
            }
          >
            {/* 左侧（桌面/平板横屏）或上方（手机/平板竖屏）：题目与选项 */}
            <div className="flex min-w-0 flex-col">
              <p className="mb-4 break-words font-serif text-lg leading-relaxed text-gray-900 sm:text-xl">
                {displaySentenceParts.map((part, i) =>
                  part.role === "blank" ? (
                    <span
                      key={i}
                      className="mx-1.5 inline-block min-w-[76px] border-b-2 border-indigo-600 px-2 text-center font-semibold text-indigo-600 sm:min-w-[84px]"
                    >
                      {selected !== null ? stripOptionPrefix(q.options[selected]) : "\u00A0"}
                    </span>
                  ) : (
                    <span key={i}>{part.text}</span>
                  )
                )}
              </p>

              {!isEn && (
              <div className="mb-5 space-y-2 sm:mb-6">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleTranslate}
                    disabled={canUseTranslation && translating}
                    aria-disabled={!canUseTranslation}
                    title={
                      canUseTranslation
                        ? undefined
                        : isEn
                        ? "Sorry, one-click Chinese translation is unavailable before submitting your answers."
                        : "抱歉，在提交答案之前一键中文翻译不可用。"
                    }
                    className={`inline-flex touch-manipulation items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      !canUseTranslation
                        ? "cursor-not-allowed border-gray-200 bg-[#f7f7f8] text-gray-400 hover:bg-gray-100"
                        : showTranslation
                        ? "border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200/70"
                        : "border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                    } disabled:opacity-50`}
                  >
                    {!canUseTranslation ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : translating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Languages className="h-3.5 w-3.5" />
                    )}
                    {!canUseTranslation
                      ? isEn
                        ? "Translate"
                        : "一键中文翻译"
                      : translating
                      ? isEn
                        ? "Translating..."
                        : "翻译中……"
                      : showTranslation
                      ? isEn
                        ? "Hide Chinese"
                        : "隐藏中文翻译"
                      : isEn
                      ? "Translate"
                      : "一键中文翻译"}
                  </button>
                </div>
                {translateLockedNotice && !canUseTranslation && (
                  <p className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isEn
                        ? "Sorry, one-click Chinese translation is unavailable before submitting your answers."
                        : "抱歉，在提交答案之前一键中文翻译不可用。"}
                    </span>
                  </p>
                )}
                {canUseTranslation && !translating && translatePending && (
                  <p className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                    <span>{isEn ? "Translating..." : "翻译中……"}</span>
                  </p>
                )}
                {canUseTranslation && showTranslation && currentTranslation && (
                  <div className="break-words rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm font-bold leading-relaxed text-gray-900">
                    <span className="mr-1 text-indigo-600">{isEn ? "Chinese: " : "中文参考："}</span>
                    {currentTranslation}
                  </div>
                )}
              </div>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                {q.options.map((opt, idx) => {
                  let cls = "border-gray-200 bg-white hover:bg-gray-50";
                  if (!checked && selected === idx) cls = "border-indigo-500 bg-indigo-50/70";
                  if (checked && idx === q.answer) cls = "border-emerald-500 bg-emerald-50";
                  if (checked && selected === idx && idx !== q.answer) cls = "border-rose-500 bg-rose-50";
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        if (checked) return;
                        setGrammarStarted();
                        setSelected(idx);
                      }}
                      className={`flex min-w-0 touch-manipulation items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition sm:px-4 ${cls}`}
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-gray-100 text-xs font-semibold text-gray-700">
                        {letters[idx]}
                      </span>
                      <span className="min-w-0 break-words font-serif text-base text-gray-900">
                        {stripOptionPrefix(opt)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 桌面端与平板横屏操作栏：紧贴选项下方，与右侧解析同屏可见，无需下滑 */}
              <div className="mt-6 hidden items-center justify-end gap-3 lg:flex">
                {!checked ? (
                  <button
                    type="button"
                    onClick={handleCheck}
                    disabled={selected === null}
                    className="touch-manipulation rounded-lg bg-gray-900 px-5 py-2 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-40"
                  >
                    {isEn ? "Check Answer" : "检查答案"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="touch-manipulation rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
                  >
                    {selected === q.answer
                      ? sessionQuestions.length <= 1
                        ? isEn
                          ? "Finish Session"
                          : "完成本组练习"
                        : isEn
                        ? "Next →"
                        : "下一题 →"
                      : sessionQuestions.length <= 1
                      ? isEn
                        ? "Retry Question"
                        : "重新作答本题"
                      : isEn
                      ? "Requeue · Next →"
                      : "放回末尾 · 下一题 →"}
                  </button>
                )}
              </div>
            </div>

            {/* 右侧（桌面/平板横屏）或下方（手机/平板竖屏）：答案解析与 AI 拆解 */}
            {checked && (
              <div className="min-w-0 lg:border-l lg:border-gray-100 lg:pl-7">
                <div className="space-y-3 break-words rounded-xl border border-gray-200 bg-[#f7f7f8] p-4 text-xs leading-relaxed lg:max-h-[min(480px,calc(100dvh-240px))] lg:overflow-y-auto">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className={`font-semibold ${selected === q.answer ? "text-emerald-700" : "text-rose-700"}`}>
                      {selected === q.answer
                        ? isEn
                          ? "✓ Correct (Passed & marked as mastered)"
                          : "✓ 回答正确（已一次性通过并记为掌握）"
                        : isEn
                        ? `✗ Correct Answer: ${letters[q.answer]}. ${stripOptionPrefix(q.options[q.answer])} (Requeued for next round)`
                        : `✗ 正确答案：${letters[q.answer]}. ${stripOptionPrefix(q.options[q.answer])}（本题将进入下一轮重测，直到一次性答对才算过）`}
                    </div>
                    <button
                      type="button"
                      onClick={handleSpeakCompletedSentence}
                      className="inline-flex shrink-0 touch-manipulation items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-50"
                      title={isEn ? "Listen to completed sentence" : "朗读完整正确例句"}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>{isEn ? "Listen" : "朗读例句"}</span>
                    </button>
                  </div>
                  <p className="text-gray-700">
                    <strong>{isEn ? "Key Rule: " : "核心规则："}</strong>
                    {isEn && hasChinese(q.rule)
                      ? stripChineseAnnotations(q.rule) || formatGrammarCategory(q.category, uiLang)
                      : q.rule}
                  </p>
                  <p className="text-gray-600">
                    {isEn && hasChinese(q.explanation)
                      ? stripChineseAnnotations(q.explanation) ||
                        `Correct answer: ${letters[q.answer]}. ${q.options[q.answer]}. Click "Ask AI Explain" below for an English breakdown.`
                      : q.explanation}
                  </p>
                  {q.ieltsUpgrade && (
                    <div
                      className={`rounded-lg border p-2.5 ${
                        stage === "ielts"
                          ? "border-indigo-300 bg-indigo-50/70 text-indigo-900"
                          : "border-gray-200 bg-white text-gray-600"
                      }`}
                    >
                      <strong>
                        {stage === "ielts"
                          ? isEn
                            ? "IELTS Upgrade: "
                            : "雅思句型进阶："
                          : stage === "xiaoxue"
                          ? isEn
                            ? "Extended Example: "
                            : "拓展例句参考："
                          : isEn
                          ? "High-Score Upgrade: "
                          : "高分句型拓展："}
                      </strong>
                      {q.ieltsUpgrade}
                    </div>
                  )}

                  <div className="pt-1">
                    {currentAiNote ? (
                      <div className="rounded-lg border border-indigo-100 bg-white p-3">
                        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600">
                          <Sparkles className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {isEn ? "AI Sentence Breakdown (Saved)" : "AI 深度拆解（已缓存，刷新保留）"}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-gray-600">{currentAiNote}</p>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={askAiExplain}
                          disabled={loadingAi}
                          className="inline-flex touch-manipulation items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline disabled:opacity-60"
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" />
                          {loadingAi
                            ? isEn
                              ? "Loading AI breakdown..."
                              : "正在调用 AI 解析接口..."
                            : isEn
                            ? "Ask AI to break down this sentence"
                            : "调用 AI 深度拆解此句"}
                        </button>
                        {aiExplainError && (
                          <p className="mt-1.5 text-[11px] text-rose-600">{aiExplainError}</p>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 手机与平板竖屏底部吸顶操作栏（适配 iPhone 安全区与 Safari/Chrome） */}
          <div className="sticky bottom-[max(var(--netlify-badge-offset,0px),env(safe-area-inset-bottom))] z-20 -mx-5 mt-5 flex items-center justify-end gap-3 rounded-xl border-t border-gray-200/90 bg-white/95 px-5 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur sm:-mx-7 sm:px-7 lg:hidden">
            {!checked ? (
              <button
                type="button"
                onClick={handleCheck}
                disabled={selected === null}
                className="min-h-[40px] touch-manipulation rounded-lg bg-gray-900 px-5 py-2 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-40"
              >
                {isEn ? "Check Answer" : "检查答案"}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="min-h-[40px] touch-manipulation rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
              >
                {selected === q.answer
                  ? sessionQuestions.length <= 1
                    ? isEn
                      ? "Finish Session"
                      : "完成本组练习"
                    : isEn
                    ? "Next →"
                    : "下一题 →"
                  : sessionQuestions.length <= 1
                  ? isEn
                    ? "Retry Question"
                    : "重新作答本题"
                  : isEn
                  ? "Requeue · Next →"
                  : "放回末尾 · 下一题 →"}
              </button>
            )}
          </div>
        </div>
      )}

      <GrandStageCelebrationOverlay
        open={grandOpen}
        module="grammar"
        onClose={closeGrandCelebration}
        onReplayAllFive={handleReplayAllFive}
      />
    </div>
  );
}
