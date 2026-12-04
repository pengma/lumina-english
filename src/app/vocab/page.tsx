"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Volume2, Check, Shuffle, RotateCcw, Award, BookOpen } from "lucide-react";
import { scheduleNextReview } from "@/lib/fsrs";
import { formatGradeUnitLabel, getStageMeta, hasChinese, stripChineseAnnotations, type UiLanguage } from "@/lib/i18n";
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
import { prefetchEnglish, speakEnglish } from "@/lib/speech";
import { XiaoxueGradeControl } from "@/components/XiaoxueGradeControl";
import { useLearning } from "@/context/LearningContext";
import type { DataSource, FSRSRating, LearningStage, VocabWord } from "@/types/learning";

const TARGET_OPTIONS = [20, 30, 50, 80, 100];
let cachedGradeUnits: Record<string, string> | null = null;
let cachedXiaoxueGradeUnits: Record<string, string> | null = null;

interface CachedVocabSession {
  date: string;
  stage: LearningStage;
  includeMastered: boolean;
  queue: VocabWord[];
  todayStudiedIds: string[];
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getSessionKey(userId: string | null | undefined, stage: LearningStage, maxGrade?: number): string {
  const gradeSuffix = stage === "xiaoxue" ? `_g${maxGrade ?? "all"}` : "";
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

export default function VocabPage() {
  const { user, stage, uiLang, activeXiaoxueGrade, savedWords, addSavedWord, setVocabDone, setVocabStarted } = useLearning();
  const isEn = uiLang === "en";
  const stageMeta = getStageMeta(stage, uiLang);
  const activeMaxGrade = stage === "xiaoxue" ? activeXiaoxueGrade : undefined;

  const [dailyTarget, setDailyTarget] = useState(30);
  const [includeMastered, setIncludeMastered] = useState(false);

  const [queue, setQueue] = useState<VocabWord[]>([]);
  const [todayStudiedIds, setTodayStudiedIds] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [source, setSource] = useState<DataSource>("seed");
  const [loading, setLoading] = useState(true);

  const [revealed, setRevealed] = useState(false);
  const [accent, setAccent] = useState<"en-US" | "en-GB">("en-US");
  const [notice, setNotice] = useState("");
  const [enDefinitions, setEnDefinitions] = useState<Record<string, string>>({});
  const [gradeUnits, setGradeUnits] = useState<Record<string, string>>(() => cachedGradeUnits ?? {});
  const [xiaoxueUnits, setXiaoxueUnits] = useState<Record<string, string>>(() => cachedXiaoxueGradeUnits ?? {});
  const loadSeqRef = useRef(0);
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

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

  // 仅在首次进入、点击「换一批」或切换「包含已学单词」时向数据库抽取剩余所需词量
  const drawRemainingBatch = useCallback(
    async (
      target: number,
      includeOld: boolean,
      existingTodayIds: string[],
      forceExtraBatch = false
    ) => {
      const reqSeq = ++loadSeqRef.current;
      const remainingNeeded = forceExtraBatch ? target : Math.max(0, target - existingTodayIds.length);
      if (remainingNeeded === 0) {
        setQueue([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const localMastered = getMasteredIds("vocab", user?.id, stage);

      const res = await fetchVocabPoolForPractice({
        stage,
        dailyTarget: remainingNeeded,
        includeMastered: includeOld,
        localMasteredIds: localMastered,
        excludeIds: existingTodayIds,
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

      setQueue(res.words);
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
          queue: res.words,
          todayStudiedIds: existingTodayIds,
          totalCount: res.totalCount,
          masteredIds: realMastered,
          source: res.source,
        },
        activeMaxGrade
      );
    },
    [stage, user?.id, activeMaxGrade]
  );

  // 初始化或切换学段时：优先秒开当天已缓存的进度和词卡队列，不重复抽词、不清零
  useEffect(() => {
    const prefs = getModulePrefs("vocab", 30, user?.id);
    const target = prefs.dailyTarget;
    const includeOld = prefs.includeMastered;
    setDailyTarget(target);
    setIncludeMastered(includeOld);

    const cached = readCachedSession(user?.id, stage, activeMaxGrade);
    if (cached && cached.includeMastered === includeOld) {
      const doneToday = cached.todayStudiedIds ?? [];
      if (doneToday.length > 0) setVocabStarted();
      const needCount = Math.max(0, target - doneToday.length);
      // 若今日目标还未达成且缓存队列刚好够或还有词，直接秒级恢复
      if (needCount === 0 || cached.queue.length >= needCount || cached.queue.length > 0) {
        const restoreSeq = ++loadSeqRef.current;
        const slicedQueue = needCount === 0 ? [] : cached.queue.slice(0, needCount);
        setQueue(slicedQueue);
        setTodayStudiedIds(doneToday);
        setTotalCount(cached.totalCount);
        setMasteredIds(cached.masteredIds);
        setSource(cached.source);
        setRevealed(false);
        setLoading(false);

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
            const mergedSet = new Set(mergedIds);
            const nextQueue =
              !includeOld && mergedIds.length > 0
                ? slicedQueue.filter((w) => !mergedSet.has(w.id))
                : slicedQueue;
            if (!includeOld && mergedIds.length > 0) {
              setQueue(nextQueue);
            }
            writeCachedSession(
              user.id,
              {
                date: getTodayDateStr(),
                stage,
                includeMastered: includeOld,
                queue: nextQueue,
                todayStudiedIds: doneToday,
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

    const doneToday = cached?.todayStudiedIds ?? [];
    setTodayStudiedIds(doneToday);
    drawRemainingBatch(target, includeOld, doneToday);
  }, [stage, user?.id, activeMaxGrade, drawRemainingBatch, setVocabStarted]);

  const handleTargetChange = (val: number) => {
    setDailyTarget(val);
    saveModulePrefs("vocab", { dailyTarget: val, includeMastered }, user?.id);

    const remainingNeeded = Math.max(0, val - todayStudiedIds.length);
    if (remainingNeeded <= queue.length) {
      const nextQueue = queue.slice(0, remainingNeeded);
      setQueue(nextQueue);
      writeCachedSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          includeMastered,
          queue: nextQueue,
          todayStudiedIds,
          totalCount,
          masteredIds,
          source,
        },
        activeMaxGrade
      );
    } else {
      drawRemainingBatch(val, includeMastered, todayStudiedIds);
    }
  };

  const handleToggleInclude = () => {
    const next = !includeMastered;
    setIncludeMastered(next);
    saveModulePrefs("vocab", { dailyTarget, includeMastered: next }, user?.id);
    drawRemainingBatch(dailyTarget, next, todayStudiedIds);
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
    setNotice(isEn ? "Vocabulary progress reset for this stage!" : "已重置本阶段词汇学习记录，重新开始！");
    if (includeMastered) {
      setIncludeMastered(false);
      saveModulePrefs("vocab", { dailyTarget, includeMastered: false }, user?.id);
    }
    await drawRemainingBatch(dailyTarget, false, []);
  };

  const current = queue[0];
  const nextWord = queue[1]?.word;
  const isWordSaved = current ? savedWords.some((w) => w.word === current.word) : false;

  // 静默预取当前词、下一个词以及展开后的例句发音，点击朗读零等待
  useEffect(() => {
    if (loading || !current?.word) return;
    prefetchEnglish(current.word, accent);
    if (nextWord) {
      prefetchEnglish(nextWord, accent);
    }
  }, [loading, current?.word, nextWord, accent]);

  useEffect(() => {
    if (!revealed || !current?.exampleEn) return;
    prefetchEnglish(current.exampleEn, accent);
  }, [revealed, current?.exampleEn, accent]);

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

  const todayDoneCount = todayStudiedIds.length;
  const displayDone = Math.min(todayDoneCount, dailyTarget);
  const sessionPct = dailyTarget > 0 ? Math.min(100, Math.round((displayDone / dailyTarget) * 100)) : 0;
  const remainingNeeded = Math.max(0, dailyTarget - todayDoneCount);

  const masteredCount = masteredIds.length;
  const remainingCount = Math.max(0, totalCount - masteredCount);
  const remainingPct =
    totalCount > 0 ? Math.max(0, Math.min(100, Number(((remainingCount / totalCount) * 100).toFixed(1)))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;

  const speak = (text: string) => {
    speakEnglish(text, accent);
  };

  const handleRate = (rating: FSRSRating) => {
    if (!current) return;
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
    let nextQueue = rest;
    let nextTodayIds = todayStudiedIds;

    if (res.requeueInSession) {
      nextQueue = [...rest, current];
      setQueue(nextQueue);
      setNotice(isEn ? `"${current.word}" moved to end of this round` : `「${current.word}」已放回本轮末尾巩固`);
    } else {
      setQueue(nextQueue);
      if (!todayStudiedIds.includes(current.id)) {
        nextTodayIds = [...todayStudiedIds, current.id];
        setTodayStudiedIds(nextTodayIds);
      }
      if (nextTodayIds.length >= dailyTarget || nextQueue.length === 0) {
        setVocabDone(true);
      }
      setNotice(
        isMasteredRating
          ? isEn
            ? `Mastered "${current.word}" · Today: ${Math.min(nextTodayIds.length, dailyTarget)} / ${dailyTarget}`
            : `已掌握「${current.word}」，今日进度 ${Math.min(nextTodayIds.length, dailyTarget)} / ${dailyTarget}`
          : isEn
          ? `Review scheduled: ${res.nextIntervalDays}d`
          : `已记录复习：${res.label}重现`
      );
    }

    writeCachedSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        includeMastered,
        queue: nextQueue,
        todayStudiedIds: nextTodayIds,
        totalCount,
        masteredIds: nextMasteredIds,
        source,
      },
      activeMaxGrade
    );

    setRevealed(false);
  };

  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (!current || loading) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
    if (e.code === "Space" && !revealed) {
      e.preventDefault();
      setRevealed(true);
    } else if (revealed) {
      if (e.key === "1") handleRate("again");
      if (e.key === "2") handleRate("hard");
      if (e.key === "3") handleRate("good");
      if (e.key === "4") handleRate("easy");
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
          sub: "This round",
          cls: "border-rose-200 bg-rose-50/50 text-rose-700 hover:border-rose-400 hover:bg-rose-50",
        },
        {
          key: "hard" as const,
          title: "Hard",
          sub: "Tomorrow",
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
          sub: "本轮重现",
          cls: "border-rose-200 bg-rose-50/50 text-rose-700 hover:border-rose-400 hover:bg-rose-50",
        },
        {
          key: "hard" as const,
          title: "模糊",
          sub: "明天再复习",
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
    <div className="mx-auto flex max-w-4xl flex-col px-4 py-5 sm:px-6 sm:py-7">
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs">
            <span className="px-2 text-gray-400">{isEn ? "Batch" : "每次词量"}</span>
            {TARGET_OPTIONS.map((num) => (
              <button
                key={num}
                onClick={() => handleTargetChange(num)}
                className={`rounded-md px-2 py-1 font-mono font-medium transition ${
                  dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900"
                }`}
              >
                {num}
              </button>
            ))}
          </div>

          <div className="inline-flex overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {(["en-US", "en-GB"] as const).map((code) => (
              <button
                key={code}
                onClick={() => setAccent(code)}
                className={`px-2.5 py-1 font-medium ${accent === code ? "bg-white text-gray-900" : "text-gray-500"}`}
              >
                {code === "en-US" ? (isEn ? "US" : "美音") : isEn ? "UK" : "英音"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <XiaoxueGradeControl className="mb-4" />

      {/* Total Remaining Progress (Countdown) + Today's Progress (Left-to-Right) */}
      <div className="mb-5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-gray-900">
            {stageMeta.vocabBadge}
            {isEn ? " Remaining: " : "剩余待学："}
            <span className="font-mono text-indigo-600">{remainingCount}</span> / {totalCount} {isEn ? "words" : "词"}（
            {isEn ? `${masteredCount} mastered · ${remainingPct}% left` : `已掌握 ${masteredCount} 词 · 剩余 ${remainingPct}%`}）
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
              onClick={() => drawRemainingBatch(dailyTarget, includeMastered, todayStudiedIds)}
              title={
                remainingNeeded > 0
                  ? isEn
                    ? `Draw remaining ${remainingNeeded} words for today`
                    : `只随机抽取今日剩余 ${remainingNeeded} 个单词`
                  : isEn
                  ? "Today's goal reached"
                  : "今日目标已达成"
              }
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
            >
              <Shuffle className="h-3 w-3" />
              {isEn ? "Shuffle" : "换一批"}
              {remainingNeeded > 0 ? (isEn ? ` (${remainingNeeded})` : ` (抽${remainingNeeded}词)`) : ""}
            </button>
          </div>
        </div>
        <div className="flex h-1.5 justify-end overflow-hidden rounded-full bg-gray-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${remainingPct}%` }} />
        </div>

        <div className="mt-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-gray-600">
            <span className="font-medium text-gray-700">
              {isEn ? `Today: ${displayDone} / ${dailyTarget} words` : `今日已学 ${displayDone} / ${dailyTarget} 词`}
            </span>
            <span className="font-mono text-indigo-600">{sessionPct}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${sessionPct}%` }} />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex min-h-[380px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-400">
          {isEn ? `Drawing words from ${stageMeta.vocabBadge}...` : `正在从${stageMeta.vocabBadge}中随机抽取...`}
        </div>
      ) : allMastered && !includeMastered && !current ? (
        <div className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-10 text-center shadow-sm">
          <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Award className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-semibold text-gray-900">
            {isEn
              ? `All ${stageMeta.label} Vocabulary Mastered (100%)`
              : `${stageMeta.label}词库已全部掌握（100%）`}
          </h2>
          <p className="mt-2 font-serif text-base italic text-indigo-600">
            &ldquo;Outstanding! Every word mastered brings you closer to fluency.&rdquo;
          </p>
          <p className="mt-2 max-w-sm text-xs text-gray-500">
            {isEn
              ? `You've mastered all ${totalCount} words in this stage! Enable "Include learned" to review anytime, or reset progress.`
              : `你已认识本阶段全部 ${totalCount} 个单词！可以切换「包含已学单词」随时复习，或重置进度重新挑战。`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              <RotateCcw className="h-4 w-4" />
              {isEn ? "Restart Stage" : "重新开始学习"}
            </button>
            <button
              onClick={handleToggleInclude}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {isEn ? "Review Learned Words" : "抽取已学单词复习"}
            </button>
          </div>
        </div>
      ) : !current ? (
        <div className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Check className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold">
            {isEn ? `Daily Goal of ${dailyTarget} Words Complete` : `今日 ${dailyTarget} 词打卡目标已达成`}
          </h2>
          <p className="mt-2 max-w-sm text-sm text-gray-500">
            {isEn
              ? `You've studied ${todayDoneCount} words today. Ready for an extra batch?`
              : `今天你已经累计学习了 ${todayDoneCount} 个单词。如果精力充沛，还可以额外加练一批新词！`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              onClick={() => drawRemainingBatch(dailyTarget, includeMastered, todayStudiedIds, true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white"
            >
              <Shuffle className="h-4 w-4" />
              {isEn ? `Practice ${dailyTarget} More` : `额外再抽 ${dailyTarget} 词`}
            </button>
            <Link href="/grammar" className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700">
              {isEn ? "Go to Grammar →" : "去练语法 →"}
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex min-h-[360px] flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-8">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-0.5 text-xs font-medium text-slate-600">
                {stageMeta.vocabBadge}
              </span>
              <span className="text-[11px] text-slate-400">
                {source === "supabase" ? (isEn ? "Cloud Bank" : "云端词库") : isEn ? "Local Sample" : "本地示例"}
              </span>
            </div>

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
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                isWordSaved
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              {isWordSaved ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{isEn ? "Saved" : "已收藏到生词本"}</span>
                </>
              ) : (
                <span>{isEn ? "+ Save Word" : "+ 收藏到生词本"}</span>
              )}
            </button>
          </div>

          <div className={revealed ? "grid flex-1 gap-5 lg:grid-cols-[1fr_196px] lg:items-stretch" : "flex flex-1 flex-col"}>
            {/* 左侧：单词与释义例句区 */}
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="my-2 text-center">
                <h1 className="font-serif text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                  {current.word}
                </h1>
                <div className="mt-2 inline-flex items-center gap-2.5 font-mono text-sm text-slate-500">
                  <span>{current.ipa}</span>
                  <button
                    onClick={() => speak(current.word)}
                    className="grid h-8 w-8 place-items-center rounded-full border border-slate-200 text-slate-700 hover:border-indigo-500 hover:text-indigo-600"
                    title={isEn ? "Pronounce word" : "朗读单词"}
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {!revealed ? (
                <div className="mt-auto pt-8 text-center">
                  <button
                    onClick={() => setRevealed(true)}
                    className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-700 hover:to-violet-700"
                  >
                    {isEn ? "Show Meaning & Examples" : "查看释义与语境例句"}
                  </button>
                  <p className="mt-2.5 text-xs text-slate-400">
                    {isEn ? "Shortcut: Press Space to reveal" : "快捷键：按 Space 展开释义"}
                  </p>
                </div>
              ) : (
                <div className="mt-3 border-t border-slate-100 pt-4">
                  <p className="mb-2 text-center text-lg font-semibold text-slate-900">
                    <span className="mr-1.5 font-serif italic text-indigo-600">{current.pos}</span>
                    {isEn
                      ? enDefinitions[current.word.toLowerCase()] ||
                        (hasChinese(current.meaning)
                          ? current.ieltsSynonyms.map((s) => stripChineseAnnotations(s)).filter(Boolean).join(", ") ||
                            "Loading English definition..."
                          : current.meaning)
                      : current.meaning}
                  </p>

                  <div className="mb-3.5 flex justify-center">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-0.5 text-xs font-medium text-indigo-700">
                      <BookOpen className="h-3 w-3" />
                      <span>{getGradeUnitLabel(current.word, stage, uiLang, gradeUnits, xiaoxueUnits)}</span>
                    </span>
                  </div>

                  <div className="mb-3 rounded-xl bg-slate-50 p-3.5">
                    <div className="flex items-start justify-between gap-3 font-serif text-[15px] text-slate-900">
                      <span>{current.exampleEn}</span>
                      <button
                        onClick={() => speak(current.exampleEn)}
                        className="shrink-0 rounded-full border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-indigo-600"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {!isEn && current.exampleZh && (
                      <p className="mt-1.5 text-xs text-slate-500">{current.exampleZh}</p>
                    )}
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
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
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/90 bg-slate-50/70 px-2 py-1 text-left font-serif text-slate-800 transition hover:border-indigo-400 hover:bg-indigo-50/60 hover:text-indigo-700 disabled:cursor-default disabled:opacity-70"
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
                        {stage === "xiaoxue"
                          ? isEn
                            ? "Related Words"
                            : "关联拓展词"
                          : isEn
                          ? "IELTS Synonyms"
                          : "雅思同义替换"}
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
                                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/90 bg-white/80 px-2 py-1 text-left font-serif text-slate-800 transition hover:border-indigo-400 hover:bg-indigo-50/80 hover:text-indigo-700 disabled:cursor-default disabled:opacity-70"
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
                </div>
              )}
            </div>

            {/* 右侧（桌面/平板横屏）或底部吸顶（手机/平板竖屏）：记忆评估操作栏 */}
            {revealed && (
              <div className="sticky bottom-0 z-20 -mx-5 mt-3 grid grid-cols-4 gap-1.5 border-t border-slate-200/90 bg-white/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-8 sm:px-6 lg:static lg:mx-0 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:gap-2.5 lg:border-t-0 lg:border-l lg:border-slate-100 lg:bg-transparent lg:p-0 lg:pl-6">
                <div className="hidden text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">
                  {isEn ? "Rate Mastery" : "掌握程度评估"}
                </div>
                {ratingButtons.map((b) => (
                  <button
                    key={b.key}
                    onClick={() => handleRate(b.key)}
                    className={`min-h-[44px] touch-manipulation flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition lg:flex-row lg:justify-between lg:px-3.5 lg:py-3 ${b.cls}`}
                  >
                    <span className="text-xs font-semibold sm:text-[13px]">{b.title}</span>
                    <span className="text-[10px] opacity-75 lg:text-[11px]">{b.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {notice && <p className="mt-3 text-center text-xs text-indigo-600">{notice}</p>}
    </div>
  );
}
