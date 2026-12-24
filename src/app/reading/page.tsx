"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Languages, Loader2, Lock, Shuffle, RotateCcw, Award, Sparkles, Volume2, Square } from "lucide-react";
import {
  prefetchEnglish,
  speakEnglish,
  startPrefetchEnglishQueue,
  stopSpeaking,
  type EnglishAccent,
  type PrefetchTtsItem,
} from "@/lib/speech";
import { SEED_READING_PASSAGE } from "@/data/seed";
import {
  clearCloudMasteredIds,
  clearCloudMasteredItemIds,
  fetchCachedPoolMetaIds,
  fetchCloudMasteredIds,
  fetchReadingPoolForPractice,
  recordWrongQuestion,
  upsertCloudMasteredIds,
} from "@/lib/repository";
import {
  addMasteredIds,
  getMasteredIds,
  getModulePrefs,
  removeMasteredIds,
  resetMasteredIds,
  saveModulePrefs,
} from "@/lib/mastery";
import { formatReadingKicker, formatReadingQuestionType, hasChinese, localizeApiError, stripChineseAnnotations } from "@/lib/i18n";
import { useLearning } from "@/context/LearningContext";
import { DailyCompletedReview, renderPromptWithLongBlanks } from "@/components/DailyCompletedReview";
import { BankCompletionCard, GrandStageCelebrationOverlay } from "@/components/BankCompletionModal";
import { useBankCelebration } from "@/hooks/useBankCelebration";
import {
  getLocalTimeHHMM,
  readDailyReviewRecords,
  upsertDailyReviewRecord,
  type DailyReviewRecord,
} from "@/lib/daily-review";
import { hydrateDailyReviewRecords } from "@/lib/daily-review-sync";
import type { DataSource, LearningStage, ReadingParagraph, ReadingPassage, SavedWord } from "@/types/learning";

const READING_TARGETS = [3, 5, 7];

interface CachedReadingSession {
  date: string;
  stage: LearningStage;
  dailyTarget: number;
  includeMastered: boolean;
  passages: ReadingPassage[];
  selectedIdx: number;
  answers: Record<string | number, number>;
  submitted: boolean;
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
  isAiMode: boolean;
  aiModelName: string | null;
  completedSessionIds?: string[];
  submittedPassageIds?: string[];
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getReadingSessionKey(
  userId: string | null | undefined,
  stage: LearningStage,
  maxGrade?: number
): string {
  return `lumina_reading_session_${userId || "guest"}_${stage}_${maxGrade ?? "all"}`;
}

function hasBrokenReadingTitle(title: string): boolean {
  return /\((?:Middle|High|高中真题|初中真题)\s*#\d+\)/i.test(title) || /\.{3}\s*(\(|$)/.test(title);
}

function hasBrokenReadingOptions(passage: ReadingPassage): boolean {
  if (!Array.isArray(passage.questions) || passage.questions.length === 0) return true;
  return passage.questions.some(
    (q) =>
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.some((opt) => String(opt ?? "").replace(/[^\p{L}\p{N}]/gu, "").length === 0)
  );
}

function readCachedReadingSession(
  userId: string | null | undefined,
  stage: LearningStage,
  maxGrade?: number
): CachedReadingSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getReadingSessionKey(userId, stage, maxGrade));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedReadingSession;
    if (parsed.date !== getTodayDateStr() || parsed.stage !== stage) return null;
    if (
      Array.isArray(parsed.passages) &&
      parsed.passages.some((p) => hasBrokenReadingTitle(p.title) || hasBrokenReadingOptions(p))
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedReadingSession(
  userId: string | null | undefined,
  session: CachedReadingSession,
  maxGrade?: number
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getReadingSessionKey(userId, session.stage, maxGrade), JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export default function ReadingPage() {
  const { user, stage, uiLang, activeGradeLevel, savedWords, addSavedWord, setReadingDone, setReadingStarted } = useLearning();
  const isEn = uiLang === "en";
  const activeMaxGrade = activeGradeLevel;

  const [totalCount, setTotalCount] = useState(1);
  const [sessionPassages, setSessionPassages] = useState<ReadingPassage[]>([SEED_READING_PASSAGE]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [source, setSource] = useState<DataSource>("seed");
  const [loading, setLoading] = useState(true);

  const [dailyTarget, setDailyTarget] = useState(3);
  const [includeMastered, setIncludeMastered] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [completedSessionIds, setCompletedSessionIds] = useState<string[]>([]);
  const [submittedPassageIds, setSubmittedPassageIds] = useState<string[]>([]);
  const [dailyReviewRecords, setDailyReviewRecords] = useState<DailyReviewRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    setDailyReviewRecords(readDailyReviewRecords(user?.id, stage, "reading"));
    void hydrateDailyReviewRecords({ userId: user?.id, stage, module: "reading", uiLang }).then((recs) => {
      if (!cancelled) setDailyReviewRecords(recs);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, stage, uiLang]);

  const [showGrammar, setShowGrammar] = useState(false);
  const [activeWord, setActiveWord] = useState<SavedWord | null>(null);
  const [wordPopoverPos, setWordPopoverPos] = useState<{
    left: number;
    top: number;
    placement: "above" | "below";
  } | null>(null);

  useEffect(() => {
    if (!activeWord) return;
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest("[data-word-popup='true']") || target?.closest("[data-dashed-word='true']")) {
        return;
      }
      setActiveWord(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setActiveWord(null);
    };
    // 折叠屏展开/收起或 iPad 旋转横竖屏时自动关闭定位弹窗，避免旧像素坐标错位跑出屏幕
    const onViewportChange = () => setActiveWord(null);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("orientationchange", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("orientationchange", onViewportChange);
    };
  }, [activeWord]);
  const [answers, setAnswers] = useState<Record<string | number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [highlightedEv, setHighlightedEv] = useState<string | null>(null);

  const [isReadingArticle, setIsReadingArticle] = useState(false);
  const [activeParaId, setActiveParaId] = useState<string | null>(null);
  const [readStep, setReadStep] = useState<{ current: number; total: number } | null>(null);
  const [readAccent, setReadAccent] = useState<EnglishAccent>("en-US");
  const [isAiMode, setIsAiMode] = useState(false);
  const [aiModelName, setAiModelName] = useState<string | null>(null);
  const [hasSavedAiDraft, setHasSavedAiDraft] = useState(false);
  const [aiDraftHint, setAiDraftHint] = useState<string | null>(null);
  const [showAiGen, setShowAiGen] = useState(false);
  const [aiTopic, setAiTopic] = useState("");
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [loadingAiQ, setLoadingAiQ] = useState<Record<string, boolean>>({});
  const [passageTranslations, setPassageTranslations] = useState<
    Record<string, { titleZh: string; paragraphsZh: string[]; provider?: string }>
  >({});
  const [showTranslation, setShowTranslation] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatePending, setTranslatePending] = useState(false);
  const [translateLockedNotice, setTranslateLockedNotice] = useState(false);

  useEffect(() => {
    if (!translateLockedNotice) return;
    const timer = setTimeout(() => setTranslateLockedNotice(false), 5000);
    return () => clearTimeout(timer);
  }, [translateLockedNotice]);

  const aiDraftKey = `lumina_ai_reading_draft_${user?.id || "guest"}_${stage}`;
  const readActiveRef = useRef(false);
  const readTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockedProviderRef = useRef<string | undefined>(undefined);
  const loadSeqRef = useRef(0);
  const activePassageIdRef = useRef<string | null>(null);

  const stopArticleReading = useCallback(() => {
    if (readTimerRef.current) {
      clearTimeout(readTimerRef.current);
      readTimerRef.current = null;
    }
    readActiveRef.current = false;
    lockedProviderRef.current = undefined;
    stopSpeaking();
    setIsReadingArticle(false);
    setActiveParaId(null);
    setReadStep(null);
  }, []);

  const loadPool = useCallback(
    async (target: number, includeOld: boolean) => {
      stopArticleReading();
      const reqSeq = ++loadSeqRef.current;
      setLoading(true);
      const localIds = getMasteredIds("reading", user?.id, stage);
      const res = await fetchReadingPoolForPractice({
        stage,
        dailyTarget: target,
        includeMastered: includeOld,
        localMasteredIds: localIds,
        userId: user?.id,
        maxGrade: activeMaxGrade,
      });
      if (reqSeq !== loadSeqRef.current) return;
      if (user?.id) {
        if (res.masteredIds.length > 0) {
          addMasteredIds("reading", res.masteredIds, user.id, stage);
        }
        const localSet = new Set(localIds);
        const missingInCloud = Array.from(localSet).filter((id) => !res.masteredIds.includes(id));
        if (missingInCloud.length > 0) {
          void upsertCloudMasteredIds(user.id, "reading", stage, missingInCloud);
        }
      }
      setTotalCount(res.totalCount);
      setMasteredIds(res.masteredIds);
      setCompletedSessionIds([]);
      setSubmittedPassageIds([]);
      setSource(res.source);
      setSessionPassages(res.passages);
      setSelectedIdx(0);
      setAnswers({});
      setSubmitted(false);
      setHighlightedEv(null);
      setActiveWord(null);
      setAiExplanations({});
      setLoadingAiQ({});
      setIsAiMode(false);
      setAiDraftHint(null);
      setShowTranslation(false);
      setTranslating(false);
      setTranslatePending(false);
      setTranslateLockedNotice(false);
      setLoading(false);

      writeCachedReadingSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          dailyTarget: target,
          includeMastered: includeOld,
          passages: res.passages,
          selectedIdx: 0,
          answers: {},
          submitted: false,
          totalCount: res.totalCount,
          masteredIds: res.masteredIds,
          source: res.source,
          isAiMode: false,
          aiModelName: null,
          completedSessionIds: [],
          submittedPassageIds: [],
        },
        activeMaxGrade
      );
    },
    [user?.id, stage, activeMaxGrade, stopArticleReading]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(aiDraftKey);
      if (raw) {
        const draft = JSON.parse(raw) as { passages?: ReadingPassage[] };
        setHasSavedAiDraft(Array.isArray(draft.passages) && draft.passages.length > 0);
      } else {
        setHasSavedAiDraft(false);
      }
    } catch {
      setHasSavedAiDraft(false);
    }
  }, [aiDraftKey]);

  useEffect(() => {
    const prefs = getModulePrefs("reading", 3, user?.id);
    const effectiveTarget = READING_TARGETS.includes(prefs.dailyTarget) ? prefs.dailyTarget : 3;
    if (effectiveTarget !== prefs.dailyTarget) {
      saveModulePrefs("reading", { dailyTarget: effectiveTarget, includeMastered: prefs.includeMastered }, user?.id);
    }
    setDailyTarget(effectiveTarget);
    setIncludeMastered(prefs.includeMastered);

    const cached = readCachedReadingSession(user?.id, stage, activeMaxGrade);
    if (
      cached &&
      cached.dailyTarget === effectiveTarget &&
      cached.includeMastered === prefs.includeMastered &&
      cached.passages.length > 0
    ) {
      const reqSeq = ++loadSeqRef.current;
      if (Object.keys(cached.answers).length > 0 || cached.submitted) {
        setReadingStarted();
      }
      setTotalCount(cached.totalCount);
      setMasteredIds(cached.masteredIds);
      setCompletedSessionIds(
        Array.isArray(cached.completedSessionIds)
          ? cached.completedSessionIds
          : cached.submitted && cached.passages[Math.min(cached.selectedIdx, cached.passages.length - 1)]
          ? [cached.passages[Math.min(cached.selectedIdx, cached.passages.length - 1)].id]
          : []
      );
      setSubmittedPassageIds(
        Array.isArray(cached.submittedPassageIds)
          ? cached.submittedPassageIds
          : cached.submitted && cached.passages[Math.min(cached.selectedIdx, cached.passages.length - 1)]
          ? [cached.passages[Math.min(cached.selectedIdx, cached.passages.length - 1)].id]
          : []
      );
      setSource(cached.source);
      setSessionPassages(cached.passages);
      setSelectedIdx(Math.min(cached.selectedIdx, cached.passages.length - 1));
      setAnswers(cached.answers);
      setSubmitted(cached.submitted);
      setIsAiMode(cached.isAiMode);
      setAiModelName(cached.aiModelName);
      setLoading(false);

      if (user?.id) {
        void fetchCloudMasteredIds(user.id, "reading", stage).then((cloudIds) => {
          if (reqSeq !== loadSeqRef.current) return;
          const cloudSet = new Set(cloudIds);
          const merged = Array.from(new Set([...cached.masteredIds, ...cloudIds]));
          const missingInCloud = cached.masteredIds.filter((id) => !cloudSet.has(id));
          if (missingInCloud.length > 0) {
            void upsertCloudMasteredIds(user.id, "reading", stage, missingInCloud);
          }
          if (merged.length > 0) {
            addMasteredIds("reading", merged, user.id, stage);
          }
          // 指定单个年级筛选时，cached.masteredIds 已按该年级池过滤，不能直接用全学段 merged 覆盖导致误判 100%
          if (activeMaxGrade === undefined) {
            setMasteredIds(merged);
          }
        });
      }
      return;
    }

    void loadPool(effectiveTarget, prefs.includeMastered);
  }, [stage, activeMaxGrade, user?.id, loadPool, setReadingStarted]);

  useEffect(() => {
    if (loading || sessionPassages.length === 0) return;
    writeCachedReadingSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        dailyTarget,
        includeMastered,
        passages: sessionPassages,
        selectedIdx,
        answers,
        submitted,
        totalCount,
        masteredIds,
        source,
        isAiMode,
        aiModelName,
        completedSessionIds,
        submittedPassageIds,
      },
      activeMaxGrade
    );
  }, [
    loading,
    user?.id,
    stage,
    activeMaxGrade,
    dailyTarget,
    includeMastered,
    sessionPassages,
    selectedIdx,
    answers,
    submitted,
    totalCount,
    masteredIds,
    source,
    isAiMode,
    aiModelName,
    completedSessionIds,
    submittedPassageIds,
  ]);

  const handleTargetChange = (val: number) => {
    setDailyTarget(val);
    saveModulePrefs("reading", { dailyTarget: val, includeMastered }, user?.id);
    void loadPool(val, includeMastered);
  };

  const handleToggleInclude = () => {
    const next = !includeMastered;
    setIncludeMastered(next);
    saveModulePrefs("reading", { dailyTarget, includeMastered: next }, user?.id);
    void loadPool(dailyTarget, next);
  };

  const handleResetAll = async () => {
    stopArticleReading();
    if (activeMaxGrade !== undefined) {
      const scopedIds = await fetchCachedPoolMetaIds("reading", stage, activeMaxGrade);
      if (scopedIds.length > 0) {
        removeMasteredIds("reading", scopedIds, user?.id, stage);
        if (user?.id) {
          await clearCloudMasteredItemIds(user.id, "reading", stage, scopedIds);
        }
      }
    } else {
      resetMasteredIds("reading", user?.id, stage);
      if (user?.id) {
        await clearCloudMasteredIds(user.id, "reading", stage);
      }
    }
    setIncludeMastered(false);
    saveModulePrefs("reading", { dailyTarget, includeMastered: false }, user?.id);
    void loadPool(dailyTarget, false);
  };

  const masteredCount = masteredIds.length;
  const remainingCount = Math.max(0, totalCount - masteredCount);
  const remainingPct =
    totalCount > 0 ? Math.max(0, Math.min(100, Number(((remainingCount / totalCount) * 100).toFixed(1)))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;

  const {
    grandOpen,
    allFiveMastered,
    closeGrandCelebration,
    openGrandCelebration,
    handleReplayModule,
    handleReplayAllFive,
  } = useBankCelebration({
    module: "reading",
    userId: user?.id,
    stage,
    activeGradeLevel: activeMaxGrade,
    loading,
    totalCount,
    isBankComplete: allMastered,
    onResetModule: handleResetAll,
  });

  const grandOverlay = (
    <GrandStageCelebrationOverlay
      open={grandOpen}
      module="reading"
      onClose={closeGrandCelebration}
      onReplayAllFive={handleReplayAllFive}
    />
  );
  const sessionTotal = sessionPassages.length;
  const sessionDoneCount = completedSessionIds.filter((id) => sessionPassages.some((p) => p.id === id)).length;
  const sessionPct = sessionTotal > 0 ? Math.min(100, Math.round((sessionDoneCount / sessionTotal) * 100)) : 0;

  const passage = sessionPassages[selectedIdx];
  activePassageIdRef.current = passage?.id ?? null;
  const letters = ["A", "B", "C", "D"];
  const correctCount = passage ? passage.questions.filter((q) => answers[q.id] === q.answer).length : 0;
  const isCurrentAllCorrect = Boolean(
    passage && (passage.questions.length === 0 || correctCount === passage.questions.length)
  );
  const nextPendingIdx = sessionPassages.findIndex(
    (p, idx) => idx !== selectedIdx && !completedSessionIds.includes(p.id)
  );
  const allSessionPassagesDone =
    sessionPassages.length > 0 && sessionPassages.every((p) => completedSessionIds.includes(p.id));

  const handleRotateFailedPassage = () => {
    if (!passage) return;
    stopArticleReading();
    if (sessionPassages.length > 1) {
      const nextPassages = [...sessionPassages.filter((_, idx) => idx !== selectedIdx), passage];
      const nextIdx = nextPassages.findIndex(
        (p) => p.id !== passage.id && !completedSessionIds.includes(p.id)
      );
      setSessionPassages(nextPassages);
      setSelectedIdx(nextIdx >= 0 ? nextIdx : 0);
    }
    setAnswers({});
    setSubmitted(false);
    setHighlightedEv(null);
    setActiveWord(null);
    setShowTranslation(false);
    setTranslatePending(false);
    setTranslateLockedNotice(false);
  };

  const handleGoToNextPendingPassage = () => {
    if (nextPendingIdx < 0) return;
    stopArticleReading();
    setSelectedIdx(nextPendingIdx);
    setAnswers({});
    setSubmitted(false);
    setHighlightedEv(null);
    setActiveWord(null);
    setShowTranslation(false);
    setTranslatePending(false);
    setTranslateLockedNotice(false);
  };

  useEffect(() => {
    return () => {
      stopArticleReading();
    };
  }, [stopArticleReading, selectedIdx, stage, passage?.id]);

  const buildReadingSpeechChunks = useCallback(
    (targetPassage: ReadingPassage): Array<{ paraId: string; text: string }> => {
      const chunks: Array<{ paraId: string; text: string }> = [];
      const cleanTitle = targetPassage.title?.trim();
      if (cleanTitle) {
        chunks.push({ paraId: "__title__", text: cleanTitle });
      }
      for (const para of targetPassage.paragraphs) {
        const rawSentences = (para.text.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [para.text])
          .map((s) => s.trim())
          .filter(Boolean);

        // 合并过短的开头/感叹句（如 "Hello!"）与下一句，保证同一段语气连贯、音色一致
        const sentences: string[] = [];
        for (const s of rawSentences) {
          if (
            sentences.length > 0 &&
            sentences[sentences.length - 1].length < 32 &&
            sentences[sentences.length - 1].length + s.length + 1 <= 220
          ) {
            sentences[sentences.length - 1] = `${sentences[sentences.length - 1]} ${s}`;
          } else {
            sentences.push(s);
          }
        }

        for (const s of sentences) {
          if (s.length <= 260) {
            chunks.push({ paraId: para.id, text: s });
          } else {
            const parts = s.match(/[^,;]+[,;]?/g) || [s];
            for (const pt of parts) {
              const clean = pt.trim();
              if (clean) chunks.push({ paraId: para.id, text: clean });
            }
          }
        }
      }
      return chunks;
    },
    []
  );

  // 打开或切换阅读文章/口音时，后台静默按小批次预取整篇文章朗读音频与可点查词汇音频到本地缓存
  useEffect(() => {
    if (!passage) return;
    const chunks = buildReadingSpeechChunks(passage);
    const dictWords = Object.keys(passage.dictionary || {})
      .map((w) => w.trim())
      .filter((w) => w && /^[a-z][a-z' -]{0,30}$/i.test(w));

    const items: PrefetchTtsItem[] = [
      ...chunks.map((item) => ({
        text: item.text,
        accent: readAccent,
        options: {
          sentenceMode: true,
          voice: "female" as const,
        },
      })),
      ...dictWords.map((word) => ({
        text: word,
        accent: readAccent,
        options: {
          voice: "female" as const,
        },
      })),
    ];

    return startPrefetchEnglishQueue(items, { batchSize: 2, delayMs: 250 });
  }, [passage, readAccent, buildReadingSpeechChunks]);

  const startArticleReading = () => {
    if (!passage) return;
    setReadingStarted();
    stopArticleReading();

    const chunks = buildReadingSpeechChunks(passage);
    if (chunks.length === 0) return;

    readActiveRef.current = true;
    lockedProviderRef.current = undefined;
    setIsReadingArticle(true);

    const playChunk = (idx: number) => {
      if (!readActiveRef.current || idx >= chunks.length) {
        stopArticleReading();
        return;
      }
      const item = chunks[idx];
      const nextItem = chunks[idx + 1];
      const useBrowserDirectly = lockedProviderRef.current === "browser-local";
      // 阅读理解默认走服务端首位引擎（微软 Edge 神经语音），首句成功后锁定整篇音色，降级时也可正常命中缓存
      const targetProvider = lockedProviderRef.current;
      if (nextItem && !useBrowserDirectly) {
        prefetchEnglish(nextItem.text, readAccent, {
          sentenceMode: true,
          voice: "female",
          preferredProvider: targetProvider,
        });
      }
      setActiveParaId(item.paraId);
      setReadStep({ current: idx + 1, total: chunks.length });
      speakEnglish(item.text, readAccent, {
        rate: 1.0,
        sentenceMode: true,
        voice: "female",
        preferBrowser: useBrowserDirectly,
        preferredProvider: targetProvider,
        onProvider: (provider) => {
          if (!lockedProviderRef.current && provider) {
            lockedProviderRef.current = provider;
          }
        },
        onEnd: () => {
          if (!readActiveRef.current) return;
          const pauseMs =
            item.paraId === "__title__"
              ? 400
              : nextItem && nextItem.paraId !== item.paraId
              ? 260
              : 60;
          readTimerRef.current = setTimeout(() => {
            playChunk(idx + 1);
          }, pauseMs);
        },
      });
    };
    playChunk(0);
  };

  const handleClickAiButton = () => {
    stopArticleReading();
    setAiGenError(null);
    if (!isAiMode) {
      try {
        const raw = localStorage.getItem(aiDraftKey);
        if (raw) {
          const draft = JSON.parse(raw) as { passages?: ReadingPassage[]; model?: string };
          if (Array.isArray(draft.passages) && draft.passages.length > 0) {
            stopArticleReading();
            setSessionPassages(draft.passages);
            setSelectedIdx(0);
            setAnswers({});
            setSubmitted(false);
            setHighlightedEv(null);
            setActiveWord(null);
            setAiExplanations({});
            setLoadingAiQ({});
            setIsAiMode(true);
            setAiModelName(draft.model || null);
            setAiDraftHint(
              isEn
                ? `Resumed unfinished AI reading (${draft.passages.length} passages) to save tokens`
                : `已优先恢复上次未完成的 AI 阅读（共 ${draft.passages.length} 篇），帮你节省 Token`
            );
            setShowAiGen(true);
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

  const handleGenerateAiReading = async () => {
    if (generatingAi) return;
    stopArticleReading();
    setGeneratingAi(true);
    setAiGenError(null);
    setAiDraftHint(null);
    try {
      const res = await fetch("/api/ai/generate-reading", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage,
          topic: aiTopic,
          count: dailyTarget,
          maxGrade: activeMaxGrade,
        }),
      });
      const data = await res.json();
      const generated: ReadingPassage[] = Array.isArray(data.passages)
        ? data.passages
        : data.passage
        ? [data.passage]
        : [];
      if (!res.ok || generated.length === 0) {
        setAiGenError(localizeApiError(data.error, uiLang, "AI generation failed, please retry", "AI 出题失败，请重试"));
        return;
      }
      stopArticleReading();
      setSessionPassages(generated);
      setIsAiMode(true);
      setAiModelName(data.model || null);
      setSelectedIdx(0);
      setAnswers({});
      setSubmitted(false);
      setHighlightedEv(null);
      setActiveWord(null);
      setAiExplanations({});
      setLoadingAiQ({});
      setShowAiGen(false);
      setHasSavedAiDraft(true);
      try {
        localStorage.setItem(
          aiDraftKey,
          JSON.stringify({ passages: generated, submittedIds: [], model: data.model || null })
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

  const askAiQuestionExplain = async (q: ReadingPassage["questions"][number]) => {
    if (!passage) return;
    const key = String(q.id);
    setLoadingAiQ((prev) => ({ ...prev, [key]: true }));
    try {
      const context = passage.paragraphs.map((p) => p.text).join("\n");
      const chosenIdx = answers[q.id];
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "reading",
          stage,
          context,
          question: q.question,
          options: q.options,
          answer: q.options[q.answer],
          chosen: chosenIdx !== undefined ? q.options[chosenIdx] : undefined,
          lang: uiLang,
        }),
      });
      const data = await res.json();
      const fallbackExp = isEn && hasChinese(q.explanation)
        ? stripChineseAnnotations(q.explanation) || "AI explanation is temporarily unavailable. Please try again."
        : q.explanation;
      setAiExplanations((prev) => ({
        ...prev,
        [key]: data.explanation || localizeApiError(data.error, uiLang, fallbackExp, q.explanation),
      }));
    } catch {
      const fallbackExp = isEn && hasChinese(q.explanation)
        ? stripChineseAnnotations(q.explanation) || "AI explanation is temporarily unavailable. Please try again."
        : q.explanation;
      setAiExplanations((prev) => ({ ...prev, [key]: fallbackExp }));
    } finally {
      setLoadingAiQ((prev) => ({ ...prev, [key]: false }));
    }
  };

  const canUseTranslation = Boolean(
    passage && (submitted || submittedPassageIds.includes(passage.id))
  );

  const handleToggleTranslate = async () => {
    if (!passage) return;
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
    const targetPassageId = passage.id;
    const hasStaticTranslations =
      Boolean(passage.titleZh?.trim()) && passage.paragraphs.every((p) => Boolean(p.zh?.trim()));
    if (hasStaticTranslations) {
      setShowTranslation(true);
      return;
    }
    if (passageTranslations[targetPassageId]) {
      setShowTranslation(true);
      return;
    }
    setTranslating(true);
    try {
      const texts = [passage.title, ...passage.paragraphs.map((p) => p.text)];
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts, stage }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.translations) || data.translations.length === 0) {
        if (activePassageIdRef.current === targetPassageId) {
          setTranslatePending(true);
        }
        return;
      }
      setPassageTranslations((prev) => ({
        ...prev,
        [targetPassageId]: {
          titleZh: data.translations[0] || "",
          paragraphsZh: data.translations.slice(1),
          provider: data.provider,
        },
      }));
      if (activePassageIdRef.current === targetPassageId) {
        setShowTranslation(true);
        setTranslatePending(false);
      }
    } catch {
      if (activePassageIdRef.current === targetPassageId) {
        setTranslatePending(true);
      }
    } finally {
      if (activePassageIdRef.current === targetPassageId) {
        setTranslating(false);
      }
    }
  };

  const locate = (evId: string) => {
    setHighlightedEv(evId);
    document.getElementById(evId)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const renderAnnotatedText = (
    text: string,
    para: ReadingParagraph,
    currentPassage: ReadingPassage,
    annotatedWords: Set<string>
  ) => {
    const validDict: Record<string, { ipa: string; meaning: string }> = {};
    for (const [rawKey, rawVal] of Object.entries(currentPassage.dictionary || {})) {
      const key = rawKey.trim().toLowerCase();
      if (!key || !/^[a-z][a-z' -]{0,30}$/.test(key)) continue;
      if (rawVal && typeof rawVal === "object" && typeof rawVal.meaning === "string" && rawVal.meaning.trim()) {
        validDict[key] = {
          ipa: typeof rawVal.ipa === "string" ? rawVal.ipa.trim() : "",
          meaning: rawVal.meaning.trim(),
        };
      }
    }
    const dictWords = Object.keys(validDict).sort((a, b) => b.length - a.length);
    const renderWords = (chunk: string, keyPrefix: string) => {
      if (dictWords.length === 0) return renderPromptWithLongBlanks(chunk);
      const escaped = dictWords.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).filter(Boolean);
      if (escaped.length === 0) return renderPromptWithLongBlanks(chunk);
      const pattern = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
      const parts = chunk.split(pattern);
      return parts.map((part, idx) => {
        const lower = part.toLowerCase();
        const entry = validDict[lower];
        if (entry && !annotatedWords.has(lower)) {
          annotatedWords.add(lower);
          const isSelected = activeWord?.word.trim().toLowerCase() === lower;
          return (
            <button
              key={`${keyPrefix}-w-${idx}`}
              type="button"
              data-dashed-word="true"
              onClick={(e) => {
                setReadingStarted();
                const isSame = activeWord?.word.trim().toLowerCase() === lower;
                if (isSame) {
                  setActiveWord(null);
                  return;
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const cardW = Math.min(360, window.innerWidth - 24);
                const left = Math.max(
                  12,
                  Math.min(rect.left + rect.width / 2 - cardW / 2, window.innerWidth - cardW - 12)
                );
                const spaceBelow = window.innerHeight - rect.bottom;
                const placement: "above" | "below" = spaceBelow >= 175 ? "below" : "above";
                const top = placement === "below" ? rect.bottom + 10 : Math.max(12, rect.top - 10);
                setWordPopoverPos({ left, top, placement });
                setActiveWord({ word: lower, ipa: entry.ipa, meaning: entry.meaning });
              }}
              className={`border-b border-dashed transition-colors ${
                isSelected
                  ? "rounded bg-indigo-100 px-0.5 border-indigo-600 text-indigo-900 font-medium"
                  : "border-indigo-400 text-indigo-700 hover:bg-indigo-50"
              }`}
            >
              {part}
            </button>
          );
        }
        return (
          <React.Fragment key={`${keyPrefix}-t-${idx}`}>
            {renderPromptWithLongBlanks(part)}
          </React.Fragment>
        );
      });
    };

    const spans = para.evidence_spans ?? [];
    if (spans.length === 0) return renderWords(text, para.id);

    let segments: { text: string; evId?: string }[] = [{ text }];
    for (const sp of spans) {
      const nextSegments: { text: string; evId?: string }[] = [];
      for (const seg of segments) {
        if (seg.evId || !sp.text || !seg.text.includes(sp.text)) {
          nextSegments.push(seg);
        } else {
          const splitIdx = seg.text.indexOf(sp.text);
          const before = seg.text.slice(0, splitIdx);
          const after = seg.text.slice(splitIdx + sp.text.length);
          if (before) nextSegments.push({ text: before });
          nextSegments.push({ text: sp.text, evId: sp.id });
          if (after) nextSegments.push({ text: after });
        }
      }
      segments = nextSegments;
    }

    return segments.map((seg, i) => {
      const inner = renderWords(seg.text, `${para.id}-${i}`);
      if (!seg.evId) return <React.Fragment key={i}>{inner}</React.Fragment>;
      const isEv = highlightedEv === seg.evId;
      return (
        <span
          key={i}
          id={seg.evId}
          className={`${isEv ? "rounded bg-yellow-200 px-0.5" : ""} ${
            showGrammar ? "rounded border-b-2 border-emerald-500 bg-emerald-50 px-0.5" : ""
          }`}
        >
          {inner}
        </span>
      );
    });
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-gray-400">
        {isEn ? "Drawing reading passages..." : "正在随机抽取阅读理解篇目..."}
      </div>
    );
  }

  if (
    allMastered &&
    !includeMastered &&
    (sessionPassages.length === 0 || (submitted && isCurrentAllCorrect && allSessionPassagesDone))
  ) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <BankCompletionCard
          module="reading"
          totalCount={totalCount}
          onReplay={handleReplayModule}
          onIncludeMastered={handleToggleInclude}
          includeMasteredLabel={isEn ? "Practice Read Passages" : "抽取已读篇目复习"}
          reviewSlot={
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="阅读理解"
              moduleLabelEn="Reading"
              buttonVariant="prominent"
            />
          }
          allFiveMastered={allFiveMastered}
          onOpenGrand={openGrandCelebration}
        />
        {grandOverlay}
      </div>
    );
  }

  if (!passage) return null;

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col lg:h-full">
      {/* Full-width Responsive Top Command Bar */}
      <div className="shrink-0 border-b border-gray-200 bg-white px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Link
              href="/"
              className="hidden min-h-[36px] shrink-0 touch-manipulation items-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 sm:min-h-[34px] md:inline-flex"
            >
              {isEn ? "← Dashboard" : "← 返回首页"}
            </Link>
            <div className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs sm:min-h-[34px]">
              <span className="px-2 text-gray-400">{isEn ? "Passages" : "篇数"}</span>
              {READING_TARGETS.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleTargetChange(num)}
                  className={`min-h-[28px] touch-manipulation rounded-md px-2 py-0.5 font-mono font-medium ${
                    dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
            {sessionPassages.length > 1 && (
              <select
                value={selectedIdx}
                onChange={(e) => {
                  stopArticleReading();
                  setSelectedIdx(Number(e.target.value));
                  setAnswers({});
                  setSubmitted(false);
                  setHighlightedEv(null);
                  setActiveWord(null);
                  setShowTranslation(false);
                  setTranslatePending(false);
                  setTranslateLockedNotice(false);
                }}
                className="min-h-[36px] w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-base text-gray-700 sm:min-h-[34px] sm:w-auto sm:max-w-[280px] sm:text-xs lg:max-w-[340px]"
              >
                {sessionPassages.map((p, idx) => (
                  <option key={p.id} value={idx}>
                    {completedSessionIds.includes(p.id) ? "✓ " : ""}
                    {isEn ? `Passage ${idx + 1}: ` : `篇目 ${idx + 1}：`}
                    {p.title.slice(0, 32)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="阅读理解"
              moduleLabelEn="Reading"
            />

            {!isEn && (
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
                className={`inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-semibold transition sm:min-h-[34px] ${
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
                <span>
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
                      : "隐藏中文译文"
                    : isEn
                    ? "Translate"
                    : "一键中文翻译"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowGrammar((v) => !v)}
              className={`inline-flex min-h-[36px] touch-manipulation items-center rounded-full border px-3.5 py-1 text-xs font-medium transition sm:min-h-[34px] ${
                showGrammar
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              {showGrammar
                ? isEn
                  ? "✓ Sentence Analysis On"
                  : "✓ 长难句拆解已开启"
                : isEn
                ? "Sentence Analysis"
                : "开启长难句结构拆解"}
            </button>
          </div>
        </div>

        {translateLockedNotice && !canUseTranslation && (
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              {isEn
                ? "Sorry, one-click Chinese translation is unavailable before submitting your answers."
                : "抱歉，在提交答案之前一键中文翻译不可用。"}
            </span>
          </div>
        )}

        {!translating && translatePending && (
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            <span>{isEn ? "Translating..." : "翻译中……"}</span>
          </div>
        )}
      </div>

      <div className="min-h-0 w-full min-w-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:grid-rows-[minmax(0,1fr)]">
      {/* Left: Article */}
      <article id="reading-article-panel" className="min-w-0 border-b border-gray-200 bg-white px-4 py-5 sm:px-7 sm:py-6 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-b-0 lg:px-6 lg:pb-12 xl:px-10">

        {/* Mastery Progress Bar (Countdown) + Session Progress Bar (L->R) */}
        <div className="mb-5 rounded-xl border border-gray-200 bg-[#f7f7f8] px-3.5 py-3 text-xs">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-gray-800">
              {isEn
                ? `Remaining Bank: ${remainingCount} / ${totalCount} (Done ${masteredCount} · `
                : `题库剩余：${remainingCount} / ${totalCount} 篇（已读 ${masteredCount} 篇 · 剩余 `}
              <span className="text-emerald-600">{remainingPct}%</span>
              {isEn ? " left)" : "）"}
            </span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-gray-600">
                <input
                  type="checkbox"
                  checked={includeMastered}
                  onChange={handleToggleInclude}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
                />
                <span>{isEn ? "Include read" : "包含已读篇目"}</span>
              </label>
              <button
                onClick={() => {
                  stopArticleReading();
                  void loadPool(dailyTarget, includeMastered);
                }}
                className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50 sm:min-h-0 sm:px-2 sm:py-0.5"
              >
                <Shuffle className="h-3 w-3" />
                {isEn ? "Shuffle" : "换一篇"}
              </button>
              <button
                onClick={handleClickAiButton}
                className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100/70 sm:min-h-0 sm:py-0.5"
              >
                <Sparkles className="h-3 w-3" />
                {hasSavedAiDraft && !isAiMode
                  ? isEn
                    ? "Resume AI"
                    : "继续 AI 阅读"
                  : isEn
                  ? "AI Generate"
                  : "AI 出题"}
              </button>
            </div>
          </div>
          <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${remainingPct}%` }} />
          </div>
          <div className="mt-2.5 mb-1 flex items-center justify-between text-[11px] text-gray-600">
            <span className="font-medium text-gray-700">
              {isEn
                ? `Session Progress: ${sessionDoneCount} / ${sessionTotal}`
                : `本组已读：${sessionDoneCount} / ${sessionTotal} 篇`}
              {!includeMastered && !isAiMode && sessionTotal > 0 && sessionTotal < dailyTarget && (
                isEn
                  ? ` (only ${sessionTotal} left in bank)`
                  : `（题库仅剩 ${sessionTotal} 篇，已按剩余篇数抽取）`
              )}
            </span>
            <span className="font-mono text-indigo-600">{sessionPct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${sessionPct}%` }} />
          </div>
          {showAiGen && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-white p-2">
              {aiDraftHint && (
                <p className="w-full text-[11px] font-medium text-emerald-700">{aiDraftHint}</p>
              )}
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleGenerateAiReading()}
                placeholder={
                  isEn
                    ? "Optional topic (e.g., campus tech, environment; blank for random)"
                    : "可选：输入阅读话题（如：校园科技、环境保护，留空则随机生成）"
                }
                className="h-10 w-full min-w-0 flex-1 rounded-md border border-gray-200 px-2.5 text-base outline-none focus:border-indigo-500 sm:h-8 sm:w-auto sm:min-w-[180px] sm:text-xs"
              />
              <button
                onClick={handleGenerateAiReading}
                disabled={generatingAi}
                className="inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-md bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 sm:h-8 sm:min-h-0"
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
                    `重新让 AI 出 ${dailyTarget} 篇`
                  )
                ) : isEn ? (
                  `Generate ${dailyTarget}`
                ) : (
                  `生成 ${dailyTarget} 篇阅读`
                )}
              </button>
              {aiGenError && <p className="w-full text-[11px] text-rose-600">{aiGenError}</p>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            {formatReadingKicker(passage.kicker, passage.stage, uiLang)}
          </span>
          {isEn && showTranslation && hasChinese(passage.kicker) && (
            <span className="text-xs font-medium text-gray-500">({passage.kicker})</span>
          )}
          <span className="text-[11px] text-gray-400">
            ·{" "}
            {isAiMode
              ? "Generated by AI"
              : source === "supabase"
              ? isEn
                ? "Cloud Passage"
                : "Supabase 云端篇目"
              : isEn
              ? "Local Sample"
              : "本地示例篇目"}
          </span>
        </div>

        <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <h1
              className={`rounded-xl font-sans text-2xl font-bold tracking-tight leading-snug text-slate-900 transition-colors ${
                activeParaId === "__title__" ? "-mx-3 bg-indigo-50/55 px-3 py-1.5" : ""
              }`}
            >
              {passage.title}
            </h1>
            {!isEn && canUseTranslation && showTranslation && (passage.titleZh?.trim() || passageTranslations[passage.id]?.titleZh) && (
              <p className="mt-1 text-base font-bold text-gray-900">
                {passage.titleZh?.trim() || passageTranslations[passage.id]?.titleZh}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-0.5">
            <button
              type="button"
              onClick={() => (isReadingArticle ? stopArticleReading() : startArticleReading())}
              className={`inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold shadow-sm transition sm:min-h-[34px] ${
                isReadingArticle
                  ? "border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100/70"
                  : "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {isReadingArticle ? (
                <>
                  <Square className="h-3 w-3 fill-current" />
                  <span>
                    {isEn ? "Stop Reading" : "停止朗读"}
                    {readStep ? ` (${readStep.current}/${readStep.total})` : ""}
                  </span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>{isEn ? "Read Aloud" : "朗读全文"}</span>
                </>
              )}
            </button>
            <div className="inline-flex overflow-hidden rounded-full border border-gray-200 bg-[#f7f7f8] text-xs">
              {(["en-US", "en-GB"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setReadAccent(a)}
                  className={`min-h-[34px] touch-manipulation px-2.5 py-1 font-medium transition sm:min-h-0 ${
                    readAccent === a ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  {a === "en-US" ? (isEn ? "US" : "美音") : isEn ? "UK" : "英音"}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="mt-2 mb-6 text-xs text-gray-400">
          {isEn
            ? `Words: ~${passage.wordCount} · Est. ${passage.estimatedMinutes} min · Click dashed words to look up & save`
            : `字数：约 ${passage.wordCount} 词 · 建议用时：${passage.estimatedMinutes} 分钟 · 点击虚线词汇可查义并加入生词本`}
        </p>

        {activeWord && (() => {
          const isActiveWordSaved = savedWords.some(
            (w) => w.word.trim().toLowerCase() === activeWord.word.trim().toLowerCase()
          );
          const meaningText =
            isEn && hasChinese(activeWord.meaning)
              ? stripChineseAnnotations(activeWord.meaning) || "Vocabulary item from this passage"
              : activeWord.meaning;
          return (
            <>
              {/* Desktop & iPad floating popover anchored right beside the clicked word */}
              <div
                role="dialog"
                aria-label={activeWord.word}
                data-word-popup="true"
                style={
                  wordPopoverPos
                    ? {
                        left: `${wordPopoverPos.left}px`,
                        top: `${wordPopoverPos.top}px`,
                        transform:
                          wordPopoverPos.placement === "above" ? "translateY(-100%)" : undefined,
                      }
                    : undefined
                }
                className="fixed z-40 hidden w-[min(360px,calc(100vw-24px))] rounded-2xl border border-indigo-200 bg-white/95 p-4 shadow-xl ring-1 ring-indigo-100 backdrop-blur sm:block"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-sans text-lg font-bold text-slate-900">{activeWord.word}</strong>
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(activeWord.word, readAccent, {
                            voice: "female",
                          })
                        }
                        className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100"
                        title={isEn ? "Pronounce word" : "朗读单词"}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      {activeWord.ipa && <span className="font-mono text-xs text-gray-500">{activeWord.ipa}</span>}
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{meaningText}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
                  <span className="text-[11px] text-gray-400">
                    {isEn ? "Click word again or outside to close" : "再次点击虚线词或空白处关闭"}
                  </span>
                  <button
                    type="button"
                    disabled={isActiveWordSaved}
                    onClick={() => {
                      if (isActiveWordSaved) return;
                      addSavedWord(activeWord);
                    }}
                    className={`inline-flex min-h-[34px] shrink-0 touch-manipulation items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActiveWordSaved
                        ? "border border-emerald-500 bg-emerald-50 text-emerald-700"
                        : "bg-gray-900 text-white hover:bg-gray-800"
                    }`}
                  >
                    {isActiveWordSaved ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{isEn ? "Saved" : "已加入生词本"}</span>
                      </>
                    ) : (
                      <span>{isEn ? "+ Save Word" : "+ 加入生词本"}</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Mobile floating tooltip/prompt card */}
              <div
                className="fixed inset-0 z-30 bg-slate-900/15 sm:hidden"
                onClick={() => setActiveWord(null)}
                aria-hidden="true"
              />
              <div
                role="dialog"
                aria-label={activeWord.word}
                data-word-popup="true"
                className="fixed inset-x-3 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.25rem))] z-40 rounded-2xl border border-indigo-200 bg-white/95 p-4 shadow-xl ring-1 ring-indigo-100 backdrop-blur sm:hidden"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="font-sans text-lg font-bold text-slate-900">{activeWord.word}</strong>
                      <button
                        type="button"
                        onClick={() =>
                          speakEnglish(activeWord.word, readAccent, {
                            voice: "female",
                          })
                        }
                        className="inline-flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600 active:bg-indigo-100"
                        title={isEn ? "Pronounce word" : "朗读单词"}
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      {activeWord.ipa && <span className="font-mono text-xs text-gray-500">{activeWord.ipa}</span>}
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{meaningText}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2.5">
                  <span className="text-[11px] text-gray-400">
                    {isEn ? "Tap word again or outside to close" : "再次点击虚线词或空白处关闭"}
                  </span>
                  <button
                    type="button"
                    disabled={isActiveWordSaved}
                    onClick={() => {
                      if (isActiveWordSaved) return;
                      addSavedWord(activeWord);
                    }}
                    className={`inline-flex min-h-[36px] shrink-0 touch-manipulation items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActiveWordSaved
                        ? "border border-emerald-500 bg-emerald-50 text-emerald-700"
                        : "bg-gray-900 text-white active:bg-gray-800"
                    }`}
                  >
                    {isActiveWordSaved ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{isEn ? "Saved" : "已加入生词本"}</span>
                      </>
                    ) : (
                      <span>{isEn ? "+ Save Word" : "+ 加入生词本"}</span>
                    )}
                  </button>
                </div>
              </div>
            </>
          );
        })()}

        <div className="space-y-5 font-sans text-[16.5px] leading-[1.85] tracking-[0.005em] text-slate-800">
          {(() => {
            const annotatedWordsInPassage = new Set<string>();
            return passage.paragraphs.map((para, pIdx) => {
              const paraZh = para.zh?.trim() || passageTranslations[passage.id]?.paragraphsZh?.[pIdx];
              return (
                <div
                  key={para.id}
                  className={`rounded-xl transition-colors ${
                    activeParaId === para.id ? "bg-indigo-50/55 px-3 py-2 -mx-3" : ""
                  }`}
                >
                  <p>{renderAnnotatedText(para.text, para, passage, annotatedWordsInPassage)}</p>
                  {!isEn && canUseTranslation && showTranslation && paraZh && (
                    <p className="mt-1.5 font-sans text-[15px] font-bold leading-relaxed text-gray-900">{paraZh}</p>
                  )}
                </div>
              );
            });
          })()}
        </div>

        {showGrammar && passage.grammarNotes.length > 0 && (
          <div className="mt-6 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-900">
            <strong>{isEn ? "Complex Sentence Notes:" : "长难句拆解："}</strong>
            {passage.grammarNotes.map((g, i) => {
              const noteText = isEn && hasChinese(g.note) ? stripChineseAnnotations(g.note) : g.note;
              return (
                <p key={i}>
                  {i + 1}. <code>{g.sentence}</code>
                  {noteText ? ` — ${noteText}` : ""}
                </p>
              );
            })}
          </div>
        )}
      </article>

      {/* Right: Questions */}
      <aside className="min-w-0 bg-[#f7f7f8] p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto lg:p-5 lg:pb-12 xl:p-6 xl:pb-12">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-gray-900">
              {isEn ? `Comprehension (${passage.questions.length} Qs)` : `阅读理解题（${passage.questions.length} 题）`}
            </h2>
            <p className="text-xs text-gray-500">
              {submitted
                ? isCurrentAllCorrect
                  ? isEn
                    ? `Graded: ${correctCount} / ${passage.questions.length} correct (passed!)`
                    : `批改完成：全对 ${correctCount} / ${passage.questions.length} 题（本篇已通过）`
                  : isEn
                  ? `Graded: ${correctCount} / ${passage.questions.length} correct — 100% required to pass`
                  : `批改完成：答对 ${correctCount} / ${passage.questions.length} 题，需全对才算完成`
                : isEn
                ? "Select answers and click Submit below"
                : "选完后点击底部提交批改"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                document.getElementById("reading-article-panel")?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 lg:hidden"
            >
              {isEn ? "↑ Passage" : "↑ 看文章"}
            </button>
            {submitted && !isCurrentAllCorrect && (
              <button
                onClick={handleRotateFailedPassage}
                className="rounded-lg border border-rose-200 bg-white px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
              >
                {sessionPassages.length > 1
                  ? isEn
                    ? "Rotate & Retry"
                    : "放回末尾重做"
                  : isEn
                  ? "Retry"
                  : "重新作答"}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {passage.questions.map((q) => {
            const chosen = answers[q.id];
            return (
              <div key={q.id} className="rounded-xl border border-gray-200 bg-white p-4">
                <span className="mb-1.5 inline-block rounded-full border border-gray-200 bg-[#f7f7f8] px-2 py-0.5 text-[11px] text-gray-500">
                  {formatReadingQuestionType(q.type, uiLang)}
                </span>
                <p className="mb-3 text-sm font-semibold leading-relaxed text-gray-900">
                  {renderPromptWithLongBlanks(q.question)}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, idx) => {
                    let style = "border-gray-200 bg-white hover:bg-gray-50";
                    if (!submitted && chosen === idx) style = "border-indigo-500 bg-indigo-50/70";
                    if (submitted && idx === q.answer) style = "border-emerald-500 bg-emerald-50";
                    if (submitted && chosen === idx && chosen !== q.answer) style = "border-rose-500 bg-rose-50";
                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          if (submitted) return;
                          setReadingStarted();
                          setAnswers((prev) => ({ ...prev, [q.id]: idx }));
                        }}
                        className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition ${style}`}
                      >
                        <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-gray-100 font-semibold text-gray-700">
                          {letters[idx]}
                        </span>
                        <span className="pt-0.5 text-gray-800">{opt}</span>
                      </button>
                    );
                  })}
                </div>
                {submitted && (
                  <div className="mt-3 space-y-2 rounded-lg border-l-2 border-indigo-500 bg-[#f7f7f8] p-3 text-xs text-gray-600">
                    <p>
                      <strong>{isEn ? "Explanation: " : "解析："}</strong>
                      {isEn && hasChinese(q.explanation)
                        ? stripChineseAnnotations(q.explanation) ||
                          "Click \"Ask AI Explain\" below for a detailed English explanation."
                        : q.explanation}
                    </p>
                    <div className="flex flex-wrap items-center gap-3">
                      {q.evidenceId && (
                        <button
                          onClick={() => locate(q.evidenceId)}
                          className="font-semibold text-indigo-600 hover:underline"
                        >
                          {isEn ? "⌖ Locate evidence in passage" : "⌖ 定位左侧原文依据句"}
                        </button>
                      )}
                      <button
                        onClick={() => askAiQuestionExplain(q)}
                        disabled={loadingAiQ[String(q.id)]}
                        className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline disabled:opacity-50"
                      >
                        <Sparkles className="h-3 w-3" />
                        {loadingAiQ[String(q.id)]
                          ? isEn
                            ? "AI explaining..."
                            : "AI 正在解析..."
                          : isEn
                          ? "Ask AI Explain"
                          : "调用 AI 深度解析"}
                      </button>
                    </div>
                    {aiExplanations[String(q.id)] && (
                      <div className="rounded-md border border-violet-200 bg-white p-2.5 leading-relaxed text-gray-700">
                        {aiExplanations[String(q.id)]}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!submitted && passage.questions.length > 0 && (
          <div className="mt-5 flex justify-end">
            <button
              onClick={() => {
                if (Object.keys(answers).length < passage.questions.length) return;
                const allCorrect =
                  passage.questions.length > 0 &&
                  passage.questions.every((q) => answers[q.id] === q.answer);
                setSubmitted(true);
                setTranslateLockedNotice(false);
                setSubmittedPassageIds((prev) =>
                  prev.includes(passage.id) ? prev : [...prev, passage.id]
                );

                if (allCorrect) {
                  const nextCompleted = completedSessionIds.includes(passage.id)
                    ? completedSessionIds
                    : [...completedSessionIds, passage.id];
                  setCompletedSessionIds(nextCompleted);
                  setDailyReviewRecords(
                    upsertDailyReviewRecord(user?.id, stage, "reading", {
                      id: passage.id,
                      title: passage.title,
                      subtitle: formatReadingKicker(passage.kicker, stage, uiLang),
                      completedAt: getLocalTimeHHMM(),
                      summary: isEn
                        ? `${passage.questions.length}/${passage.questions.length} correct`
                        : `${passage.questions.length}/${passage.questions.length} 题全对`,
                      items: passage.questions.map((q) => {
                        const chosenIdx = answers[q.id];
                        const cleanOptions = q.options.map(
                          (opt) => opt.replace(/^[A-Fa-f][.、:：)]\s*/, "").trim() || opt
                        );
                        const expText =
                          isEn && hasChinese(q.explanation)
                            ? stripChineseAnnotations(q.explanation)
                            : q.explanation;
                        return {
                          prompt: q.question,
                          userAnswer:
                            typeof chosenIdx === "number"
                              ? `${letters[chosenIdx]}. ${cleanOptions[chosenIdx] ?? ""}`
                              : "",
                          correctAnswer: `${letters[q.answer]}. ${cleanOptions[q.answer] ?? ""}`,
                          explanation: expText || undefined,
                          isCorrect: chosenIdx === q.answer,
                          options: cleanOptions,
                          userOptionIndex: chosenIdx,
                          correctOptionIndex: q.answer,
                        };
                      }),
                    })
                  );
                  if (sessionPassages.every((p) => nextCompleted.includes(p.id))) {
                    setReadingDone(true);
                  }
                  if (isAiMode) {
                    try {
                      const raw = localStorage.getItem(aiDraftKey);
                      if (raw) {
                        const draft = JSON.parse(raw) as {
                          passages?: ReadingPassage[];
                          submittedIds?: string[];
                          model?: string;
                        };
                        const nextIds = Array.from(new Set([...(draft.submittedIds || []), passage.id]));
                        if (draft.passages && nextIds.length >= draft.passages.length) {
                          localStorage.removeItem(aiDraftKey);
                          setHasSavedAiDraft(false);
                        } else {
                          localStorage.setItem(
                            aiDraftKey,
                            JSON.stringify({ ...draft, submittedIds: nextIds })
                          );
                        }
                      }
                    } catch {
                      // ignore
                    }
                  }
                  if (!isAiMode) {
                    const updated = addMasteredIds("reading", [passage.id], user?.id, stage);
                    setMasteredIds(updated);
                    if (user?.id) {
                      void upsertCloudMasteredIds(user.id, "reading", stage, [passage.id]);
                    }
                  }
                } else if (user?.id) {
                  for (const q of passage.questions) {
                    if (answers[q.id] !== q.answer) {
                      void recordWrongQuestion(user.id, {
                        module: "reading",
                        stage,
                        itemId: String(q.id),
                        title: passage.title,
                        prompt: q.question,
                        options: q.options,
                        correctIndex: q.answer,
                        chosenIndex: answers[q.id],
                        explanation: q.explanation,
                      });
                    }
                  }
                }
              }}
              disabled={Object.keys(answers).length < passage.questions.length}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-40"
            >
              {isEn ? "Submit Answers" : "提交批改"}
            </button>
          </div>
        )}

        {!submitted && passage.questions.length === 0 && (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <span>
              {isEn
                ? "This passage has no comprehension questions attached. You can mark it completed directly."
                : "本篇暂无附带阅读理解题，阅读完毕后可直接标记为已完成。"}
            </span>
            <button
              onClick={() => {
                setSubmitted(true);
                setTranslateLockedNotice(false);
                setSubmittedPassageIds((prev) =>
                  prev.includes(passage.id) ? prev : [...prev, passage.id]
                );
                const nextCompleted = completedSessionIds.includes(passage.id)
                  ? completedSessionIds
                  : [...completedSessionIds, passage.id];
                setCompletedSessionIds(nextCompleted);
                setDailyReviewRecords(
                  upsertDailyReviewRecord(user?.id, stage, "reading", {
                    id: passage.id,
                    title: passage.title,
                    subtitle: formatReadingKicker(passage.kicker, stage, uiLang),
                    completedAt: getLocalTimeHHMM(),
                    summary: isEn ? "Completed" : "已读完成",
                    items: [
                      {
                        prompt: passage.title,
                        userAnswer: isEn ? "Marked as read" : "已完成本篇阅读打卡",
                        isCorrect: true,
                      },
                    ],
                  })
                );
                if (sessionPassages.every((p) => nextCompleted.includes(p.id))) {
                  setReadingDone(true);
                }
                if (!isAiMode) {
                  const updated = addMasteredIds("reading", [passage.id], user?.id, stage);
                  setMasteredIds(updated);
                  if (user?.id) {
                    void upsertCloudMasteredIds(user.id, "reading", stage, [passage.id]);
                  }
                }
              }}
              className="shrink-0 rounded-lg bg-indigo-600 px-3.5 py-2 font-medium text-white hover:bg-indigo-700"
            >
              {isEn ? "Mark Completed" : "标记本篇已完成"}
            </button>
          </div>
        )}

        {submitted && !isCurrentAllCorrect && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            <p className="font-semibold">
              {isEn
                ? `Got ${correctCount} / ${passage.questions.length}. All questions must be answered correctly in one submission to count as completed.`
                : `本篇答对 ${correctCount} / ${passage.questions.length} 题，未全对不计入完成，需重新作答直到一次性全对。`}
            </p>
            <button
              onClick={handleRotateFailedPassage}
              className="mt-3 w-full rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
            >
              {sessionPassages.length > 1
                ? isEn
                  ? "Rotate to End & Retry Next Round →"
                  : "放回本组末尾 · 进入下一轮重做 →"
                : isEn
                ? "Clear & Retry This Passage →"
                : "清空答案 · 重新作答本篇 →"}
            </button>
          </div>
        )}

        {submitted && isCurrentAllCorrect && nextPendingIdx >= 0 && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
            <p className="font-semibold">
              {isEn
                ? "✓ 100% correct! This passage is now marked completed."
                : "✓ 本篇一次性全对，已计入完成！"}
            </p>
            <button
              onClick={handleGoToNextPendingPassage}
              className="mt-3 w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              {isEn ? "Continue to Next Unfinished Passage →" : "继续下一篇未完成阅读 →"}
            </button>
          </div>
        )}

        {submitted && allSessionPassagesDone && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
            <span>
              {isEn
                ? "✓ All passages in today's batch passed with 100%!"
                : "✓ 今日全部篇目已一次性全对完成！"}
            </span>
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="阅读理解"
              moduleLabelEn="Reading"
              buttonVariant="prominent"
            />
          </div>
        )}
      </aside>
      </div>
      {grandOverlay}
    </div>
  );
}
