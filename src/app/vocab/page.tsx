"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Volume2,
  Check,
  Shuffle,
  RotateCcw,
  Award,
  BookOpen,
  PenLine,
  Lightbulb,
  Eye,
  ArrowRight,
  Bookmark,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { scheduleNextReview } from "@/lib/fsrs";
import { buildCompletionSlots, type CompletionSlot } from "@/lib/vocabCompletion";
import { DailyCompletedReview } from "@/components/DailyCompletedReview";
import {
  getLocalTimeHHMM,
  readDailyReviewRecords,
  upsertDailyReviewRecord,
  type DailyReviewRecord,
} from "@/lib/daily-review";
import { hydrateDailyReviewRecords } from "@/lib/daily-review-sync";
import {
  formatGradeUnitLabel,
  getStageMeta,
  hasChinese,
  stripChineseAnnotations,
  type UiLanguage,
} from "@/lib/i18n";
import {
  fetchCloudVocabMasteredIds,
  fetchVocabPoolForPractice,
  resetStageVocabProgress,
  saveVocabReviewProgress,
  upsertCloudVocabMasteredIds,
} from "@/lib/repository";
import {
  addMasteredIds,
  getMasteredIds,
  getModulePrefs,
  resetMasteredIds,
  saveModulePrefs,
} from "@/lib/mastery";
import { startPrefetchEnglishQueue, speakEnglish, stopSpeaking, type PrefetchTtsItem } from "@/lib/speech";
import { useLearning } from "@/context/LearningContext";
import type { DataSource, FSRSRating, LearningStage, SavedWord, VocabWord } from "@/types/learning";

const TARGET_OPTIONS = [20, 30, 50, 80, 100];
type VocabStudyMode = "flashcard" | "completion";
let cachedGradeUnits: Record<string, string> | null = null;
let cachedXiaoxueGradeUnits: Record<string, string> | null = null;

interface CachedVocabSession {
  date: string;
  stage: LearningStage;
  includeMastered: boolean;
  /** 当天抽取的共享词单：记忆卡片与单词补全共用同一批词 */
  batchWords?: VocabWord[];
  queue: VocabWord[];
  completionQueue?: VocabWord[];
  completionShuffled?: boolean;
  todayStudiedIds: string[];
  todayCompletionIds?: string[];
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getSessionKey(userId: string | null | undefined, stage: LearningStage, maxGrade?: number): string {
  const gradeSuffix =
    stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao"
      ? `_g${maxGrade ?? "all"}`
      : "";
  return `lumina_vocab_session_${userId || "guest"}_${stage}${gradeSuffix}`;
}

function readCachedSession(
  userId: string | null | undefined,
  stage: LearningStage,
  maxGrade?: number
): CachedVocabSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getSessionKey(userId, stage, maxGrade));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedVocabSession;
    if (parsed.date !== getTodayDateStr() || parsed.stage !== stage) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedSession(
  userId: string | null | undefined,
  session: CachedVocabSession,
  maxGrade?: number
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getSessionKey(userId, session.stage, maxGrade), JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

function dedupeWordsById(words: VocabWord[]): VocabWord[] {
  const seen = new Set<string>();
  const out: VocabWord[] = [];
  for (const w of words) {
    if (!w?.id || seen.has(w.id)) continue;
    seen.add(w.id);
    out.push(w);
  }
  return out;
}

function hasSameRelativeOrder(words: VocabWord[], referenceOrder: VocabWord[]): boolean {
  if (words.length <= 1) return false;
  const wordIds = new Set(words.map((w) => w.id));
  const refFiltered = referenceOrder.filter((w) => wordIds.has(w.id));
  if (refFiltered.length !== words.length) return false;
  return words.every((w, idx) => w.id === refFiltered[idx]?.id);
}

function shuffleDifferentOrder(words: VocabWord[], referenceOrder: VocabWord[]): VocabWord[] {
  const copy = [...words];
  if (copy.length <= 1) return copy;

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  const wordIds = new Set(copy.map((w) => w.id));
  const refFiltered = referenceOrder.filter((w) => wordIds.has(w.id));

  // 确保首词和相对顺序都不与记忆卡片一致，避免照顺序作弊
  if (refFiltered.length > 0 && copy[0]?.id === refFiltered[0]?.id) {
    const swapIdx = copy.findIndex((w, idx) => idx > 0 && w.id !== refFiltered[0]?.id);
    if (swapIdx > 0) {
      [copy[0], copy[swapIdx]] = [copy[swapIdx], copy[0]];
    }
  }
  if (hasSameRelativeOrder(copy, refFiltered)) {
    const first = copy.shift();
    if (first) copy.push(first);
  }
  return copy;
}

function getGradeUnitLabel(
  word: string,
  stage: LearningStage,
  lang: UiLanguage,
  gradeUnits: Record<string, string>,
  xiaoxueUnits: Record<string, string>
): string {
  const key = word.trim().toLowerCase();
  if (stage === "xiaoxue") {
    const raw = xiaoxueUnits[key] || "西安小学（陕旅版）1-6年级核心词库";
    return formatGradeUnitLabel(raw, stage, lang);
  }
  const hit = gradeUnits[key];
  if (hit) return formatGradeUnitLabel(hit, stage, lang);
  if (stage === "zhongkao") return lang === "en" ? "Middle School Core Vocab" : "初中核心词库";
  if (stage === "gaokao") return lang === "en" ? "High School Core Vocab" : "高中课标进阶词库";
  return lang === "en" ? "IELTS Academic Vocab" : "雅思核心学术词库";
}

function splitSpeakableItems(raw: string): string[] {
  return raw
    .split(/[/;；\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractEnglishForSpeech(text: string): string {
  return text
    .replace(/（[^）]*）/g, " ")
    .replace(/\([^)]*[\u4e00-\u9fff][^)]*\)/g, " ")
    .replace(/[\u4e00-\u9fff，。、：！？《》【】]+/g, " ")
    .replace(/\bsb\./gi, "somebody")
    .replace(/\bsth\./gi, "something")
    .replace(/\s+/g, " ")
    .trim();
}

function savedWordsToVocabWords(items: SavedWord[], stage: LearningStage): VocabWord[] {
  const seen = new Set<string>();
  const out: VocabWord[] = [];
  for (const item of items) {
    const cleanWord = (item.word || "").trim();
    if (!cleanWord) continue;
    const key = cleanWord.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const rawMeaning = (item.meaning || "").trim();
    const posMatch = rawMeaning.match(/^((?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|phr|aux|modal)\.)\s+([\s\S]+)$/i);
    out.push({
      id: `saved_${key.replace(/\s+/g, "_")}`,
      word: cleanWord,
      ipa: (item.ipa || "").trim(),
      pos: posMatch ? posMatch[1] : "",
      meaning: posMatch ? posMatch[2].trim() : rawMeaning || cleanWord,
      exampleEn: "",
      exampleZh: "",
      collocation: "",
      ieltsSynonyms: [],
      stage,
    });
  }
  return out;
}

export default function VocabPage() {
  const { user, stage, uiLang, activeGradeLevel, savedWords, addSavedWord, removeSavedWord, setVocabDone, setVocabStarted } =
    useLearning();
  const isEn = uiLang === "en";
  const stageMeta = getStageMeta(stage, uiLang);
  const activeMaxGrade = activeGradeLevel;

  const [dailyTarget, setDailyTarget] = useState(30);
  const [includeMastered, setIncludeMastered] = useState(false);

  const [batchWords, setBatchWords] = useState<VocabWord[]>([]);
  const [queue, setQueue] = useState<VocabWord[]>([]);
  const [completionQueue, setCompletionQueue] = useState<VocabWord[]>([]);
  const [todayStudiedIds, setTodayStudiedIds] = useState<string[]>([]);
  const [todayCompletionIds, setTodayCompletionIds] = useState<string[]>([]);
  const [dailyReviewRecords, setDailyReviewRecords] = useState<DailyReviewRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDailyReviewRecords(readDailyReviewRecords(user?.id, stage, "vocab"));
    void hydrateDailyReviewRecords({ userId: user?.id, stage, module: "vocab", uiLang }).then((recs) => {
      if (!cancelled) setDailyReviewRecords(recs);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, stage, uiLang]);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [source, setSource] = useState<DataSource>("seed");
  const [loading, setLoading] = useState(true);

  const [studyMode, setStudyMode] = useState<VocabStudyMode>("flashcard");
  const [revealed, setRevealed] = useState(false);
  const [accent, setAccent] = useState<"en-US" | "en-GB">("en-US");
  const [notice, setNotice] = useState("");
  const [enDefinitions, setEnDefinitions] = useState<Record<string, string>>({});
  const [gradeUnits, setGradeUnits] = useState<Record<string, string>>(() => cachedGradeUnits ?? {});
  const [xiaoxueUnits, setXiaoxueUnits] = useState<Record<string, string>>(() => cachedXiaoxueGradeUnits ?? {});
  const [completionInputs, setCompletionInputs] = useState<string[]>([]);
  const [completionStatus, setCompletionStatus] = useState<"idle" | "wrong" | "correct" | "assisted" | "revealed">("idle");
  const [wrongBlankCount, setWrongBlankCount] = useState(0);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [completionAttemptSeq, setCompletionAttemptSeq] = useState(0);
  const [showIpaHint, setShowIpaHint] = useState(false);
  const [savedReviewMode, setSavedReviewMode] = useState(false);
  const [savedBatchWords, setSavedBatchWords] = useState<VocabWord[]>([]);
  const [savedFlashQueue, setSavedFlashQueue] = useState<VocabWord[]>([]);
  const [savedCompQueue, setSavedCompQueue] = useState<VocabWord[]>([]);
  const [savedFlashDoneIds, setSavedFlashDoneIds] = useState<string[]>([]);
  const [savedCompDoneIds, setSavedCompDoneIds] = useState<string[]>([]);
  const pendingSavedQueryRef = useRef(false);
  const blankInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const loadSeqRef = useRef(0);
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    try {
      const savedMode = localStorage.getItem(`lumina_vocab_mode_${user?.id || "guest"}`);
      if (savedMode === "flashcard" || savedMode === "completion") {
        setStudyMode(savedMode);
      }
    } catch {
      // ignore
    }
  }, [user?.id]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const startSavedReview = useCallback(
    (sourceItems?: SavedWord[]) => {
      const list = sourceItems ?? savedWords;
      const converted = savedWordsToVocabWords(list, stage);
      if (converted.length === 0) {
        setNotice(isEn ? "Your Vocabulary Book is empty." : "生词本暂时为空，先收藏几个单词再来抽测吧！");
        return;
      }
      stopSpeaking();
      const shuffledFlash = shuffleDifferentOrder(converted, []);
      const shuffledComp = shuffleDifferentOrder(converted, shuffledFlash);
      setSavedBatchWords(converted);
      setSavedFlashQueue(shuffledFlash);
      setSavedCompQueue(shuffledComp);
      setSavedFlashDoneIds([]);
      setSavedCompDoneIds([]);
      setSavedReviewMode(true);
      setRevealed(false);
      setCompletionStatus("idle");
      setWrongBlankCount(0);
      setWrongAttempts(0);
      setHintsUsed(0);
      setShowIpaHint(false);
      setNotice(
        isEn
          ? `Started Vocabulary Book quiz (${converted.length} words)`
          : `已开启生词本专项抽测（共 ${converted.length} 词）`
      );
    },
    [savedWords, stage, isEn]
  );

  const exitSavedReview = useCallback(() => {
    stopSpeaking();
    setSavedReviewMode(false);
    setRevealed(false);
    setCompletionStatus("idle");
    setWrongBlankCount(0);
    setWrongAttempts(0);
    setHintsUsed(0);
    setShowIpaHint(false);
    setNotice("");
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "saved") {
      pendingSavedQueryRef.current = true;
      window.history.replaceState({}, "", "/vocab");
    }
  }, []);

  useEffect(() => {
    if (pendingSavedQueryRef.current && savedWords.length > 0) {
      pendingSavedQueryRef.current = false;
      startSavedReview(savedWords);
    }
  }, [savedWords, startSavedReview]);

  useEffect(() => {
    const onStartSaved = () => startSavedReview();
    window.addEventListener("lumina:start-saved-vocab", onStartSaved);
    return () => window.removeEventListener("lumina:start-saved-vocab", onStartSaved);
  }, [startSavedReview]);

  const handleModeChange = (mode: VocabStudyMode) => {
    if (mode === studyMode) return;
    stopSpeaking();
    setStudyMode(mode);
    setRevealed(false);
    setCompletionStatus("idle");
    setWrongBlankCount(0);
    setWrongAttempts(0);
    setHintsUsed(0);
    setShowIpaHint(false);
    try {
      localStorage.setItem(`lumina_vocab_mode_${user?.id || "guest"}`, mode);
    } catch {
      // ignore
    }
  };

  // 按当前学段动态懒加载单元映射表，避免将全部词表 JSON 打包进首屏 JS
  useEffect(() => {
    let active = true;
    if (stage === "xiaoxue") {
      if (cachedXiaoxueGradeUnits) {
        setXiaoxueUnits(cachedXiaoxueGradeUnits);
        return;
      }
      import("@/data/xiaoxue-grade-units.json").then((mod) => {
        cachedXiaoxueGradeUnits = (mod.default ?? mod) as Record<string, string>;
        if (active) setXiaoxueUnits(cachedXiaoxueGradeUnits);
      });
    } else {
      if (cachedGradeUnits) {
        setGradeUnits(cachedGradeUnits);
        return;
      }
      import("@/data/grade-units.json").then((mod) => {
        cachedGradeUnits = (mod.default ?? mod) as Record<string, string>;
        if (active) setGradeUnits(cachedGradeUnits);
      });
    }
    return () => {
      active = false;
    };
  }, [stage]);

  // 统一为「记忆卡片」和「单词补全」抽取同一批词：
  // - replaceUnstarted=true（换一批）：保留已在任一模式完成过的词，仅重新抽取尚未开始的剩余词
  // - appendToExisting=true（调大词量 / 额外加练）：在现有词单后追加新词到两个队列
  const drawBatchWords = useCallback(
    async (opts: {
      target: number;
      includeOld: boolean;
      existingBatch: VocabWord[];
      existingCompletionQueue?: VocabWord[];
      existingFlashcardIds: string[];
      existingCompletionIds: string[];
      mode: "initial" | "topup" | "shuffle" | "extra";
    }) => {
      const {
        target,
        includeOld,
        existingBatch,
        existingCompletionQueue = [],
        existingFlashcardIds,
        existingCompletionIds,
        mode,
      } = opts;
      const reqSeq = ++loadSeqRef.current;

      const flashDoneSet = new Set(existingFlashcardIds);
      const compDoneSet = new Set(existingCompletionIds);
      const lockedSet = new Set([...existingFlashcardIds, ...existingCompletionIds]);

      let keptBatch: VocabWord[] = [];
      let neededCount = target;
      let excludeIds: string[] = [];

      if (mode === "extra") {
        keptBatch = dedupeWordsById(existingBatch);
        neededCount = target;
        excludeIds = Array.from(new Set([...keptBatch.map((w) => w.id), ...lockedSet]));
      } else if (mode === "topup") {
        keptBatch = dedupeWordsById(existingBatch);
        neededCount = Math.max(0, target - keptBatch.length);
        excludeIds = Array.from(new Set([...keptBatch.map((w) => w.id), ...lockedSet]));
      } else if (mode === "shuffle") {
        // 保留今日在任一模式中已学过的词，只把未开始的部分换成新词
        keptBatch = dedupeWordsById(existingBatch.filter((w) => lockedSet.has(w.id)));
        neededCount = Math.max(0, target - keptBatch.length);
        excludeIds = Array.from(new Set([...keptBatch.map((w) => w.id), ...lockedSet]));
      } else {
        keptBatch = dedupeWordsById(existingBatch.filter((w) => lockedSet.has(w.id)));
        neededCount = Math.max(0, target - Math.max(keptBatch.length, lockedSet.size));
        excludeIds = Array.from(new Set([...keptBatch.map((w) => w.id), ...lockedSet]));
      }

      if (neededCount === 0) {
        const nextFlashQueue = keptBatch.filter((w) => !flashDoneSet.has(w.id));
        const nextCompQueue = keptBatch.filter((w) => !compDoneSet.has(w.id));
        setBatchWords(keptBatch);
        setQueue(nextFlashQueue);
        setCompletionQueue(nextCompQueue);
        setLoading(false);
        return;
      }

      setLoading(true);
      const localMastered = getMasteredIds("vocab", user?.id, stage);

      const res = await fetchVocabPoolForPractice({
        stage,
        dailyTarget: neededCount,
        includeMastered: includeOld,
        localMasteredIds: localMastered,
        excludeIds,
        userId: user?.id,
        maxGrade: activeMaxGrade,
      });
      if (reqSeq !== loadSeqRef.current) return;

      const realMastered = res.masteredIds;
      if (realMastered.length > 0) {
        addMasteredIds("vocab", realMastered, user?.id, stage);
      }
      if (user?.id && localMastered.length > 0) {
        void upsertCloudVocabMasteredIds(user.id, localMastered);
      }

      const nextBatch = dedupeWordsById([...keptBatch, ...res.words]);
      const nextFlashQueue =
        mode === "extra"
          ? res.words
          : nextBatch.filter((w) => !flashDoneSet.has(w.id));
      let nextCompQueue: VocabWord[];
      if (mode === "extra") {
        nextCompQueue = shuffleDifferentOrder(res.words, nextFlashQueue);
      } else if (mode === "topup" && existingCompletionQueue.length > 0) {
        const existingCompSet = new Set(existingCompletionQueue.map((w) => w.id));
        const addedForComp = nextBatch.filter(
          (w) => !compDoneSet.has(w.id) && !existingCompSet.has(w.id)
        );
        nextCompQueue = [
          ...existingCompletionQueue.filter((w) => !compDoneSet.has(w.id)),
          ...shuffleDifferentOrder(addedForComp, nextFlashQueue),
        ];
      } else {
        nextCompQueue = shuffleDifferentOrder(
          nextBatch.filter((w) => !compDoneSet.has(w.id)),
          nextFlashQueue
        );
      }

      setBatchWords(nextBatch);
      setQueue(nextFlashQueue);
      setCompletionQueue(nextCompQueue);
      setTotalCount(res.totalCount);
      setMasteredIds(realMastered);
      setSource(res.source);
      setRevealed(false);
      setLoading(false);

      writeCachedSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          includeMastered: includeOld,
          batchWords: nextBatch,
          queue: nextFlashQueue,
          completionQueue: nextCompQueue,
          completionShuffled: true,
          todayStudiedIds: existingFlashcardIds,
          todayCompletionIds: existingCompletionIds,
          totalCount: res.totalCount,
          masteredIds: realMastered,
          source: res.source,
        },
        activeMaxGrade
      );
    },
    [stage, user?.id, activeMaxGrade]
  );

  // 初始化或切换学段时：优先秒开当天已缓存的共享词单与双模式进度
  useEffect(() => {
    const prefs = getModulePrefs("vocab", 30, user?.id);
    const target = TARGET_OPTIONS.includes(prefs.dailyTarget) ? prefs.dailyTarget : 30;
    const includeOld = prefs.includeMastered;
    setDailyTarget(target);
    setIncludeMastered(includeOld);

    const cached = readCachedSession(user?.id, stage, activeMaxGrade);
    if (cached && cached.includeMastered === includeOld) {
      const doneFlash = cached.todayStudiedIds ?? [];
      const doneComp = cached.todayCompletionIds ?? [];
      if (doneFlash.length > 0 || doneComp.length > 0) setVocabStarted();

      const flashDoneSet = new Set(doneFlash);
      const compDoneSet = new Set(doneComp);

      const restoredBatch = dedupeWordsById(
        cached.batchWords && cached.batchWords.length > 0
          ? cached.batchWords
          : [...(cached.queue ?? []), ...(cached.completionQueue ?? [])]
      );
      const restoredFlashQueue = cached.queue ?? restoredBatch.filter((w) => !flashDoneSet.has(w.id));
      let restoredCompQueue =
        cached.completionQueue ?? restoredBatch.filter((w) => !compDoneSet.has(w.id));
      const needsReshuffle =
        restoredCompQueue.length >= 2 &&
        (!cached.completionShuffled ||
          hasSameRelativeOrder(restoredCompQueue, restoredBatch) ||
          hasSameRelativeOrder(restoredCompQueue, restoredFlashQueue));
      if (needsReshuffle) {
        restoredCompQueue = shuffleDifferentOrder(restoredCompQueue, restoredBatch);
      }

      const flashNeed = Math.max(0, target - doneFlash.length);
      const compNeed = Math.max(0, target - doneComp.length);

      if (
        (flashNeed === 0 && compNeed === 0) ||
        restoredBatch.length > 0 ||
        restoredFlashQueue.length > 0 ||
        restoredCompQueue.length > 0
      ) {
        const restoreSeq = ++loadSeqRef.current;
        setBatchWords(restoredBatch);
        setQueue(restoredFlashQueue);
        setCompletionQueue(restoredCompQueue);
        setTodayStudiedIds(doneFlash);
        setTodayCompletionIds(doneComp);
        setTotalCount(cached.totalCount);
        setMasteredIds(cached.masteredIds);
        setSource(cached.source);
        setRevealed(false);
        setLoading(false);

        if (needsReshuffle) {
          writeCachedSession(
            user?.id,
            {
              date: getTodayDateStr(),
              stage,
              includeMastered: includeOld,
              batchWords: restoredBatch,
              queue: restoredFlashQueue,
              completionQueue: restoredCompQueue,
              completionShuffled: true,
              todayStudiedIds: doneFlash,
              todayCompletionIds: doneComp,
              totalCount: cached.totalCount,
              masteredIds: cached.masteredIds,
              source: cached.source,
            },
            activeMaxGrade
          );
        }

        if (user?.id) {
          void fetchCloudVocabMasteredIds(user.id, stage, activeMaxGrade).then((cloudIds) => {
            if (restoreSeq !== loadSeqRef.current) return;
            const cloudSet = new Set(cloudIds);
            const mergedIds = Array.from(new Set([...cached.masteredIds, ...cloudIds]));
            const missingInCloud = cached.masteredIds.filter((id) => !cloudSet.has(id));
            if (missingInCloud.length > 0) {
              void upsertCloudVocabMasteredIds(user.id, missingInCloud);
            }
            if (mergedIds.length > 0) {
              addMasteredIds("vocab", mergedIds, user.id, stage);
            }
            setMasteredIds(mergedIds);
            writeCachedSession(
              user.id,
              {
                date: getTodayDateStr(),
                stage,
                includeMastered: includeOld,
                batchWords: restoredBatch,
                queue: restoredFlashQueue,
                completionQueue: restoredCompQueue,
                completionShuffled: true,
                todayStudiedIds: doneFlash,
                todayCompletionIds: doneComp,
                totalCount: cached.totalCount,
                masteredIds: mergedIds,
                source: cached.source,
              },
              activeMaxGrade
            );
          });
        }
        return;
      }
    }

    const doneFlash = cached?.todayStudiedIds ?? [];
    const doneComp = cached?.todayCompletionIds ?? [];
    setTodayStudiedIds(doneFlash);
    setTodayCompletionIds(doneComp);
    drawBatchWords({
      target,
      includeOld,
      existingBatch: cached?.batchWords ?? [],
      existingFlashcardIds: doneFlash,
      existingCompletionIds: doneComp,
      mode: "initial",
    });
  }, [stage, user?.id, activeMaxGrade, drawBatchWords, setVocabStarted]);

  const handleTargetChange = (val: number) => {
    setDailyTarget(val);
    saveModulePrefs("vocab", { dailyTarget: val, includeMastered }, user?.id);

    const flashDoneSet = new Set(todayStudiedIds);
    const compDoneSet = new Set(todayCompletionIds);
    const lockedSet = new Set([...todayStudiedIds, ...todayCompletionIds]);

    if (val <= batchWords.length) {
      // 缩减词量：优先保留已在任一模式学过的词，再补齐到新目标数，确保双模式仍共享同一批词
      const lockedWords = batchWords.filter((w) => lockedSet.has(w.id));
      const unstartedWords = batchWords.filter((w) => !lockedSet.has(w.id));
      const keepCount = Math.max(val, lockedWords.length);
      const nextBatch = [...lockedWords, ...unstartedWords].slice(0, keepCount);
      const nextBatchIdSet = new Set(nextBatch.map((w) => w.id));

      const nextFlashQueue = queue.filter((w) => nextBatchIdSet.has(w.id) && !flashDoneSet.has(w.id));
      const nextCompQueue = completionQueue.filter((w) => nextBatchIdSet.has(w.id) && !compDoneSet.has(w.id));

      setBatchWords(nextBatch);
      setQueue(nextFlashQueue);
      setCompletionQueue(nextCompQueue);
      setRevealed(false);

      if (
        (todayStudiedIds.length >= val || nextFlashQueue.length === 0) &&
        (todayCompletionIds.length >= val || nextCompQueue.length === 0) &&
        nextBatch.length > 0
      ) {
        setVocabDone(true);
      }

      writeCachedSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          includeMastered,
          batchWords: nextBatch,
          queue: nextFlashQueue,
          completionQueue: nextCompQueue,
          completionShuffled: true,
          todayStudiedIds,
          todayCompletionIds,
          totalCount,
          masteredIds,
          source,
        },
        activeMaxGrade
      );
    } else {
      drawBatchWords({
        target: val,
        includeOld: includeMastered,
        existingBatch: batchWords,
        existingCompletionQueue: completionQueue,
        existingFlashcardIds: todayStudiedIds,
        existingCompletionIds: todayCompletionIds,
        mode: "topup",
      });
    }
  };

  const handleToggleInclude = () => {
    const next = !includeMastered;
    setIncludeMastered(next);
    saveModulePrefs("vocab", { dailyTarget, includeMastered: next }, user?.id);
    drawBatchWords({
      target: dailyTarget,
      includeOld: next,
      existingBatch: batchWords,
      existingFlashcardIds: todayStudiedIds,
      existingCompletionIds: todayCompletionIds,
      mode: "shuffle",
    });
  };

  const handleResetAll = async () => {
    try {
      localStorage.removeItem(getSessionKey(user?.id, stage, activeMaxGrade));
    } catch {
      // ignore
    }
    resetMasteredIds("vocab", user?.id, stage);
    if (user && masteredIds.length > 0) {
      await resetStageVocabProgress(user.id, masteredIds);
    }
    setTodayStudiedIds([]);
    setTodayCompletionIds([]);
    setBatchWords([]);
    setNotice(isEn ? "Vocabulary progress reset for this stage!" : "已重置本阶段词汇学习记录，重新开始！");
    if (includeMastered) {
      setIncludeMastered(false);
      saveModulePrefs("vocab", { dailyTarget, includeMastered: false }, user?.id);
    }
    await drawBatchWords({
      target: dailyTarget,
      includeOld: false,
      existingBatch: [],
      existingFlashcardIds: [],
      existingCompletionIds: [],
      mode: "initial",
    });
  };

  const activeQueue = savedReviewMode
    ? studyMode === "flashcard"
      ? savedFlashQueue
      : savedCompQueue
    : studyMode === "flashcard"
    ? queue
    : completionQueue;
  const current = activeQueue[0];
  const isWordSaved = current ? savedWords.some((w) => w.word === current.word) : false;

  const completionSlots = useMemo<CompletionSlot[]>(() => {
    if (!current?.word) return [];
    return buildCompletionSlots(current.word);
  }, [current?.word]);

  const blankSlots = useMemo<CompletionSlot[]>(() => {
    return completionSlots.filter((s) => s.isBlank);
  }, [completionSlots]);

  const completionWordGroups = useMemo<CompletionSlot[][]>(() => {
    const groups: CompletionSlot[][] = [];
    let bucket: CompletionSlot[] = [];
    for (const slot of completionSlots) {
      if (slot.char === " ") {
        if (bucket.length > 0) {
          groups.push(bucket);
          bucket = [];
        }
      } else {
        bucket.push(slot);
      }
    }
    if (bucket.length > 0) groups.push(bucket);
    return groups;
  }, [completionSlots]);

  const maxTokenLen = useMemo(() => {
    return completionWordGroups.reduce((max, g) => Math.max(max, g.length), 0);
  }, [completionWordGroups]);

  // 根据最长单词动态调整下划线格宽与字号，适配 iPhone/Android 窄屏及长词（且字号 >= 16px 防 iOS 缩放）
  const slotSizeClasses = useMemo(() => {
    if (maxTokenLen >= 12) {
      return {
        input: "w-5 text-base min-[375px]:w-6 min-[375px]:text-lg sm:w-8 sm:text-2xl md:w-9 md:text-3xl",
        char: "text-base min-[375px]:text-lg sm:text-2xl md:text-3xl",
        gap: "gap-0.5 sm:gap-1",
      };
    }
    if (maxTokenLen >= 9) {
      return {
        input: "w-7 text-xl sm:w-9 sm:text-3xl md:w-10 md:text-4xl",
        char: "text-xl sm:text-3xl md:text-4xl",
        gap: "gap-0.5 sm:gap-1.5",
      };
    }
    return {
      input: "w-8 text-2xl sm:w-10 sm:text-4xl",
      char: "text-2xl sm:text-4xl",
      gap: "gap-1 sm:gap-1.5",
    };
  }, [maxTokenLen]);

  useEffect(() => {
    setCompletionInputs(Array(blankSlots.length).fill(""));
    setCompletionStatus("idle");
    setWrongBlankCount(0);
    setWrongAttempts(0);
    setHintsUsed(0);
    setShowIpaHint(false);
    blankInputRefs.current = [];
    // 仅在桌面端或外接鼠标/键盘设备自动聚焦，避免手机触屏刚切题就弹出虚拟键盘挡住释义
    if (
      studyMode === "completion" &&
      !loading &&
      blankSlots.length > 0 &&
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      const timer = window.setTimeout(() => {
        blankInputRefs.current[0]?.focus({ preventScroll: true });
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [current?.id, studyMode, loading, blankSlots.length, completionAttemptSeq]);

  const vocabPrefetchKey = useMemo(
    () => activeQueue.map((w) => w.id).join(","),
    [activeQueue]
  );

  // 打开或切换词汇队列/口音时，后台静默预取当前批次所有单词及例句发音到缓存（先当前词+例句，再其余词+例句）
  useEffect(() => {
    if (loading || activeQueue.length === 0) return;
    const items: PrefetchTtsItem[] = [];
    const first = activeQueue[0];
    if (first?.word) items.push({ text: first.word, accent });
    if (first?.exampleEn) items.push({ text: first.exampleEn, accent });
    for (let i = 1; i < activeQueue.length; i++) {
      if (activeQueue[i]?.word) items.push({ text: activeQueue[i].word, accent });
    }
    for (let i = 1; i < activeQueue.length; i++) {
      if (activeQueue[i]?.exampleEn) items.push({ text: activeQueue[i].exampleEn, accent });
    }
    return startPrefetchEnglishQueue(items, { batchSize: 2, delayMs: 200 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, vocabPrefetchKey, accent]);

  useEffect(() => {
    if (!isEn || !current?.word) return;
    const key = current.word.trim().toLowerCase();
    if (!key || enDefinitions[key]) return;
    let active = true;
    fetch(`/api/ai/vocab-en?word=${encodeURIComponent(current.word)}&pos=${encodeURIComponent(current.pos || "")}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { definition?: string } | null) => {
        if (active && data?.definition) {
          setEnDefinitions((prev) => ({ ...prev, [key]: data.definition! }));
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [isEn, current?.word, current?.pos, enDefinitions]);

  const effectiveBatchTarget = savedReviewMode
    ? savedBatchWords.length
    : batchWords.length > 0
    ? Math.min(dailyTarget, batchWords.length)
    : dailyTarget;
  const isShortageBatch =
    !savedReviewMode && !includeMastered && batchWords.length > 0 && batchWords.length < dailyTarget;
  const flashDoneDisplay = savedReviewMode
    ? Math.min(savedFlashDoneIds.length, effectiveBatchTarget)
    : Math.min(todayStudiedIds.length, effectiveBatchTarget);
  const compDoneDisplay = savedReviewMode
    ? Math.min(savedCompDoneIds.length, effectiveBatchTarget)
    : Math.min(todayCompletionIds.length, effectiveBatchTarget);
  const flashGoalMet = savedReviewMode
    ? savedBatchWords.length > 0 && savedFlashQueue.length === 0
    : (todayStudiedIds.length >= effectiveBatchTarget || (queue.length === 0 && batchWords.length > 0)) &&
      effectiveBatchTarget > 0;
  const compGoalMet = savedReviewMode
    ? savedBatchWords.length > 0 && savedCompQueue.length === 0
    : (todayCompletionIds.length >= effectiveBatchTarget || (completionQueue.length === 0 && batchWords.length > 0)) &&
      effectiveBatchTarget > 0;
  const bothGoalsMet = flashGoalMet && compGoalMet;

  const activeModeDone = studyMode === "flashcard" ? flashDoneDisplay : compDoneDisplay;
  const modeSessionPct =
    effectiveBatchTarget > 0 ? Math.min(100, Math.round((activeModeDone / effectiveBatchTarget) * 100)) : 0;

  const lockedCount = new Set([...todayStudiedIds, ...todayCompletionIds]).size;
  const shuffleableCount = Math.max(0, effectiveBatchTarget - lockedCount);

  const masteredCount = masteredIds.length;
  const remainingCount = Math.max(0, totalCount - masteredCount);
  const remainingPct =
    totalCount > 0 ? Math.max(0, Math.min(100, Number(((remainingCount / totalCount) * 100).toFixed(1)))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;

  const speak = (text: string) => {
    speakEnglish(text, accent);
  };

  const handleBlankInputChange = (blankOrder: number, rawValue: string) => {
    if (completionStatus === "correct" || completionStatus === "assisted" || completionStatus === "revealed") return;
    const cleaned = rawValue.replace(/[^a-zA-Z]/g, "");
    const prevVal = completionInputs[blankOrder] ?? "";
    const next = [...completionInputs];
    if (!cleaned) {
      next[blankOrder] = "";
      setCompletionInputs(next);
      if (completionStatus === "wrong") {
        setCompletionStatus("idle");
        setWrongBlankCount(0);
      }
      return;
    }

    let cursor = blankOrder;
    if (prevVal.length === 1 && cleaned.length === 2) {
      const replacement =
        cleaned[0].toLowerCase() === prevVal.toLowerCase() ? cleaned[1] : cleaned[0];
      next[blankOrder] = replacement;
      cursor = blankOrder + 1;
    } else {
      for (let i = 0; i < cleaned.length && cursor < blankSlots.length; i++, cursor++) {
        next[cursor] = cleaned[i];
      }
    }
    setCompletionInputs(next);
    if (completionStatus === "wrong") {
      setCompletionStatus("idle");
      setWrongBlankCount(0);
    }

    if (cursor < blankSlots.length) {
      blankInputRefs.current[cursor]?.focus();
    }
  };

  const handleCheckCompletion = () => {
    if (!current) return;
    if (blankSlots.length === 0) {
      setCompletionStatus(hintsUsed === 0 && wrongAttempts === 0 ? "correct" : "assisted");
      setRevealed(true);
      return;
    }
    setVocabStarted();
    let wrongCount = 0;
    let firstWrongIdx = -1;
    for (let i = 0; i < blankSlots.length; i++) {
      const entered = (completionInputs[i] ?? "").trim().toLowerCase();
      const expected = blankSlots[i].char.toLowerCase();
      if (entered !== expected) {
        wrongCount++;
        if (firstWrongIdx === -1) firstWrongIdx = i;
      }
    }

    if (wrongCount === 0) {
      setCompletionInputs(blankSlots.map((s) => s.char));
      // 只有 0 提示且本轮一次性填对（无错误提交）才算独立通过；否则记为 assisted，放回下一轮重测
      setCompletionStatus(hintsUsed === 0 && wrongAttempts === 0 ? "correct" : "assisted");
      setWrongBlankCount(0);
      setRevealed(true);
      if (typeof document !== "undefined") {
        (document.activeElement as HTMLElement | null)?.blur();
      }
      speak(current.word);
    } else {
      setWrongAttempts((n) => n + 1);
      setCompletionStatus("wrong");
      setWrongBlankCount(wrongCount);
      if (firstWrongIdx >= 0) {
        blankInputRefs.current[firstWrongIdx]?.focus();
        blankInputRefs.current[firstWrongIdx]?.select();
      }
    }
  };

  const handleHintOneLetter = () => {
    if (!current || blankSlots.length === 0 || revealed) return;
    setVocabStarted();
    const targetIdx = blankSlots.findIndex(
      (slot, i) => (completionInputs[i] ?? "").trim().toLowerCase() !== slot.char.toLowerCase()
    );
    if (targetIdx === -1) {
      handleCheckCompletion();
      return;
    }
    setHintsUsed((n) => n + 1);
    const next = [...completionInputs];
    next[targetIdx] = blankSlots[targetIdx].char;
    setCompletionInputs(next);
    if (completionStatus === "wrong") {
      setCompletionStatus("idle");
      setWrongBlankCount(0);
    }
    const nextEmpty = blankSlots.findIndex(
      (slot, i) => i > targetIdx && (next[i] ?? "").trim().toLowerCase() !== slot.char.toLowerCase()
    );
    if (nextEmpty !== -1) {
      blankInputRefs.current[nextEmpty]?.focus();
    }
  };

  const handleRevealCompletionAnswer = () => {
    if (!current) return;
    setVocabStarted();
    setCompletionInputs(blankSlots.map((s) => s.char));
    setCompletionStatus("revealed");
    setWrongBlankCount(0);
    setRevealed(true);
    if (typeof document !== "undefined") {
      (document.activeElement as HTMLElement | null)?.blur();
    }
    speak(current.word);
  };

  const handleBlankKeyDown = (blankOrder: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCheckCompletion();
      return;
    }
    if (e.key === "Backspace" && !completionInputs[blankOrder] && blankOrder > 0) {
      e.preventDefault();
      const prevIdx = blankOrder - 1;
      const next = [...completionInputs];
      next[prevIdx] = "";
      setCompletionInputs(next);
      if (completionStatus === "wrong") {
        setCompletionStatus("idle");
        setWrongBlankCount(0);
      }
      blankInputRefs.current[prevIdx]?.focus();
      return;
    }
    if (e.key === "ArrowLeft" && blankOrder > 0) {
      e.preventDefault();
      blankInputRefs.current[blankOrder - 1]?.focus();
      return;
    }
    if (e.key === "ArrowRight" && blankOrder < blankSlots.length - 1) {
      e.preventDefault();
      blankInputRefs.current[blankOrder + 1]?.focus();
    }
  };

  // 单词补全严格结算：仅当 0 提示且本轮一次性填对（0 错误）并回车通过时才移出队列并计入已完成；
  // 用过提示、出现过错字母、直接看答案或用户主动选择再练，一律放回本轮末尾等待下一轮重测
  const handleCompletionAdvance = (passed: boolean) => {
    if (!current || studyMode !== "completion") return;
    stopSpeaking();
    const strictlyPassed =
      passed && completionStatus === "correct" && hintsUsed === 0 && wrongAttempts === 0;

    if (savedReviewMode) {
      const rest = savedCompQueue.slice(1);
      if (strictlyPassed) {
        setSavedCompQueue(rest);
        const nextIds = savedCompDoneIds.includes(current.id)
          ? savedCompDoneIds
          : [...savedCompDoneIds, current.id];
        setSavedCompDoneIds(nextIds);
        setNotice(
          isEn
            ? `Saved Quiz · Spelling passed (${nextIds.length}/${savedBatchWords.length})`
            : `生词本抽测 · 拼写通过「${current.word}」（${nextIds.length}/${savedBatchWords.length}）`
        );
      } else {
        setSavedCompQueue([...rest, current]);
        setNotice(
          isEn
            ? `"${current.word}" moved to the end of Saved Quiz for another try`
            : `「${current.word}」已放回生词本抽测末尾，稍后重新独立拼写`
        );
      }
      setRevealed(false);
      setCompletionAttemptSeq((n) => n + 1);
      return;
    }

    setVocabStarted();
    const rating: FSRSRating = strictlyPassed ? "good" : "again";
    const res = scheduleNextReview(rating);

    let nextMasteredIds = masteredIds;
    if (strictlyPassed) {
      addMasteredIds("vocab", [current.id], user?.id, stage);
      if (!masteredIds.includes(current.id)) {
        nextMasteredIds = [...masteredIds, current.id];
        setMasteredIds(nextMasteredIds);
      }
    }

    if (user) {
      saveVocabReviewProgress({
        userId: user.id,
        wordId: current.id,
        rating,
        nextIntervalDays: res.nextIntervalDays,
      });
    }

    const rest = completionQueue.slice(1);
    let nextCompQueue = completionQueue;
    let nextCompIds = todayCompletionIds;

    if (strictlyPassed) {
      nextCompQueue = rest;
      setCompletionQueue(nextCompQueue);
      if (!todayCompletionIds.includes(current.id)) {
        nextCompIds = [...todayCompletionIds, current.id];
        setTodayCompletionIds(nextCompIds);
      }
      const enDef = enDefinitions[current.word.toLowerCase()];
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "vocab", {
          id: `comp_${current.id}`,
          title: current.word,
          subtitle: [current.ipa, isEn ? enDef : current.meaning].filter(Boolean).join(" · "),
          completedAt: getLocalTimeHHMM(),
          summary: isEn ? "Word Fill" : "单词补全",
          items: [
            {
              prompt: isEn
                ? `Word Fill${enDef ? ` (${enDef})` : ""}`
                : `单词拼写补全（${current.meaning}）`,
              userAnswer: current.word,
              correctAnswer: current.word,
              explanation:
                [current.exampleEn, !isEn ? current.exampleZh : undefined]
                  .filter(Boolean)
                  .join("\n") || undefined,
              isCorrect: true,
            },
          ],
        })
      );
      setNotice(
        isEn
          ? `First-try match! Word Fill: ${Math.min(nextCompIds.length, effectiveBatchTarget)}/${effectiveBatchTarget}`
          : `一次性独立拼写通过「${current.word}」· 今日单词补全 ${Math.min(nextCompIds.length, effectiveBatchTarget)}/${effectiveBatchTarget} 词`
      );
    } else {
      nextCompQueue = [...rest, current];
      setCompletionQueue(nextCompQueue);
      if (completionStatus === "revealed") {
        setNotice(
          isEn
            ? `Answer viewed — "${current.word}" sent to the end of this round (not counted yet)`
            : `已看答案，「${current.word}」放回本轮末尾重测（不计入已学会）`
        );
      } else if (completionStatus === "assisted") {
        setNotice(
          hintsUsed > 0
            ? isEn
              ? `Hint used — "${current.word}" sent to the end of this round until spelled unaided on the first try`
              : `本次使用了字母提示，「${current.word}」放回末尾，下一轮一次性独立拼对才算学会`
            : isEn
            ? `Retried after mistake — "${current.word}" sent to the end of this round for a clean first-try pass`
            : `本次有拼写错误，「${current.word}」放回末尾，下一轮一次性全部填对才算学会`
        );
      } else {
        setNotice(
          isEn
            ? `"${current.word}" moved to the end of this round for another try`
            : `「${current.word}」已放回本轮末尾，稍后重新独立拼写`
        );
      }
    }

    const nextFlashDone =
      todayStudiedIds.length >= effectiveBatchTarget || (queue.length === 0 && batchWords.length > 0);
    const nextCompDone =
      nextCompIds.length >= effectiveBatchTarget || (nextCompQueue.length === 0 && batchWords.length > 0);
    if (nextFlashDone && nextCompDone) {
      setVocabDone(true);
    }

    writeCachedSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        includeMastered,
        batchWords,
        queue,
        completionQueue: nextCompQueue,
        completionShuffled: true,
        todayStudiedIds,
        todayCompletionIds: nextCompIds,
        totalCount,
        masteredIds: nextMasteredIds,
        source,
      },
      activeMaxGrade
    );

    setRevealed(false);
    setCompletionAttemptSeq((n) => n + 1);
  };

  // 记忆卡片严格结算：「认识」「太简单」才计入已学会；
  // 「模糊」插回本轮靠前位置稍后重测，「不认识」放回末尾，均不计入已完成
  const handleRate = (rating: FSRSRating) => {
    if (!current || studyMode !== "flashcard") return;
    stopSpeaking();

    if (savedReviewMode) {
      const rest = savedFlashQueue.slice(1);
      if (rating === "again") {
        setSavedFlashQueue([...rest, current]);
        setNotice(
          isEn
            ? `"${current.word}" moved to the end of Saved Quiz`
            : `「${current.word}」已放回生词本抽测末尾`
        );
      } else if (rating === "hard") {
        const insertAt = Math.min(3, rest.length);
        setSavedFlashQueue([...rest.slice(0, insertAt), current, ...rest.slice(insertAt)]);
        setNotice(
          isEn
            ? `"${current.word}" scheduled for a quick retry`
            : `「${current.word}」稍后将在生词本抽测中再次出现`
        );
      } else {
        setSavedFlashQueue(rest);
        const nextIds = savedFlashDoneIds.includes(current.id)
          ? savedFlashDoneIds
          : [...savedFlashDoneIds, current.id];
        setSavedFlashDoneIds(nextIds);
        setNotice(
          isEn
            ? `Saved Quiz · Mastered "${current.word}" (${nextIds.length}/${savedBatchWords.length})`
            : `生词本抽测 · 已掌握「${current.word}」（${nextIds.length}/${savedBatchWords.length}）`
        );
      }
      setRevealed(false);
      return;
    }

    setVocabStarted();
    const res = scheduleNextReview(rating);
    const isMasteredRating = rating === "good" || rating === "easy";

    let nextMasteredIds = masteredIds;
    if (isMasteredRating) {
      addMasteredIds("vocab", [current.id], user?.id, stage);
      if (!masteredIds.includes(current.id)) {
        nextMasteredIds = [...masteredIds, current.id];
        setMasteredIds(nextMasteredIds);
      }
    }

    if (user) {
      saveVocabReviewProgress({
        userId: user.id,
        wordId: current.id,
        rating,
        nextIntervalDays: res.nextIntervalDays,
      });
    }

    const rest = queue.slice(1);
    let nextFlashQueue = queue;
    let nextFlashIds = todayStudiedIds;

    if (rating === "again") {
      nextFlashQueue = [...rest, current];
      setQueue(nextFlashQueue);
      setNotice(
        isEn
          ? `"${current.word}" moved to the end of Flashcards (not counted yet)`
          : `「${current.word}」已放回记忆卡片末尾，学会前不计入完成`
      );
    } else if (rating === "hard") {
      const insertAt = Math.min(3, rest.length);
      nextFlashQueue = [...rest.slice(0, insertAt), current, ...rest.slice(insertAt)];
      setQueue(nextFlashQueue);
      setNotice(
        isEn
          ? `"${current.word}" scheduled for a quick retry in this round (not counted yet)`
          : `「${current.word}」尚不熟练，稍后将在本轮重新抽测（不计入完成）`
      );
    } else {
      nextFlashQueue = rest;
      setQueue(nextFlashQueue);
      if (!todayStudiedIds.includes(current.id)) {
        nextFlashIds = [...todayStudiedIds, current.id];
        setTodayStudiedIds(nextFlashIds);
      }
      const enDef = enDefinitions[current.word.toLowerCase()];
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "vocab", {
          id: `flash_${current.id}`,
          title: current.word,
          subtitle: [current.ipa, isEn ? enDef : current.meaning].filter(Boolean).join(" · "),
          completedAt: getLocalTimeHHMM(),
          summary: isEn ? "Flashcard" : "记忆卡片",
          items: [
            {
              prompt: isEn
                ? `Flashcard recall: ${current.word}`
                : `记忆卡片：${current.word}（${current.meaning}）`,
              userAnswer:
                rating === "easy"
                  ? isEn
                    ? "Easy"
                    : "太简单"
                  : isEn
                  ? "Good"
                  : "认识",
              correctAnswer: isEn
                ? enDef || current.meaning
                : `${current.pos ? `${current.pos} ` : ""}${current.meaning}`,
              referenceLabel: isEn ? "Meaning: " : "词义：",
              explanation:
                [current.exampleEn, !isEn ? current.exampleZh : undefined]
                  .filter(Boolean)
                  .join("\n") || undefined,
              isCorrect: true,
            },
          ],
        })
      );
      setNotice(
        isEn
          ? `Mastered "${current.word}" · Flashcards: ${Math.min(nextFlashIds.length, effectiveBatchTarget)}/${effectiveBatchTarget}`
          : `已掌握「${current.word}」· 今日记忆卡片 ${Math.min(nextFlashIds.length, effectiveBatchTarget)}/${effectiveBatchTarget} 词`
      );
    }

    const nextFlashDone =
      nextFlashIds.length >= effectiveBatchTarget || (nextFlashQueue.length === 0 && batchWords.length > 0);
    const nextCompDone =
      todayCompletionIds.length >= effectiveBatchTarget || (completionQueue.length === 0 && batchWords.length > 0);
    if (nextFlashDone && nextCompDone) {
      setVocabDone(true);
    }

    writeCachedSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        includeMastered,
        batchWords,
        queue: nextFlashQueue,
        completionQueue,
        completionShuffled: true,
        todayStudiedIds: nextFlashIds,
        todayCompletionIds,
        totalCount,
        masteredIds: nextMasteredIds,
        source,
      },
      activeMaxGrade
    );

    setRevealed(false);
  };

  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!current || loading) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
    if (e.code === "Space" && !revealed && studyMode === "flashcard") {
      e.preventDefault();
      setRevealed(true);
    } else if (revealed && studyMode === "flashcard") {
      if (e.key === "1") handleRate("again");
      if (e.key === "2") handleRate("hard");
      if (e.key === "3") handleRate("good");
      if (e.key === "4") handleRate("easy");
    } else if (revealed && studyMode === "completion" && e.key === "Enter") {
      e.preventDefault();
      handleCompletionAdvance(completionStatus === "correct" && hintsUsed === 0 && wrongAttempts === 0);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ratingButtons = isEn
    ? [
        {
          key: "again" as const,
          title: "Again",
          sub: "End of round",
          cls: "border-rose-200 bg-rose-50/50 text-rose-700 hover:border-rose-400 hover:bg-rose-50",
        },
        {
          key: "hard" as const,
          title: "Hard",
          sub: "Retry soon",
          cls: "border-amber-200 bg-amber-50/50 text-amber-800 hover:border-amber-400 hover:bg-amber-50",
        },
        {
          key: "good" as const,
          title: "Good",
          sub: "Mastered",
          cls: "border-emerald-200 bg-emerald-50/50 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50",
        },
        {
          key: "easy" as const,
          title: "Easy",
          sub: "Mastered",
          cls: "border-indigo-200 bg-indigo-50/50 text-indigo-700 hover:border-indigo-400 hover:bg-indigo-50",
        },
      ]
    : [
        {
          key: "again" as const,
          title: "不认识",
          sub: "末尾重测",
          cls: "border-rose-200 bg-rose-50/50 text-rose-700 hover:border-rose-400 hover:bg-rose-50",
        },
        {
          key: "hard" as const,
          title: "模糊",
          sub: "稍后重测",
          cls: "border-amber-200 bg-amber-50/50 text-amber-800 hover:border-amber-400 hover:bg-amber-50",
        },
        {
          key: "good" as const,
          title: "认识",
          sub: "已掌握",
          cls: "border-emerald-200 bg-emerald-50/50 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50",
        },
        {
          key: "easy" as const,
          title: "太简单",
          sub: "已掌握",
          cls: "border-indigo-200 bg-indigo-50/50 text-indigo-700 hover:border-indigo-400 hover:bg-indigo-50",
        },
      ];

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col px-3.5 py-4 sm:px-6 sm:py-6 md:py-7">
      {/* Top Bar — 适配 iPhone / Android 竖屏与 iPad 横竖屏 */}
      <div className="mb-3.5 flex flex-col gap-2.5 sm:mb-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="hidden min-h-[36px] touch-manipulation items-center rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 md:inline-flex"
          >
            {isEn ? "← Dashboard" : "← 返回首页"}
          </Link>

          <div className="grid flex-1 grid-cols-2 items-center rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs sm:inline-flex sm:flex-none">
            <button
              type="button"
              onClick={() => handleModeChange("flashcard")}
              className={`inline-flex min-h-[34px] touch-manipulation items-center justify-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                studyMode === "flashcard"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{isEn ? "Cards" : "记忆卡片"}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                  flashGoalMet
                    ? "bg-emerald-100 text-emerald-700"
                    : studyMode === "flashcard"
                    ? "bg-indigo-50 text-indigo-600"
                    : "bg-gray-200/70 text-gray-600"
                }`}
              >
                {flashGoalMet ? "✓" : `${flashDoneDisplay}/${effectiveBatchTarget}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("completion")}
              className={`inline-flex min-h-[34px] touch-manipulation items-center justify-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                studyMode === "completion"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-gray-500 hover:text-gray-900"
              }`}
            >
              <PenLine className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{isEn ? "Fill" : "单词补全"}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                  compGoalMet
                    ? "bg-emerald-100 text-emerald-700"
                    : studyMode === "completion"
                    ? "bg-indigo-50 text-indigo-600"
                    : "bg-gray-200/70 text-gray-600"
                }`}
              >
                {compGoalMet ? "✓" : `${compDoneDisplay}/${effectiveBatchTarget}`}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start md:justify-end">
          <DailyCompletedReview
            records={dailyReviewRecords}
            moduleLabelZh="词汇打卡"
            moduleLabelEn="Vocabulary"
          />
          {!savedReviewMode && savedWords.length > 0 && (
            <button
              type="button"
              onClick={() => startSavedReview()}
              className="inline-flex min-h-[32px] shrink-0 touch-manipulation items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>{isEn ? `Saved Quiz (${savedWords.length})` : `生词本抽测 (${savedWords.length})`}</span>
            </button>
          )}

          {!savedReviewMode && (
            <div className="inline-flex max-w-full items-center overflow-x-auto rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs">
              <span className="shrink-0 px-2 text-gray-400">{isEn ? "Batch" : "每次词量"}</span>
              {TARGET_OPTIONS.map((num) => (
                <button
                  key={num}
                  onClick={() => handleTargetChange(num)}
                  className={`min-h-[30px] shrink-0 touch-manipulation rounded-md px-2 py-1 font-mono font-medium transition ${
                    dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900"
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {(["en-US", "en-GB"] as const).map((code) => (
              <button
                key={code}
                onClick={() => setAccent(code)}
                className={`min-h-[32px] touch-manipulation px-2.5 py-1 font-medium ${
                  accent === code ? "bg-white text-gray-900" : "text-gray-500"
                }`}
              >
                {code === "en-US" ? (isEn ? "US" : "美音") : isEn ? "UK" : "英音"}
              </button>
            ))}
          </div>
        </div>
      </div>


      {savedReviewMode ? (
        <div className="mb-4 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-violet-50/60 to-white p-3.5 sm:mb-5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-indigo-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <span>
                {isEn
                  ? `Vocabulary Book Quiz · ${savedBatchWords.length} saved words`
                  : `生词本专项抽测复习 · 共 ${savedBatchWords.length} 词`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => startSavedReview()}
                className="inline-flex min-h-[28px] touch-manipulation items-center gap-1 rounded-md border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"
              >
                <Shuffle className="h-3 w-3" />
                {isEn ? "Reshuffle" : "重新洗牌"}
              </button>
              <button
                type="button"
                onClick={exitSavedReview}
                className="inline-flex min-h-[28px] touch-manipulation items-center gap-1 rounded-md border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
              >
                <X className="h-3 w-3" />
                {isEn ? "Back to Stage Bank" : "返回阶段词库"}
              </button>
            </div>
          </div>
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[11px] text-indigo-700">
              <span className="font-medium">
                {studyMode === "flashcard"
                  ? isEn
                    ? `Flashcards: ${flashDoneDisplay}/${effectiveBatchTarget}`
                    : `记忆卡片抽测：${flashDoneDisplay}/${effectiveBatchTarget} 词`
                  : isEn
                  ? `Word Fill: ${compDoneDisplay}/${effectiveBatchTarget}`
                  : `拼写补全抽测：${compDoneDisplay}/${effectiveBatchTarget} 词`}
              </span>
              <span className="font-mono font-semibold">{modeSessionPct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-indigo-100">
              <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${modeSessionPct}%` }} />
            </div>
          </div>
        </div>
      ) : (
      <div className="mb-4 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:mb-5 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-gray-900">
            {stageMeta.vocabBadge}
            {isEn ? " Remaining: " : "剩余待学："}
            <span className="font-mono text-indigo-600">{remainingCount}</span> / {totalCount} {isEn ? "words" : "词"}（
            {isEn
              ? `${masteredCount} mastered · ${remainingPct}% left`
              : `已掌握 ${masteredCount} 词 · 剩余 ${remainingPct}%`}
            ）
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-gray-600">
              <input
                type="checkbox"
                checked={includeMastered}
                onChange={handleToggleInclude}
                className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
              />
              <span>{isEn ? "Include learned" : "包含已学单词"}</span>
            </label>
            <button
              onClick={() =>
                drawBatchWords({
                  target: dailyTarget,
                  includeOld: includeMastered,
                  existingBatch: batchWords,
                  existingFlashcardIds: todayStudiedIds,
                  existingCompletionIds: todayCompletionIds,
                  mode: "shuffle",
                })
              }
              title={
                shuffleableCount > 0
                  ? isEn
                    ? `Redraw ${shuffleableCount} unstarted words for both modes`
                    : `重新抽取尚未开始的 ${shuffleableCount} 个单词（双模式同步更新）`
                  : isEn
                  ? "Current batch already started"
                  : "本批词均已开始学习"
              }
              className="inline-flex min-h-[28px] touch-manipulation items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <Shuffle className="h-3 w-3" />
              {isEn ? "Shuffle" : "换一批"}
              {shuffleableCount > 0 ? (isEn ? ` (${shuffleableCount})` : ` (抽${shuffleableCount}词)`) : ""}
            </button>
          </div>
        </div>
        <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-gray-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${remainingPct}%` }} />
        </div>

        <div className="mt-3">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-gray-600">
            <span className="font-medium text-gray-700">
              {studyMode === "flashcard"
                ? isEn
                  ? `Today's Flashcards: ${flashDoneDisplay}/${effectiveBatchTarget} words`
                  : `今日记忆卡片：${flashDoneDisplay}/${effectiveBatchTarget} 词`
                : isEn
                ? `Today's Word Fill: ${compDoneDisplay}/${effectiveBatchTarget} words`
                : `今日单词补全：${compDoneDisplay}/${effectiveBatchTarget} 词`}
              {isShortageBatch &&
                (isEn
                  ? ` (only ${effectiveBatchTarget} left in bank)`
                  : `（题库仅剩 ${effectiveBatchTarget} 词，已按剩余词量抽取）`)}
            </span>
            <span className="font-mono text-indigo-600">{modeSessionPct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${modeSessionPct}%` }} />
          </div>
        </div>
      </div>
      )}

      {loading && !savedReviewMode ? (
        <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-400 sm:min-h-[380px]">
          {isEn ? `Drawing words from ${stageMeta.vocabBadge}...` : `正在从${stageMeta.vocabBadge}中随机抽取...`}
        </div>
      ) : !savedReviewMode && allMastered && !includeMastered && queue.length === 0 && completionQueue.length === 0 ? (
        <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:min-h-[380px] sm:p-10">
          <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Award className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 sm:text-xl">
            {isEn
              ? `All ${stageMeta.label} Vocabulary Mastered (100%)`
              : `${stageMeta.label}词库已全部掌握（100%）`}
          </h2>
          <p className="mt-2 font-serif text-sm italic text-indigo-600 sm:text-base">
            &ldquo;Outstanding! Every word mastered brings you closer to fluency.&rdquo;
          </p>
          <p className="mt-2 max-w-sm text-xs text-gray-500">
            {isEn
              ? `You've mastered all ${totalCount} words in this stage! Enable "Include learned" to review anytime, or reset progress.`
              : `你已认识本阶段全部 ${totalCount} 个单词！可以切换「包含已学单词」随时复习，或重置进度重新挑战。`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="词汇打卡"
              moduleLabelEn="Vocabulary"
              buttonVariant="prominent"
            />
            <button
              onClick={handleResetAll}
              className="inline-flex min-h-[42px] touch-manipulation items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              <RotateCcw className="h-4 w-4" />
              {isEn ? "Restart Stage" : "重新开始学习"}
            </button>
            <button
              onClick={handleToggleInclude}
              className="min-h-[42px] touch-manipulation rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {isEn ? "Review Learned Words" : "抽取已学单词复习"}
            </button>
          </div>
        </div>
      ) : !current && !bothGoalsMet ? (
        <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-indigo-200 bg-white p-6 text-center shadow-sm sm:min-h-[380px] sm:p-10">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-indigo-50 text-indigo-600">
            {studyMode === "flashcard" ? <PenLine className="h-6 w-6" /> : <BookOpen className="h-6 w-6" />}
          </div>
          <h2 className="text-lg font-semibold text-gray-900 sm:text-xl">
            {studyMode === "flashcard"
              ? isEn
                ? `Flashcards Done (${flashDoneDisplay}/${effectiveBatchTarget})! One Step Left`
                : `记忆卡片已完成（${flashDoneDisplay}/${effectiveBatchTarget} 词）！还差最后一步`
              : isEn
              ? `Word Fill Done (${compDoneDisplay}/${effectiveBatchTarget})! One Step Left`
              : `单词补全已完成（${compDoneDisplay}/${effectiveBatchTarget} 词）！还差最后一步`}
          </h2>
          <p className="mt-2 max-w-md text-sm text-gray-500">
            {studyMode === "flashcard"
              ? isEn
                ? `Complete Word Fill for the same ${effectiveBatchTarget} words (${compDoneDisplay}/${effectiveBatchTarget} done) to finish today's vocabulary check-in.`
                : `请继续在「单词补全」中完成这批相同的 ${effectiveBatchTarget} 个单词（当前 ${compDoneDisplay}/${effectiveBatchTarget} 词），全部完成后即计入今日单词打卡！`
              : isEn
              ? `Complete Flashcards for the same ${effectiveBatchTarget} words (${flashDoneDisplay}/${effectiveBatchTarget} done) to finish today's vocabulary check-in.`
              : `请继续在「记忆卡片」中完成这批相同的 ${effectiveBatchTarget} 个单词（当前 ${flashDoneDisplay}/${effectiveBatchTarget} 词），全部完成后即计入今日单词打卡！`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => handleModeChange(studyMode === "flashcard" ? "completion" : "flashcard")}
              className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-700 hover:to-violet-700"
            >
              <span>
                {studyMode === "flashcard"
                  ? isEn
                    ? "Go to Word Fill"
                    : "去完成单词补全"
                  : isEn
                  ? "Go to Flashcards"
                  : "去完成记忆卡片"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : !current ? (
        savedReviewMode ? (
          <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:min-h-[380px] sm:p-10">
            <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <Check className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-gray-900 sm:text-xl">
              {isEn ? "Vocabulary Book Quiz Complete!" : "生词本双模式抽测全部通关！"}
            </h2>
            <p className="mt-2 max-w-md text-sm text-gray-500">
              {isEn
                ? `You've reviewed all ${savedBatchWords.length} saved words across Flashcards and Word Fill.`
                : `你已完成生词本全部 ${savedBatchWords.length} 个单词的卡片记忆与独立拼写抽测！`}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => startSavedReview()}
                className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
              >
                <Shuffle className="h-4 w-4" />
                {isEn ? "Quiz Again" : "再抽测一遍"}
              </button>
              <button
                type="button"
                onClick={exitSavedReview}
                className="inline-flex min-h-[44px] touch-manipulation items-center rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {isEn ? "Back to Stage Bank" : "返回阶段词库"}
              </button>
            </div>
          </div>
        ) : (
        <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:min-h-[380px] sm:p-10">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Check className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-gray-900 sm:text-xl">
            {isEn
              ? `Daily Goal of ${effectiveBatchTarget} Words Complete!`
              : `今日 ${effectiveBatchTarget} 词双项打卡目标已达成`}
          </h2>
          <p className="mt-2 max-w-md text-sm text-gray-500">
            {isEn
              ? `You've finished both Flashcards (${todayStudiedIds.length}) and Word Fill (${todayCompletionIds.length}) today. Ready for an extra batch?`
              : `今天你已完成记忆卡片（${todayStudiedIds.length} 词）与单词补全（${todayCompletionIds.length} 词）全部打卡任务！精力充沛可以再加练一批新词。`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="词汇打卡"
              moduleLabelEn="Vocabulary"
              buttonVariant="prominent"
            />
            <button
              onClick={() =>
                drawBatchWords({
                  target: dailyTarget,
                  includeOld: includeMastered,
                  existingBatch: batchWords,
                  existingFlashcardIds: todayStudiedIds,
                  existingCompletionIds: todayCompletionIds,
                  mode: "extra",
                })
              }
              className="inline-flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
            >
              <Shuffle className="h-4 w-4" />
              {isEn ? `Practice ${dailyTarget} More` : `额外再抽 ${dailyTarget} 词`}
            </button>
            <Link
              href="/grammar"
              className="inline-flex min-h-[44px] touch-manipulation items-center rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {isEn ? "Go to Grammar →" : "去练语法 →"}
            </Link>
          </div>
        </div>
        )
      ) : (
        <div className="flex min-h-[320px] flex-col rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:min-h-[360px] sm:p-6 md:p-8">
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 sm:px-3">
                {savedReviewMode ? (isEn ? "Vocabulary Book" : "我的生词本") : stageMeta.vocabBadge}
              </span>
              {!savedReviewMode && (
                <span className="text-[11px] text-slate-400">
                  {source === "supabase" ? (isEn ? "Cloud Bank" : "云端词库") : isEn ? "Local Sample" : "本地示例"}
                </span>
              )}
            </div>

            {savedReviewMode ? (
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  removeSavedWord(current.word);
                  const nextBatch = savedBatchWords.filter((w) => w.id !== current.id);
                  setSavedBatchWords(nextBatch);
                  setSavedFlashQueue((prev) => prev.filter((w) => w.id !== current.id));
                  setSavedCompQueue((prev) => prev.filter((w) => w.id !== current.id));
                  setSavedFlashDoneIds((prev) => prev.filter((id) => id !== current.id));
                  setSavedCompDoneIds((prev) => prev.filter((id) => id !== current.id));
                  setRevealed(false);
                  setCompletionAttemptSeq((n) => n + 1);
                  setNotice(
                    isEn
                      ? `Removed "${current.word}" from Vocabulary Book`
                      : `已将「${current.word}」移出生词本`
                  );
                  if (nextBatch.length === 0) {
                    setSavedReviewMode(false);
                  }
                }}
                className="inline-flex min-h-[32px] touch-manipulation items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isEn ? "Remove from Book" : "已掌握 · 移出生词本"}</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  if (isWordSaved) return;
                  const added = addSavedWord({
                    word: current.word,
                    ipa: current.ipa,
                    meaning: `${current.pos} ${current.meaning}`,
                  });
                  if (added) {
                    setNotice(isEn ? `Added "${current.word}" to Vocabulary Book` : `已将「${current.word}」加入生词本`);
                  }
                }}
                className={`inline-flex min-h-[32px] touch-manipulation items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  isWordSaved
                    ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {isWordSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>{isEn ? "Saved" : "已收藏"}</span>
                  </>
                ) : (
                  <span>{isEn ? "+ Save Word" : "+ 收藏生词"}</span>
                )}
              </button>
            )}
          </div>

          <div
            className={
              revealed
                ? "grid min-w-0 flex-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_196px] lg:items-stretch"
                : "flex flex-1 flex-col"
            }
          >
            {/* 左侧：单词与释义例句区 */}
            <div className="flex min-w-0 flex-1 flex-col">
              {studyMode === "flashcard" ? (
                <div className="my-2 text-center">
                  <h1 className="break-words font-serif text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                    {current.word}
                  </h1>
                  <div className="mt-2 inline-flex items-center gap-2.5 font-mono text-sm text-slate-500">
                    <span>{current.ipa}</span>
                    <button
                      onClick={() => speak(current.word)}
                      className="grid h-9 w-9 touch-manipulation place-items-center rounded-full border border-slate-200 text-slate-700 hover:border-indigo-500 hover:text-indigo-600"
                      title={isEn ? "Pronounce word" : "朗读单词"}
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="my-1 text-center sm:my-2">
                  <p className="px-1 text-lg font-bold leading-snug text-slate-900 sm:text-2xl">
                    <span className="mr-1.5 font-serif italic text-indigo-600">{current.pos}</span>
                    {isEn
                      ? enDefinitions[current.word.toLowerCase()] ||
                        (hasChinese(current.meaning)
                          ? current.ieltsSynonyms.map((s) => stripChineseAnnotations(s)).filter(Boolean).join(", ") ||
                            stripChineseAnnotations(current.meaning) ||
                            "Loading English definition..."
                          : current.meaning)
                      : current.meaning}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 font-mono text-xs text-slate-500">
                    <button
                      type="button"
                      onClick={() => speak(current.word)}
                      className="inline-flex min-h-[34px] touch-manipulation items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-slate-700 transition hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-600"
                      title={isEn ? "Listen to pronunciation" : "听发音提示"}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>{isEn ? "Pronounce" : "听发音"}</span>
                    </button>
                    {current.ipa && (revealed || showIpaHint) ? (
                      <span className="inline-flex min-h-[34px] items-center rounded-full border border-slate-200 bg-white px-2.5 py-1 text-slate-600">
                        {current.ipa}
                      </span>
                    ) : current.ipa ? (
                      <button
                        type="button"
                        onClick={() => setShowIpaHint(true)}
                        className="min-h-[34px] touch-manipulation rounded-full border border-dashed border-slate-300 px-3 py-1 text-slate-500 transition hover:border-indigo-400 hover:text-indigo-600"
                      >
                        {isEn ? "Show IPA" : "音标提示"}
                      </button>
                    ) : null}
                  </div>

                  {/* 单词补全下划线填空区 — 动态缩放适配手机长词与 iPad 横竖屏 */}
                  <div
                    className="mt-5 flex max-w-full flex-wrap items-baseline justify-center gap-x-4 gap-y-3 sm:mt-6 sm:gap-x-5"
                    aria-label={isEn ? "Complete the missing letters" : "补全缺失字母"}
                  >
                    {completionWordGroups.map((group, gIdx) => (
                      <div
                        key={gIdx}
                        className={`inline-flex max-w-full flex-wrap items-baseline justify-center ${slotSizeClasses.gap}`}
                      >
                        {group.map((slot) => {
                          if (!slot.isBlank) {
                            return (
                              <span
                                key={slot.index}
                                className={`select-none font-serif font-bold tracking-wide text-slate-900 ${slotSizeClasses.char}`}
                              >
                                {slot.char}
                              </span>
                            );
                          }
                          const val = completionInputs[slot.blankOrder] ?? "";
                          const isSlotCorrect = val.trim().toLowerCase() === slot.char.toLowerCase();
                          const isLocked =
                            completionStatus === "correct" ||
                            completionStatus === "assisted" ||
                            completionStatus === "revealed";
                          const inputTone =
                            completionStatus === "correct"
                              ? "border-emerald-500 bg-emerald-50/60 text-emerald-700"
                              : completionStatus === "assisted"
                              ? "border-amber-500 bg-amber-50/60 text-amber-800"
                              : completionStatus === "revealed"
                              ? "border-rose-400 bg-rose-50/60 text-rose-700"
                              : completionStatus === "wrong"
                              ? isSlotCorrect
                                ? "border-emerald-500 bg-emerald-50/50 text-emerald-700"
                                : "border-rose-500 bg-rose-50/70 text-rose-600"
                              : "border-slate-400 text-indigo-700 focus:border-indigo-600 focus:bg-indigo-50/50";
                          return (
                            <input
                              key={slot.index}
                              ref={(el) => {
                                blankInputRefs.current[slot.blankOrder] = el;
                              }}
                              type="text"
                              inputMode="text"
                              enterKeyHint="done"
                              autoComplete="off"
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              readOnly={isLocked}
                              value={val}
                              onFocus={(e) => {
                                if (!isLocked) e.currentTarget.select();
                              }}
                              onChange={(e) => handleBlankInputChange(slot.blankOrder, e.target.value)}
                              onKeyDown={(e) => handleBlankKeyDown(slot.blankOrder, e)}
                              aria-label={`${isEn ? "Letter" : "第"} ${slot.blankOrder + 1}`}
                              className={`touch-manipulation rounded-t-md border-b-[2.5px] bg-transparent pb-0.5 text-center font-serif font-bold outline-none transition ${slotSizeClasses.input} ${inputTone}`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  {!revealed && hintsUsed > 0 && (
                    <p className="mt-2.5 text-xs font-medium text-amber-700">
                      {isEn
                        ? `Hint used (${hintsUsed}) — will return in the next round for a clean first-try check.`
                        : `已使用 ${hintsUsed} 次字母提示，本词将进入下一轮重测，一次性独立填对才算学会。`}
                    </p>
                  )}
                  {completionStatus === "wrong" && (
                    <p className="mt-2.5 text-xs font-medium text-rose-600">
                      {isEn
                        ? `${wrongBlankCount} letter(s) need fixing. Fix to review now — it will return in the next round for a first-try pass.`
                        : `有 ${wrongBlankCount} 个字母还不正确，请先修正加深记忆（本词将进入下一轮，一次性填对才算过）。`}
                    </p>
                  )}
                  {completionStatus === "correct" && (
                    <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <Check className="h-3.5 w-3.5" />
                      <span>{isEn ? "First-try unaided match! Ready to count as learned." : "一次性独立拼写 100% 正确！本词已学会"}</span>
                    </p>
                  )}
                  {completionStatus === "assisted" && (
                    <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                      <Lightbulb className="h-3.5 w-3.5" />
                      <span>
                        {hintsUsed > 0
                          ? isEn
                            ? `Completed with ${hintsUsed} hint(s) — will requeue for a clean first-try pass`
                            : `本次使用了 ${hintsUsed} 次提示，暂不计入学会，将放回末尾下一轮重测`
                          : isEn
                          ? "Fixed after a mistake — will requeue for a clean first-try pass"
                          : "本次有拼写错误，暂不计入学会，将放回末尾下一轮一次性重测"}
                      </span>
                    </p>
                  )}
                  {completionStatus === "revealed" && (
                    <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                      <Eye className="h-3.5 w-3.5" />
                      <span>
                        {isEn
                          ? `Full word: ${current.word} — will requeue to the end of this round`
                          : `完整拼写：${current.word} · 查看答案不计入学会，将放回末尾重测`}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {!revealed ? (
                studyMode === "flashcard" ? (
                  <div className="mt-auto pt-7 text-center sm:pt-8">
                    <button
                      onClick={() => setRevealed(true)}
                      className="min-h-[44px] touch-manipulation rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-700 hover:to-violet-700"
                    >
                      {isEn ? "Show Meaning & Examples" : "查看释义与语境例句"}
                    </button>
                    <p className="mt-2.5 hidden text-xs text-slate-400 sm:block">
                      {isEn ? "Shortcut: Press Space to reveal" : "快捷键：按 Space 展开释义"}
                    </p>
                  </div>
                ) : (
                  <div className="mt-auto pt-5 text-center sm:pt-6">
                    <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
                      <button
                        type="button"
                        onClick={handleCheckCompletion}
                        className="min-h-[44px] flex-1 touch-manipulation rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-700 hover:to-violet-700 sm:flex-none sm:px-5"
                      >
                        {isEn ? "Check Spelling" : "检查拼写"}
                      </button>
                      <button
                        type="button"
                        onClick={handleHintOneLetter}
                        className="inline-flex min-h-[44px] touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-sm font-medium text-amber-800 transition hover:bg-amber-100/70 sm:px-4"
                      >
                        <Lightbulb className="h-4 w-4 shrink-0" />
                        <span>{isEn ? "Hint" : "提示一字母"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleRevealCompletionAnswer}
                        className="inline-flex min-h-[44px] touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:px-4"
                      >
                        <Eye className="h-4 w-4 shrink-0" />
                        <span>{isEn ? "Show Answer" : "直接看答案"}</span>
                      </button>
                    </div>
                    <p className="mt-2.5 hidden text-xs text-slate-400 sm:block">
                      {isEn
                        ? "Type missing letters directly · Press Enter to check"
                        : "直接输入缺失字母（自动跳下一格）· 按 Enter 检查拼写"}
                    </p>
                  </div>
                )
              ) : (
                <div className="mt-3 border-t border-slate-100 pt-4">
                  {studyMode === "flashcard" && (
                    <p className="mb-2 text-center text-base font-semibold text-slate-900 sm:text-lg">
                      <span className="mr-1.5 font-serif italic text-indigo-600">{current.pos}</span>
                      {isEn
                        ? enDefinitions[current.word.toLowerCase()] ||
                          (hasChinese(current.meaning)
                            ? current.ieltsSynonyms.map((s) => stripChineseAnnotations(s)).filter(Boolean).join(", ") ||
                              "Loading English definition..."
                            : current.meaning)
                        : current.meaning}
                    </p>
                  )}

                  {!savedReviewMode && (
                    <div className="mb-3.5 flex justify-center">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-0.5 text-xs font-medium text-indigo-700">
                        <BookOpen className="h-3 w-3 shrink-0" />
                        <span>{getGradeUnitLabel(current.word, stage, uiLang, gradeUnits, xiaoxueUnits)}</span>
                      </span>
                    </div>
                  )}

                  {current.exampleEn && (
                    <div className="mb-3 rounded-xl bg-slate-50 p-3 sm:p-3.5">
                      <div className="flex items-start justify-between gap-3 font-serif text-sm text-slate-900 sm:text-[15px]">
                        <span className="leading-relaxed">{current.exampleEn}</span>
                        <button
                          onClick={() => speak(current.exampleEn)}
                          className="shrink-0 touch-manipulation rounded-full border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-indigo-600"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {!isEn && current.exampleZh && (
                        <p className="mt-1.5 text-xs text-slate-500">{current.exampleZh}</p>
                      )}
                    </div>
                  )}

                  {!savedReviewMode && (
                  <div className="grid min-w-0 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200/80 p-3 text-xs">
                      <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-400">
                        {isEn ? "Collocations" : "高频搭配"}
                      </div>
                      {current.collocation ? (
                        <div className="flex flex-wrap gap-1.5">
                          {splitSpeakableItems(current.collocation).map((item, idx) => {
                            const displayItem = isEn ? stripChineseAnnotations(item) : item;
                            if (!displayItem) return null;
                            const speakText = extractEnglishForSpeech(item);
                            return (
                              <button
                                key={`${item}-${idx}`}
                                type="button"
                                onClick={() => speakText && speak(speakText)}
                                disabled={!speakText}
                                title={speakText ? `${isEn ? "Speak: " : "朗读："}${speakText}` : undefined}
                                className="inline-flex touch-manipulation items-center gap-1.5 rounded-md border border-slate-200/90 bg-slate-50/70 px-2 py-1 text-left font-serif text-slate-800 transition hover:border-indigo-400 hover:bg-indigo-50/60 hover:text-indigo-700 disabled:cursor-default disabled:opacity-70"
                              >
                                <span>{displayItem}</span>
                                {speakText && <Volume2 className="h-3 w-3 shrink-0 text-slate-400" />}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="font-serif text-slate-500">
                          {isEn ? "No collocations yet" : "暂无搭配记录"}
                        </div>
                      )}
                    </div>
                    <div
                      className={`rounded-lg border p-3 text-xs ${
                        stage === "ielts" ? "border-indigo-300 bg-indigo-50/60" : "border-slate-200/80"
                      }`}
                    >
                      <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-400">
                        {stage === "ielts"
                          ? isEn
                            ? "IELTS Synonyms"
                            : "雅思同义替换"
                          : isEn
                          ? "Related Words"
                          : "关联拓展词"}
                      </div>
                      {current.ieltsSynonyms.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {current.ieltsSynonyms.map((syn, idx) => {
                            const displaySyn = isEn ? stripChineseAnnotations(syn) : syn;
                            if (!displaySyn) return null;
                            const speakText = extractEnglishForSpeech(syn);
                            return (
                              <button
                                key={`${syn}-${idx}`}
                                type="button"
                                onClick={() => speakText && speak(speakText)}
                                disabled={!speakText}
                                title={speakText ? `${isEn ? "Speak: " : "朗读："}${speakText}` : undefined}
                                className="inline-flex touch-manipulation items-center gap-1.5 rounded-md border border-slate-200/90 bg-white/80 px-2 py-1 text-left font-serif text-slate-800 transition hover:border-indigo-400 hover:bg-indigo-50/80 hover:text-indigo-700 disabled:cursor-default disabled:opacity-70"
                              >
                                <span>{displaySyn}</span>
                                {speakText && <Volume2 className="h-3 w-3 shrink-0 text-slate-400" />}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="font-serif text-slate-500">—</div>
                      )}
                    </div>
                  </div>
                  )}
                </div>
              )}
            </div>

            {/* 右侧（桌面/iPad 横屏）或底部吸顶（iPhone/Android/iPad 竖屏）：记忆卡片评估栏 / 单词补全严格结算栏 */}
            {revealed && studyMode === "flashcard" && (
              <div className="sticky bottom-[max(var(--netlify-badge-offset,0px),env(safe-area-inset-bottom))] z-20 -mx-4 mt-3 grid grid-cols-4 gap-1.5 rounded-xl border-t border-slate-200/90 bg-white/95 px-3 py-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur sm:-mx-6 sm:px-6 md:-mx-8 md:px-8 lg:static lg:mx-0 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:gap-2.5 lg:rounded-none lg:border-t-0 lg:border-l lg:border-slate-100 lg:bg-transparent lg:p-0 lg:pl-6 lg:shadow-none">
                <div className="hidden text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">
                  {isEn ? "Rate Mastery" : "掌握程度评估"}
                </div>
                {ratingButtons.map((b) => (
                  <button
                    key={b.key}
                    onClick={() => handleRate(b.key)}
                    className={`flex min-h-[46px] touch-manipulation flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition sm:px-2 lg:flex-row lg:justify-between lg:px-3.5 lg:py-3 ${b.cls}`}
                  >
                    <span className="text-xs font-semibold sm:text-[13px]">{b.title}</span>
                    <span className="text-[10px] opacity-75 lg:text-[11px]">{b.sub}</span>
                  </button>
                ))}
              </div>
            )}
            {revealed && studyMode === "completion" && (
              <div className="sticky bottom-[max(var(--netlify-badge-offset,0px),env(safe-area-inset-bottom))] z-20 -mx-4 mt-3 flex flex-col gap-2 rounded-xl border-t border-slate-200/90 bg-white/95 px-3 py-2.5 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur sm:-mx-6 sm:px-6 md:-mx-8 md:px-8 lg:static lg:mx-0 lg:mt-0 lg:justify-center lg:gap-2.5 lg:rounded-none lg:border-t-0 lg:border-l lg:border-slate-100 lg:bg-transparent lg:p-0 lg:pl-6 lg:shadow-none">
                <div className="hidden text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">
                  {isEn ? "Spelling Check" : "拼写验收结果"}
                </div>
                {completionStatus === "correct" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCompletionAdvance(true)}
                      className="flex min-h-[48px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      <Check className="h-4 w-4 shrink-0" />
                      <span>{isEn ? "Passed · Next" : "拼写通过 · 下一词"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCompletionAdvance(false)}
                      className="flex min-h-[42px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span>{isEn ? "Requeue to review again" : "再练一次（放回末尾）"}</span>
                    </button>
                    <p className="hidden text-center text-[11px] text-slate-400 lg:block">
                      {isEn ? "Press Enter for next word" : "按 Enter 进入下一词"}
                    </p>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCompletionAdvance(false)}
                      className="flex min-h-[48px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700"
                    >
                      <RotateCcw className="h-4 w-4 shrink-0" />
                      <span>{isEn ? "Requeue · Retry Later" : "放回末尾 · 稍后重测"}</span>
                    </button>
                    <p className="text-center text-[11px] leading-relaxed text-amber-700">
                      {completionStatus === "assisted"
                        ? hintsUsed > 0
                          ? isEn
                            ? "Hints used — must spell unaided on the first try next round to pass."
                            : "已使用提示，需下一轮一次性独立填对才算学会。"
                          : isEn
                          ? "Had a mistake this round — must pass on the first try next round."
                          : "本轮有拼写错误，需下一轮一次性全部填对才算学会。"
                        : isEn
                        ? "Answer shown — stays in today's list until spelled unaided on the first try."
                        : "已看答案，留在今日未学会名单中，下一轮一次性填对才算学会。"}
                    </p>
                    <p className="hidden text-center text-[11px] text-slate-400 lg:block">
                      {isEn ? "Press Enter to continue" : "按 Enter 继续下一词"}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {notice && <p className="mt-3 text-center text-xs text-indigo-600">{notice}</p>}
    </div>
  );
}
