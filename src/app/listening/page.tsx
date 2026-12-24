"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Eye,
  EyeOff,
  Headphones,
  HelpCircle,
  Languages,
  Loader2,
  Lock,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Volume2,
} from "lucide-react";
import { LISTENING_DIALOGUES, type ListeningItem } from "@/data/modules";
import {
  checkSection1Answer,
  LISTENING_SECTION1_TASKS,
} from "@/data/listening-s1";
import type { OralTrack } from "@/data/speaking-ielts";
import { recordListeningMetric, saveShadowingHandoff } from "@/lib/oral-metrics";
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
import {
  clearCloudMasteredIds,
  clearCloudMasteredItemIds,
  fetchCachedPoolMetaIds,
  fetchCloudMasteredIds,
  fetchListeningPoolForPractice,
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
import {
  prefetchEnglish,
  speakEnglish,
  startPrefetchEnglishQueue,
  stopSpeaking,
  type PrefetchTtsItem,
  type SpeechVoiceRole,
} from "@/lib/speech";
import { formatListeningTopic, formatOralUnitBadge, hasChinese } from "@/lib/i18n";
import { useLearning } from "@/context/LearningContext";
import type { DataSource, LearningStage } from "@/types/learning";

const LISTENING_TARGETS = [5, 7, 9];

const LOCAL_LISTENING_TITLE_BY_ID = new Map(
  LISTENING_DIALOGUES.map((d) => [d.id, d.title])
);

function resolveEnglishListeningTitle(item: ListeningItem, stage: LearningStage): string {
  const localTitle = LOCAL_LISTENING_TITLE_BY_ID.get(item.id);
  if (localTitle && !hasChinese(localTitle)) return localTitle;
  if (item.title && !hasChinese(item.title)) return item.title;
  return formatListeningTopic(item.topic, stage, "en");
}

type ListeningTab = "dictation" | "section1";
type DictationStep = 1 | 2 | 3;

interface CachedListeningSession {
  date: string;
  stage: LearningStage;
  dailyTarget: number;
  includeMastered: boolean;
  items: ListeningItem[];
  selectedIdx: number;
  inputs: Record<number, string>;
  verified: boolean;
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
  completedSessionIds?: string[];
  checkedDialogueIds?: string[];
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getListeningSessionKey(
  userId: string | null | undefined,
  stage: LearningStage,
  maxGrade?: number
): string {
  return `lumina_listening_session_${userId || "guest"}_${stage}_${maxGrade ?? "all"}`;
}

function readCachedListeningSession(
  userId: string | null | undefined,
  stage: LearningStage,
  maxGrade?: number
): CachedListeningSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getListeningSessionKey(userId, stage, maxGrade));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedListeningSession;
    if (parsed.date !== getTodayDateStr() || parsed.stage !== stage) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedListeningSession(
  userId: string | null | undefined,
  session: CachedListeningSession,
  maxGrade?: number
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getListeningSessionKey(userId, session.stage, maxGrade), JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

const FEMALE_SPEAKER_HINTS = [
  "kitty", "alice", "emma", "amy", "mia", "chloe", "lily", "lucy", "sarah", "anna",
  "lisa", "kate", "mary", "sophie", "olivia", "emily", "claire", "helen", "rachel",
  "mom", "mother", "girl", "woman", "miss", "ms", "mrs", "receptionist", "librarian", "waitress", "teacher",
];

const MALE_SPEAKER_HINTS = [
  "colin", "kevin", "leo", "noah", "lucas", "tom", "jack", "david", "ben", "alex",
  "sam", "mike", "john", "peter", "james", "daniel", "ryan", "chris", "mark",
  "dad", "father", "boy", "man", "mr", "waiter", "coach", "driver", "guide", "caller", "student", "staff",
];

function inferSpeakerVoice(speaker: string): SpeechVoiceRole | null {
  const lower = speaker.trim().toLowerCase();
  if (!lower) return null;
  if (FEMALE_SPEAKER_HINTS.some((k) => lower === k || lower.includes(k))) return "female";
  if (MALE_SPEAKER_HINTS.some((k) => lower === k || lower.includes(k))) return "male";
  return null;
}

function buildSpeakerVoiceMap(lines: { speaker: string }[]): Record<string, SpeechVoiceRole> {
  const uniqueSpeakers: string[] = [];
  for (const line of lines) {
    const sp = line.speaker.trim();
    if (sp && !uniqueSpeakers.includes(sp)) uniqueSpeakers.push(sp);
  }
  const map: Record<string, SpeechVoiceRole> = {};
  if (uniqueSpeakers.length === 0) return map;

  for (const sp of uniqueSpeakers) {
    const guessed = inferSpeakerVoice(sp);
    if (guessed) map[sp] = guessed;
  }

  let nextRole: SpeechVoiceRole = "female";
  const assignedValues = Object.values(map);
  if (assignedValues.length === 1) {
    nextRole = assignedValues[0] === "female" ? "male" : "female";
  }
  for (const sp of uniqueSpeakers) {
    if (!map[sp]) {
      map[sp] = nextRole;
      nextRole = nextRole === "female" ? "male" : "female";
    }
  }

  if (uniqueSpeakers.length === 2 && map[uniqueSpeakers[0]] === map[uniqueSpeakers[1]]) {
    map[uniqueSpeakers[1]] = map[uniqueSpeakers[0]] === "female" ? "male" : "female";
  }
  return map;
}

function splitLineForBlank(
  text: string,
  blankWord?: string
): { parts: string[]; hasBlank: boolean; cleanBlank: string } {
  const cleanBlank = (blankWord || "").trim();
  if (!cleanBlank) return { parts: [text], hasBlank: false, cleanBlank: "" };
  const safeBlank = cleanBlank.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startsWord = /^[A-Za-z0-9_]/.test(cleanBlank);
  const endsWord = /[A-Za-z0-9_]$/.test(cleanBlank);
  const boundaryRegex = new RegExp(
    `(${startsWord ? "\\b" : ""}${safeBlank}${endsWord ? "\\b" : ""})`,
    "i"
  );
  let parts = text.split(boundaryRegex);
  let hasBlank = parts.some((p) => p.toLowerCase() === cleanBlank.toLowerCase());
  if (!hasBlank) {
    const looseRegex = new RegExp(`(${safeBlank})`, "i");
    parts = text.split(looseRegex);
    hasBlank = parts.some((p) => p.toLowerCase() === cleanBlank.toLowerCase());
  }
  return { parts: hasBlank ? parts : [text], hasBlank, cleanBlank };
}

function isValidChineseTranslation(zh?: string): boolean {
  const trimmed = (zh || "").trim();
  if (!trimmed) return false;
  if (/^对话背景[：:]/.test(trimmed) || /#Person\d+#/i.test(trimmed)) return false;
  const cjkCount = (trimmed.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinCount = (trimmed.match(/[A-Za-z]/g) || []).length;
  return cjkCount >= 2 && cjkCount >= latinCount;
}

export default function ListeningPage() {
  const router = useRouter();
  const {
    user,
    stage,
    uiLang,
    activeGradeLevel,
    savedWords,
    addSavedWord,
    setListeningDone,
    setListeningStarted,
  } = useLearning();
  const isEn = uiLang === "en";
  const activeMaxGrade = activeGradeLevel;

  const [activeTab, setActiveTab] = useState<ListeningTab>("dictation");
  const [examMode, setExamMode] = useState(false);
  const [showDictationGuide, setShowDictationGuide] = useState(false);
  const [showSection1Guide, setShowSection1Guide] = useState(false);

  // --- Tab 1: Intensive Dictation State ---
  const [dailyTarget, setDailyTarget] = useState(5);
  const [includeMastered, setIncludeMastered] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [completedSessionIds, setCompletedSessionIds] = useState<string[]>([]);
  const [checkedDialogueIds, setCheckedDialogueIds] = useState<string[]>([]);
  const [dailyReviewRecords, setDailyReviewRecords] = useState<DailyReviewRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    setDailyReviewRecords(readDailyReviewRecords(user?.id, stage, "listening"));
    void hydrateDailyReviewRecords({ userId: user?.id, stage, module: "listening", uiLang }).then((recs) => {
      if (!cancelled) setDailyReviewRecords(recs);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, stage, uiLang]);
  const [totalCount, setTotalCount] = useState(0);
  const [source, setSource] = useState<DataSource>("seed");
  const [sessionItems, setSessionItems] = useState<ListeningItem[]>([]);
  const [loadingPool, setLoadingPool] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const [dictationStep, setDictationStep] = useState<DictationStep>(1);
  const [examPlayedOnce, setExamPlayedOnce] = useState(false);
  const celebrationBlocksShortcutsRef = useRef(false);
  const [accent, setAccent] = useState<"en-US" | "en-GB">(stage === "ielts" ? "en-GB" : "en-US");
  const [rate, setRate] = useState<number>(1.0);
  const [showTranscript, setShowTranscript] = useState(true);
  const [showZh, setShowZh] = useState(false);
  const [lineTranslations, setLineTranslations] = useState<Record<string, Record<number, string>>>({});
  const [titleTranslations, setTitleTranslations] = useState<Record<string, string>>({});
  const [translating, setTranslating] = useState(false);
  const [translatePending, setTranslatePending] = useState(false);
  const [translateLockedNotice, setTranslateLockedNotice] = useState(false);

  useEffect(() => {
    if (!translateLockedNotice) return;
    const timer = setTimeout(() => setTranslateLockedNotice(false), 5000);
    return () => clearTimeout(timer);
  }, [translateLockedNotice]);

  const [activeLineId, setActiveLineId] = useState<number | null>(null);
  const [lastPlayedLineId, setLastPlayedLineId] = useState<number>(0);
  const [loopLineId, setLoopLineId] = useState<number | null>(null);
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [verified, setVerified] = useState(false);
  const loopLineRef = useRef<number | null>(null);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playAllActiveRef = useRef(false);
  const primaryPlayAnchorRef = useRef<HTMLDivElement | null>(null);
  const [showFloatingMobilePlay, setShowFloatingMobilePlay] = useState(false);
  const loadSeqRef = useRef(0);
  const activeDialogueIdRef = useRef<string | null>(null);

  // --- Tab 2: Section 1 Info-Capture Form State ---
  const [s1Track, setS1Track] = useState<OralTrack>(
    stage === "ielts" ? "ielts" : stage === "xiaoxue" ? "xiaoxue" : "pep9"
  );
  const s1Tasks = useMemo(() => {
    const byTrack = LISTENING_SECTION1_TASKS.filter((t) => t.track === s1Track);
    if (s1Track === "xiaoxue" && activeMaxGrade !== undefined) {
      const filtered = byTrack.filter(
        (t) => t.gradeLevel === undefined || t.gradeLevel <= activeMaxGrade
      );
      return filtered.length > 0 ? filtered : byTrack;
    }
    return byTrack;
  }, [s1Track, activeMaxGrade]);
  const [s1TaskId, setS1TaskId] = useState<string>(LISTENING_SECTION1_TASKS[0].id);
  const currentS1 = s1Tasks.find((t) => t.id === s1TaskId) ?? s1Tasks[0] ?? LISTENING_SECTION1_TASKS[0];
  const [s1Inputs, setS1Inputs] = useState<Record<string, string>>({});
  const [s1Verified, setS1Verified] = useState(false);
  const [s1PlayedOnce, setS1PlayedOnce] = useState(false);
  const [s1ShowScript, setS1ShowScript] = useState(false);

  useEffect(() => {
    setS1Track(stage === "ielts" ? "ielts" : stage === "xiaoxue" ? "xiaoxue" : "pep9");
    setAccent(stage === "ielts" ? "en-GB" : "en-US");
  }, [stage]);

  useEffect(() => {
    const first = s1Tasks[0];
    if (first) {
      setS1TaskId(first.id);
      setS1Inputs({});
      setS1Verified(false);
      setS1PlayedOnce(false);
      setS1ShowScript(false);
    }
  }, [s1Track, activeMaxGrade, s1Tasks]);

  // Enforce IELTS Exam mode constraints
  useEffect(() => {
    if (examMode) {
      setRate(1.0);
      setShowZh(false);
      setDictationStep((prev) => (prev === 1 ? 2 : prev));
    }
  }, [examMode]);

  const loadSession = useCallback(
    async (target: number, includeOld: boolean) => {
      const reqSeq = ++loadSeqRef.current;
      setLoadingPool(true);
      const localIds = getMasteredIds("listening", user?.id, stage);
      const res = await fetchListeningPoolForPractice({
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
          addMasteredIds("listening", res.masteredIds, user.id, stage);
        }
        const localSet = new Set(localIds);
        const missingInCloud = Array.from(localSet).filter((id) => !res.masteredIds.includes(id));
        if (missingInCloud.length > 0) {
          void upsertCloudMasteredIds(user.id, "listening", stage, missingInCloud);
        }
      }
      setTotalCount(res.totalCount);
      setMasteredIds(res.masteredIds);
      setCompletedSessionIds([]);
      setCheckedDialogueIds([]);
      setSource(res.source);
      setSessionItems(res.items);
      setSelectedIdx(0);
      setInputs({});
      setVerified(false);
      setDictationStep(1);
      setExamPlayedOnce(false);
      setShowZh(false);
      setTranslating(false);
      setTranslatePending(false);
      setTranslateLockedNotice(false);
      setLoadingPool(false);

      writeCachedListeningSession(
        user?.id,
        {
          date: getTodayDateStr(),
          stage,
          dailyTarget: target,
          includeMastered: includeOld,
          items: res.items,
          selectedIdx: 0,
          inputs: {},
          verified: false,
          totalCount: res.totalCount,
          masteredIds: res.masteredIds,
          source: res.source,
          completedSessionIds: [],
          checkedDialogueIds: [],
        },
        activeMaxGrade
      );
    },
    [user?.id, stage, activeMaxGrade]
  );

  useEffect(() => {
    const prefs = getModulePrefs("listening", 5, user?.id);
    const effectiveTarget = LISTENING_TARGETS.includes(prefs.dailyTarget) ? prefs.dailyTarget : 5;
    if (effectiveTarget !== prefs.dailyTarget) {
      saveModulePrefs(
        "listening",
        { dailyTarget: effectiveTarget, includeMastered: prefs.includeMastered },
        user?.id
      );
    }
    setDailyTarget(effectiveTarget);
    setIncludeMastered(prefs.includeMastered);

    const cached = readCachedListeningSession(user?.id, stage, activeMaxGrade);
    const localStageCount = LISTENING_DIALOGUES.filter((d) => d.stage === stage).length;
    if (
      cached &&
      cached.dailyTarget === effectiveTarget &&
      cached.includeMastered === prefs.includeMastered &&
      cached.items.length > 0
    ) {
      const reqSeq = ++loadSeqRef.current;
      if (Object.keys(cached.inputs).length > 0 || cached.verified) {
        setListeningStarted();
      }
      setTotalCount(Math.max(cached.totalCount, localStageCount));
      setMasteredIds(cached.masteredIds);
      setCompletedSessionIds(
        Array.isArray(cached.completedSessionIds)
          ? cached.completedSessionIds
          : cached.verified && cached.items[Math.min(cached.selectedIdx, cached.items.length - 1)]
          ? [cached.items[Math.min(cached.selectedIdx, cached.items.length - 1)].id]
          : []
      );
      setCheckedDialogueIds(
        Array.isArray(cached.checkedDialogueIds)
          ? cached.checkedDialogueIds
          : cached.verified && cached.items[Math.min(cached.selectedIdx, cached.items.length - 1)]
          ? [cached.items[Math.min(cached.selectedIdx, cached.items.length - 1)].id]
          : []
      );
      setSource(cached.source);
      setSessionItems(cached.items);
      setSelectedIdx(Math.min(cached.selectedIdx, cached.items.length - 1));
      setInputs(cached.inputs);
      setVerified(cached.verified);
      setDictationStep(cached.verified ? 3 : Object.keys(cached.inputs).length > 0 ? 2 : 1);
      setLoadingPool(false);

      if (user?.id) {
        void fetchCloudMasteredIds(user.id, "listening", stage).then((cloudIds) => {
          if (reqSeq !== loadSeqRef.current) return;
          const cloudSet = new Set(cloudIds);
          const merged = Array.from(new Set([...cached.masteredIds, ...cloudIds]));
          const missingInCloud = cached.masteredIds.filter((id) => !cloudSet.has(id));
          if (missingInCloud.length > 0) {
            void upsertCloudMasteredIds(user.id, "listening", stage, missingInCloud);
          }
          if (merged.length > 0) {
            addMasteredIds("listening", merged, user.id, stage);
          }
          // 指定单个年级筛选时，避免用全学段 merged 覆盖已按年级过滤的 cached.masteredIds 导致误判 100%
          if (activeMaxGrade === undefined) {
            setMasteredIds(merged);
          }
        });
      }
      return;
    }

    void loadSession(effectiveTarget, prefs.includeMastered);
  }, [stage, activeMaxGrade, user?.id, loadSession, setListeningStarted]);

  useEffect(() => {
    if (loadingPool || sessionItems.length === 0) return;
    writeCachedListeningSession(
      user?.id,
      {
        date: getTodayDateStr(),
        stage,
        dailyTarget,
        includeMastered,
        items: sessionItems,
        selectedIdx,
        inputs,
        verified,
        totalCount,
        masteredIds,
        source,
        completedSessionIds,
        checkedDialogueIds,
      },
      activeMaxGrade
    );
  }, [
    loadingPool,
    user?.id,
    stage,
    activeMaxGrade,
    dailyTarget,
    includeMastered,
    sessionItems,
    selectedIdx,
    inputs,
    verified,
    totalCount,
    masteredIds,
    source,
    completedSessionIds,
    checkedDialogueIds,
  ]);

  const handleTargetChange = (val: number) => {
    setDailyTarget(val);
    saveModulePrefs("listening", { dailyTarget: val, includeMastered }, user?.id);
    void loadSession(val, includeMastered);
  };

  const handleToggleInclude = () => {
    const next = !includeMastered;
    setIncludeMastered(next);
    saveModulePrefs("listening", { dailyTarget, includeMastered: next }, user?.id);
    void loadSession(dailyTarget, next);
  };

  const handleResetAll = async () => {
    stopAudio();
    if (activeMaxGrade !== undefined) {
      const scopedIds = await fetchCachedPoolMetaIds("listening", stage, activeMaxGrade);
      if (scopedIds.length > 0) {
        removeMasteredIds("listening", scopedIds, user?.id, stage);
        if (user?.id) {
          await clearCloudMasteredItemIds(user.id, "listening", stage, scopedIds);
        }
      }
    } else {
      resetMasteredIds("listening", user?.id, stage);
      if (user?.id) {
        await clearCloudMasteredIds(user.id, "listening", stage);
      }
    }
    setIncludeMastered(false);
    saveModulePrefs("listening", { dailyTarget, includeMastered: false }, user?.id);
    void loadSession(dailyTarget, false);
  };

  const dialogue = sessionItems[selectedIdx];
  activeDialogueIdRef.current = dialogue?.id ?? null;

  const masteredCount = masteredIds.length;
  const remainingCount = Math.max(0, totalCount - masteredCount);
  const remainingPct =
    totalCount > 0 ? Math.max(0, Math.min(100, Number(((remainingCount / totalCount) * 100).toFixed(1)))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;
  const showListeningBankCompletion =
    allMastered && !includeMastered && (!dialogue || dictationStep === 3);

  const {
    grandOpen,
    allFiveMastered,
    closeGrandCelebration,
    openGrandCelebration,
    handleReplayModule,
    handleReplayAllFive,
  } = useBankCelebration({
    module: "listening",
    userId: user?.id,
    stage,
    activeGradeLevel: activeMaxGrade,
    loading: loadingPool,
    totalCount,
    isBankComplete: showListeningBankCompletion,
    onResetModule: handleResetAll,
  });

  celebrationBlocksShortcutsRef.current =
    grandOpen || (activeTab === "dictation" && showListeningBankCompletion);
  const sessionTotal = sessionItems.length;
  const sessionDoneCount = completedSessionIds.filter((id) => sessionItems.some((it) => it.id === id)).length;
  const sessionPct = sessionTotal > 0 ? Math.min(100, Math.round((sessionDoneCount / sessionTotal) * 100)) : 0;

  const speakerVoiceMap = useMemo(
    () => (dialogue ? buildSpeakerVoiceMap(dialogue.lines) : {}),
    [dialogue]
  );

  // 打开或切换听力材料/口音时，后台静默按小批次预取整篇听力全部对话台词到本地缓存
  useEffect(() => {
    if (!dialogue || loadingPool) return;
    const voiceMap = buildSpeakerVoiceMap(dialogue.lines);
    const items: PrefetchTtsItem[] = dialogue.lines.map((line) => ({
      text: line.text,
      accent,
      options: {
        dialogueMode: true,
        sentenceMode: true,
        voice: voiceMap[line.speaker.trim()] || "female",
      },
    }));
    return startPrefetchEnglishQueue(items, { batchSize: 2, delayMs: 200 });
  }, [dialogue, accent, loadingPool]);

  const stopAudio = useCallback(() => {
    if (loopTimerRef.current) {
      clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    loopLineRef.current = null;
    playAllActiveRef.current = false;
    stopSpeaking();
    setActiveLineId(null);
    setLoopLineId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  // 移动端：仅当用户向上滑动把顶部主「播放整段」按钮滚出视口后，才在右上角显示单个轻量悬浮播放/停止按钮
  useEffect(() => {
    if (typeof window === "undefined") return;
    const anchor = primaryPlayAnchorRef.current;
    if (!anchor) {
      setShowFloatingMobilePlay(false);
      return;
    }
    const scrollRoot = anchor.closest("main");
    if (typeof IntersectionObserver !== "undefined") {
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          const rootTop = entry.rootBounds?.top ?? 0;
          setShowFloatingMobilePlay(!entry.isIntersecting && entry.boundingClientRect.bottom <= rootTop + 16);
        },
        { root: scrollRoot || null, threshold: 0 }
      );
      observer.observe(anchor);
      return () => observer.disconnect();
    }
    const onScroll = () => {
      const rootTop = scrollRoot ? scrollRoot.getBoundingClientRect().top : 0;
      setShowFloatingMobilePlay(anchor.getBoundingClientRect().bottom <= rootTop + 16);
    };
    const target: EventTarget = scrollRoot || window;
    target.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => target.removeEventListener("scroll", onScroll);
  }, [activeTab, dialogue?.id, s1TaskId, loadingPool]);

  const speakLine = useCallback(
    (text: string, lineId: number, speaker: string, loop = false) => {
      if (examMode && !verified) return;
      setListeningStarted();
      stopAudio();
      setActiveLineId(lineId);
      setLastPlayedLineId(lineId);
      if (loop) {
        loopLineRef.current = lineId;
        setLoopLineId(lineId);
      }
      const voice = speakerVoiceMap[speaker.trim()] || "female";

      const run = () => {
        speakEnglish(text, accent, {
          rate: examMode ? 1.0 : rate,
          dialogueMode: true,
          sentenceMode: true,
          voice,
          onEnd: () => {
            if (loop && loopLineRef.current === lineId) {
              loopTimerRef.current = setTimeout(() => {
                if (loopLineRef.current === lineId) run();
              }, 520);
            } else if (!loop) {
              setActiveLineId(null);
            }
          },
        });
      };
      run();
    },
    [accent, examMode, rate, setListeningStarted, speakerVoiceMap, stopAudio, verified]
  );

  const playLinesSequentially = useCallback(
    (
      lines: { speaker: string; text: string }[],
      customAccent: "en-US" | "en-GB",
      customRate: number,
      onComplete?: () => void
    ) => {
      if (lines.length === 0) return;
      setListeningStarted();
      stopAudio();
      playAllActiveRef.current = true;
      const vMap = buildSpeakerVoiceMap(lines);
      const roleProvider: Partial<Record<SpeechVoiceRole, string>> = {};

      const playStep = (idx: number) => {
        if (!playAllActiveRef.current || idx >= lines.length) {
          playAllActiveRef.current = false;
          setActiveLineId(null);
          if (idx >= lines.length && onComplete) onComplete();
          return;
        }
        const line = lines[idx];
        const nextLine = lines[idx + 1];
        const voice = vMap[line.speaker.trim()] || "female";
        if (nextLine) {
          const nextVoice = vMap[nextLine.speaker.trim()] || "female";
          prefetchEnglish(nextLine.text, customAccent, {
            dialogueMode: true,
            sentenceMode: true,
            voice: nextVoice,
            preferredProvider: roleProvider[nextVoice],
          });
        }
        setActiveLineId(idx);
        setLastPlayedLineId(idx);
        speakEnglish(line.text, customAccent, {
          rate: customRate,
          dialogueMode: true,
          sentenceMode: true,
          voice,
          preferredProvider: roleProvider[voice],
          onProvider: (provider) => {
            if (!roleProvider[voice] && provider) {
              roleProvider[voice] = provider;
            }
          },
          onEnd: () => {
            if (!playAllActiveRef.current) return;
            const isTurnSwitch = nextLine && nextLine.speaker.trim() !== line.speaker.trim();
            const pauseMs = isTurnSwitch ? 380 : 220;
            loopTimerRef.current = setTimeout(() => playStep(idx + 1), pauseMs);
          },
        });
      };
      playStep(0);
    },
    [setListeningStarted, stopAudio]
  );

  const playAllDictation = useCallback(() => {
    if (!dialogue) return;
    if (examMode && examPlayedOnce && !verified) return;
    if (examMode) setExamPlayedOnce(true);
    playLinesSequentially(dialogue.lines, accent, examMode ? 1.0 : rate, () => {
      if (dictationStep === 1) setDictationStep(2);
    });
  }, [accent, dialogue, dictationStep, examMode, examPlayedOnce, playLinesSequentially, rate, verified]);

  const playAllSection1 = useCallback(() => {
    if (!currentS1) return;
    if (examMode && s1PlayedOnce && !s1Verified) return;
    if (examMode) setS1PlayedOnce(true);
    playLinesSequentially(currentS1.lines, currentS1.accent, examMode ? 1.0 : rate);
  }, [currentS1, examMode, playLinesSequentially, rate, s1PlayedOnce, s1Verified]);

  // Desktop keyboard shortcuts: Space = Play/Stop, R = Replay current line
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (celebrationBlocksShortcutsRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        if (activeLineId !== null) {
          stopAudio();
        } else if (activeTab === "dictation") {
          playAllDictation();
        } else {
          playAllSection1();
        }
      } else if (e.key.toLowerCase() === "r" && !e.repeat && activeTab === "dictation" && dialogue && !examMode) {
        const line = dialogue.lines[lastPlayedLineId];
        if (line) {
          e.preventDefault();
          speakLine(line.text, lastPlayedLineId, line.speaker, false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeLineId, activeTab, dialogue, examMode, lastPlayedLineId, playAllDictation, playAllSection1, speakLine, stopAudio]);

  const requiredLineIndices = dialogue
    ? dialogue.lines
        .map((l, idx) => (splitLineForBlank(l.text, l.blankWord).hasBlank ? idx : -1))
        .filter((idx) => idx >= 0)
    : [];
  const filledCount = requiredLineIndices.filter((idx) => (inputs[idx] || "").trim().length > 0).length;
  const correctCount = dialogue
    ? requiredLineIndices.filter(
        (idx) =>
          (inputs[idx] || "").trim().toLowerCase() ===
          dialogue.lines[idx].blankWord.trim().toLowerCase()
      ).length
    : 0;
  const isCurrentAllCorrect = Boolean(
    dialogue && (requiredLineIndices.length === 0 || correctCount === requiredLineIndices.length)
  );
  const nextPendingIdx = sessionItems.findIndex(
    (it, idx) => idx !== selectedIdx && !completedSessionIds.includes(it.id)
  );
  const allSessionItemsDone =
    sessionItems.length > 0 && sessionItems.every((it) => completedSessionIds.includes(it.id));

  const isWordSaved = useCallback(
    (word: string) => savedWords.some((w) => w.word.toLowerCase() === word.trim().toLowerCase()),
    [savedWords]
  );

  const handleHandoffToShadowing = (
    title: string,
    lines: { speaker: string; text: string; zh?: string }[],
    targetAccent: "en-US" | "en-GB"
  ) => {
    stopAudio();
    saveShadowingHandoff({
      title,
      source: "listening",
      accent: targetAccent,
      lines,
    });
    router.push("/speaking?mode=shadowing");
  };

  const resetCurrentTrackState = () => {
    stopAudio();
    setInputs({});
    setVerified(false);
    setDictationStep(examMode ? 2 : 1);
    setExamPlayedOnce(false);
    setShowZh(false);
    setTranslating(false);
    setTranslatePending(false);
    setTranslateLockedNotice(false);
  };

  const handleRotateFailedTrack = () => {
    if (!dialogue) return;
    stopAudio();
    if (sessionItems.length > 1) {
      const nextItems = [...sessionItems.filter((_, idx) => idx !== selectedIdx), dialogue];
      const nextIdx = nextItems.findIndex(
        (it) => it.id !== dialogue.id && !completedSessionIds.includes(it.id)
      );
      setSessionItems(nextItems);
      setSelectedIdx(nextIdx >= 0 ? nextIdx : 0);
    }
    resetCurrentTrackState();
  };

  const handleGoToNextPendingTrack = () => {
    if (nextPendingIdx < 0) return;
    setSelectedIdx(nextPendingIdx);
    resetCurrentTrackState();
  };

  const handleCheckDictation = () => {
    if (!dialogue || filledCount < requiredLineIndices.length) return;
    setVerified(true);
    setTranslateLockedNotice(false);
    setCheckedDialogueIds((prev) => (prev.includes(dialogue.id) ? prev : [...prev, dialogue.id]));
    setDictationStep(3);
    const total = Math.max(1, requiredLineIndices.length);
    const accuracy = Math.round((correctCount / total) * 100);
    recordListeningMetric(
      {
        mode: "dictation",
        examMode,
        accuracy,
        correctFields: correctCount,
        totalFields: total,
      },
      user?.id
    );

    if (isCurrentAllCorrect) {
      const nextCompleted = completedSessionIds.includes(dialogue.id)
        ? completedSessionIds
        : [...completedSessionIds, dialogue.id];
      setCompletedSessionIds(nextCompleted);
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "listening", {
          id: `dict_${dialogue.id}`,
          title: resolveEnglishListeningTitle(dialogue, stage),
          subtitle: isEn ? "Intensive Dictation" : "精听填空",
          completedAt: getLocalTimeHHMM(),
          summary:
            requiredLineIndices.length > 0
              ? isEn
                ? `${correctCount}/${requiredLineIndices.length} correct`
                : `${correctCount}/${requiredLineIndices.length} 空全对`
              : isEn
              ? "Completed"
              : "已完成",
          items:
            requiredLineIndices.length > 0
              ? requiredLineIndices.map((idx) => {
                  const line = dialogue.lines[idx];
                  const split = splitLineForBlank(line.text, line.blankWord);
                  let replacedBlank = false;
                  const blanked = split.hasBlank
                    ? split.parts
                        .map((part) => {
                          if (
                            !replacedBlank &&
                            part.toLowerCase() === split.cleanBlank.toLowerCase()
                          ) {
                            replacedBlank = true;
                            return "______";
                          }
                          return part;
                        })
                        .join("")
                    : line.text;
                  const resolvedZh =
                    lineTranslations[dialogue.id]?.[idx] ||
                    (isValidChineseTranslation(line.zh) ? line.zh?.trim() : "");
                  return {
                    prompt: `${line.speaker}: ${blanked}`,
                    userAnswer: (inputs[idx] || "").trim(),
                    correctAnswer: line.blankWord,
                    explanation: !isEn && resolvedZh ? resolvedZh : undefined,
                    isCorrect: true,
                  };
                })
              : [
                  {
                    prompt: resolveEnglishListeningTitle(dialogue, stage),
                    userAnswer: isEn ? "Completed listening" : "已完成精听打卡",
                    isCorrect: true,
                  },
                ],
        })
      );
      if (sessionItems.every((it) => nextCompleted.includes(it.id))) {
        setListeningDone(true);
      }
      const updated = addMasteredIds("listening", [dialogue.id], user?.id, stage);
      setMasteredIds(updated);
      if (user?.id) {
        void upsertCloudMasteredIds(user.id, "listening", stage, [dialogue.id]);
      }
    }
  };

  const canUseTranslation = Boolean(
    dialogue && (verified || checkedDialogueIds.includes(dialogue.id)) && (!examMode || verified)
  );

  const handleToggleZh = async () => {
    if (!dialogue) return;
    if (!canUseTranslation) {
      setTranslateLockedNotice(true);
      return;
    }
    setTranslateLockedNotice(false);
    if (showZh) {
      setShowZh(false);
      setTranslatePending(false);
      return;
    }
    setTranslatePending(false);
    const targetDialogueId = dialogue.id;
    const titleText = resolveEnglishListeningTitle(dialogue, stage);
    const needsTitleTrans =
      Boolean(titleText.trim()) && !hasChinese(titleText) && !titleTranslations[targetDialogueId];
    const cached = lineTranslations[targetDialogueId] || {};
    const missingLines = dialogue.lines
      .map((l, idx) => ({ l, idx }))
      .filter(({ l, idx }) => !isValidChineseTranslation(l.zh) && !cached[idx]);
    if (!needsTitleTrans && missingLines.length === 0) {
      setShowZh(true);
      return;
    }
    setTranslating(true);
    try {
      const textsToTranslate = [
        ...(needsTitleTrans ? [titleText] : []),
        ...missingLines.map(({ l }) => l.text),
      ];
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts: textsToTranslate,
          stage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.translations)) {
        if (activeDialogueIdRef.current === targetDialogueId) {
          setTranslatePending(true);
        }
        return;
      }
      let offset = 0;
      if (needsTitleTrans) {
        const titleZh = String(data.translations[0] || "").trim();
        if (titleZh) {
          setTitleTranslations((prev) => ({ ...prev, [targetDialogueId]: titleZh }));
        }
        offset = 1;
      }
      if (missingLines.length > 0) {
        const merged = { ...cached };
        missingLines.forEach(({ idx }, i) => {
          const translated = data.translations[offset + i];
          if (translated) merged[idx] = translated;
        });
        setLineTranslations((prev) => ({ ...prev, [targetDialogueId]: merged }));
      }
      if (activeDialogueIdRef.current === targetDialogueId) {
        setShowZh(true);
        setTranslatePending(false);
      }
    } catch {
      if (activeDialogueIdRef.current === targetDialogueId) {
        setTranslatePending(true);
      }
    } finally {
      if (activeDialogueIdRef.current === targetDialogueId) {
        setTranslating(false);
      }
    }
  };

  // --- Section 1 grading ---
  const s1FilledCount = currentS1.fields.filter((f) => (s1Inputs[f.id] || "").trim().length > 0).length;
  const s1CorrectCount = currentS1.fields.filter((f) =>
    checkSection1Answer(s1Inputs[f.id] || "", f.acceptedAnswers)
  ).length;

  const handleCheckSection1 = () => {
    if (s1FilledCount < currentS1.fields.length) return;
    setS1Verified(true);
    const accuracy = Math.round((s1CorrectCount / currentS1.fields.length) * 100);
    recordListeningMetric(
      {
        mode: "section1",
        examMode,
        accuracy,
        correctFields: s1CorrectCount,
        totalFields: currentS1.fields.length,
      },
      user?.id
    );
    if (s1CorrectCount === currentS1.fields.length) {
      setListeningDone(true);
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "listening", {
          id: `s1_${currentS1.id}`,
          title: isEn ? currentS1.titleEn : currentS1.title || currentS1.titleEn,
          subtitle: isEn ? "Section 1 Form Completion" : "表格信息填空",
          completedAt: getLocalTimeHHMM(),
          summary: isEn
            ? `${s1CorrectCount}/${currentS1.fields.length} correct`
            : `${s1CorrectCount}/${currentS1.fields.length} 空全对`,
          items: currentS1.fields.map((f) => ({
            prompt: isEn ? f.label : `${f.labelZh} (${f.label})`,
            userAnswer: (s1Inputs[f.id] || "").trim(),
            correctAnswer: f.displayAnswer || f.acceptedAnswers[0] || "",
            explanation: isEn ? f.trapNoteEn : f.trapNote,
            isCorrect: true,
          })),
        })
      );
    }
  };

  const effectiveShowTranscript =
    dictationStep === 1 ? false : examMode && !verified ? true : showTranscript;

  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl px-3.5 py-4 sm:px-6 sm:py-7">
      {/* 移动端向上滑动后在右上角展示单个紧凑悬浮播放/停止按钮，不占整行不遮挡正文 */}
      {showFloatingMobilePlay && (
        <div className="pointer-events-none sticky top-2.5 z-30 -mb-9 flex h-9 justify-end lg:hidden">
          {(() => {
            const isPlayingAudio = activeLineId !== null;
            const mobilePlayLocked =
              !isPlayingAudio &&
              ((activeTab === "dictation" && examMode && examPlayedOnce && !verified) ||
                (activeTab === "section1" && examMode && s1PlayedOnce && !s1Verified));
            return (
              <button
                type="button"
                onClick={() => {
                  if (isPlayingAudio) stopAudio();
                  else if (activeTab === "dictation") playAllDictation();
                  else playAllSection1();
                }}
                disabled={mobilePlayLocked}
                aria-label={
                  isPlayingAudio
                    ? isEn
                      ? "Stop Audio"
                      : "停止播放"
                    : isEn
                    ? "Play Audio"
                    : "播放听力"
                }
                className={`pointer-events-auto inline-flex h-9 touch-manipulation items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-40 ${
                  isPlayingAudio
                    ? "bg-rose-600/95 text-white hover:bg-rose-700"
                    : "bg-gray-900/95 text-white hover:bg-gray-800"
                }`}
              >
                {isPlayingAudio ? (
                  <>
                    <Pause className="h-3.5 w-3.5 shrink-0" />
                    <span>{isEn ? "Stop" : "停止播放"}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {mobilePlayLocked
                        ? isEn
                          ? "Played Once"
                          : "已播 1 遍"
                        : isEn
                        ? "Play"
                        : "播放听力"}
                    </span>
                  </>
                )}
              </button>
            );
          })()}
        </div>
      )}
      {/* Top Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="hidden min-h-[36px] touch-manipulation items-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 md:inline-flex"
          >
            {isEn ? "← Dashboard" : "← 返回首页"}
          </Link>

          {/* Practice vs IELTS Exam Mode Toggle */}
          <button
            type="button"
            onClick={() => {
              stopAudio();
              setExamMode((v) => !v);
              setExamPlayedOnce(false);
              setS1PlayedOnce(false);
            }}
            className={`inline-flex min-h-[36px] touch-manipulation items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              examMode
                ? "border-rose-500 bg-rose-600 text-white shadow-sm"
                : "border-gray-200 bg-white text-gray-700 hover:border-indigo-300"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span className="sm:hidden">
              {examMode ? (isEn ? "Exam Mode" : "考试模式") : isEn ? "Practice Mode" : "训练模式"}
            </span>
            <span className="hidden sm:inline">
              {examMode
                ? stage === "ielts"
                  ? isEn
                    ? "IELTS Exam Mode (1x · No Rewind)"
                    : "雅思考试模式（1.0x · 仅播 1 遍）"
                  : isEn
                  ? "Exam Mode (1x · Single Play)"
                  : "考试模式（1.0x · 仅播 1 遍）"
                : stage === "ielts"
                ? isEn
                  ? "Practice Mode (Switch to IELTS Exam)"
                  : "训练模式（点击切雅思考试模式）"
                : isEn
                ? "Practice Mode (Switch to Exam)"
                : "训练模式（点击切考试模式）"}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DailyCompletedReview
            records={dailyReviewRecords}
            moduleLabelZh="听力精听"
            moduleLabelEn="Listening"
          />
          {activeTab === "dictation" && (
            <div className="inline-flex min-h-[34px] items-center rounded-lg border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs">
              <span className="px-2 text-gray-400">{isEn ? "Tracks" : "篇数"}</span>
              {LISTENING_TARGETS.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleTargetChange(num)}
                  className={`min-h-[28px] touch-manipulation rounded-md px-2 py-1 font-mono font-medium ${
                    dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
                  }`}
                >
                  {num}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex min-h-[34px] overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {[0.8, 1.0, 1.2].map((r) => (
              <button
                key={r}
                type="button"
                disabled={examMode && r !== 1.0}
                onClick={() => setRate(r)}
                className={`min-h-[32px] touch-manipulation px-2.5 py-1 font-mono font-medium ${
                  rate === r ? "bg-white text-gray-900" : "text-gray-500"
                } disabled:opacity-35`}
              >
                {r.toFixed(1)}x
              </button>
            ))}
          </div>

          <div className="inline-flex min-h-[34px] overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {(["en-US", "en-GB"] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAccent(a)}
                className={`min-h-[32px] touch-manipulation px-2.5 py-1 font-medium ${accent === a ? "bg-white text-gray-900" : "text-gray-500"}`}
              >
                {a === "en-US" ? (isEn ? "US" : "美音") : isEn ? "UK" : "英音"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dual Mode Tabs */}
      <div className="mb-4 grid grid-cols-2 gap-2 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-1.5">
        <button
          onClick={() => {
            stopAudio();
            setActiveTab("dictation");
          }}
          className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
            activeTab === "dictation"
              ? "bg-white text-gray-900 shadow-sm ring-1 ring-indigo-200"
              : "text-gray-600 hover:bg-white/60"
          }`}
        >
          <Headphones className="h-4 w-4 text-sky-600" />
          <span>{isEn ? "3-Step Intensive Dictation" : "精听三步法 · 对话听写"}</span>
        </button>

        <button
          onClick={() => {
            stopAudio();
            setActiveTab("section1");
          }}
          className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition sm:text-sm ${
            activeTab === "section1"
              ? "bg-white text-gray-900 shadow-sm ring-1 ring-indigo-200"
              : "text-gray-600 hover:bg-white/60"
          }`}
        >
          <ClipboardList className="h-4 w-4 text-violet-600" />
          <span>
            {stage === "ielts"
              ? isEn
                ? "Info Capture · IELTS Section 1"
                : "信息捕捉填表 · IELTS S1"
              : isEn
              ? "Info Capture · Listening Form"
              : "信息捕捉填表 · 听力实战"}
          </span>
        </button>
      </div>

      {/* ================= TAB 1: 3-STEP INTENSIVE DICTATION ================= */}
      {activeTab === "dictation" && (
        <>
          {/* Kid-friendly Chinese Usage Guide + Check-in Requirement for Intensive Dictation */}
          <div
            className={`mb-4 rounded-2xl border border-sky-200 bg-sky-50/60 px-4 text-xs text-sky-950 transition-all ${
              showDictationGuide ? "py-3" : "py-2"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowDictationGuide((v) => !v)}
              aria-expanded={showDictationGuide}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 font-semibold text-sky-800">
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>
                  {isEn
                    ? "Usage Guide & Check-in Rule (3-Step Listening)"
                    : "使用说明与今日打卡要求（精听三步法）"}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-medium text-sky-700">
                {showDictationGuide ? (
                  <>
                    <span>{isEn ? "Hide" : "收起"}</span>
                    <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <span>{isEn ? "View" : "查看"}</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </span>
            </button>
            {showDictationGuide && (
              <div className="mt-2.5 space-y-2">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-sky-700">
                      {isEn ? "1. Blind Listen for Gist" : "① 纯盲听抓大意"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isEn
                        ? "Listen without text first to catch the main idea and speaker roles (press Space on desktop to play/pause), then move automatically to Step 2."
                        : "先不看英文，点「开始整段盲听」听懂大意和人物关系（桌面按空格键可播放/暂停），听完自动进入第二步。"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-sky-700">
                      {isEn ? "2. Line-by-Line Dictation" : "② 逐句精听填空"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isEn ? (
                        <>
                          Replay or loop individual lines, or slow down to <code className="rounded bg-gray-100 px-1">0.8x</code> (press <code className="rounded bg-gray-100 px-1">R</code> on desktop to replay the current line), then check your dictation.
                        </>
                      ) : (
                        <>
                          听不清可点每句右侧「单句/循环」或调 <code className="rounded bg-gray-100 px-1">0.8x</code> 慢速（桌面按 <code className="rounded bg-gray-100 px-1">R</code> 重听当前句），填完所有空后点「核对听写答案」。
                        </>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-sky-700">
                      {stage === "xiaoxue"
                        ? isEn
                          ? "3. Review & Shadow"
                          : "③ 复盘存词 + 影子跟读"
                        : isEn
                        ? "3. Review & Roleplay"
                        : "③ 复盘存词 + 角色对练"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {stage === "xiaoxue"
                        ? isEn
                          ? "Save missed words to your vocab notebook. Incomplete tracks loop back to the end of the set, and you can send any script straight into Shadowing."
                          : "答错的词可一键存生词本，未全对篇目会放回本组末尾重听；核对后可点「一键中文翻译」或直接「带入影子跟读」。"
                        : isEn
                        ? "Save missed words to your vocab notebook. Incomplete tracks loop back to the end of the set, and you can send any script straight into Roleplay Practice."
                        : "答错的词可一键存生词本，未全对篇目会放回本组末尾重听；核对后可点「一键中文翻译」或直接「带入角色对练」。"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    {isEn ? (
                      <>
                        <strong>Daily Check-in Rule: </strong>
                        Complete all <strong>{sessionTotal || dailyTarget} tracks</strong> in this set (5 / 7 / 9 selectable at top-right) with <strong>100% accuracy in one pass</strong> — or finish 1 Info Capture form at 100% — to complete today&apos;s Listening check-in.
                      </>
                    ) : (
                      <>
                        <strong>今日最低打卡要求：</strong>
                        将本组全部 <strong>{sessionTotal || dailyTarget} 篇</strong>听力（右上角可选 5 / 7 / 9 篇）逐篇听写并达到<strong>一次性 100% 全对</strong>（或在「信息捕捉填表」中 100% 完成 1 篇填表），即可完成今日听力精听打卡。
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Mastery Bar + Session Bar */}
          <div className="mb-5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-gray-900">
                {isEn
                  ? `Remaining Bank: ${remainingCount} / ${totalCount} (Done ${masteredCount} · `
                  : `题库剩余：${remainingCount} / ${totalCount} 篇（已听 ${masteredCount} 篇 · 剩余 `}
                <span className="text-emerald-600">{remainingPct}%</span>
                {isEn ? " left)" : "）"}
                <span className="ml-2 font-normal text-gray-400">
                  · {source === "supabase" ? (isEn ? "Cloud Bank" : "云端素材") : isEn ? "Built-in" : "内置素材"}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {sessionItems.length > 1 && (
                  <select
                    value={selectedIdx}
                    onChange={(e) => {
                      setSelectedIdx(Number(e.target.value));
                      resetCurrentTrackState();
                    }}
                    className="min-h-[34px] max-w-full rounded border border-gray-200 bg-white px-2 py-0.5 text-base text-gray-700 sm:min-h-0 sm:text-[11px]"
                  >
                    {sessionItems.map((it, i) => (
                      <option key={it.id} value={i}>
                        {completedSessionIds.includes(it.id) ? "✓ " : ""}
                        {isEn ? `Track ${i + 1}: ` : `第 ${i + 1} 篇：`}
                        {resolveEnglishListeningTitle(it, stage).slice(0, 32)}
                      </option>
                    ))}
                  </select>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-gray-600">
                  <input
                    type="checkbox"
                    checked={includeMastered}
                    onChange={handleToggleInclude}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
                  />
                  <span>{isEn ? "Include completed" : "包含已听篇目"}</span>
                </label>
                <button
                  onClick={() => {
                    stopAudio();
                    void loadSession(dailyTarget, includeMastered);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-700 hover:bg-gray-50"
                >
                  <Shuffle className="h-3 w-3" />
                  {isEn ? "Shuffle" : "换一组"}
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
                  : `本组已听：${sessionDoneCount} / ${sessionTotal} 篇`}
                {!includeMastered && sessionTotal > 0 && sessionTotal < dailyTarget && (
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
          </div>

          {loadingPool ? (
            <div className="flex min-h-[340px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-400 shadow-sm">
              {isEn ? "Drawing listening tracks..." : "正在从题库随机抽取听力素材..."}
            </div>
          ) : showListeningBankCompletion ? (
            <BankCompletionCard
              module="listening"
              totalCount={totalCount}
              onReplay={handleReplayModule}
              onIncludeMastered={handleToggleInclude}
              includeMasteredLabel={isEn ? "Practice Completed" : "抽取已听篇目复习"}
              reviewSlot={
                <DailyCompletedReview
                  records={dailyReviewRecords}
                  moduleLabelZh="听力精听"
                  moduleLabelEn="Listening"
                  buttonVariant="prominent"
                />
              }
              allFiveMastered={allFiveMastered}
              onOpenGrand={openGrandCelebration}
            />
          ) : dialogue ? (
            <>
              {/* 3-Step Guided Stepper */}
              <div className="mb-4 grid min-w-0 grid-cols-3 gap-1.5 sm:gap-2">
                {[
                  { step: 1 as const, label: isEn ? "1. Blind Listen" : "① 纯盲听大意" },
                  { step: 2 as const, label: isEn ? "2. Dictation" : "② 精听填空" },
                  {
                    step: 3 as const,
                    label:
                      stage === "xiaoxue"
                        ? isEn
                          ? "3. Review & Shadow"
                          : "③ 复盘与跟读"
                        : isEn
                        ? "3. Review & Roleplay"
                        : "③ 复盘与对练",
                  },
                ].map((st) => (
                  <button
                    key={st.step}
                    onClick={() => {
                      if (st.step === 3 && !verified) return;
                      setDictationStep(st.step);
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      dictationStep === st.step
                        ? "border-indigo-500 bg-indigo-50 text-indigo-800"
                        : st.step < dictationStep || (st.step === 3 && verified)
                        ? "border-emerald-200 bg-emerald-50/50 text-emerald-700"
                        : "border-gray-200 bg-white text-gray-400"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {/* Track Header Card */}
              <div className="mb-5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                      {formatListeningTopic(dialogue.topic, stage, uiLang)}
                    </div>
                    {!isEn && showZh && hasChinese(dialogue.topic) && (
                      <div className="mt-0.5 text-xs font-medium text-gray-500">{dialogue.topic}</div>
                    )}
                    <h1 className="mt-1 font-serif text-xl font-bold text-gray-900">
                      {resolveEnglishListeningTitle(dialogue, stage)}
                    </h1>
                    {!isEn && canUseTranslation && showZh && titleTranslations[dialogue.id] && (
                      <p className="mt-1 text-sm font-bold text-gray-900">
                        {titleTranslations[dialogue.id]}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-gray-500">
                      {dictationStep === 1
                        ? isEn
                          ? "Step 1: Listen once without text to catch the main idea, then move to dictation."
                          : "第一步：先不看文本整段盲听一遍抓大意，听完自动进入精听填空（桌面按空格键播放）。"
                        : examMode
                        ? isEn
                          ? "Exam Mode: 1.0x speed, single play only — fill in every blank carefully."
                          : "考试模式：锁定 1.0x 语速且仅限播放 1 遍，请边听边完成填空。"
                        : isEn
                        ? "Step 2: Play line by line and fill in all missing keywords (100% required to pass)."
                        : "第二步：逐句精听填空，需一次性全部填对才算过关（桌面按 R 重听当前句）。"}
                    </p>
                  </div>
                  <div ref={primaryPlayAnchorRef} className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => (activeLineId !== null ? stopAudio() : playAllDictation())}
                      disabled={activeLineId === null && examMode && examPlayedOnce && !verified}
                      className={`inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white transition disabled:opacity-40 ${
                        activeLineId !== null
                          ? "bg-rose-600 hover:bg-rose-700"
                          : "bg-gray-900 hover:bg-gray-800"
                      }`}
                    >
                      {activeLineId !== null ? (
                        <>
                          <Pause className="h-3.5 w-3.5 shrink-0" />
                          <span>{isEn ? "Stop" : "停止播放"}</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {examMode && examPlayedOnce && !verified
                              ? isEn
                                ? "Played Once"
                                : "已播 1 遍"
                              : isEn
                              ? "Play Full Track"
                              : "播放整段"}
                          </span>
                        </>
                      )}
                    </button>
                    {dictationStep >= 2 && !examMode && (
                      <button
                        onClick={() => setShowTranscript((v) => !v)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {showTranscript ? (isEn ? "Hide Text" : "遮盖文本") : isEn ? "Show Text" : "显示文本"}
                      </button>
                    )}
                    {!isEn && (
                      <button
                        type="button"
                        onClick={handleToggleZh}
                        disabled={canUseTranslation && translating}
                        aria-disabled={!canUseTranslation}
                        title={
                          canUseTranslation
                            ? undefined
                            : isEn
                            ? "Sorry, one-click Chinese translation is unavailable before submitting your answers."
                            : "抱歉，在提交答案之前一键中文翻译不可用。"
                        }
                        className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                          !canUseTranslation
                            ? "cursor-not-allowed border-gray-200 bg-white/80 text-gray-400 hover:bg-gray-100"
                            : showZh
                            ? "border-amber-500 bg-amber-100 text-amber-900"
                            : "border-amber-500 bg-amber-500 text-white hover:bg-amber-600"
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
                          : showZh
                          ? isEn
                            ? "Hide Chinese"
                            : "隐藏中文译文"
                          : isEn
                          ? "Translate"
                          : "一键中文翻译"}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {translateLockedNotice && !canUseTranslation && (
                <div className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isEn
                      ? "Sorry, one-click Chinese translation is unavailable before submitting your answers."
                      : "抱歉，在提交答案之前一键中文翻译不可用。"}
                  </span>
                </div>
              )}

              {!translating && translatePending && (
                <div className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  <span>{isEn ? "Translating..." : "翻译中……"}</span>
                </div>
              )}

              {/* Step 1: Pure Blind Listening Screen */}
              {dictationStep === 1 ? (
                <div className="rounded-2xl border border-indigo-200 bg-white p-6 text-center shadow-sm sm:p-10">
                  <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-indigo-50 text-indigo-600">
                    <Headphones className="h-7 w-7" />
                  </div>
                  <h2 className="text-base font-semibold text-gray-900">
                    {isEn ? "Step 1: Pure Blind Listening" : "第一步：纯盲听捕捉大意"}
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-gray-500">
                    {isEn
                      ? "Hide the script first! Focus on who is speaking, what they want, and any numbers or key words. Then jump into dictation."
                      : stage === "ielts"
                      ? "先不看原文，专注听清说话人身份、核心事件和关键数字/动词，模拟雅思真实听力环境。"
                      : "先不看原文，专注听清说话人身份、核心事件和关键数字/动词，模拟真实考试听力环境。"}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => (activeLineId !== null ? stopAudio() : playAllDictation())}
                      disabled={activeLineId === null && examMode && examPlayedOnce && !verified}
                      className={`inline-flex h-11 touch-manipulation items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white transition disabled:opacity-40 ${
                        activeLineId !== null
                          ? "bg-rose-600 hover:bg-rose-700"
                          : "bg-indigo-600 hover:bg-indigo-700"
                      }`}
                    >
                      {activeLineId !== null ? (
                        <>
                          <Pause className="h-4 w-4 shrink-0" />
                          <span>{isEn ? "Stop" : "停止播放"}</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 shrink-0" />
                          <span>{isEn ? "Play Blind Track Now" : "开始整段盲听"}</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => setDictationStep(2)}
                      className="h-11 rounded-xl border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                    >
                      {isEn ? "I'm Ready for Dictation →" : "已听大意，进入精听填空 →"}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Step 2 & 3: Line-by-line Dictation */}
                  <div className="space-y-3">
                    {dialogue.lines.map((line, lineIdx) => {
                      const { parts, hasBlank, cleanBlank } = splitLineForBlank(line.text, line.blankWord);
                      let blankRendered = false;
                      const userVal = inputs[lineIdx] || "";
                      const isCorrect = hasBlank && userVal.trim().toLowerCase() === cleanBlank.toLowerCase();
                      const isPlaying = activeLineId === lineIdx;
                      const isLooping = loopLineId === lineIdx;
                      const resolvedZh =
                        lineTranslations[dialogue.id]?.[lineIdx] ||
                        (isValidChineseTranslation(line.zh) ? line.zh?.trim() : "");

                      return (
                        <div
                          key={`${dialogue.id}-${lineIdx}`}
                          className={`rounded-2xl border p-4 transition sm:p-5 ${
                            isPlaying ? "border-indigo-400 bg-indigo-50/30" : "border-gray-200 bg-white"
                          }`}
                        >
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600">
                              <span
                                className={`inline-block h-2 w-2 rounded-full ${
                                  speakerVoiceMap[line.speaker.trim()] === "male" ? "bg-sky-500" : "bg-rose-400"
                                }`}
                              />
                              <span>
                                {isEn ? `Line ${lineIdx + 1}` : `第 ${lineIdx + 1} 句`} · {line.speaker}
                              </span>
                            </span>
                            {(!examMode || verified) && (
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => speakLine(line.text, lineIdx, line.speaker, false)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-600"
                                >
                                  <Volume2 className="h-3.5 w-3.5" />
                                  {isEn ? "Play" : "单句"}
                                </button>
                                <button
                                  onClick={() =>
                                    isLooping ? stopAudio() : speakLine(line.text, lineIdx, line.speaker, true)
                                  }
                                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium ${
                                    isLooping
                                      ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                      : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                                  }`}
                                >
                                  <Repeat className="h-3.5 w-3.5" />
                                  {isLooping ? (isEn ? "Looping" : "循环中") : isEn ? "Loop" : "循环"}
                                </button>
                              </div>
                            )}
                          </div>

                          {effectiveShowTranscript ? (
                            <p className="font-serif text-[16px] leading-relaxed text-gray-900">
                              {parts.map((part, idx) => {
                                const isBlankSlot =
                                  !blankRendered &&
                                  hasBlank &&
                                  part.toLowerCase() === cleanBlank.toLowerCase();
                                if (isBlankSlot) blankRendered = true;
                                return isBlankSlot ? (
                                  <span key={idx} className="mx-1 inline-flex flex-wrap items-center gap-1.5">
                                    <input
                                      type="text"
                                      inputMode="text"
                                      enterKeyHint="done"
                                      autoComplete="off"
                                      autoCorrect="off"
                                      autoCapitalize="none"
                                      spellCheck={false}
                                      value={userVal}
                                      disabled={verified}
                                      onChange={(e) => {
                                        if (verified) return;
                                        setListeningStarted();
                                        setInputs((prev) => ({ ...prev, [lineIdx]: e.target.value }));
                                      }}
                                      placeholder={isEn ? "Type word" : "听写填空"}
                                      className={`w-32 max-w-full rounded-md border px-2 py-1 font-sans text-base sm:w-28 sm:text-sm outline-none ${
                                        !verified
                                          ? "border-indigo-300 bg-indigo-50/40 focus:border-indigo-600"
                                          : isCorrect
                                          ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                                          : "border-rose-400 bg-rose-50 text-rose-800"
                                      } disabled:cursor-default`}
                                    />
                                    {verified && !isCorrect && (
                                      <>
                                        <span className="font-sans text-xs font-semibold text-emerald-700">
                                          ({line.blankWord})
                                        </span>
                                        <button
                                          onClick={() =>
                                            addSavedWord({
                                              word: cleanBlank,
                                              ipa: "",
                                              meaning: resolvedZh || resolveEnglishListeningTitle(dialogue, stage),
                                            })
                                          }
                                          disabled={isWordSaved(cleanBlank)}
                                          className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-700"
                                        >
                                          {isWordSaved(cleanBlank) ? (
                                            <>
                                              <Check className="h-3 w-3" />
                                              {isEn ? "Saved" : "已存"}
                                            </>
                                          ) : (
                                            <>
                                              <BookmarkPlus className="h-3 w-3" />
                                              {isEn ? "Save" : "生词本"}
                                            </>
                                          )}
                                        </button>
                                      </>
                                    )}
                                  </span>
                                ) : (
                                  <span key={idx}>{part}</span>
                                );
                              })}
                            </p>
                          ) : (
                            <p className="text-xs italic text-gray-400">
                              {isEn
                                ? "Transcript hidden. Click Play above to focus on listening."
                                : "已遮盖文本，请专注盲听细节。"}
                            </p>
                          )}

                          {!isEn && showZh && resolvedZh && (
                            <p className="mt-2 text-sm font-medium leading-relaxed text-gray-700">
                              {resolvedZh}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Check & Step 3 Handoff */}
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-gray-500">
                      {verified ? (
                        isCurrentAllCorrect ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                            <CheckCircle2 className="h-4 w-4" />
                            {isEn
                              ? `Dictation passed: ${correctCount} / ${requiredLineIndices.length} correct!`
                              : `听写全对通过：答对 ${correctCount} / ${requiredLineIndices.length} 空（已记为完成）`}
                          </span>
                        ) : (
                          <span className="font-medium text-rose-700">
                            {isEn
                              ? `Dictation checked: ${correctCount} / ${requiredLineIndices.length} — 100% required to pass`
                              : `听写核对：答对 ${correctCount} / ${requiredLineIndices.length} 空，需全部填对才算完成`}
                          </span>
                        )
                      ) : (
                        <span>
                          {isEn
                            ? `Filled ${filledCount} / ${requiredLineIndices.length} blanks`
                            : `已填写 ${filledCount} / ${requiredLineIndices.length} 空，填完后可核对答案`}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {verified && (
                        <button
                          onClick={() =>
                            handleHandoffToShadowing(
                              resolveEnglishListeningTitle(dialogue, stage),
                              dialogue.lines.map((l, idx) => ({
                                speaker: l.speaker,
                                text: l.text,
                                zh:
                                  lineTranslations[dialogue.id]?.[idx] ||
                                  (isValidChineseTranslation(l.zh) ? l.zh?.trim() : undefined),
                              })),
                              accent
                            )
                          }
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          <Mic className="h-3.5 w-3.5" />
                          {stage === "xiaoxue"
                            ? isEn
                              ? "Shadow This Dialogue →"
                              : "带入影子跟读练习发音 →"
                            : isEn
                            ? "Practice in Roleplay →"
                            : "带入角色对练练习口语 →"}
                        </button>
                      )}
                      {!verified && (
                        <button
                          onClick={handleCheckDictation}
                          disabled={filledCount < requiredLineIndices.length}
                          className="h-10 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
                        >
                          {isEn ? "Check Dictation" : "核对听写答案"}
                        </button>
                      )}
                    </div>
                  </div>

                  {verified && !isCurrentAllCorrect && (
                    <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
                      <p className="font-semibold">
                        {isEn
                          ? `Got ${correctCount} / ${requiredLineIndices.length}. All blanks must be filled correctly in one check to count as completed.`
                          : `本篇答对 ${correctCount} / ${requiredLineIndices.length} 空，未全对不计入完成，需重新听写直到一次性全对（错词已支持一键存生词本）。`}
                      </p>
                      <button
                        onClick={handleRotateFailedTrack}
                        className="mt-3 w-full rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
                      >
                        {sessionItems.length > 1
                          ? isEn
                            ? "Rotate to End & Retry Next Round →"
                            : "放回本组末尾 · 进入下一轮重听 →"
                          : isEn
                          ? "Clear & Retry This Track →"
                          : "清空填空 · 重新听写本篇 →"}
                      </button>
                    </div>
                  )}

                  {verified && isCurrentAllCorrect && nextPendingIdx >= 0 && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800">
                      <p className="font-semibold">
                        {isEn
                          ? "✓ 100% correct! This track is now marked completed."
                          : `✓ 本篇听写一次性全对，已计入完成！你可以先去「${stage === "xiaoxue" ? "影子跟读" : "角色对练"}」模仿发音，或继续下一篇。`}
                      </p>
                      <button
                        onClick={handleGoToNextPendingTrack}
                        className="mt-3 w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                      >
                        {isEn ? "Continue to Next Unfinished Track →" : "继续下一篇未完成听力 →"}
                      </button>
                    </div>
                  )}

                  {verified && allSessionItemsDone && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
                      <span>
                        {isEn
                          ? "✓ All listening tracks in today's batch passed with 100%!"
                          : "✓ 今日全部听力篇目已一次性全对完成！"}
                      </span>
                      <DailyCompletedReview
                        records={dailyReviewRecords}
                        moduleLabelZh="听力精听"
                        moduleLabelEn="Listening"
                        buttonVariant="prominent"
                      />
                    </div>
                  )}
                </>
              )}
            </>
          ) : null}
        </>
      )}

      {/* ================= TAB 2: SECTION 1 INFO CAPTURE FORM ================= */}
      {activeTab === "section1" && (
        <div className="space-y-4">
          {/* Kid-friendly Chinese Usage Guide + Check-in Requirement for Section 1 */}
          <div
            className={`rounded-2xl border border-violet-200 bg-violet-50/60 px-4 text-xs text-violet-950 transition-all ${
              showSection1Guide ? "py-3" : "py-2"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowSection1Guide((v) => !v)}
              aria-expanded={showSection1Guide}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 font-semibold text-violet-800">
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>
                  {isEn
                    ? "Usage Guide & Check-in Rule (Info Capture Form)"
                    : "使用说明与今日打卡要求（信息捕捉填表）"}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-medium text-violet-700">
                {showSection1Guide ? (
                  <>
                    <span>{isEn ? "Hide" : "收起"}</span>
                    <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <span>{isEn ? "View" : "查看"}</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </span>
            </button>
            {showSection1Guide && (
              <div className="mt-2.5 space-y-2">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-violet-700">
                      {isEn ? "1. Preview Form Fields" : "① 先看表单预测信息"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {stage === "ielts"
                        ? isEn
                          ? "Pick an IELTS Section 1 task and scan the fields (dates, times, numbers, names) before pressing play."
                          : "选好「雅思 Section 1」题卡后，先快速浏览要填的栏位（时间、地点、数字、人名等）。"
                        : isEn
                        ? "Pick a listening form task and scan the fields (dates, times, numbers, names) before pressing play."
                        : "选好信息捕捉题卡后，先快速浏览要填的栏位（时间、地点、数字、人名等）。"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-violet-700">
                      {isEn ? "2. Watch for Distractors" : "② 边听边防“改口陷阱”"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isEn ? (
                        <>
                          Fill in details while listening and watch out for <strong>self-corrections and distractors</strong> (toggle Exam Mode at top for 1-play practice).
                        </>
                      ) : (
                        <>
                          点「播放听力原文」边听边填，重点留意说话人先说错后更正的<strong>干扰信息</strong>（可切顶部「{stage === "ielts" ? "雅思考试模式" : "考试模式"}」练仅播 1 遍）。
                        </>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-violet-700">
                      {stage === "xiaoxue"
                        ? isEn
                          ? "3. Review Traps & Shadow"
                          : "③ 看陷阱解析 + 联动跟读"
                        : isEn
                        ? "3. Review Traps & Roleplay"
                        : "③ 看陷阱解析 + 角色对练"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {stage === "xiaoxue"
                        ? isEn
                          ? "Submit to inspect distractor explanations and the full transcript, then send the audio straight to Shadowing."
                          : "全部填完后提交，对照每题的「干扰陷阱解析」与中英原文复盘，还可一键「带入影子跟读」练发音。"
                        : isEn
                        ? "Submit to inspect distractor explanations and the full transcript, then send the audio straight to Roleplay Practice."
                        : "全部填完后提交，对照每题的「干扰陷阱解析」与中英原文复盘，还可一键「带入角色对练」练口语。"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    {isEn ? (
                      <>
                        <strong>Daily Check-in Rule: </strong>
                        Complete <strong>1 Info Capture form</strong> with <strong>100% of fields correct</strong> — or pass all tracks in 3-Step Listening — to complete today&apos;s Listening check-in.
                      </>
                    ) : (
                      <>
                        <strong>今日最低打卡要求：</strong>
                        完成 <strong>1 篇</strong>信息捕捉填表且<strong>全部栏位 100% 填写正确</strong>（或在「精听三步法」中一次性全对完成本组全部篇目），即可完成今日听力精听打卡。
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Task Selector */}
          <div className="rounded-2xl border border-gray-200 bg-[#f7f7f8] px-3 py-2.5 sm:px-3.5 sm:py-3">
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [-webkit-overflow-scrolling:touch] sm:flex-wrap sm:overflow-visible sm:pb-0">
              {stage === "ielts" && (
                <span className="inline-flex min-h-[36px] shrink-0 items-center rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white">
                  {isEn ? "IELTS Section 1" : "雅思 IELTS Section 1"}
                </span>
              )}
              {s1Tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    stopAudio();
                    setS1TaskId(task.id);
                    setS1Inputs({});
                    setS1Verified(false);
                    setS1PlayedOnce(false);
                    setS1ShowScript(false);
                  }}
                  className={`min-h-[36px] shrink-0 touch-manipulation whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    task.id === currentS1.id
                      ? "border-indigo-500 bg-white text-indigo-700 shadow-sm"
                      : "border-gray-200 bg-white/70 text-gray-600 hover:bg-white"
                  }`}
                >
                  {task.titleEn}
                </button>
              ))}
            </div>
          </div>

          {/* Active Section 1 Card */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-violet-700">
                  {formatOralUnitBadge(currentS1.unitBadge, uiLang)} · {currentS1.accent === "en-GB" ? (isEn ? "UK Accent" : "英音") : isEn ? "US Accent" : "美音"}
                </span>
                <h2 className="mt-1.5 font-serif text-xl font-bold text-gray-900">
                  {currentS1.titleEn}
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  {isEn ? currentS1.contextEn : currentS1.context}
                </p>
              </div>
              <div ref={primaryPlayAnchorRef} className="flex gap-2">
                <button
                  type="button"
                  onClick={() => (activeLineId !== null ? stopAudio() : playAllSection1())}
                  disabled={activeLineId === null && examMode && s1PlayedOnce && !s1Verified}
                  className={`inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white transition disabled:opacity-40 ${
                    activeLineId !== null
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-gray-900 hover:bg-gray-800"
                  }`}
                >
                  {activeLineId !== null ? (
                    <>
                      <Pause className="h-3.5 w-3.5 shrink-0" />
                      <span>{isEn ? "Stop" : "停止播放"}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {examMode && s1PlayedOnce && !s1Verified
                          ? isEn
                            ? "Played Once"
                            : "考试模式已播 1 遍"
                          : isEn
                          ? "Play Audio"
                          : "播放听力原文"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Form Fields */}
            <div className="grid min-w-0 gap-3.5 sm:grid-cols-2">
              {currentS1.fields.map((field) => {
                const val = s1Inputs[field.id] || "";
                const ok = checkSection1Answer(val, field.acceptedAnswers);
                return (
                  <div
                    key={field.id}
                    className={`rounded-xl border p-3.5 ${
                      !s1Verified
                        ? "border-gray-200 bg-[#f7f7f8]"
                        : ok
                        ? "border-emerald-300 bg-emerald-50/50"
                        : "border-rose-300 bg-rose-50/50"
                    }`}
                  >
                    <label className="mb-1.5 block text-xs font-semibold text-gray-800">
                      {isEn ? field.label : `${field.labelZh} (${field.label})`}
                    </label>
                    <input
                      type="text"
                      enterKeyHint="done"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={val}
                      disabled={s1Verified}
                      onChange={(e) => {
                        setListeningStarted();
                        setS1Inputs((prev) => ({ ...prev, [field.id]: e.target.value }));
                      }}
                      placeholder={field.placeholder}
                      className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-base sm:text-sm outline-none focus:border-indigo-500 disabled:bg-white/70"
                    />
                    {s1Verified && (
                      <div className="mt-2 text-xs">
                        <div className={ok ? "font-semibold text-emerald-700" : "font-semibold text-rose-700"}>
                          {ok
                            ? isEn
                              ? "✓ Correct!"
                              : "✓ 捕捉准确！"
                            : isEn
                            ? `✗ Answer: ${field.displayAnswer}`
                            : `✗ 正确答案：${field.displayAnswer}`}
                        </div>
                        <p className="mt-1 leading-relaxed text-gray-600">
                          <strong>{isEn ? "Distractor Note: " : "干扰陷阱解析："}</strong>
                          {isEn ? field.trapNoteEn : field.trapNote}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Submit & Review Actions */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
              <div className="text-xs text-gray-500">
                {s1Verified ? (
                  <span className="font-semibold text-indigo-700">
                    {isEn
                      ? `Score: ${s1CorrectCount} / ${currentS1.fields.length} (${Math.round((s1CorrectCount / currentS1.fields.length) * 100)}%)`
                      : `本次得分：${s1CorrectCount} / ${currentS1.fields.length}（准确率 ${Math.round((s1CorrectCount / currentS1.fields.length) * 100)}%）`}
                  </span>
                ) : (
                  <span>
                    {isEn
                      ? `Completed ${s1FilledCount} / ${currentS1.fields.length} fields`
                      : `已填写 ${s1FilledCount} / ${currentS1.fields.length} 项信息`}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {s1Verified ? (
                  <>
                    <button
                      onClick={() => setS1ShowScript((v) => !v)}
                      className="h-10 rounded-xl border border-gray-200 px-3.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      {s1ShowScript ? (isEn ? "Hide Script" : "收起原文") : isEn ? "View Full Script" : "查看听力原文与中文"}
                    </button>
                    <button
                      onClick={() =>
                        handleHandoffToShadowing(currentS1.titleEn, currentS1.lines, currentS1.accent)
                      }
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      {stage === "xiaoxue"
                        ? isEn
                          ? "Shadow This Audio →"
                          : "带入影子跟读 →"
                        : isEn
                        ? "Practice in Roleplay →"
                        : "带入角色对练 →"}
                    </button>
                    <button
                      onClick={() => {
                        stopAudio();
                        setS1Inputs({});
                        setS1Verified(false);
                        setS1PlayedOnce(false);
                      }}
                      className="inline-flex h-10 items-center gap-1 rounded-xl bg-gray-900 px-4 text-xs font-semibold text-white hover:bg-gray-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {isEn ? "Retry" : "重听重做"}
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleCheckSection1}
                    disabled={s1FilledCount < currentS1.fields.length}
                    className="h-10 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    {isEn ? "Submit & Reveal Traps" : "提交并查看干扰项解析"}
                  </button>
                )}
              </div>
            </div>

            {s1Verified && s1ShowScript && (
              <div className="mt-4 space-y-2 rounded-xl border border-gray-200 bg-[#f7f7f8] p-4">
                {currentS1.lines.map((l, idx) => (
                  <div key={idx} className="text-xs">
                    <span className="font-semibold text-indigo-700">{l.speaker}: </span>
                    <span className="font-serif text-sm text-gray-900">{l.text}</span>
                    {!isEn && l.zh && <p className="mt-0.5 text-gray-500">{l.zh}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <GrandStageCelebrationOverlay
        open={grandOpen}
        module="listening"
        onClose={closeGrandCelebration}
        onReplayAllFive={handleReplayAllFive}
      />
    </div>
  );
}
