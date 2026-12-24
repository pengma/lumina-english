"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Square,
  Volume2,
  Waves,
} from "lucide-react";
import {
  SHADOWING_SENTENCES,
  SPEAKING_CUE_CARDS,
  SPEAKING_PART1_TOPICS,
  type JuniorGradeTag,
  type OralTrack,
  type ShadowingSentence,
} from "@/data/speaking-ielts";
import {
  DIALOGUE_CATEGORY_META,
  JUNIOR_ROLEPLAY_DIALOGUES,
  type DialogueCategory,
} from "@/data/speaking-junior-dialogues";
import { HIGH_ROLEPLAY_DIALOGUES } from "@/data/speaking-high-dialogues";
import { DailyCompletedReview } from "@/components/DailyCompletedReview";
import { BankCompletionCard, GrandStageCelebrationOverlay } from "@/components/BankCompletionModal";
import { useBankCelebration } from "@/hooks/useBankCelebration";
import { getSpeakingBankIds } from "@/lib/bank-celebration";
import {
  getLocalTimeHHMM,
  readDailyReviewRecords,
  upsertDailyReviewRecord,
  type DailyReviewRecord,
} from "@/lib/daily-review";
import { hydrateDailyReviewRecords } from "@/lib/daily-review-sync";
import {
  analyzeSpeechFluency,
  consumeShadowingHandoff,
  recordSpeakingMetric,
  scoreShadowingMatch,
  type ShadowingHandoffPayload,
} from "@/lib/oral-metrics";
import { addMasteredIds, getMasteredIds, removeMasteredIds, resetMasteredIds } from "@/lib/mastery";
import {
  clearCloudMasteredIds,
  clearCloudMasteredItemIds,
  fetchCloudMasteredIds,
  upsertCloudMasteredIds,
} from "@/lib/repository";
import { SHADOWING_GLOSSARY } from "@/data/shadowing-glossary";
import {
  prefetchEnglish,
  primeAudioPlaybackForIOS,
  releaseAudioSessionForRecording,
  speakEnglish,
  startPrefetchEnglishQueue,
  stopSpeaking,
  type EnglishAccent,
  type PrefetchTtsItem,
  type SpeechVoiceRole,
} from "@/lib/speech";
import {
  createUnlockedAudioContext,
  setNativeAudioSessionType,
  startWebAudioWavRecording,
  type WavRecorderHandle,
} from "@/lib/wav-recorder";
import { formatOralUnitBadge, hasChinese, localizeApiError, stripChineseAnnotations } from "@/lib/i18n";
import { useLearning } from "@/context/LearningContext";
import type { LearningStage, SavedWord } from "@/types/learning";

type LabTab = "part1" | "part2" | "shadowing";
type JuniorFilter = "all" | "g7" | "g8" | "g9";
type HighFilter = "all" | "g10" | "g11" | "g12";

interface SpeakingFeedback {
  clarity: string;
  tip: string;
  upgradedExpression: string;
  keyPhrase?: { phrase: string; meaning: string };
  scores?: {
    fluency: number;
    lexical: number;
    grammar: number;
    overall: number;
  };
}

interface ChatMessage {
  role: "ai" | "user";
  text: string;
  audioUrl?: string;
  fluency?: { wordCount: number; wpm: number; fillerCount: number };
  feedback?: SpeakingFeedback;
}

const TARGET_CONVERSATION_TURNS = 4;
const TARGET_SHADOWING_LINES = 5;

interface DailySpeakingParts {
  date: string;
  validTurns: number;
  part1Done: boolean;
  part2Done: boolean;
  shadowPassedIds: string[];
  shadowDone: boolean;
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getDailyPartsKey(userId: string | null | undefined): string {
  return `lumina_speaking_daily_parts_${userId || "guest"}`;
}

function readDailySpeakingParts(userId: string | null | undefined): DailySpeakingParts | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getDailyPartsKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DailySpeakingParts;
    if (parsed.date !== getTodayDateStr()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeDailySpeakingParts(
  userId: string | null | undefined,
  data: DailySpeakingParts
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getDailyPartsKey(userId), JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export default function SpeakingPage() {
  const {
    user,
    stage,
    uiLang,
    activeGradeLevel,
    savedWords,
    addSavedWord,
    setSpeakingDone,
    setSpeakingStarted,
  } = useLearning();
  const isEn = uiLang === "en";

  const isXiaoxueStage = stage === "xiaoxue";
  const isHighStage = stage === "gaokao";
  const isRoleplayStage = !isXiaoxueStage;
  const requiredShadowThreshold = stage === "gaokao" || stage === "ielts" ? 80 : 70;
  const activeMaxGrade = activeGradeLevel;
  const [track, setTrack] = useState<OralTrack>(
    stage === "ielts" ? "ielts" : stage === "xiaoxue" ? "xiaoxue" : "pep9"
  );
  const [activeTab, setActiveTab] = useState<LabTab>("part1");
  const [accent, setAccent] = useState<EnglishAccent>(stage === "ielts" ? "en-GB" : "en-US");

  // Beginner-friendly guide panels (default collapsed to save mobile/tablet space)
  const [showPart1Guide, setShowPart1Guide] = useState(false);
  const [showPart2Guide, setShowPart2Guide] = useState(false);
  const [showShadowGuide, setShowShadowGuide] = useState(false);

  // Sync default track & accent when global stage changes
  useEffect(() => {
    const nextTrack: OralTrack =
      stage === "ielts" ? "ielts" : stage === "xiaoxue" ? "xiaoxue" : "pep9";
    setTrack(nextTrack);
    setAccent(stage === "ielts" ? "en-GB" : "en-US");
    if (stage === "xiaoxue") {
      setActiveTab((prev) => (prev === "part2" ? "part1" : prev));
    }
  }, [stage]);

  // Strict 3-part daily check-in counters (persisted per account & date)
  const [validTurns, setValidTurns] = useState(0);
  const [part1DoneStored, setPart1DoneStored] = useState(false);
  const [part2Completed, setPart2Completed] = useState(false);
  const [shadowPassedIds, setShadowPassedIds] = useState<string[]>([]);
  const [shadowDoneStored, setShadowDoneStored] = useState(false);
  const [dailyPartsReady, setDailyPartsReady] = useState(false);

  useEffect(() => {
    setDailyPartsReady(false);
    const saved = readDailySpeakingParts(user?.id);
    if (saved) {
      setValidTurns(saved.validTurns || 0);
      setPart1DoneStored(Boolean(saved.part1Done));
      setPart2Completed(Boolean(saved.part2Done));
      setShadowPassedIds(Array.isArray(saved.shadowPassedIds) ? saved.shadowPassedIds : []);
      setShadowDoneStored(Boolean(saved.shadowDone));
    } else {
      setValidTurns(0);
      setPart1DoneStored(false);
      setPart2Completed(false);
      setShadowPassedIds([]);
      setShadowDoneStored(false);
    }
    setDailyPartsReady(true);
  }, [user?.id]);

  // Persistent account-synced overall mastery IDs (by stable item ID, safe when adding future questions)
  const trackStage: LearningStage = stage;
  const [cueMasteredIds, setCueMasteredIds] = useState<string[]>([]);
  const [shadowMasteredIds, setShadowMasteredIds] = useState<string[]>([]);
  const [speakingMasteryReady, setSpeakingMasteryReady] = useState(false);
  const [speakingPracticeAnyway, setSpeakingPracticeAnyway] = useState(false);
  const celebrationBlocksShortcutsRef = useRef(false);
  // 默认隐藏已完成题卡，避免手动选题后重复刷到已做题目
  const [onlyUnmasteredCue, setOnlyUnmasteredCue] = useState(true);
  const masterySyncSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++masterySyncSeqRef.current;
    setSpeakingMasteryReady(false);
    setSpeakingPracticeAnyway(false);
    const localCue = getMasteredIds("speaking_cue", user?.id, trackStage);
    const localShadow = getMasteredIds("speaking_shadow", user?.id, trackStage);
    setCueMasteredIds(localCue);
    setShadowMasteredIds(localShadow);

    if (!user?.id) {
      setSpeakingMasteryReady(true);
      return;
    }
    const uid = user.id;
    void Promise.all([
      fetchCloudMasteredIds(uid, "speaking_cue", trackStage),
      fetchCloudMasteredIds(uid, "speaking_shadow", trackStage),
    ])
      .then(([cloudCue, cloudShadow]) => {
        if (seq !== masterySyncSeqRef.current) return;

        const cloudCueSet = new Set(cloudCue);
        const mergedCue = Array.from(new Set([...localCue, ...cloudCue]));
        const missingCueInCloud = localCue.filter((id) => !cloudCueSet.has(id));
        if (missingCueInCloud.length > 0) {
          void upsertCloudMasteredIds(uid, "speaking_cue", trackStage, missingCueInCloud);
        }
        if (mergedCue.length > 0) {
          addMasteredIds("speaking_cue", mergedCue, uid, trackStage);
        }
        setCueMasteredIds(mergedCue);

        const cloudShadowSet = new Set(cloudShadow);
        const mergedShadow = Array.from(new Set([...localShadow, ...cloudShadow]));
        const missingShadowInCloud = localShadow.filter((id) => !cloudShadowSet.has(id));
        if (missingShadowInCloud.length > 0) {
          void upsertCloudMasteredIds(uid, "speaking_shadow", trackStage, missingShadowInCloud);
        }
        if (mergedShadow.length > 0) {
          addMasteredIds("speaking_shadow", mergedShadow, uid, trackStage);
        }
        setShadowMasteredIds(mergedShadow);
      })
      .finally(() => {
        if (seq === masterySyncSeqRef.current) setSpeakingMasteryReady(true);
      });
  }, [user?.id, trackStage]);

  // Track all created blob URLs so we revoke them cleanly on unmount (no memory leaks)
  const createdBlobUrlsRef = useRef<Set<string>>(new Set());
  const registerBlobUrl = useCallback((url: string) => {
    createdBlobUrlsRef.current.add(url);
    return url;
  }, []);
  const revokeBlobUrl = useCallback((url: string | null | undefined) => {
    if (!url) return;
    if (createdBlobUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      createdBlobUrlsRef.current.delete(url);
    }
  }, []);

  // --- Tab 1: Part 1 / Scenario Chat ---
  const trackPart1Topics = useMemo(() => {
    const byTrack = SPEAKING_PART1_TOPICS.filter((t) => t.track === track);
    if (track === "xiaoxue" && activeMaxGrade !== undefined) {
      const filtered = byTrack.filter(
        (t) => t.gradeLevel === undefined || t.gradeLevel <= activeMaxGrade
      );
      return filtered.length > 0 ? filtered : byTrack;
    }
    return byTrack;
  }, [track, activeMaxGrade]);
  const [scenarioId, setScenarioId] = useState<string>(SPEAKING_PART1_TOPICS[0].id);
  const [customTopic, setCustomTopic] = useState("");
  const [activeFreeTopic, setActiveFreeTopic] = useState("");
  const isFreeMode = scenarioId === "free-custom";
  const currentTopic =
    trackPart1Topics.find((t) => t.id === scenarioId) ?? trackPart1Topics[0] ?? SPEAKING_PART1_TOPICS[0];

  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "ai", text: currentTopic.opening },
  ]);
  const [ideaKeywords, setIdeaKeywords] = useState<string[]>(currentTopic.ideaKeywords);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [activeModel, setActiveModel] = useState<string | null>(null);

  // --- Tab 2: Part 2 & 3 Cue Cards ---
  const activeJuniorGradeFilter: JuniorFilter =
    stage === "zhongkao" && (activeGradeLevel === 7 || activeGradeLevel === 8 || activeGradeLevel === 9)
      ? (`g${activeGradeLevel}` as JuniorFilter)
      : "all";
  const cueGradeFilter: JuniorFilter = activeJuniorGradeFilter;
  const trackCueCards = useMemo(() => {
    const byTrack = SPEAKING_CUE_CARDS.filter((c) => {
      if (c.track !== track) return false;
      if (track === "pep9" && !isHighStage && cueGradeFilter !== "all") {
        return c.gradeTag === (cueGradeFilter as JuniorGradeTag);
      }
      return true;
    });
    if (track === "xiaoxue" && activeMaxGrade !== undefined) {
      const filtered = byTrack.filter(
        (c) => c.gradeLevel === undefined || c.gradeLevel <= activeMaxGrade
      );
      return filtered.length > 0 ? filtered : byTrack;
    }
    return byTrack;
  }, [track, isHighStage, cueGradeFilter, activeMaxGrade]);

  const [cueCardId, setCueCardId] = useState<string>(SPEAKING_CUE_CARDS[0].id);
  const currentCue =
    trackCueCards.find((c) => c.id === cueCardId) ?? trackCueCards[0] ?? SPEAKING_CUE_CARDS[0];
  const [cuePhase, setCuePhase] = useState<"idle" | "prep" | "speaking" | "review">("idle");
  const [prepLeft, setPrepLeft] = useState(currentCue.prepSeconds);
  const [speakElapsed, setSpeakElapsed] = useState(0);
  const [scratchpad, setScratchpad] = useState("");
  const [part2Transcript, setPart2Transcript] = useState("");
  const [part2AudioUrl, setPart2AudioUrl] = useState<string | null>(null);
  const [part2Feedback, setPart2Feedback] = useState<SpeakingFeedback | null>(null);
  const [part2Fluency, setPart2Fluency] = useState<{
    wordCount: number;
    wpm: number;
    fillerCount: number;
  } | null>(null);
  const [part2Submitting, setPart2Submitting] = useState(false);
  const [part2Error, setPart2Error] = useState<string | null>(null);
  const [part3Idx, setPart3Idx] = useState(0);
  const [part3Input, setPart3Input] = useState("");
  const [part3Reply, setPart3Reply] = useState<{ reply: string; feedback?: SpeakingFeedback } | null>(null);
  const [part3Sending, setPart3Sending] = useState(false);
  const [part3Error, setPart3Error] = useState<string | null>(null);

  // --- Tab 3: Shadowing ---
  const shadowGradeFilter: JuniorFilter = activeJuniorGradeFilter;
  const [handoff, setHandoff] = useState<ShadowingHandoffPayload | null>(null);
  const shadowingList: ShadowingSentence[] = useMemo(() => {
    if (handoff && handoff.lines.length > 0) {
      return handoff.lines.map((l, idx) => ({
        id: `handoff-${idx}`,
        track,
        gradeTag: track === "ielts" ? "ielts" : track === "xiaoxue" ? "xiaoxue" : "g9",
        unitBadge: isEn ? `Listening Import · ${l.speaker}` : `精听联动 · ${l.speaker}`,
        sentence: l.text,
        zh: l.zh || "",
        tip: "先听原声模仿停顿与重音，再录音对比自己的语调与连读。",
        tipEn: "Listen to the stress and pauses first, then record and compare.",
      }));
    }
    const byTrack = SHADOWING_SENTENCES.filter((s) => {
      if (s.track !== track) return false;
      if (track === "pep9" && !isHighStage && shadowGradeFilter !== "all") {
        return s.gradeTag === (shadowGradeFilter as JuniorGradeTag);
      }
      return true;
    });
    if (track === "xiaoxue" && activeMaxGrade !== undefined) {
      const filtered = byTrack.filter(
        (s) => s.gradeLevel === undefined || s.gradeLevel <= activeMaxGrade
      );
      return filtered.length > 0 ? filtered : byTrack;
    }
    return byTrack;
  }, [handoff, track, isHighStage, shadowGradeFilter, activeMaxGrade, isEn]);

  const [shadowIdx, setShadowIdx] = useState(0);
  const [shadowRate, setShadowRate] = useState(1.0);
  const [shadowSpoken, setShadowSpoken] = useState("");
  const [dailyReviewRecords, setDailyReviewRecords] = useState<DailyReviewRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    setDailyReviewRecords(readDailyReviewRecords(user?.id, stage, "speaking"));
    void hydrateDailyReviewRecords({ userId: user?.id, stage, module: "speaking", uiLang }).then((recs) => {
      if (!cancelled) setDailyReviewRecords(recs);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, stage, uiLang]);
  const [shadowAudioUrl, setShadowAudioUrl] = useState<string | null>(null);
  const [shadowResult, setShadowResult] = useState<{
    score: number;
    matchedCount: number;
    totalCount: number;
    missedWords: string[];
    wpm: number;
    audioOnlyFallback?: boolean;
  } | null>(null);

  // --- Junior & High School Multi-Turn Roleplay Dialogue Practice ---

  const [rpCategoryFilter, setRpCategoryFilter] = useState<"all" | DialogueCategory>("all");
  const [rpDialogueIdx, setRpDialogueIdx] = useState(0);
  const [rpStep, setRpStep] = useState(0);
  const [rpEditingTurnIdx, setRpEditingTurnIdx] = useState<number | null>(null);
  const [rpResponses, setRpResponses] = useState<
    Record<number, { text: string; audioUrl?: string; durationSec?: number }>
  >({});
  const [rpCurrentText, setRpCurrentText] = useState("");
  const [rpCurrentAudioUrl, setRpCurrentAudioUrl] = useState<string | null>(null);
  const [rpBlindMode, setRpBlindMode] = useState(false);
  const [isPlayingFullRoleplay, setIsPlayingFullRoleplay] = useState(false);
  const [rpResult, setRpResult] = useState<{
    overallScore: number;
    avgWpm: number;
    passed: boolean;
    passedCount: number;
    turnScores: Array<{
      turnIdx: number;
      score: number;
      missedWords: string[];
      audioOnlyFallback?: boolean;
    }>;
  } | null>(null);

  const hasTopGradeSelected =
    (stage === "zhongkao" && (activeGradeLevel === 7 || activeGradeLevel === 8 || activeGradeLevel === 9)) ||
    (stage === "gaokao" && (activeGradeLevel === 10 || activeGradeLevel === 11 || activeGradeLevel === 12));

  const baseRoleplayPool =
    isHighStage || stage === "ielts" ? HIGH_ROLEPLAY_DIALOGUES : JUNIOR_ROLEPLAY_DIALOGUES;
  const activeRpGradeFilter: JuniorFilter | HighFilter =
    stage === "ielts" || !hasTopGradeSelected
      ? "all"
      : (`g${activeGradeLevel}` as JuniorFilter | HighFilter);

  const rpGradePool = useMemo(() => {
    if (activeRpGradeFilter === "all") return baseRoleplayPool;
    return baseRoleplayPool.filter((d) => d.gradeTag === activeRpGradeFilter);
  }, [baseRoleplayPool, activeRpGradeFilter]);

  const availableRpCategories = useMemo(() => {
    const order: DialogueCategory[] = ["life", "travel", "hotel", "study", "business"];
    const present = new Set(rpGradePool.map((d) => d.category));
    return order.filter((cat) => present.has(cat));
  }, [rpGradePool]);

  const roleplayDialogues = useMemo(() => {
    return rpGradePool.filter((d) => {
      if (rpCategoryFilter !== "all" && d.category !== rpCategoryFilter) return false;
      return true;
    });
  }, [rpGradePool, rpCategoryFilter]);

  const formatRoleplayBadge = useCallback(
    (raw: string, category: DialogueCategory) => {
      const formatted = formatOralUnitBadge(raw, uiLang);
      if (!hasTopGradeSelected) return formatted;
      const stripped = formatted
        .replace(
          /^(?:七年级|八年级|九年级|高一|高二|高三|Grade\s*(?:7|8|9|10|11|12)|G(?:7|8|9|10|11|12))(?:\s*[·•\-–—|]\s*)?/i,
          ""
        )
        .trim();
      if (stripped) return stripped;
      return isEn ? DIALOGUE_CATEGORY_META[category].labelEn : DIALOGUE_CATEGORY_META[category].labelZh;
    },
    [uiLang, hasTopGradeSelected, isEn]
  );

  const currentRoleplay =
    roleplayDialogues[Math.min(rpDialogueIdx, Math.max(0, roleplayDialogues.length - 1))] ??
    rpGradePool[0] ??
    baseRoleplayPool[0];

  const rpStudentTurnIndices = useMemo(
    () =>
      currentRoleplay.turns
        .map((t, i) => (t.speaker === "student" ? i : -1))
        .filter((i) => i >= 0),
    [currentRoleplay]
  );

  const rpAllRecorded = rpStep >= rpStudentTurnIndices.length;
  const rpActiveTurnIdx = rpAllRecorded ? -1 : rpStudentTurnIndices[rpStep];
  const rpEffectiveTurnIdx = rpEditingTurnIdx !== null ? rpEditingTurnIdx : rpActiveTurnIdx;
  const isRoleplayActive = isRoleplayStage && !handoff;

  // --- Shared Audio Recorder + Speech Recognition ---
  const [recording, setRecording] = useState(false);
  const [recordingFinalizing, setRecordingFinalizing] = useState(false);
  const [recordingTarget, setRecordingTarget] = useState<
    "part1" | "part2" | "shadow" | "part3" | "roleplay" | null
  >(null);
  const [micHint, setMicHint] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [pendingAudioUrl, setPendingAudioUrl] = useState<string | null>(null);
  const [pendingRecordSec, setPendingRecordSec] = useState<number>(0);
  const [isAppleMobileDevice, setIsAppleMobileDevice] = useState(false);
  const [isThirdPartyAppleBrowser, setIsThirdPartyAppleBrowser] = useState(false);
  const [preferAudioOnlyOnApple, setPreferAudioOnlyOnApple] = useState(false);

  const wavRecorderRef = useRef<WavRecorderHandle | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<any>(null);
  const pendingStopRecRef = useRef<any>(null);
  const recSessionIdRef = useRef<number>(0);
  const recFinalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recStartupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef<boolean>(false);
  recordingRef.current = recording;
  const recordingFinalizingRef = useRef<boolean>(false);
  recordingFinalizingRef.current = recordingFinalizing;
  const recordingTargetRef = useRef<"part1" | "part2" | "shadow" | "part3" | "roleplay" | null>(null);
  recordingTargetRef.current = recordingTarget;
  const recordStartRef = useRef<number>(0);
  const recordedTranscriptRef = useRef<string>("");
  const userStoppedRecordingRef = useRef<boolean>(false);
  const speakActiveRef = useRef(false);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const isFreeModeRef = useRef(isFreeMode);
  isFreeModeRef.current = isFreeMode;
  const handoffRef = useRef(handoff);
  handoffRef.current = handoff;

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const ua = navigator.userAgent || "";
    const appleMobile =
      /iPad|iPhone|iPod/i.test(ua) ||
      (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
    const thirdPartyApple = appleMobile && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    setIsAppleMobileDevice(appleMobile);
    setIsThirdPartyAppleBrowser(thirdPartyApple);
    if (thirdPartyApple) {
      setPreferAudioOnlyOnApple(true);
    }
  }, []);

  // Check URL query & Listening handoff on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get("mode");
    const imported = consumeShadowingHandoff();
    if (imported) {
      setHandoff(imported);
      setAccent(imported.accent);
      setActiveTab("shadowing");
      setShadowIdx(0);
    } else if (modeParam === "shadowing" || modeParam === "part1") {
      setActiveTab(modeParam);
    } else if (modeParam === "part2" && !isXiaoxueStage) {
      setActiveTab("part2");
    }
  }, [isXiaoxueStage]);

  // Reset track-scoped selections ONLY when `track` or `stage` actually changes (not on free-mode or handoff toggles!)
  useEffect(() => {
    const firstTopic = SPEAKING_PART1_TOPICS.find((t) => t.track === track);
    if (firstTopic && !isFreeModeRef.current) {
      setScenarioId(firstTopic.id);
      setMessages([{ role: "ai", text: firstTopic.opening }]);
      setIdeaKeywords(firstTopic.ideaKeywords);
    }
    const firstCue = SPEAKING_CUE_CARDS.find((c) => c.track === track);
    if (firstCue) {
      setCueCardId(firstCue.id);
      setCuePhase("idle");
      setPrepLeft(firstCue.prepSeconds);
      setSpeakElapsed(0);
      setPart2Feedback(null);
      setPart2Error(null);
      setPart2Transcript("");
      setPart2AudioUrl((prev) => {
        revokeBlobUrl(prev);
        return null;
      });
      setPart3Idx(0);
      setPart3Reply(null);
      setPart3Error(null);
    }
    if (!handoffRef.current) {
      setShadowIdx(0);
      setShadowSpoken("");
      setShadowAudioUrl((prev) => {
        revokeBlobUrl(prev);
        return null;
      });
      setShadowResult(null);
    }
  }, [track, isRoleplayStage, revokeBlobUrl]);

  // Keep selected cue card in sync when grade filter changes
  useEffect(() => {
    if (trackCueCards.length > 0 && !trackCueCards.some((c) => c.id === cueCardId)) {
      const next = trackCueCards[0];
      setCueCardId(next.id);
      setCuePhase("idle");
      setPrepLeft(next.prepSeconds);
      setSpeakElapsed(0);
      setScratchpad("");
      setPart2Transcript("");
      setPart2AudioUrl((prev) => {
        revokeBlobUrl(prev);
        return null;
      });
      setPart2Feedback(null);
      setPart2Fluency(null);
      setPart2Error(null);
      setPart3Idx(0);
      setPart3Input("");
      setPart3Reply(null);
      setPart3Error(null);
    }
  }, [trackCueCards, cueCardId, revokeBlobUrl]);

  // Keep selected Part 1 topic in sync when grade filter changes
  useEffect(() => {
    if (
      !isFreeModeRef.current &&
      trackPart1Topics.length > 0 &&
      !trackPart1Topics.some((t) => t.id === scenarioId)
    ) {
      const next = trackPart1Topics[0];
      setScenarioId(next.id);
      setMessages([{ role: "ai", text: next.opening }]);
      setIdeaKeywords(next.ideaKeywords);
    }
  }, [trackPart1Topics, scenarioId]);

  // Keep shadowIdx valid when grade filter changes
  useEffect(() => {
    setShadowIdx(0);
    setShadowSpoken("");
    setShadowAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
    setShadowResult(null);
  }, [shadowGradeFilter, activeMaxGrade, revokeBlobUrl]);

  // Prep countdown timer for Part 2
  useEffect(() => {
    if (cuePhase !== "prep") return;
    if (prepLeft <= 0) {
      setCuePhase("speaking");
      setSpeakElapsed(0);
      return;
    }
    const t = setTimeout(() => setPrepLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cuePhase, prepLeft]);

  // Speaking timer for Part 2: only ticks while actively recording (prevents WPM inflation while editing text)
  useEffect(() => {
    if (cuePhase !== "speaking" || !(recording && recordingTarget === "part2")) return;
    const t = setInterval(() => setSpeakElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [cuePhase, recording, recordingTarget]);

  useEffect(() => {
    if (messages.length <= 1 && !sending) return;
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const stopReplySpeech = useCallback(() => {
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    speakActiveRef.current = false;
    setIsPlayingFullRoleplay(false);
    stopSpeaking();
  }, []);

  const clearRecordingTimers = useCallback(() => {
    if (recFinalizeTimerRef.current) {
      clearTimeout(recFinalizeTimerRef.current);
      recFinalizeTimerRef.current = null;
    }
    if (recStartupTimerRef.current) {
      clearTimeout(recStartupTimerRef.current);
      recStartupTimerRef.current = null;
    }
    if (recCooldownTimerRef.current) {
      clearTimeout(recCooldownTimerRef.current);
      recCooldownTimerRef.current = null;
    }
  }, []);

  const detachAndAbortRec = useCallback((rec: any) => {
    if (!rec) return;
    try {
      rec.onstart = null;
      rec.onaudiostart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.abort();
    } catch {
      // ignore
    }
  }, []);

  const applyRecordedAudioUrl = useCallback(
    (target: "part1" | "part2" | "shadow" | "part3" | "roleplay" | null, url: string) => {
      if (target === "part1") {
        setPendingAudioUrl((prev) => {
          revokeBlobUrl(prev);
          return url;
        });
      } else if (target === "part2") {
        setPart2AudioUrl((prev) => {
          revokeBlobUrl(prev);
          return url;
        });
      } else if (target === "shadow") {
        setShadowAudioUrl((prev) => {
          revokeBlobUrl(prev);
          return url;
        });
      } else if (target === "roleplay") {
        setRpCurrentAudioUrl((prev) => {
          revokeBlobUrl(prev);
          return url;
        });
      }
    },
    [revokeBlobUrl]
  );

  const finishFinalizingSession = useCallback((sessionId: number, cooldownMs = 0) => {
    if (recFinalizeTimerRef.current) {
      clearTimeout(recFinalizeTimerRef.current);
      recFinalizeTimerRef.current = null;
    }
    if (recCooldownTimerRef.current) {
      clearTimeout(recCooldownTimerRef.current);
      recCooldownTimerRef.current = null;
    }
    if (sessionId !== recSessionIdRef.current) return;
    setNativeAudioSessionType("playback");
    if (cooldownMs > 0) {
      setRecordingFinalizing(true);
      recCooldownTimerRef.current = setTimeout(() => {
        recCooldownTimerRef.current = null;
        if (sessionId !== recSessionIdRef.current) return;
        setRecordingFinalizing(false);
        setRecordingTarget(null);
      }, cooldownMs);
    } else {
      setRecordingFinalizing(false);
      setRecordingTarget(null);
    }
  }, []);

  const stopRecording = useCallback(
    (immediate = false) => {
      userStoppedRecordingRef.current = true;
      setMicLevel(0);
      if (recStartupTimerRef.current) {
        clearTimeout(recStartupTimerRef.current);
        recStartupTimerRef.current = null;
      }
      if (recCooldownTimerRef.current) {
        clearTimeout(recCooldownTimerRef.current);
        recCooldownTimerRef.current = null;
      }

      const durationSec = recordStartRef.current
        ? Math.max(1, (Date.now() - recordStartRef.current) / 1000)
        : 0;
      setPendingRecordSec(durationSec);

      if (immediate) {
        recSessionIdRef.current += 1;
        clearRecordingTimers();
        if (wavRecorderRef.current) {
          wavRecorderRef.current.abort();
          wavRecorderRef.current = null;
        }
        detachAndAbortRec(speechRecRef.current);
        speechRecRef.current = null;
        detachAndAbortRec(pendingStopRecRef.current);
        pendingStopRecRef.current = null;

        const activeRecorder = mediaRecorderRef.current;
        if (activeRecorder) {
          try {
            activeRecorder.ondataavailable = null;
            activeRecorder.onerror = null;
            activeRecorder.onstop = null;
            if (activeRecorder.state !== "inactive") {
              activeRecorder.stop();
            }
          } catch {
            // ignore
          }
          mediaRecorderRef.current = null;
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
          mediaStreamRef.current = null;
        }
        setNativeAudioSessionType("playback");
        setRecording(false);
        setRecordingFinalizing(false);
        setRecordingTarget(null);
        return;
      }

      const stopSessionId = recSessionIdRef.current;
      const activeTarget = recordingTargetRef.current;
      let waitingForAsyncFinish = false;

      if (wavRecorderRef.current) {
        const wavHandle = wavRecorderRef.current;
        wavRecorderRef.current = null;
        waitingForAsyncFinish = true;
        setRecording(false);
        setRecordingFinalizing(true);
        void wavHandle
          .stop()
          .then((res) => {
            if (stopSessionId !== recSessionIdRef.current) return;
            if (res.blob && res.blob.size > 44) {
              const url = registerBlobUrl(URL.createObjectURL(res.blob));
              applyRecordedAudioUrl(activeTarget, url);
              if (res.peakLevel < 0.002) {
                setMicHint(
                  isEn
                    ? "Audio recorded, but volume was very low. Check iPad microphone access and speak closer."
                    : "已生成录音，但采集到的音量极低，请确认未静音并靠近 iPad 麦克风朗读。"
                );
              }
            } else {
              setMicHint(
                isEn
                  ? `No audio frames captured (${res.debugInfo}). Please retry or check iPad mic permission.`
                  : `未能采集到麦克风音频帧（${res.debugInfo}），请确认 iPad 麦克风权限后重试。`
              );
            }
            finishFinalizingSession(stopSessionId, 200);
          })
          .catch(() => {
            if (stopSessionId !== recSessionIdRef.current) return;
            finishFinalizingSession(stopSessionId, 200);
          });
        return;
      }

      if (speechRecRef.current) {
        const rec = speechRecRef.current;
        speechRecRef.current = null;
        pendingStopRecRef.current = rec;
        waitingForAsyncFinish = true;
        try {
          rec.stop();
        } catch {
          detachAndAbortRec(rec);
          if (pendingStopRecRef.current === rec) pendingStopRecRef.current = null;
          waitingForAsyncFinish = false;
        }
      }

      const activeRecorder = mediaRecorderRef.current;
      if (activeRecorder && activeRecorder.state !== "inactive") {
        waitingForAsyncFinish = true;
        try {
          activeRecorder.stop();
        } catch {
          if (mediaRecorderRef.current === activeRecorder) mediaRecorderRef.current = null;
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
            mediaStreamRef.current = null;
          }
          waitingForAsyncFinish = Boolean(pendingStopRecRef.current);
        }
      } else if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
        mediaStreamRef.current = null;
      }

      setRecording(false);

      if (waitingForAsyncFinish) {
        setRecordingFinalizing(true);
        if (recFinalizeTimerRef.current) {
          clearTimeout(recFinalizeTimerRef.current);
        }
        recFinalizeTimerRef.current = setTimeout(() => {
          recFinalizeTimerRef.current = null;
          if (pendingStopRecRef.current) {
            detachAndAbortRec(pendingStopRecRef.current);
            pendingStopRecRef.current = null;
          }
          if (mediaRecorderRef.current) {
            try {
              mediaRecorderRef.current.ondataavailable = null;
              mediaRecorderRef.current.onerror = null;
              mediaRecorderRef.current.onstop = null;
              if (mediaRecorderRef.current.state !== "inactive") {
                mediaRecorderRef.current.stop();
              }
            } catch {
              // ignore
            }
            mediaRecorderRef.current = null;
          }
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((tr) => {
              if (tr.readyState === "live") tr.stop();
            });
            mediaStreamRef.current = null;
          }
          setNativeAudioSessionType("playback");
          if (stopSessionId === recSessionIdRef.current) {
            setRecordingFinalizing(false);
            setRecordingTarget(null);
          }
        }, 2200);
      } else {
        setNativeAudioSessionType("playback");
        setRecordingFinalizing(false);
        setRecordingTarget(null);
      }
    },
    [
      clearRecordingTimers,
      detachAndAbortRec,
      applyRecordedAudioUrl,
      registerBlobUrl,
      finishFinalizingSession,
      isEn,
    ]
  );

  useEffect(() => {
    const urls = createdBlobUrlsRef.current;
    return () => {
      stopReplySpeech();
      stopRecording(true);
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, [stopReplySpeech, stopRecording]);

  const speak = useCallback(
    (text: string, customRate = 1.0, voice: SpeechVoiceRole = "female", dialogueMode = false) => {
      stopReplySpeech();
      const trimmed = text.trim();
      if (!trimmed) return;

      const chunks: string[] = [];
      if (trimmed.length <= 240) {
        chunks.push(trimmed);
      } else {
        const sentences = (trimmed.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [trimmed])
          .map((s) => s.trim())
          .filter(Boolean);
        for (const s of sentences) chunks.push(s);
      }

      speakActiveRef.current = true;
      let lockedProvider: string | undefined;
      const playChunk = (idx: number) => {
        if (!speakActiveRef.current || idx >= chunks.length) {
          speakActiveRef.current = false;
          return;
        }
        speakEnglish(chunks[idx], accent, {
          rate: customRate,
          sentenceMode: true,
          dialogueMode,
          voice,
          preferredProvider: lockedProvider,
          onProvider: (p) => {
            if (!lockedProvider) lockedProvider = p;
          },
          onEnd: () => {
            if (!speakActiveRef.current) return;
            speakTimerRef.current = setTimeout(() => playChunk(idx + 1), 200);
          },
        });
      };
      playChunk(0);
    },
    [accent, stopReplySpeech]
  );

  const playFullRoleplayDialogue = useCallback(() => {
    if (isPlayingFullRoleplay) {
      stopReplySpeech();
      return;
    }
    stopReplySpeech();
    const turns = currentRoleplay.turns;
    if (!turns || turns.length === 0) return;

    speakActiveRef.current = true;
    setIsPlayingFullRoleplay(true);
    const roleProvider: Partial<Record<SpeechVoiceRole, string>> = {};

    const playTurn = (idx: number) => {
      if (!speakActiveRef.current || idx >= turns.length) {
        speakActiveRef.current = false;
        setIsPlayingFullRoleplay(false);
        return;
      }
      const turn = turns[idx];
      const voice: SpeechVoiceRole = turn.speaker === "student" ? "male" : "female";
      const nextTurn = turns[idx + 1];
      if (nextTurn) {
        const nextVoice: SpeechVoiceRole = nextTurn.speaker === "student" ? "male" : "female";
        prefetchEnglish(nextTurn.text, accent, {
          sentenceMode: true,
          dialogueMode: true,
          voice: nextVoice,
          preferredProvider: roleProvider[nextVoice],
        });
      }
      speakEnglish(turn.text, accent, {
        rate: shadowRate,
        sentenceMode: true,
        dialogueMode: true,
        voice,
        preferredProvider: roleProvider[voice],
        onProvider: (p) => {
          if (!roleProvider[voice]) roleProvider[voice] = p;
        },
        onEnd: () => {
          if (!speakActiveRef.current) return;
          speakTimerRef.current = setTimeout(() => playTurn(idx + 1), 320);
        },
      });
    };
    playTurn(0);
  }, [accent, currentRoleplay.turns, isPlayingFullRoleplay, shadowRate, stopReplySpeech]);

  const startRecording = useCallback(
    async (target: "part1" | "part2" | "shadow" | "part3" | "roleplay") => {
      if (recordingRef.current) {
        stopRecording(false);
        return;
      }
      if (recordingFinalizingRef.current) {
        return;
      }
      stopReplySpeech();
      releaseAudioSessionForRecording();
      clearRecordingTimers();
      if (wavRecorderRef.current) {
        wavRecorderRef.current.abort();
        wavRecorderRef.current = null;
      }
      if (pendingStopRecRef.current) {
        detachAndAbortRec(pendingStopRecRef.current);
        pendingStopRecRef.current = null;
      }
      if (speechRecRef.current) {
        detachAndAbortRec(speechRecRef.current);
        speechRecRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
        mediaStreamRef.current = null;
      }

      const mySession = ++recSessionIdRef.current;
      setMicHint("");
      setMicLevel(0);
      setSpeakingStarted();
      if (target === "shadow") {
        setShadowResult(null);
      }
      if (target === "roleplay") {
        setRpResult(null);
      }
      if (target === "part2") {
        setPart2Error(null);
      }
      userStoppedRecordingRef.current = false;
      setRecordingFinalizing(false);
      setRecordingTarget(target);
      recordStartRef.current = Date.now();
      recordedTranscriptRef.current = "";

      const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
      const isAppleMobileOrIpad =
        /iPad|iPhone|iPod/i.test(ua) ||
        (/Macintosh/i.test(ua) && typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 1);
      const isDesktopSafari =
        !isAppleMobileOrIpad &&
        /Safari/i.test(ua) &&
        !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua);
      const isAnySafari = isAppleMobileOrIpad || isDesktopSafari;
      const isThirdPartyApple = isAppleMobileOrIpad && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);

      if (isAppleMobileOrIpad) {
        setNativeAudioSessionType("play-and-record");
      }

      const applyRecognizedText = (clean: string) => {
        if (!clean || mySession !== recSessionIdRef.current) return;
        recordedTranscriptRef.current = clean;
        if (target === "part1") setInput(clean);
        else if (target === "part2") setPart2Transcript(clean);
        else if (target === "shadow") setShadowSpoken(clean);
        else if (target === "roleplay") setRpCurrentText(clean);
        else if (target === "part3") setPart3Input(clean);
      };

      const mergeSpeechResults = (results: any, accumulatedFinal: string): string => {
        let sessionFinal = "";
        let interim = "";
        for (let i = 0; i < results.length; i++) {
          const seg = String(results[i]?.[0]?.transcript || "").trim();
          if (!seg) continue;
          if (results[i].isFinal) {
            if (sessionFinal && seg.toLowerCase().startsWith(sessionFinal.toLowerCase())) {
              sessionFinal = seg;
            } else {
              sessionFinal = sessionFinal ? `${sessionFinal} ${seg}` : seg;
            }
          } else {
            if (interim && seg.toLowerCase().startsWith(interim.toLowerCase())) {
              interim = seg;
            } else {
              interim = interim ? `${interim} ${seg}` : seg;
            }
          }
        }
        let sessionCombined = sessionFinal;
        if (interim) {
          if (sessionCombined && interim.toLowerCase().startsWith(sessionCombined.toLowerCase())) {
            sessionCombined = interim;
          } else {
            sessionCombined = sessionCombined ? `${sessionCombined} ${interim}` : interim;
          }
        }
        if (!accumulatedFinal) return sessionCombined.replace(/\s+/g, " ").trim();
        if (!sessionCombined) return accumulatedFinal.replace(/\s+/g, " ").trim();
        if (sessionCombined.toLowerCase().startsWith(accumulatedFinal.toLowerCase())) {
          return sessionCombined.replace(/\s+/g, " ").trim();
        }
        return `${accumulatedFinal} ${sessionCombined}`.replace(/\s+/g, " ").trim();
      };

      const startMediaRecorder = async (): Promise<boolean> => {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices?.getUserMedia ||
          typeof MediaRecorder === "undefined"
        ) {
          return false;
        }
        try {
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
            mediaStreamRef.current = null;
          }
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (userStoppedRecordingRef.current || mySession !== recSessionIdRef.current) {
            stream.getTracks().forEach((tr) => tr.stop());
            return false;
          }
          mediaStreamRef.current = stream;
          const localChunks: Blob[] = [];
          // Safari prefers MP4 without timeslice; Chrome/Edge on Mac & Windows are most reliable with WebM Opus.
          const preferredMimes = isAnySafari
            ? [
                "audio/mp4",
                "audio/mp4;codecs=mp4a.40.2",
                "audio/webm;codecs=opus",
                "audio/webm",
              ]
            : [
                "audio/webm;codecs=opus",
                "audio/webm",
                "audio/mp4",
                "audio/ogg;codecs=opus",
              ];
          const chosenMime =
            typeof MediaRecorder.isTypeSupported === "function"
              ? preferredMimes.find((m) => MediaRecorder.isTypeSupported(m))
              : undefined;
          const recorder = chosenMime
            ? new MediaRecorder(stream, { mimeType: chosenMime })
            : new MediaRecorder(stream);
          mediaRecorderRef.current = recorder;
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) localChunks.push(ev.data);
          };
          recorder.onerror = () => {
            stream.getTracks().forEach((tr) => tr.stop());
            if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
            if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
            if (mySession === recSessionIdRef.current) {
              setRecording(false);
              if (!pendingStopRecRef.current) {
                finishFinalizingSession(mySession, isAppleMobileOrIpad ? 250 : 0);
              }
            }
          };
          recorder.onstop = () => {
            stream.getTracks().forEach((tr) => tr.stop());
            if (mediaStreamRef.current === stream) mediaStreamRef.current = null;
            if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
            if (mySession !== recSessionIdRef.current) return;

            if (localChunks.length > 0) {
              const detectedType =
                localChunks[0]?.type || recorder.mimeType || chosenMime || "audio/mp4";
              const blob = new Blob(localChunks, { type: detectedType });
              if (blob.size > 0) {
                const url = registerBlobUrl(URL.createObjectURL(blob));
                if (target === "part1") {
                  setPendingAudioUrl((prev) => {
                    revokeBlobUrl(prev);
                    return url;
                  });
                } else if (target === "part2") {
                  setPart2AudioUrl((prev) => {
                    revokeBlobUrl(prev);
                    return url;
                  });
                } else if (target === "shadow") {
                  setShadowAudioUrl((prev) => {
                    revokeBlobUrl(prev);
                    return url;
                  });
                } else if (target === "roleplay") {
                  setRpCurrentAudioUrl((prev) => {
                    revokeBlobUrl(prev);
                    return url;
                  });
                }
              } else if (!recordedTranscriptRef.current.trim()) {
                setMicHint(
                  isEn
                    ? "Recorded audio was empty. Please speak for at least 1 second and try again."
                    : "未采集到有效音频，请点击录音后清晰朗读至少 1 秒再停止。"
                );
              }
            } else if (!recordedTranscriptRef.current.trim()) {
              setMicHint(
                isEn
                  ? "Recorded audio was empty. Please speak for at least 1 second and try again."
                  : "未采集到有效音频，请点击录音后清晰朗读至少 1 秒再停止。"
              );
            }

            if (!pendingStopRecRef.current) {
              finishFinalizingSession(mySession, isAppleMobileOrIpad ? 250 : 0);
            }
          };
          // Safari (both iOS/iPadOS and macOS) produces fragmented/corrupt MP4 blobs when passed a timeslice.
          if (isAnySafari) {
            recorder.start();
          } else {
            recorder.start(250);
          }
          return true;
        } catch {
          if (mySession === recSessionIdRef.current) {
            setMicHint(
              isEn
                ? "Microphone permission denied. Please allow mic access or type your response."
                : "未获取到麦克风权限，请在浏览器中允许麦克风或直接打字输入。"
            );
            setRecording(false);
            setRecordingFinalizing(false);
            setRecordingTarget(null);
          }
          return false;
        }
      };

      const startReliableAppleWavRecorder = async (
        unlockedCtx: AudioContext | null
      ): Promise<boolean> => {
        try {
          const handle = await startWebAudioWavRecording({
            audioCtx: unlockedCtx,
            onLevel: (lv) => {
              if (mySession === recSessionIdRef.current && !userStoppedRecordingRef.current) {
                setMicLevel(lv);
              }
            },
            isCancelled: () => userStoppedRecordingRef.current || mySession !== recSessionIdRef.current,
          });
          if (userStoppedRecordingRef.current || mySession !== recSessionIdRef.current) {
            handle.abort();
            return false;
          }
          wavRecorderRef.current = handle;
          return true;
        } catch (err) {
          if (unlockedCtx && unlockedCtx.state !== "closed") {
            void unlockedCtx.close().catch(() => {});
          }
          const errName = (err as { name?: string })?.name || "";
          const errMsg = (err as { message?: string })?.message || "";
          if (errMsg === "RECORDING_CANCELLED") {
            return false;
          }
          if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
            if (mySession === recSessionIdRef.current) {
              setMicHint(
                isEn
                  ? "Microphone permission denied. Please allow microphone access in iPad Settings / browser address bar."
                  : "麦克风权限被拒绝，请在 iPad 浏览器地址栏或系统设置中允许本网站访问麦克风。"
              );
              setNativeAudioSessionType("playback");
              setRecording(false);
              setRecordingFinalizing(false);
              setRecordingTarget(null);
            }
            return false;
          }
          if (errMsg === "MEDIA_DEVICES_UNAVAILABLE") {
            if (mySession === recSessionIdRef.current) {
              setMicHint(
                isEn
                  ? "Microphone API requires HTTPS. Please open this site over HTTPS."
                  : "浏览器未开放麦克风接口（请确认使用 HTTPS 网址打开，且未在无权限的内置浏览器中访问）。"
              );
              setNativeAudioSessionType("playback");
              setRecording(false);
              setRecordingFinalizing(false);
              setRecordingTarget(null);
            }
            return false;
          }
          // Fallback to MediaRecorder if AudioContext itself failed
          return startMediaRecorder();
        }
      };

      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

      // On iPad/iPhone: use rock-solid WebAudio WAV recorder for Chrome/Firefox/Edge (WKWebView has no
      // working SpeechRecognition), when SpeechRec is missing, or when the user chose Audio Recording mode.
      if (isAppleMobileOrIpad && (preferAudioOnlyOnApple || isThirdPartyApple || !SpeechRec)) {
        const unlockedCtx = createUnlockedAudioContext();
        setRecordingFinalizing(true);
        const ok = await startReliableAppleWavRecorder(unlockedCtx);
        if (mySession === recSessionIdRef.current) {
          setRecordingFinalizing(false);
          if (ok) {
            setRecording(true);
          } else {
            setNativeAudioSessionType("playback");
            setRecording(false);
            setRecordingTarget(null);
          }
        }
        return;
      }

      if (isAppleMobileOrIpad && SpeechRec) {
        let accumulatedFinal = "";
        let fallbackTriggered = false;
        let recStarted = false;

        const clearStartupWatchdog = () => {
          if (recStartupTimerRef.current) {
            clearTimeout(recStartupTimerRef.current);
            recStartupTimerRef.current = null;
          }
        };

        const triggerAppleMediaFallback = (rec: any, hintText: string) => {
          if (fallbackTriggered || userStoppedRecordingRef.current || mySession !== recSessionIdRef.current) {
            return;
          }
          fallbackTriggered = true;
          clearStartupWatchdog();
          detachAndAbortRec(rec);
          if (speechRecRef.current === rec) speechRecRef.current = null;
          if (pendingStopRecRef.current === rec) pendingStopRecRef.current = null;
          setMicHint(hintText);
          // Brief pause lets iPadOS release AVAudioSession before WebAudio WAV recorder claims the mic
          setTimeout(() => {
            if (mySession !== recSessionIdRef.current || userStoppedRecordingRef.current) return;
            void startReliableAppleWavRecorder(null).then((ok) => {
              if (mySession !== recSessionIdRef.current) return;
              if (ok) {
                setRecording(true);
              } else {
                setNativeAudioSessionType("playback");
                setRecording(false);
                setRecordingFinalizing(false);
                setRecordingTarget(null);
              }
            });
          }, 200);
        };

        const startAppleSpeechRec = () => {
          try {
            const rec = new SpeechRec();
            rec.lang = accent;
            // On iPadOS Safari, continuous=false is significantly more reliable for single-sentence turns
            rec.continuous = target === "part2";
            rec.interimResults = true;
            rec.onstart = () => {
              if (mySession !== recSessionIdRef.current) return;
              recStarted = true;
              clearStartupWatchdog();
            };
            rec.onaudiostart = () => {
              if (mySession !== recSessionIdRef.current) return;
              recStarted = true;
              clearStartupWatchdog();
            };
            rec.onresult = (e: any) => {
              if (mySession !== recSessionIdRef.current) return;
              recStarted = true;
              clearStartupWatchdog();
              const combined = mergeSpeechResults(e.results, accumulatedFinal);
              applyRecognizedText(combined);
            };
            rec.onerror = (e: any) => {
              if (mySession !== recSessionIdRef.current) return;
              clearStartupWatchdog();
              const err = String(e?.error || "");
              if (err === "aborted" && userStoppedRecordingRef.current) return;
              if (err === "no-speech") {
                if (!userStoppedRecordingRef.current && target === "part2") return;
                setMicHint(
                  isEn
                    ? "No voice detected. Speak clearly closer to the iPad mic, or switch to WAV Audio mode below."
                    : "暂未检测到声音，请靠近 iPad 麦克风清晰朗读，或切换为下方「原声 WAV 录音模式」。"
                );
                return;
              }
              triggerAppleMediaFallback(
                rec,
                isEn
                  ? `Switched to WAV audio recording mode (Safari dictation: ${err || "busy"}).`
                  : `已自动切换为原声 WAV 录音模式（iPad 听写暂不可用：${err || "服务繁忙"}，录完可回放并继续下一轮）。`
              );
            };
            rec.onend = () => {
              if (mySession !== recSessionIdRef.current) return;
              clearStartupWatchdog();
              if (fallbackTriggered) return;
              if (pendingStopRecRef.current === rec) pendingStopRecRef.current = null;
              if (speechRecRef.current === rec) speechRecRef.current = null;

              if (recordedTranscriptRef.current) {
                accumulatedFinal = recordedTranscriptRef.current;
              }
              if (!userStoppedRecordingRef.current && target === "part2" && recStarted) {
                startAppleSpeechRec();
                return;
              }
              const durationSec = recordStartRef.current
                ? Math.max(1, (Date.now() - recordStartRef.current) / 1000)
                : 0;
              setPendingRecordSec(durationSec);
              setRecording(false);

              if (!recordedTranscriptRef.current.trim()) {
                setMicHint(
                  isEn
                    ? "iPad Safari dictation returned empty text. Switch to WAV Audio Recording mode below for 100% reliable recording."
                    : "本次 iPad 实时语音识别未返回文字，建议点击下方「切换为原声 WAV 录音」以稳定录下你的声音。"
                );
              }
              // Hold a short 350ms cooldown so iPadOS Safari fully tears down AVAudioSession before the next tap
              finishFinalizingSession(mySession, 350);
            };

            speechRecRef.current = rec;
            setRecording(true);
            clearStartupWatchdog();
            recStartupTimerRef.current = setTimeout(() => {
              if (
                mySession !== recSessionIdRef.current ||
                recStarted ||
                userStoppedRecordingRef.current ||
                fallbackTriggered
              ) {
                return;
              }
              triggerAppleMediaFallback(
                rec,
                isEn
                  ? "iPad live dictation timed out — switched to WAV Audio Recording mode automatically."
                  : "iPad 实时听写启动超时，已自动切换为「原声 WAV 录音模式」（可直接录音回放）。"
              );
            }, 3500);

            rec.start();
          } catch {
            triggerAppleMediaFallback(
              null,
              isEn
                ? "Recording WAV audio for playback! Speech-to-text is unavailable — you can play back and edit below."
                : "已开启原声 WAV 录音（支持回放）！当前浏览器暂不支持实时转文字，录完可回放并检测。"
            );
          }
        };
        startAppleSpeechRec();
        return;
      }

      const startDesktopSpeechRec = () => {
        if (!SpeechRec || isAppleMobileOrIpad) return false;
        try {
          const rec = new SpeechRec();
          rec.lang = accent;
          rec.continuous = target === "part2";
          rec.interimResults = true;
          rec.onresult = (e: any) => {
            if (mySession !== recSessionIdRef.current) return;
            const combined = mergeSpeechResults(e.results, "");
            applyRecognizedText(combined);
          };
          rec.onerror = (e: any) => {
            if (mySession !== recSessionIdRef.current) return;
            const errCode = String(e?.error || "");
            if (
              errCode === "network" ||
              errCode === "service-not-allowed" ||
              errCode === "audio-capture" ||
              (errCode === "not-allowed" && Boolean(mediaRecorderRef.current))
            ) {
              setMicHint(
                isEn
                  ? "Voice recording active! Live speech-to-text is unavailable on this browser/network — you can play back your recording and type/edit below."
                  : "已开启本地录音（可回放原声）！当前浏览器或网络暂不支持实时转文字，录完可回放并在下方补充文字。"
              );
            }
          };
          rec.onend = () => {
            if (pendingStopRecRef.current === rec) pendingStopRecRef.current = null;
            if (speechRecRef.current === rec) speechRecRef.current = null;
            if (mySession !== recSessionIdRef.current) return;
            if (!mediaRecorderRef.current && userStoppedRecordingRef.current) {
              finishFinalizingSession(mySession, 0);
            }
          };
          speechRecRef.current = rec;
          rec.start();
          return true;
        } catch {
          return false;
        }
      };

      // On desktop macOS Safari, start SpeechRecognition synchronously under the user gesture before awaiting getUserMedia.
      const startedSafariStt = isDesktopSafari ? startDesktopSpeechRec() : false;

      const startedRecorder = await startMediaRecorder();
      if (mySession !== recSessionIdRef.current) return;
      if (!startedRecorder && !startedSafariStt && !SpeechRec) {
        setRecording(false);
        setRecordingFinalizing(false);
        setRecordingTarget(null);
        return;
      }
      if (!startedRecorder && startedSafariStt && !speechRecRef.current) {
        setRecording(false);
        setRecordingFinalizing(false);
        setRecordingTarget(null);
        return;
      }

      setRecording(true);

      if (!isDesktopSafari) {
        if (SpeechRec && !isAppleMobileOrIpad) {
          startDesktopSpeechRec();
        } else if (!SpeechRec) {
          setMicHint(
            isEn
              ? "Recording audio for playback! Speech-to-text is unavailable in this browser — type your text below."
              : "已开启录音（支持回放听自己发音）！当前浏览器不支持自动转文字，可在下方打字配合评分。"
          );
        }
      }
    },
    [
      stopRecording,
      stopReplySpeech,
      clearRecordingTimers,
      detachAndAbortRec,
      finishFinalizingSession,
      setSpeakingStarted,
      accent,
      isEn,
      preferAudioOnlyOnApple,
      registerBlobUrl,
      revokeBlobUrl,
    ]
  );

  // Desktop Spacebar shortcut for quick recording toggle (when not typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (celebrationBlocksShortcutsRef.current) return;
      if (e.code !== "Space" || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      e.preventDefault();
      if (recordingFinalizingRef.current) return;
      if (recording) {
        stopRecording(false);
        return;
      }
      if (activeTab === "part2" && !isXiaoxueStage) {
        if (cuePhase === "idle" || cuePhase === "prep") {
          setCuePhase("speaking");
          setSpeakElapsed(0);
        }
        void startRecording("part2");
      } else if (activeTab === "shadowing" && isRoleplayActive) {
        if (!rpAllRecorded || rpEditingTurnIdx !== null) {
          void startRecording("roleplay");
        }
      } else {
        const target = activeTab === "part1" ? "part1" : "shadow";
        void startRecording(target);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, cuePhase, isXiaoxueStage, isRoleplayActive, rpAllRecorded, rpEditingTurnIdx, recording, startRecording, stopRecording]);

  // Save expression to vocabulary book
  const isPhraseSaved = useCallback(
    (phrase: string) =>
      savedWords.some((w) => w.word.toLowerCase() === phrase.trim().toLowerCase()),
    [savedWords]
  );

  const handleSavePhrase = (phrase: string, meaning: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    addSavedWord({ word: clean, ipa: "", meaning: meaning || (isEn ? "Speaking expression" : "口语地道表达") });
  };

  // --- Tab 1 actions ---
  const startFreeChat = (topicInput?: string) => {
    stopReplySpeech();
    const topic = (topicInput ?? customTopic).trim();
    setActiveFreeTopic(topic);
    setScenarioId("free-custom");
    setMessages([
      {
        role: "ai",
        text: !topic
          ? "Hi! Let's have a free English conversation. What would you like to talk about today?"
          : `Great! Let's talk about "${topic}". Tell me your first thoughts in English!`,
      },
    ]);
    setIdeaKeywords(["in my opinion", "for example", "because", "on the other hand"]);
    setInput("");
    setPendingAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
  };

  const switchTopic = (id: string) => {
    stopReplySpeech();
    const next = trackPart1Topics.find((t) => t.id === id) ?? trackPart1Topics[0];
    if (!next) return;
    setScenarioId(next.id);
    setMessages([{ role: "ai", text: next.opening }]);
    setIdeaKeywords(next.ideaKeywords);
    setInput("");
    setPendingAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
  };

  const sendPart1Message = async () => {
    const content = input.trim();
    if (!content || sending) return;
    if (recording) stopRecording();

    const fluency = analyzeSpeechFluency(content, pendingRecordSec || undefined);
    const attachedAudio = pendingAudioUrl || undefined;
    const nextHistory = messages.map((m) => ({
      role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
      content: m.text,
    }));

    setSpeakingStarted();
    setInput("");
    setPendingAudioUrl(null);
    setPendingRecordSec(0);
    setSending(true);
    setMessages((prev) => [...prev, { role: "user", text: content, audioUrl: attachedAudio, fluency }]);

    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          history: nextHistory,
          stage,
          track,
          mode: "conversation",
          scenarioTitle: isFreeMode
            ? activeFreeTopic || (isEn ? "Free English Conversation" : "自由英文对话")
            : currentTopic.titleEn,
          isFreeMode,
          maxGrade: activeMaxGrade,
          lang: uiLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "ai",
            text: isEn
              ? `AI connection failed: ${localizeApiError(data.error, uiLang, "Check API key")}`
              : `连接 AI 失败：${data.error || "请检查密钥配置"}`,
          },
        ]);
        return;
      }

      if (data.mode === "live" && data.model) setActiveModel(data.model);
      else if (data.mode === "demo") setActiveModel("__demo__");

      if (Array.isArray(data.ideaKeywords) && data.ideaKeywords.length > 0) {
        setIdeaKeywords(data.ideaKeywords);
      }

      setMessages((prev) => [...prev, { role: "ai", text: data.reply, feedback: data.feedback }]);

      recordSpeakingMetric(
        {
          mode: "conversation",
          track,
          wordCount: fluency.wordCount,
          wpm: fluency.wpm,
          fillerCount: fluency.fillerCount,
          fluency: data.feedback?.scores?.fluency,
          lexical: data.feedback?.scores?.lexical,
          grammar: data.feedback?.scores?.grammar,
          overall: data.feedback?.scores?.overall,
        },
        user?.id
      );

      if (fluency.wordCount >= 5) {
        setValidTurns((prev) => {
          const next = prev + 1;
          if (next >= TARGET_CONVERSATION_TURNS) setPart1DoneStored(true);
          return next;
        });
        const topicLabel = isFreeMode
          ? activeFreeTopic || (isEn ? "Free English Conversation" : "自由英文对话")
          : isEn
          ? currentTopic.titleEn
          : currentTopic.title || currentTopic.titleEn;
        const lastAiPrompt =
          [...messages].reverse().find((m) => m.role === "ai")?.text || topicLabel;
        const scoreVal = data.feedback?.scores?.overall;
        setDailyReviewRecords(
          upsertDailyReviewRecord(user?.id, stage, "speaking", {
            id: `p1_${Date.now()}`,
            title: `Part 1 · ${topicLabel}`,
            subtitle: isEn ? "Scenario Q&A" : "情景问答",
            completedAt: getLocalTimeHHMM(),
            summary:
              typeof scoreVal === "number"
                ? isEn
                  ? `Score ${scoreVal}`
                  : `综合 ${scoreVal} 分`
                : isEn
                ? "Valid turn"
                : "有效对话打卡",
            items: [
              {
                prompt: lastAiPrompt,
                userAnswer: content,
                correctAnswer: data.feedback?.upgradedExpression || undefined,
                referenceLabel: isEn ? "Upgraded Expression: " : "地道示范：",
                explanation: data.feedback?.tip || undefined,
                isCorrect: true,
              },
            ],
          })
        );
      }
      speak(data.reply);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          text: isEn
            ? "Network error: unable to reach the AI partner."
            : "网络异常：暂时无法连接 AI 口语伙伴，请稍后重试。",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  // --- Tab 2 actions (Part 2 & 3) ---
  const selectCueCard = (id: string) => {
    stopReplySpeech();
    if (recording) stopRecording();
    const next = trackCueCards.find((c) => c.id === id) ?? trackCueCards[0];
    if (!next) return;
    setCueCardId(next.id);
    setCuePhase("idle");
    setPrepLeft(next.prepSeconds);
    setSpeakElapsed(0);
    setScratchpad("");
    setPart2Transcript("");
    setPart2AudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
    setPart2Feedback(null);
    setPart2Fluency(null);
    setPart2Error(null);
    setPart3Idx(0);
    setPart3Input("");
    setPart3Reply(null);
    setPart3Error(null);
  };

  const pickRandomCueCard = () => {
    if (trackCueCards.length <= 1) return;
    const masteredSet = new Set(cueMasteredIds);
    const unmasteredPool = trackCueCards.filter((c) => c.id !== currentCue.id && !masteredSet.has(c.id));
    const pool = unmasteredPool.length > 0 ? unmasteredPool : trackCueCards.filter((c) => c.id !== currentCue.id);
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    if (chosen) selectCueCard(chosen.id);
  };

  const pickNextUnmasteredCueCard = () => {
    const masteredSet = new Set(cueMasteredIds);
    const next = trackCueCards.find((c) => c.id !== currentCue.id && !masteredSet.has(c.id));
    if (next) selectCueCard(next.id);
  };

  const submitPart2Speech = async () => {
    const content = part2Transcript.trim();
    if (!content || part2Submitting) return;
    if (recording) stopRecording();

    const durationForWpm = pendingRecordSec >= 1.5 ? pendingRecordSec : speakElapsed || undefined;
    const fluency = analyzeSpeechFluency(content, durationForWpm);
    setPart2Fluency(fluency);
    setPart2Submitting(true);
    setPart2Error(null);
    setSpeakingStarted();

    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          stage,
          track,
          mode: "part2",
          scenarioTitle: currentCue.titleEn,
          cuePrompt: currentCue.prompt,
          maxGrade: activeMaxGrade,
          lang: uiLang,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.feedback) {
        setPart2Error(
          localizeApiError(
            data.error,
            uiLang,
            "Scoring failed. Please check your network or AI key and try again.",
            "AI 评分暂时失败，请检查网络或密钥后重试。"
          )
        );
        return;
      }
      setPart2Feedback(data.feedback);
      setCuePhase("review");
      if (data.mode === "live" && data.model) setActiveModel(data.model);
      else if (data.mode === "demo") setActiveModel("__demo__");

      recordSpeakingMetric(
        {
          mode: "part2",
          track,
          wordCount: fluency.wordCount,
          wpm: fluency.wpm,
          fillerCount: fluency.fillerCount,
          fluency: data.feedback?.scores?.fluency,
          lexical: data.feedback?.scores?.lexical,
          grammar: data.feedback?.scores?.grammar,
          overall: data.feedback?.scores?.overall,
        },
        user?.id
      );

      if (fluency.wordCount >= 18) {
        setPart2Completed(true);
        const updatedCue = addMasteredIds("speaking_cue", [currentCue.id], user?.id, trackStage);
        setCueMasteredIds(updatedCue);
        if (user?.id) {
          void upsertCloudMasteredIds(user.id, "speaking_cue", trackStage, [currentCue.id]);
        }
        const scoreVal = data.feedback?.scores?.overall;
        setDailyReviewRecords(
          upsertDailyReviewRecord(user?.id, stage, "speaking", {
            id: `p2_${currentCue.id}`,
            title: `Part 2 · ${isEn ? currentCue.titleEn : currentCue.title || currentCue.titleEn}`,
            subtitle: isEn ? "Cue Card Speech" : "题卡独白陈述",
            completedAt: getLocalTimeHHMM(),
            summary:
              typeof scoreVal === "number"
                ? isEn
                  ? `Score ${scoreVal}`
                  : `综合 ${scoreVal} 分`
                : isEn
                ? "Completed"
                : "已达标",
            items: [
              {
                prompt: currentCue.prompt,
                userAnswer: content,
                correctAnswer: data.feedback?.upgradedExpression || undefined,
                referenceLabel: isEn ? "High-Score Model: " : "高分示范句：",
                explanation: data.feedback?.tip || undefined,
                isCorrect: true,
              },
            ],
          })
        );
      }
      if (data.reply) speak(data.reply);
    } catch {
      setPart2Error(
        isEn
          ? "Network error while contacting AI Examiner. Please retry."
          : "网络异常：暂时无法连接 AI 考官，请稍后重试。"
      );
    } finally {
      setPart2Submitting(false);
    }
  };

  const submitPart3Answer = async () => {
    const content = part3Input.trim();
    if (!content || part3Sending) return;
    if (recording) stopRecording();

    const q = currentCue.part3Questions[part3Idx] || currentCue.part3Questions[0];
    const fluency = analyzeSpeechFluency(content, pendingRecordSec || undefined);
    setPart3Sending(true);
    setPart3Error(null);
    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          history: [{ role: "assistant", content: q }],
          stage,
          track,
          mode: "part3",
          scenarioTitle: currentCue.titleEn,
          maxGrade: activeMaxGrade,
          lang: uiLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPart3Error(
          localizeApiError(data.error, uiLang, "Failed to submit follow-up answer.", "提交追问回答失败，请重试。")
        );
        return;
      }
      setPart3Reply({ reply: data.reply, feedback: data.feedback });
      recordSpeakingMetric(
        {
          mode: "part3",
          track,
          wordCount: fluency.wordCount,
          wpm: fluency.wpm,
          fillerCount: fluency.fillerCount,
          fluency: data.feedback?.scores?.fluency,
          lexical: data.feedback?.scores?.lexical,
          grammar: data.feedback?.scores?.grammar,
          overall: data.feedback?.scores?.overall,
        },
        user?.id
      );
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "speaking", {
          id: `p3_${currentCue.id}_${part3Idx}`,
          title: `Part 3 · ${isEn ? currentCue.titleEn : currentCue.title || currentCue.titleEn}`,
          subtitle: isEn ? "Deep Follow-up" : "深度追问",
          completedAt: getLocalTimeHHMM(),
          summary:
            typeof data.feedback?.scores?.overall === "number"
              ? isEn
                ? `Score ${data.feedback.scores.overall}`
                : `综合 ${data.feedback.scores.overall} 分`
              : isEn
              ? "Follow-up done"
              : "追问完成",
          items: [
            {
              prompt: q,
              userAnswer: content,
              correctAnswer: data.feedback?.upgradedExpression || undefined,
              referenceLabel: isEn ? "Upgraded Expression: " : "地道示范：",
              explanation: data.feedback?.tip || data.reply || undefined,
              isCorrect: true,
            },
          ],
        })
      );
      if (data.reply) speak(data.reply);
    } catch {
      setPart3Error(
        isEn ? "Network error while submitting answer." : "网络异常：提交追问回答失败，请稍后重试。"
      );
    } finally {
      setPart3Sending(false);
    }
  };

  // --- Tab 3 actions (Shadowing) ---
  const currentShadow = shadowingList[Math.min(shadowIdx, Math.max(0, shadowingList.length - 1))];

  // 打开或切换口语模块/对话/跟读/口音时，后台静默预取当前可朗读的全部台词与句子到本地缓存
  useEffect(() => {
    const items: PrefetchTtsItem[] = [];
    const pushSplitText = (text: string, voice: SpeechVoiceRole, dialogueMode: boolean) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const chunks =
        trimmed.length <= 240
          ? [trimmed]
          : (trimmed.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [trimmed])
              .map((s) => s.trim())
              .filter(Boolean);
      for (const c of chunks) {
        items.push({
          text: c,
          accent,
          options: { sentenceMode: true, dialogueMode, voice },
        });
      }
    };

    if (activeTab === "shadowing") {
      if (isRoleplayActive && currentRoleplay?.turns?.length) {
        for (const turn of currentRoleplay.turns) {
          const voice: SpeechVoiceRole = turn.speaker === "student" ? "male" : "female";
          pushSplitText(turn.text, voice, true);
        }
      } else if (shadowingList.length > 0) {
        const startIdx = Math.min(shadowIdx, Math.max(0, shadowingList.length - 1));
        const ordered = [
          ...shadowingList.slice(startIdx),
          ...shadowingList.slice(0, startIdx),
        ].slice(0, 12);
        for (const s of ordered) {
          pushSplitText(s.sentence, "female", false);
        }
      }
    } else if (activeTab === "part1") {
      for (const m of messages) {
        if (m.role === "ai") pushSplitText(m.text, "female", false);
      }
    } else if (activeTab === "part2" && currentCue) {
      pushSplitText(currentCue.prompt, "female", false);
      for (const qText of currentCue.part3Questions || []) {
        pushSplitText(qText, "female", false);
      }
    }

    if (items.length === 0) return;
    return startPrefetchEnglishQueue(items, { batchSize: 2, delayMs: 250 });
  }, [activeTab, isRoleplayActive, currentRoleplay, shadowingList, shadowIdx, messages, currentCue, accent]);
  const [activeShadowWord, setActiveShadowWord] = useState<SavedWord | null>(null);
  const [shadowWordPos, setShadowWordPos] = useState<{
    left: number;
    top: number;
    placement: "above" | "below";
  } | null>(null);

  useEffect(() => {
    if (!activeShadowWord) return;
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest("[data-word-popup='true']") || target?.closest("[data-dashed-word='true']")) {
        return;
      }
      setActiveShadowWord(null);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setActiveShadowWord(null);
    };
    // 折叠屏展开/收起或 iPad 横竖屏旋转时关闭定位查词卡片，防止坐标错位
    const onViewportChange = () => setActiveShadowWord(null);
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
  }, [activeShadowWord]);

  const renderAnnotatedShadowText = useCallback(
    (text: string, keyPrefix: string) => {
      const parts = text.split(/([A-Za-z]+(?:'[A-Za-z]+)?)/g);
      return parts.map((part, idx) => {
        if (!part) return null;
        const lower = part.toLowerCase();
        const entry = SHADOWING_GLOSSARY[lower];
        if (entry) {
          const isActive = activeShadowWord?.word.trim().toLowerCase() === lower;
          return (
            <button
              key={`${keyPrefix}-sw-${idx}`}
              type="button"
              data-dashed-word="true"
              onClick={(e) => {
                setSpeakingStarted();
                if (activeShadowWord?.word.trim().toLowerCase() === lower) {
                  setActiveShadowWord(null);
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
                setShadowWordPos({ left, top, placement });
                setActiveShadowWord({
                  word: lower,
                  ipa: entry.ipa,
                  meaning: entry.meaning,
                });
              }}
              className={`touch-manipulation transition ${
                isActive
                  ? "rounded bg-indigo-100 px-0.5 border-b-2 border-indigo-600 text-indigo-900 font-medium"
                  : "border-b border-dashed border-indigo-400 text-indigo-700 hover:bg-indigo-50"
              }`}
            >
              {part}
            </button>
          );
        }
        return <React.Fragment key={`${keyPrefix}-st-${idx}`}>{part}</React.Fragment>;
      });
    },
    [activeShadowWord, setSpeakingStarted]
  );

  const renderShadowWordCard = () => {
    if (!activeShadowWord) return null;
    const isSaved = savedWords.some(
      (w) => w.word.trim().toLowerCase() === activeShadowWord.word.trim().toLowerCase()
    );
    const meaningText =
      isEn && hasChinese(activeShadowWord.meaning)
        ? stripChineseAnnotations(activeShadowWord.meaning) || "Key vocabulary from shadowing"
        : activeShadowWord.meaning;
    return (
      <>
        {/* Desktop & iPad floating popover anchored right beside the clicked word */}
        <div
          role="dialog"
          aria-label={activeShadowWord.word}
          data-word-popup="true"
          style={
            shadowWordPos
              ? {
                  left: `${shadowWordPos.left}px`,
                  top: `${shadowWordPos.top}px`,
                  transform: shadowWordPos.placement === "above" ? "translateY(-100%)" : undefined,
                }
              : undefined
          }
          className="fixed z-40 hidden w-[min(360px,calc(100vw-24px))] rounded-2xl border border-indigo-200 bg-white/95 p-4 shadow-xl ring-1 ring-indigo-100 backdrop-blur sm:block"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-sans text-lg font-bold text-slate-900">
                  {activeShadowWord.word}
                </strong>
                <button
                  type="button"
                  onClick={() => speakEnglish(activeShadowWord.word, accent, { voice: "female" })}
                  className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100"
                  title={isEn ? "Pronounce word" : "朗读单词"}
                >
                  <Volume2 className="h-4 w-4" />
                </button>
                {activeShadowWord.ipa && (
                  <span className="font-mono text-xs text-gray-500">{activeShadowWord.ipa}</span>
                )}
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
              disabled={isSaved}
              onClick={() => {
                if (isSaved) return;
                addSavedWord(activeShadowWord);
              }}
              className={`inline-flex min-h-[34px] shrink-0 touch-manipulation items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isSaved
                  ? "border border-emerald-500 bg-emerald-50 text-emerald-700"
                  : "bg-gray-900 text-white hover:bg-gray-800"
              }`}
            >
              {isSaved ? (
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

        {/* Mobile floating tooltip card (提示框) */}
        <div
          className="fixed inset-0 z-30 bg-slate-900/15 sm:hidden"
          aria-hidden="true"
          onClick={() => setActiveShadowWord(null)}
        />
        <div
          role="dialog"
          aria-label={activeShadowWord.word}
          data-word-popup="true"
          className="fixed inset-x-3 bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.25rem))] z-40 rounded-2xl border border-indigo-200 bg-white/95 p-3.5 shadow-xl backdrop-blur sm:hidden"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="font-sans text-base font-bold text-slate-900">
                  {activeShadowWord.word}
                </strong>
                {activeShadowWord.ipa && (
                  <span className="font-mono text-xs text-gray-500">{activeShadowWord.ipa}</span>
                )}
              </div>
              <p className="mt-1 text-sm leading-relaxed text-gray-700">{meaningText}</p>
            </div>
            <button
              type="button"
              onClick={() => speakEnglish(activeShadowWord.word, accent, { voice: "female" })}
              className="inline-flex h-9 w-9 shrink-0 touch-manipulation items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600 active:scale-95"
              title={isEn ? "Pronounce word" : "朗读单词"}
            >
              <Volume2 className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isSaved}
              onClick={() => {
                if (isSaved) return;
                addSavedWord(activeShadowWord);
              }}
              className={`inline-flex min-h-[40px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                isSaved
                  ? "border border-emerald-500 bg-emerald-50 text-emerald-700"
                  : "bg-gray-900 text-white active:bg-gray-800"
              }`}
            >
              {isSaved ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>{isEn ? "Saved to Vocab" : "已加入生词本"}</span>
                </>
              ) : (
                <span>{isEn ? "+ Save to Vocab" : "+ 加入生词本"}</span>
              )}
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-gray-400">
            {isEn ? "Tap outside or tap the dashed word again to close" : "点击空白处或再次点击虚线词关闭"}
          </p>
        </div>
      </>
    );
  };

  const jumpToShadowIdx = (nextIdx: number) => {
    stopReplySpeech();
    if (recording) stopRecording();
    setShadowIdx(nextIdx);
    setShadowSpoken("");
    setActiveShadowWord(null);
    setShadowAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
    setShadowResult(null);
  };

  const pickRandomShadow = () => {
    if (shadowingList.length <= 1) return;
    const masteredSet = new Set(shadowMasteredIds);
    const unmasteredIndices = shadowingList
      .map((s, idx) => (idx !== shadowIdx && !masteredSet.has(s.id) ? idx : -1))
      .filter((idx) => idx >= 0);
    if (unmasteredIndices.length > 0) {
      jumpToShadowIdx(unmasteredIndices[Math.floor(Math.random() * unmasteredIndices.length)]);
      return;
    }
    let next = shadowIdx;
    while (next === shadowIdx) {
      next = Math.floor(Math.random() * shadowingList.length);
    }
    jumpToShadowIdx(next);
  };

  const jumpToNextUnmasteredShadow = () => {
    if (shadowingList.length === 0) return;
    const masteredSet = new Set(shadowMasteredIds);
    for (let offset = 1; offset <= shadowingList.length; offset++) {
      const idx = (shadowIdx + offset) % shadowingList.length;
      if (!masteredSet.has(shadowingList[idx].id)) {
        jumpToShadowIdx(idx);
        return;
      }
    }
  };

  const evaluateShadowing = () => {
    if (!currentShadow) return;
    if (recording) stopRecording();
    const spoken = shadowSpoken.trim();
    const fluency = analyzeSpeechFluency(spoken, pendingRecordSec || undefined);
    const isAudioOnly = !spoken && Boolean(shadowAudioUrl);
    const match = spoken
      ? scoreShadowingMatch(currentShadow.sentence, spoken)
      : { score: isAudioOnly ? requiredShadowThreshold : 0, matchedCount: 0, totalCount: 0, missedWords: [] };

    setShadowResult({ ...match, wpm: fluency.wpm, audioOnlyFallback: isAudioOnly });
    setSpeakingStarted();

    recordSpeakingMetric(
      {
        mode: "shadowing",
        track,
        wordCount: fluency.wordCount,
        wpm: fluency.wpm,
        fillerCount: fluency.fillerCount,
        shadowScore: match.score,
      },
      user?.id
    );

    if (match.score >= requiredShadowThreshold) {
      setShadowPassedIds((prev) => {
        const next = prev.includes(currentShadow.id) ? prev : [...prev, currentShadow.id];
        if (next.length >= Math.min(TARGET_SHADOWING_LINES, Math.max(1, shadowingList.length))) {
          setShadowDoneStored(true);
        }
        return next;
      });
      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "speaking", {
          id: `shadow_${currentShadow.id}`,
          title: isXiaoxueStage
            ? isEn
              ? "Shadowing Passed"
              : "影子跟读达标"
            : isEn
            ? "Roleplay Practice Passed"
            : "角色对练达标",
          subtitle: formatOralUnitBadge(currentShadow.unitBadge, uiLang),
          completedAt: getLocalTimeHHMM(),
          summary: isEn ? `Match ${match.score}%` : `匹配度 ${match.score}%`,
          items: [
            {
              prompt: currentShadow.sentence,
              userAnswer: spoken || (isEn ? "(Voice recording submitted)" : "（已提交跟读录音）"),
              correctAnswer: currentShadow.sentence,
              explanation: isEn ? currentShadow.tipEn : currentShadow.tip,
              isCorrect: true,
            },
          ],
        })
      );
      if (!currentShadow.id.startsWith("handoff-")) {
        const updatedShadow = addMasteredIds("speaking_shadow", [currentShadow.id], user?.id, trackStage);
        setShadowMasteredIds(updatedShadow);
        if (user?.id) {
          void upsertCloudMasteredIds(user.id, "speaking_shadow", trackStage, [currentShadow.id]);
        }
      }
    }
  };

  // --- Roleplay Dialogue Practice Actions (Junior & High School) ---
  const resetRoleplayProgress = useCallback(() => {
    stopReplySpeech();
    if (recording || recordingFinalizing) stopRecording(true);
    setRpStep(0);
    setRpEditingTurnIdx(null);
    setRpCurrentText("");
    setActiveShadowWord(null);
    setRpCurrentAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
    setRpResponses((prev) => {
      Object.values(prev).forEach((r) => revokeBlobUrl(r.audioUrl));
      return {};
    });
    setRpResult(null);
  }, [recording, recordingFinalizing, stopRecording, stopReplySpeech, revokeBlobUrl]);

  useEffect(() => {
    if (rpCategoryFilter !== "all" && !availableRpCategories.includes(rpCategoryFilter)) {
      setRpCategoryFilter("all");
    }
  }, [availableRpCategories, rpCategoryFilter]);

  useEffect(() => {
    setRpDialogueIdx(0);
    resetRoleplayProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, activeRpGradeFilter, rpCategoryFilter]);

  const selectRoleplayIdx = (nextIdx: number) => {
    resetRoleplayProgress();
    setRpDialogueIdx(nextIdx);
  };

  const pickRandomRoleplay = () => {
    if (roleplayDialogues.length <= 1) return;
    const masteredSet = new Set(shadowMasteredIds);
    const unmastered = roleplayDialogues
      .map((d, idx) => (idx !== rpDialogueIdx && !masteredSet.has(d.id) ? idx : -1))
      .filter((idx) => idx >= 0);
    if (unmastered.length > 0) {
      selectRoleplayIdx(unmastered[Math.floor(Math.random() * unmastered.length)]);
      return;
    }
    let next = rpDialogueIdx;
    while (next === rpDialogueIdx) {
      next = Math.floor(Math.random() * roleplayDialogues.length);
    }
    selectRoleplayIdx(next);
  };

  const startRedoRoleplayTurn = (turnIdx: number) => {
    stopReplySpeech();
    if (recording || recordingFinalizing) stopRecording(true);
    setRpEditingTurnIdx(turnIdx);
    setRpCurrentText(rpResponses[turnIdx]?.text || "");
    setRpCurrentAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
    setRpResult(null);
  };

  const cancelRedoRoleplayTurn = () => {
    stopReplySpeech();
    if (recording || recordingFinalizing) stopRecording(true);
    setRpEditingTurnIdx(null);
    setRpCurrentText("");
    setRpCurrentAudioUrl((prev) => {
      revokeBlobUrl(prev);
      return null;
    });
  };

  const confirmRoleplayTurn = () => {
    if (rpEffectiveTurnIdx < 0) return;
    if (recording || recordingFinalizing) stopRecording(true);
    const cleanText = rpCurrentText.trim();
    if (!cleanText && !rpCurrentAudioUrl) return;

    const isEditing = rpEditingTurnIdx !== null;
    const savedTurnIdx = rpEffectiveTurnIdx;
    setRpResponses((prev) => {
      if (rpCurrentAudioUrl && prev[savedTurnIdx]?.audioUrl && prev[savedTurnIdx]?.audioUrl !== rpCurrentAudioUrl) {
        revokeBlobUrl(prev[savedTurnIdx].audioUrl);
      }
      return {
        ...prev,
        [savedTurnIdx]: {
          text: cleanText,
          audioUrl: rpCurrentAudioUrl || (isEditing ? prev[savedTurnIdx]?.audioUrl : undefined),
          durationSec: pendingRecordSec || prev[savedTurnIdx]?.durationSec || undefined,
        },
      };
    });
    setRpCurrentText("");
    setRpCurrentAudioUrl(null);
    setPendingRecordSec(0);
    setSpeakingStarted();
    setRpResult(null);

    if (isEditing) {
      setRpEditingTurnIdx(null);
      return;
    }

    const nextStep = rpStep + 1;
    setRpStep(nextStep);

    const nextAiTurn = currentRoleplay.turns[savedTurnIdx + 1];
    if (nextAiTurn && nextAiTurn.speaker === "ai") {
      setNativeAudioSessionType("playback");
      primeAudioPlaybackForIOS();
      setTimeout(() => {
        speak(nextAiTurn.text, shadowRate, "female", true);
      }, 280);
    }
  };

  const evaluateRoleplayDialogue = () => {
    if (!rpAllRecorded || rpEditingTurnIdx !== null || rpStudentTurnIndices.length === 0) return;
    if (recording || recordingFinalizing) stopRecording(true);

    const turnScores: Array<{
      turnIdx: number;
      score: number;
      missedWords: string[];
      audioOnlyFallback?: boolean;
    }> = [];
    let totalWords = 0;
    let totalWpm = 0;
    let wpmCount = 0;

    for (const turnIdx of rpStudentTurnIndices) {
      const targetTurn = currentRoleplay.turns[turnIdx];
      const resp = rpResponses[turnIdx];
      const spoken = resp?.text?.trim() || "";
      const isAudioOnly = !spoken && Boolean(resp?.audioUrl);
      const fluency = analyzeSpeechFluency(spoken, resp?.durationSec);
      totalWords += fluency.wordCount;
      if (fluency.wpm > 0) {
        totalWpm += fluency.wpm;
        wpmCount += 1;
      }
      const match = spoken
        ? scoreShadowingMatch(targetTurn.text, spoken)
        : { score: isAudioOnly ? requiredShadowThreshold : 0, matchedCount: 0, totalCount: 0, missedWords: [] };
      turnScores.push({
        turnIdx,
        score: match.score,
        missedWords: match.missedWords,
        audioOnlyFallback: isAudioOnly,
      });
    }

    const overallScore = Math.round(
      turnScores.reduce((acc, t) => acc + t.score, 0) / Math.max(1, turnScores.length)
    );
    const avgWpm = wpmCount > 0 ? Math.round(totalWpm / wpmCount) : 0;
    const passedCount = turnScores.filter((t) => t.score >= requiredShadowThreshold).length;
    const allTurnsPassed = turnScores.length > 0 && passedCount === turnScores.length;

    setRpResult({ overallScore, avgWpm, passed: allTurnsPassed, passedCount, turnScores });
    setSpeakingStarted();

    recordSpeakingMetric(
      {
        mode: "shadowing",
        track,
        wordCount: totalWords,
        wpm: avgWpm,
        fillerCount: 0,
        shadowScore: overallScore,
      },
      user?.id
    );

    if (allTurnsPassed) {
      const newTurnIds = rpStudentTurnIndices.map((idx) => `${currentRoleplay.id}-t${idx}`);
      setShadowPassedIds((prev) => {
        const merged = Array.from(new Set([...prev, ...newTurnIds]));
        if (merged.length >= TARGET_SHADOWING_LINES) {
          setShadowDoneStored(true);
        }
        return merged;
      });

      setDailyReviewRecords(
        upsertDailyReviewRecord(user?.id, stage, "speaking", {
          id: `roleplay_${currentRoleplay.id}`,
          title: isEn
            ? `Roleplay Practice · ${currentRoleplay.titleEn}`
            : `角色对练 · ${currentRoleplay.title}`,
          subtitle: formatOralUnitBadge(currentRoleplay.unitBadge, uiLang),
          completedAt: getLocalTimeHHMM(),
          summary: isEn ? `All lines ≥${requiredShadowThreshold}% (Avg ${overallScore}%)` : `每句均达 ${requiredShadowThreshold}%+（均分 ${overallScore}%）`,
          items: rpStudentTurnIndices.map((turnIdx, idx) => {
            const targetTurn = currentRoleplay.turns[turnIdx];
            const resp = rpResponses[turnIdx];
            return {
              prompt:
                !isEn && targetTurn.zh
                  ? `${targetTurn.text}（${targetTurn.zh}）`
                  : targetTurn.text,
              userAnswer:
                resp?.text?.trim() ||
                (isEn ? "(Voice recording submitted)" : "（已提交跟读录音）"),
              correctAnswer: targetTurn.text,
              explanation:
                idx === 0
                  ? isEn
                    ? currentRoleplay.tipEn
                    : currentRoleplay.tip
                  : undefined,
              isCorrect: true,
            };
          }),
        })
      );

      const updatedShadow = addMasteredIds("speaking_shadow", [currentRoleplay.id], user?.id, trackStage);
      setShadowMasteredIds(updatedShadow);
      if (user?.id) {
        void upsertCloudMasteredIds(user.id, "speaking_shadow", trackStage, [currentRoleplay.id]);
      }
    }
  };

  // Overall track mastery metrics (ID-based so future additions never affect completed items)
  const cueMasteredSet = useMemo(() => new Set(cueMasteredIds), [cueMasteredIds]);
  const cueTotalCount = trackCueCards.length;
  const cueDoneCount = useMemo(
    () => trackCueCards.filter((c) => cueMasteredSet.has(c.id)).length,
    [trackCueCards, cueMasteredSet]
  );
  const cuePct = cueTotalCount > 0 ? Math.round((cueDoneCount / cueTotalCount) * 100) : 0;
  const filteredCueDoneCount = cueDoneCount;
  const visibleCueCards = useMemo(
    () => (onlyUnmasteredCue ? trackCueCards.filter((c) => !cueMasteredSet.has(c.id)) : trackCueCards),
    [onlyUnmasteredCue, trackCueCards, cueMasteredSet]
  );

  // 空闲状态下打开题卡时，若当前默认题卡已练过且开启了隐藏已练，则自动定位到第一道未练题卡
  useEffect(() => {
    if (
      onlyUnmasteredCue &&
      cuePhase === "idle" &&
      !part2Transcript.trim() &&
      !part2Feedback &&
      visibleCueCards.length > 0 &&
      cueMasteredSet.has(currentCue.id)
    ) {
      const next = visibleCueCards[0];
      setCueCardId(next.id);
      setPrepLeft(next.prepSeconds);
    }
  }, [onlyUnmasteredCue, cuePhase, part2Transcript, part2Feedback, visibleCueCards, cueMasteredSet, currentCue.id]);

  const shadowMasteredSet = useMemo(() => new Set(shadowMasteredIds), [shadowMasteredIds]);
  const shadowTotalCount = shadowingList.length;
  const shadowDoneCount = useMemo(
    () => shadowingList.filter((s) => shadowMasteredSet.has(s.id)).length,
    [shadowingList, shadowMasteredSet]
  );
  const shadowPct = shadowTotalCount > 0 ? Math.round((shadowDoneCount / shadowTotalCount) * 100) : 0;
  const filteredShadowDoneCount = shadowDoneCount;

  const speakingBankIds = useMemo(
    () => getSpeakingBankIds(stage, activeMaxGrade),
    [stage, activeMaxGrade]
  );
  const speakingBankComplete = useMemo(() => {
    if (speakingBankIds.totalCount <= 0) return false;
    const cueDone = speakingBankIds.cueIds.every((id) => cueMasteredSet.has(id));
    const shadowDone = speakingBankIds.shadowIds.every((id) => shadowMasteredSet.has(id));
    return cueDone && shadowDone;
  }, [speakingBankIds, cueMasteredSet, shadowMasteredSet]);

  const handleResetSpeakingBank = useCallback(async () => {
    stopReplySpeech();
    stopRecording(true);
    setSpeakingPracticeAnyway(false);
    if (activeMaxGrade !== undefined) {
      const nextCue = removeMasteredIds("speaking_cue", speakingBankIds.cueIds, user?.id, trackStage);
      const nextShadow = removeMasteredIds(
        "speaking_shadow",
        speakingBankIds.shadowIds,
        user?.id,
        trackStage
      );
      setCueMasteredIds(nextCue);
      setShadowMasteredIds(nextShadow);
      if (user?.id) {
        await Promise.all([
          clearCloudMasteredItemIds(user.id, "speaking_cue", trackStage, speakingBankIds.cueIds),
          clearCloudMasteredItemIds(user.id, "speaking_shadow", trackStage, speakingBankIds.shadowIds),
        ]);
      }
    } else {
      resetMasteredIds("speaking_cue", user?.id, trackStage);
      resetMasteredIds("speaking_shadow", user?.id, trackStage);
      setCueMasteredIds([]);
      setShadowMasteredIds([]);
      if (user?.id) {
        await Promise.all([
          clearCloudMasteredIds(user.id, "speaking_cue", trackStage),
          clearCloudMasteredIds(user.id, "speaking_shadow", trackStage),
        ]);
      }
    }
  }, [
    user?.id,
    trackStage,
    activeMaxGrade,
    speakingBankIds.cueIds,
    speakingBankIds.shadowIds,
    stopReplySpeech,
    stopRecording,
  ]);

  const showSpeakingBankCompletion =
    speakingMasteryReady && speakingBankComplete && !speakingPracticeAnyway;

  const {
    grandOpen,
    allFiveMastered,
    closeGrandCelebration,
    openGrandCelebration,
    handleReplayModule,
    handleReplayAllFive,
  } = useBankCelebration({
    module: "speaking",
    userId: user?.id,
    stage,
    activeGradeLevel: activeMaxGrade,
    loading: !speakingMasteryReady,
    totalCount: speakingBankIds.totalCount,
    isBankComplete: speakingBankComplete,
    onResetModule: handleResetSpeakingBank,
  });

  celebrationBlocksShortcutsRef.current = grandOpen || showSpeakingBankCompletion;

  const shadowDailyTarget = Math.min(TARGET_SHADOWING_LINES, Math.max(1, shadowingList.length));
  const part1DoneToday = part1DoneStored || validTurns >= TARGET_CONVERSATION_TURNS;
  const part2DoneToday = part2Completed;
  const shadowDoneToday = shadowDoneStored || shadowPassedIds.length >= shadowDailyTarget;
  const requiredPartsCount = isXiaoxueStage ? 2 : 3;
  const completedSubtasksCount =
    (part1DoneToday ? 1 : 0) +
    (!isXiaoxueStage && part2DoneToday ? 1 : 0) +
    (shadowDoneToday ? 1 : 0);
  const checkinReady = isXiaoxueStage
    ? part1DoneToday && shadowDoneToday
    : part1DoneToday && part2DoneToday && shadowDoneToday;

  // Persist today's 3-part check-in progress per account and mark overall AI Speaking done ONLY when all 3 parts pass
  useEffect(() => {
    if (!dailyPartsReady) return;
    writeDailySpeakingParts(user?.id, {
      date: getTodayDateStr(),
      validTurns,
      part1Done: part1DoneToday,
      part2Done: part2DoneToday,
      shadowPassedIds,
      shadowDone: shadowDoneToday,
    });
    if (checkinReady) {
      setSpeakingDone(true);
    }
  }, [
    dailyPartsReady,
    user?.id,
    validTurns,
    part1DoneToday,
    part2DoneToday,
    shadowPassedIds,
    shadowDoneToday,
    checkinReady,
    setSpeakingDone,
  ]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="mx-auto flex min-h-full w-full min-w-0 max-w-6xl flex-col px-3.5 py-4 pb-8 sm:px-6 sm:py-6">
      {/* Top Bar: Back + Accent + Strict Check-in Status */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="hidden min-h-[36px] touch-manipulation items-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 md:inline-flex"
          >
            {isEn ? "← Dashboard" : "← 返回首页"}
          </Link>

          {stage === "ielts" && (
            <span className="inline-flex min-h-[34px] items-center rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700">
              {isEn ? "IELTS Track" : "雅思 IELTS 进阶"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <DailyCompletedReview
            records={dailyReviewRecords}
            moduleLabelZh="口语练习"
            moduleLabelEn="Speaking"
          />

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              checkinReady
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {checkinReady
              ? isEn
                ? `Today's Speaking Complete (${requiredPartsCount}/${requiredPartsCount})`
                : `今日口语打卡已完成（${requiredPartsCount}/${requiredPartsCount}）`
              : isEn
              ? `Daily Check-in: ${completedSubtasksCount}/${requiredPartsCount} parts done`
              : `今日口语打卡：${completedSubtasksCount}/${requiredPartsCount} 项已达标`}
          </span>
        </div>
      </div>

      {showSpeakingBankCompletion ? (
        <BankCompletionCard
          module="speaking"
          totalCount={speakingBankIds.totalCount}
          onReplay={handleReplayModule}
          onIncludeMastered={() => setSpeakingPracticeAnyway(true)}
          includeMasteredLabel={isEn ? "Continue Free Chat & Review" : "继续自由对话 / 复习口语"}
          reviewSlot={
            <DailyCompletedReview
              records={dailyReviewRecords}
              moduleLabelZh="口语练习"
              moduleLabelEn="Speaking"
              buttonVariant="prominent"
            />
          }
          allFiveMastered={allFiveMastered}
          onOpenGrand={openGrandCelebration}
          className="my-2"
        />
      ) : (
        <>
      {/* Tab Mode Switcher (2 tabs for Primary School, 3 tabs for Junior/High/IELTS) */}
      <div
        className={`mb-4 grid min-w-0 gap-1.5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-1.5 sm:gap-2 ${
          isXiaoxueStage ? "grid-cols-2" : "grid-cols-3"
        }`}
      >
        {[
          {
            id: "part1" as const,
            label: isEn ? "Part 1 - Scenario Q&A" : "Part 1 - 情景问答",
            sub: isEn ? "AI Coach + Idea Bank" : "教材话题 · 灵感关键词",
            done: part1DoneToday,
            progress: isEn
              ? `${Math.min(validTurns, TARGET_CONVERSATION_TURNS)}/${TARGET_CONVERSATION_TURNS} turns`
              : `${Math.min(validTurns, TARGET_CONVERSATION_TURNS)}/${TARGET_CONVERSATION_TURNS} 轮`,
          },
          ...(!isXiaoxueStage
            ? [
                {
                  id: "part2" as const,
                  label: isEn ? "Part 2 - Cue Card" : "Part 2 - 题卡陈述",
                  sub: isEn ? "60s Prep + Timed Speech" : "60秒构思 · 计时独白",
                  done: part2DoneToday,
                  progress: isEn ? "0/1 card" : "0/1 题",
                },
              ]
            : []),
          {
            id: "shadowing" as const,
            label: isXiaoxueStage
              ? isEn
                ? "Part 2 - Shadowing"
                : "Part 2 - 影子跟读"
              : isEn
              ? "Part 3 - Roleplay Practice"
              : "Part 3 - 角色对练",
            sub: isXiaoxueStage
              ? isEn
                ? "Listen, Record & Imitate"
                : "原声录音模仿 · 跟读达标"
              : isRoleplayStage
              ? isEn
                ? `Roleplay Dialogues · ${requiredShadowThreshold}%+ per line`
                : `情景角色对练 · 每句需达 ${requiredShadowThreshold}%+`
              : isEn
              ? `Voice Practice · ${requiredShadowThreshold}%+ per line`
              : `高阶原声对练 · 每句需达 ${requiredShadowThreshold}%+`,
            done: shadowDoneToday,
            progress: isEn
              ? `${Math.min(shadowPassedIds.length, shadowDailyTarget)}/${shadowDailyTarget} lines`
              : `${Math.min(shadowPassedIds.length, shadowDailyTarget)}/${shadowDailyTarget} 句`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              stopReplySpeech();
              if (recording || recordingFinalizing) stopRecording(true);
              setActiveTab(tab.id);
            }}
            className={`min-w-0 rounded-xl px-2 py-2 text-left transition sm:px-4 sm:py-2.5 ${
              activeTab === tab.id
                ? tab.done
                  ? "bg-white text-gray-900 shadow-sm ring-1 ring-emerald-300"
                  : "bg-white text-gray-900 shadow-sm ring-1 ring-indigo-200"
                : tab.done
                ? "bg-emerald-50/70 text-gray-800 hover:bg-emerald-50"
                : "text-gray-600 hover:bg-white/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-semibold sm:text-sm">{tab.label}</span>
              {tab.done ? (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{isEn ? "Done" : "已达标"}</span>
                </span>
              ) : (
                <span className="rounded-full bg-gray-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-gray-600">
                  {tab.progress}
                </span>
              )}
            </div>
            <div className="mt-0.5 hidden text-[11px] text-gray-400 sm:block">{tab.sub}</div>
          </button>
        ))}
      </div>

      {/* ================= TAB 1: PART 1 / SCENARIO CHAT ================= */}
      {activeTab === "part1" && (
        <div className="flex flex-1 flex-col gap-3">
          {/* Kid-friendly Chinese Usage Guide + Check-in Requirement for Part 1 */}
          <div
            className={`rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 text-xs text-emerald-950 transition-all ${
              showPart1Guide ? "py-3" : "py-2"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowPart1Guide((v) => !v)}
              aria-expanded={showPart1Guide}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 font-semibold text-emerald-800">
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>
                  {isEn
                    ? "Usage Guide & Check-in Rule (AI Conversation)"
                    : "使用说明与今日打卡要求（情景问答 · AI 对话）"}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                {showPart1Guide ? (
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
            {showPart1Guide && (
              <div className="mt-2.5 space-y-2">
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-emerald-700">
                      {isEn ? "1. Pick or Customize a Topic" : "① 选话题或自定义"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {stage === "ielts"
                        ? isEn
                          ? "Choose an IELTS topic on the left, or enter any custom subject at the top to start a free English chat."
                          : "在左侧选雅思话题，或在顶部输入任何想聊的主题开始自由英文对话。"
                        : isEn
                        ? "Choose a curriculum topic on the left, or enter any custom subject at the top to start a free English chat."
                        : "在左侧选教材话题，或在顶部输入任何想聊的主题开始自由英文对话。"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-emerald-700">
                      {isEn ? "2. Speak or Use Idea Phrases" : "② 开口录音或借灵感词"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isEn
                        ? "Tap the mic button to speak (or press Space on desktop). Click the yellow Idea Bank if you need phrase starters."
                        : "点左下角麦克风开口说（桌面可按空格键），卡壳时可点黄色「灵感词库」拼出完整英文句子再发送。"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-emerald-700">
                      {isEn ? "3. Review Upgrades & Save" : "③ 看润色 + 存好词"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isEn
                        ? "After each turn, AI gives instant corrections, idiomatic upgrades, and follow-up questions. Save useful phrases with one click."
                        : "每轮发送后，AI 会即时纠错、给地道升阶表达并追问，好短语可一键存入「我的生词本」。"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    {isEn ? (
                      <>
                        <strong>Daily Check-in Rule: </strong>
                        Complete <strong>{TARGET_CONVERSATION_TURNS} valid turns</strong> (at least <strong>5 English words</strong> per turn) to pass this part.{" "}
                        {isXiaoxueStage ? (
                          <strong>Both tabs (Scenario Q&amp;A &amp; Shadowing)</strong>
                        ) : (
                          <strong>All 3 tabs (Scenario Q&amp;A, Cue Card, Roleplay Practice)</strong>
                        )}{" "}
                        must pass to mark today&apos;s Speaking check-in complete.
                      </>
                    ) : (
                      <>
                        <strong>今日最低打卡要求：</strong>
                        完成 <strong>{TARGET_CONVERSATION_TURNS} 轮有效对话</strong>（每轮英文回答不少于 <strong>5 个单词</strong>），即可点亮本项「已达标」。
                        {isXiaoxueStage ? (
                          <strong>情景问答、影子跟读 2 项全部达标后</strong>
                        ) : (
                          <strong>情景问答、题卡陈述、角色对练 3 项全部达标后</strong>
                        )}
                        ，今日 AI 对话学习进度才会显示已完成。
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:grid lg:h-[min(760px,calc(100dvh-230px))] lg:min-h-[540px] lg:grid-cols-[235px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[290px_minmax(0,1fr)]">
          {/* Topic Picker */}
          <aside className="min-w-0 shrink-0 border-b border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-b-0">
            <div className="mb-3 rounded-xl border border-indigo-200 bg-white p-3">
              <button
                onClick={() => startFreeChat(customTopic)}
                className={`w-full text-left ${isFreeMode ? "text-indigo-700" : "text-gray-900"}`}
              >
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                  {isEn ? "✨ Free Topic" : "✨ 自由/自定义话题"}
                </span>
                <div className="mt-1 text-xs font-semibold">
                  {isEn ? "Open Conversation" : "自由输入任何想聊的话题"}
                </div>
              </button>
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && startFreeChat()}
                  placeholder={
                    isEn
                      ? "e.g. Weekend / Pets"
                      : stage === "xiaoxue"
                      ? "如：我的宠物 / 周末去公园"
                      : "如：中考志愿 / 喜欢的运动"
                  }
                  className="h-10 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-base outline-none focus:border-indigo-500 sm:h-9 sm:text-xs"
                />
                <button
                  onClick={() => startFreeChat()}
                  className="h-9 shrink-0 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  {isEn ? "Go" : "开始"}
                </button>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-2 lg:overflow-visible lg:pb-0">
              {trackPart1Topics.map((tp) => (
                <button
                  key={tp.id}
                  onClick={() => switchTopic(tp.id)}
                  className={`w-56 shrink-0 rounded-xl border p-3 text-left transition sm:w-64 lg:w-full ${
                    !isFreeMode && tp.id === currentTopic.id
                      ? "border-indigo-500 bg-white shadow-sm"
                      : "border-gray-200 bg-white/75 hover:bg-white"
                  }`}
                >
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                    {formatOralUnitBadge(tp.unitBadge, uiLang)}
                  </span>
                  <div className="mt-1.5 text-xs font-semibold text-gray-900">
                    {tp.titleEn}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-gray-500">
                    {isEn ? tp.descriptionEn : tp.description}
                  </p>
                </button>
              ))}
            </div>
          </aside>

          {/* Chat Pane */}
          <section className="flex min-h-[52dvh] min-w-0 flex-1 flex-col lg:min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 sm:px-5">
              <div>
                <div className="text-[11px] font-semibold text-indigo-600">
                  {isFreeMode
                    ? isEn
                      ? "AI Speaking Partner"
                      : "AI 自由英语伙伴"
                    : isEn
                    ? currentTopic.roleEn
                    : currentTopic.role}
                </div>
                <h1 className="text-sm font-semibold text-gray-900 sm:text-base">
                  {isFreeMode
                    ? activeFreeTopic || (isEn ? "Free Conversation" : "自由英文对话")
                    : currentTopic.titleEn}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden rounded-md bg-gray-100 px-2 py-1 text-[11px] text-gray-500 lg:inline">
                  {isEn ? "Tip: Press Space to record" : "桌面快捷键：空格键开始/停止录音"}
                </span>
                {activeModel && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    {activeModel === "__demo__" ? (isEn ? "Demo" : "演示模式") : activeModel}
                  </span>
                )}
              </div>
            </div>

            <div ref={chatScrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
              {messages.map((m, i) => (
                <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-full break-words rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-xl ${
                      m.role === "user"
                        ? "bg-gray-900 text-white"
                        : "border border-gray-200 bg-[#f7f7f8] font-serif text-gray-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span>{m.text}</span>
                      {m.role === "ai" && (
                        <button
                          onClick={() => speak(m.text)}
                          className="shrink-0 rounded-full border border-gray-200 bg-white p-1.5 text-gray-600 hover:text-indigo-600"
                          title={isEn ? "Listen" : "朗读"}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {m.role === "user" && (m.audioUrl || m.fluency) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/15 pt-2 text-[11px] text-gray-300">
                        {m.fluency && (
                          <>
                            <span>{m.fluency.wordCount} words</span>
                            <span>·</span>
                            <span>{m.fluency.wpm} WPM</span>
                            {m.fluency.fillerCount > 0 && (
                              <span className="text-amber-300">· {m.fluency.fillerCount} fillers</span>
                            )}
                          </>
                        )}
                        {m.audioUrl && (
                          <audio controls playsInline src={m.audioUrl} className="mt-1 h-10 w-full max-w-[260px]" />
                        )}
                      </div>
                    )}
                  </div>

                  {m.feedback && (
                    <div className="mt-2 w-full max-w-xl rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs text-gray-700">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                          <Sparkles className="h-3.5 w-3.5" />
                          {isEn ? `AI Coach · ${m.feedback.clarity}` : `AI 润色评估 · ${m.feedback.clarity}`}
                        </span>
                        {m.feedback.scores && (
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-gray-700">
                              {isEn ? "Flu" : "流利"} {m.feedback.scores.fluency}
                            </span>
                            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-gray-700">
                              {isEn ? "Lex" : "词汇"} {m.feedback.scores.lexical}
                            </span>
                            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-gray-700">
                              {isEn ? "Gra" : "语法"} {m.feedback.scores.grammar}
                            </span>
                          </div>
                        )}
                      </div>
                      <p className="leading-relaxed">{m.feedback.tip}</p>
                      <div className="mt-2 rounded-lg bg-white px-3 py-2 font-serif text-gray-900">
                        <span className="font-sans text-[11px] font-semibold text-gray-400">
                          {isEn ? "Upgraded: " : "地道示范："}
                        </span>
                        {m.feedback.upgradedExpression}
                      </div>
                      {m.feedback.keyPhrase && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-100 bg-white/80 px-3 py-1.5">
                          <div>
                            <span className="font-semibold text-indigo-700">
                              {m.feedback.keyPhrase.phrase}
                            </span>
                            <span className="ml-2 text-gray-500">{m.feedback.keyPhrase.meaning}</span>
                          </div>
                          <button
                            onClick={() =>
                              handleSavePhrase(
                                m.feedback!.keyPhrase!.phrase,
                                m.feedback!.keyPhrase!.meaning
                              )
                            }
                            disabled={isPhraseSaved(m.feedback.keyPhrase.phrase)}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-700"
                          >
                            {isPhraseSaved(m.feedback.keyPhrase.phrase) ? (
                              <>
                                <Check className="h-3 w-3" />
                                {isEn ? "Saved" : "已存生词本"}
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3 w-3" />
                                {isEn ? "Save Phrase" : "存入生词本"}
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {sending && (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-gray-200 bg-[#f7f7f8] px-4 py-3 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                  <span>{isEn ? "AI Examiner is responding..." : "AI 考官正在点评并准备追问..."}</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Sticky Bottom Bar: Idea Bank + Recorder + Input */}
            <div className="sticky bottom-0 border-t border-gray-200 bg-[#f7f7f8] px-3.5 py-3 sm:px-5 sm:py-3.5">
              {ideaKeywords.length > 0 && (
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <Lightbulb className="h-3.5 w-3.5" />
                    {isEn ? "Idea Bank:" : "灵感词库（点击拼入）："}
                  </span>
                  {ideaKeywords.map((kw, idx) => (
                    <button
                      key={idx}
                      onClick={() =>
                        setInput((prev) => (prev.trim() ? `${prev.trim()} ${kw} ` : `${kw} `))
                      }
                      className="rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-700"
                    >
                      + {kw}
                    </button>
                  ))}
                </div>
              )}

              {pendingAudioUrl && (
                <div className="mb-2 flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs text-gray-600">
                  <span className="font-medium text-indigo-700">
                    {isEn ? "Your recording:" : "刚录制的语音（可先回放听发音）："}
                  </span>
                  <audio key={pendingAudioUrl} controls playsInline src={pendingAudioUrl} className="h-10 min-w-0 flex-1" />
                </div>
              )}

              {micHint && <p className="mb-2 text-xs text-amber-700">{micHint}</p>}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => void startRecording("part1")}
                  className={`inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                    recording && recordingTarget === "part1"
                      ? "animate-pulse border-rose-500 bg-rose-600 text-white"
                      : "border-gray-300 bg-white text-gray-800 hover:border-indigo-400 hover:text-indigo-700"
                  }`}
                >
                  {recording && recordingTarget === "part1" ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>{isEn ? "Stop" : "停止"}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" />
                      <span className="hidden sm:inline">{isEn ? "Record" : "录音"}</span>
                    </>
                  )}
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendPart1Message()}
                  placeholder={
                    recording && recordingTarget === "part1"
                      ? isEn
                        ? "Recording your English..."
                        : "正在录音并识别你的英文..."
                      : isEn
                      ? "Speak with mic or type your own sentence..."
                      : "按左侧麦克风开口说，或用上方灵感词组织英文句子..."
                  }
                  className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 text-base outline-none focus:border-indigo-500 sm:text-sm"
                />

                <button
                  onClick={() => void sendPart1Message()}
                  disabled={!input.trim() || sending}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  <span className="hidden sm:inline">{isEn ? "Send" : "发送"}</span>
                </button>
              </div>
            </div>
          </section>
        </div>
        </div>
      )}

      {/* ================= TAB 2: PART 2 & 3 CUE CARDS ================= */}
      {!isXiaoxueStage && activeTab === "part2" && (
        <div className="space-y-4">
          {/* Kid-friendly Chinese Usage Guide for Cue Cards */}
          <div
            className={`rounded-2xl border border-indigo-200 bg-indigo-50/60 px-4 text-xs text-indigo-950 transition-all ${
              showPart2Guide ? "py-3" : "py-2"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowPart2Guide((v) => !v)}
              aria-expanded={showPart2Guide}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 font-semibold text-indigo-800">
                <HelpCircle className="h-4 w-4 shrink-0" />
                <span>
                  {isEn
                    ? "Usage Guide & Check-in Rule (Cue Cards)"
                    : "使用说明与今日打卡要求（题卡陈述）"}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
                {showPart2Guide ? (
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
            {showPart2Guide && (
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                  <div className="font-semibold text-indigo-700">
                    {isEn ? "1. Pick a Cue Card" : "① 选一张题卡"}
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-600">
                    {isEn
                      ? "Choose a topic from the left list (or click Random Card) and read the prompt and its 4 bullet points."
                      : "在左侧选题目（或点「随机抽一题」），看懂英文题干和 4 个要讲的小要点。"}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                  <div className="font-semibold text-indigo-700">
                    {isEn ? "2. 60s Keyword Notes" : "② 60 秒列关键词"}
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-600">
                    {isEn ? (
                      <>
                        Click Start 60s Prep and jot down <strong>3–5 keywords</strong> on the scratchpad (or tap suggested phrases) instead of full sentences.
                      </>
                    ) : (
                      <>
                        点「开始 60 秒构思」，在左侧草稿纸上<strong>只记 3–5 个关键词</strong>（也可点黄色短语一键加入），不用写整篇文章。
                      </>
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                  <div className="font-semibold text-indigo-700">
                    {isEn ? "3. Record Your Speech" : "③ 开口录音独白"}
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-600">
                    {isEn
                      ? "Click Start Recording and speak continuously in English for 45–90 seconds using your notes. You can also type or edit if speech-to-text misses words."
                      : stage === "ielts"
                      ? "点「开始录音陈述」，看着关键词连续用英文说 45–90 秒（像雅思 Part 2 独白陈述）。若未自动转字，也可手动补充。"
                      : "点「开始录音陈述」，看着关键词连续用英文说 45–90 秒（像中考/课堂短文陈述）。若未自动转字，也可手动补充。"}
                  </p>
                </div>
                <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                  <div className="font-semibold text-indigo-700">
                    {isEn ? "4. AI Score & Follow-up" : "④ AI 评分 + 追问"}
                  </div>
                  <p className="mt-0.5 text-[11px] text-gray-600">
                    {isEn ? (
                      <>
                        Submit for instant AI scoring on <strong>Fluency, Lexical, and Grammar</strong>, a high-score model sentence, and Part 3 follow-up questions.
                      </>
                    ) : (
                      <>
                        点「提交陈述」，AI 会给出<strong>流利度/词汇/语法</strong>三维打分与高分示范句，并解锁 3 道深度追问继续练。
                      </>
                    )}
                  </p>
                </div>
              </div>
            )}
            {showPart2Guide && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  {isEn ? (
                    <>
                      <strong>Daily Check-in Rule: </strong>
                      Submit <strong>1 cue card speech</strong> (at least <strong>18 English words</strong>) and receive AI feedback to pass this part.{" "}
                      <strong>All 3 tabs (Scenario Q&amp;A, Cue Card, Roleplay Practice)</strong> must pass to mark today&apos;s Speaking check-in complete.
                    </>
                  ) : (
                    <>
                      <strong>今日最低打卡要求：</strong>
                      提交 <strong>1 次题卡陈述</strong>并获得 AI 评分，陈述内容不少于 <strong>18 个英文单词</strong>，即可点亮本项「已达标」。
                      <strong>情景问答、题卡陈述、角色对练 3 项全部达标后</strong>，今日 AI 对话学习进度才会显示已完成。
                    </>
                  )}
                </span>
              </div>
            )}
          </div>

          {/* Overall Cue Card Mastery Progress Bar (Synced per Account) */}
          <div className="rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-gray-900">
                  {isEn
                    ? `Overall Cue Card Progress: ${cueDoneCount} / ${cueTotalCount} (${cuePct}%)`
                    : `题卡总进度：已练 ${cueDoneCount} / ${cueTotalCount} 题（剩余 ${Math.max(0, cueTotalCount - cueDoneCount)} 题 · ${cuePct}%）`}
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  {user?.id ? (isEn ? "Cloud Synced" : "账号云端已同步") : isEn ? "Saved Locally" : "本地保存"}
                </span>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={onlyUnmasteredCue}
                  onChange={(e) => setOnlyUnmasteredCue(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
                />
                <span>
                  {isEn
                    ? `Hide completed (${filteredCueDoneCount})` 
                    : `隐藏已练题目（已隐藏 ${filteredCueDoneCount} 题）`}
                </span>
              </label>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${cuePct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-gray-500">
              {isEn
                ? "Progress is saved per card ID for your account — future question additions will keep all completed cards intact."
                : "进度按题目独立编号永久绑定当前账号保存，后续新增题库不会影响已学记录。"}
            </p>
          </div>

          <div className="grid min-w-0 gap-4 lg:grid-cols-[245px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)]">
            {/* Cue Card Selector */}
            <aside className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <h2 className="truncate text-xs font-semibold text-gray-800">
                    {isHighStage
                      ? isEn
                        ? onlyUnmasteredCue
                          ? "Pending High School"
                          : "High School Cards"
                        : onlyUnmasteredCue
                        ? "高中待练题卡"
                        : "高中题卡库"
                      : track === "pep9"
                      ? isEn
                        ? onlyUnmasteredCue
                          ? "Pending Cards"
                          : "Junior Cards"
                        : onlyUnmasteredCue
                        ? "初中待练题卡"
                        : "初中题卡库"
                      : track === "xiaoxue"
                      ? isEn
                        ? onlyUnmasteredCue
                          ? "Pending Primary"
                          : "Primary Cards"
                        : onlyUnmasteredCue
                        ? "小学待练题卡"
                        : "小学题卡库"
                      : isEn
                      ? onlyUnmasteredCue
                        ? "Pending IELTS"
                        : "IELTS Cards"
                      : onlyUnmasteredCue
                      ? "雅思待练题卡"
                      : "雅思题卡库"}
                  </h2>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-gray-200/80 px-2 py-0.5 font-mono text-[11px] font-medium text-gray-600">
                    {onlyUnmasteredCue
                      ? `${visibleCueCards.length}/${trackCueCards.length}`
                      : `${visibleCueCards.length}`}
                  </span>
                </div>
                <button
                  onClick={pickRandomCueCard}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-50"
                >
                  <Shuffle className="h-3 w-3 shrink-0" />
                  <span>{isEn ? "Random" : "随机抽题"}</span>
                </button>
              </div>


              <div className="flex gap-2 overflow-x-auto pb-1 lg:max-h-[560px] lg:block lg:space-y-2 lg:overflow-y-auto lg:pr-1 lg:pb-0">
                {visibleCueCards.length === 0 ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center text-xs text-emerald-800">
                    <p className="font-semibold">
                      {isEn ? "All cards in this filter are completed!" : "当前筛选下的题卡已全部练完！"}
                    </p>
                    <button
                      onClick={() => setOnlyUnmasteredCue(false)}
                      className="mt-2 rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      {isEn ? "Show All Cards" : "显示全部已练题卡"}
                    </button>
                  </div>
                ) : (
                  visibleCueCards.map((card, idx) => {
                    const isDone = cueMasteredSet.has(card.id);
                    return (
                      <button
                        key={card.id}
                        onClick={() => selectCueCard(card.id)}
                        className={`w-60 shrink-0 rounded-xl border p-3 text-left transition lg:w-full ${
                          card.id === currentCue.id
                            ? "border-indigo-500 bg-white shadow-sm ring-1 ring-indigo-100"
                            : isDone
                            ? "border-emerald-200 bg-emerald-50/40 hover:bg-white"
                            : "border-gray-200 bg-white/80 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                            {formatOralUnitBadge(card.unitBadge, uiLang)}
                          </span>
                          <div className="flex items-center gap-1">
                            {isDone && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                <Check className="h-2.5 w-2.5" />
                                {isEn ? "Done" : "已练"}
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-gray-400">#{idx + 1}</span>
                          </div>
                        </div>
                        <div className="mt-1.5 text-xs font-semibold text-gray-900">
                          {card.titleEn}
                        </div>
                        <div className="mt-1 text-[11px] text-gray-500">
                          {isEn
                            ? `Prep ${card.prepSeconds}s · Speak ${card.speakTargetSeconds}s`
                            : `构思 ${card.prepSeconds}秒 · 建议讲 ${card.speakTargetSeconds}秒`}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Active Cue Card Studio */}
            <div className="min-w-0 space-y-4">
              <div className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                      {formatOralUnitBadge(currentCue.unitBadge, uiLang)}
                    </span>
                    {cueMasteredSet.has(currentCue.id) && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isEn
                          ? onlyUnmasteredCue
                            ? "Completed · Removed from pending list"
                            : "Completed"
                          : onlyUnmasteredCue
                          ? "已完成 · 已自动移出左侧待练列表"
                          : "已完成"}
                      </span>
                    )}
                    {cueMasteredSet.has(currentCue.id) && visibleCueCards.length > 0 && (
                      <button
                        type="button"
                        onClick={pickNextUnmasteredCueCard}
                        className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      >
                        {isEn ? "Next unpracticed →" : "下一道未练题 →"}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => speak(currentCue.prompt)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      {isEn ? "Read Prompt" : "朗读题干"}
                    </button>
                    {cuePhase === "idle" && (
                      <button
                        onClick={() => {
                          setPrepLeft(currentCue.prepSeconds);
                          setCuePhase("prep");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {isEn ? "Start 60s Prep" : "开始 60 秒构思倒计时"}
                      </button>
                    )}
                    {cuePhase === "prep" && (
                      <button
                        onClick={() => {
                          setCuePhase("speaking");
                          setSpeakElapsed(0);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        {isEn
                          ? `Prep ${formatTimer(prepLeft)} · Speak Now →`
                          : `构思中 ${formatTimer(prepLeft)} · 直接开讲 →`}
                      </button>
                    )}
                    {cuePhase === "speaking" && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 font-mono text-xs font-semibold text-rose-700">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTimer(speakElapsed)} / {formatTimer(currentCue.speakTargetSeconds)}
                      </span>
                    )}
                  </div>
                </div>

                <h2 className="min-w-0 break-words font-serif text-lg font-bold text-gray-900">{currentCue.prompt}</h2>
                {!isEn && currentCue.promptZh && (
                  <p className="mt-1 text-xs font-medium text-indigo-700/90">{currentCue.promptZh}</p>
                )}
                <p className="mt-2.5 text-xs text-gray-500">
                  {isEn ? "You should say:" : "你的陈述应尽量涵盖以下 4 个要点："}
                </p>
                <ul className="mt-2 space-y-1.5 pl-4 text-sm text-gray-700">
                  {currentCue.bullets.map((b, i) => (
                    <li key={i} className="list-disc">
                      {b}
                    </li>
                  ))}
                </ul>

                {/* Idea Bank Keywords */}
                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-3">
                  <span className="text-[11px] font-semibold text-amber-700">
                    {isEn ? "Key Phrases (click to add to notes):" : "可用加分短语（点击加入草稿纸）："}
                  </span>
                  {currentCue.ideaKeywords.map((kw, i) => (
                    <button
                      key={i}
                      onClick={() =>
                        setScratchpad((prev) => (prev.trim() ? `${prev.trim()} · ${kw}` : kw))
                      }
                      className="rounded-full border border-amber-200 bg-amber-50/50 px-2.5 py-0.5 text-[11px] text-amber-900 hover:bg-amber-100"
                    >
                      + {kw}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scratchpad + Recording Area */}
              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <div className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                  <label className="mb-1.5 block text-xs font-semibold text-gray-700">
                    {isEn ? "Prep Scratchpad (Keywords Only)" : "60 秒构思草稿纸（只写关键词）"}
                  </label>
                  <textarea
                    rows={5}
                    value={scratchpad}
                    onChange={(e) => setScratchpad(e.target.value)}
                    placeholder={
                      isEn
                        ? "Jot 3–5 bullet keywords to structure your story..."
                        : "快速写下 3-5 个英文关键词：When / Where / Feeling / Result..."
                    }
                    className="w-full min-w-0 rounded-xl border border-gray-200 bg-[#f7f7f8] p-3 text-base outline-none focus:border-indigo-500 sm:text-sm"
                  />
                </div>

                <div className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-gray-700">
                      {isEn ? "Your Speech Recording & Transcript" : "你的陈述录音与文本"}
                    </label>
                    <button
                      onClick={() => {
                        if (cuePhase === "idle" || cuePhase === "prep") {
                          setCuePhase("speaking");
                          setSpeakElapsed(0);
                        }
                        void startRecording("part2");
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        recording && recordingTarget === "part2"
                          ? "animate-pulse bg-rose-600 text-white"
                          : "bg-gray-900 text-white hover:bg-gray-800"
                      }`}
                    >
                      {recording && recordingTarget === "part2" ? (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          {isEn ? "Stop Recording" : "结束录音"}
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          {isEn ? "Record Speech" : "开始录音陈述"}
                        </>
                      )}
                    </button>
                  </div>

                  <textarea
                    rows={4}
                    value={part2Transcript}
                    onChange={(e) => setPart2Transcript(e.target.value)}
                    placeholder={
                      isEn
                        ? "Your spoken English will appear here (or type/edit manually)..."
                        : "录音转写文本会显示在这里（若当前网络未自动转写，可直接输入你刚说的内容）..."
                    }
                    className="w-full rounded-xl border border-gray-200 p-3 text-base outline-none focus:border-indigo-500 sm:text-sm"
                  />

                  {micHint && <p className="mt-1.5 text-[11px] text-amber-700">{micHint}</p>}

                  {part2AudioUrl && (
                    <audio key={part2AudioUrl} controls playsInline src={part2AudioUrl} className="mt-2 h-10 w-full" />
                  )}

                  {part2Error && (
                    <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {part2Error}
                    </p>
                  )}

                  <button
                    onClick={() => void submitPart2Speech()}
                    disabled={!part2Transcript.trim() || part2Submitting}
                    className="mt-2.5 w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    {part2Submitting
                      ? isEn
                        ? "Scoring your speech..."
                        : "AI 考官评分中..."
                      : isEn
                      ? stage === "ielts"
                        ? "Submit Speech for Band Score & Feedback"
                        : "Submit Speech for Score & Feedback"
                      : "提交陈述 · 获取三维评分与 Part 3 追问"}
                  </button>
                </div>
              </div>

              {/* Part 2 Score Report + Part 3 Follow-up */}
              {part2Feedback && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-indigo-900">
                        {isEn ? "AI Examiner Evaluation" : "AI 考官三维评估报告"}
                      </h3>
                      {part2Fluency && (
                        <span className="rounded-full bg-white px-3 py-1 font-mono text-xs text-gray-700">
                          {part2Fluency.wordCount} words · {part2Fluency.wpm} WPM · {part2Fluency.fillerCount} fillers
                        </span>
                      )}
                    </div>

                    {part2Feedback.scores && (
                      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {[
                          { label: isEn ? "Overall" : "综合参考", val: part2Feedback.scores.overall },
                          { label: isEn ? "Fluency" : "流利度", val: part2Feedback.scores.fluency },
                          { label: isEn ? "Lexical" : "词汇丰富度", val: part2Feedback.scores.lexical },
                          { label: isEn ? "Grammar" : "语法准确度", val: part2Feedback.scores.grammar },
                        ].map((s) => (
                          <div key={s.label} className="rounded-xl border border-indigo-100 bg-white p-3 text-center">
                            <div className="text-[11px] text-gray-500">{s.label}</div>
                            <div className="mt-0.5 font-mono text-lg font-bold text-indigo-700">{s.val.toFixed(1)}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-sm leading-relaxed text-gray-800">{part2Feedback.tip}</p>
                    <div className="mt-3 rounded-xl bg-white p-3 font-serif text-sm text-gray-900">
                      <span className="font-sans text-xs font-semibold text-gray-400">
                        {isEn ? "High-Score Model Sentence: " : "高分示范句："}
                      </span>
                      {part2Feedback.upgradedExpression}
                    </div>
                    {part2Fluency && part2Fluency.wordCount < 18 && !part2DoneToday && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        {isEn
                          ? `Your speech has ${part2Fluency.wordCount} words. Speak at least 18 English words and resubmit to count toward today's check-in.`
                          : `本次陈述共 ${part2Fluency.wordCount} 词（未满 18 词最低打卡要求），请补充展开后再提交即可点亮「题卡陈述已达标」。`}
                      </div>
                    )}
                  </div>

                  {/* Part 3 Deep Discussion */}
                  {currentCue.part3Questions.length > 0 && (
                  <div className="rounded-2xl border border-violet-200 bg-white p-5 shadow-sm">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-700">
                        {isEn
                          ? `Part 3 Deep Follow-up (${part3Idx + 1}/${currentCue.part3Questions.length})`
                          : `Part 3 深度追问（${part3Idx + 1}/${currentCue.part3Questions.length}）`}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => speak(currentCue.part3Questions[part3Idx])}
                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setPart3Idx((i) => (i + 1) % currentCue.part3Questions.length);
                            setPart3Input("");
                            setPart3Reply(null);
                            setPart3Error(null);
                          }}
                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                        >
                          {isEn ? "Next Q" : "换一题"}
                        </button>
                      </div>
                    </div>
                    <p className="mb-3 font-serif text-base font-semibold text-gray-900">
                      {currentCue.part3Questions[part3Idx]}
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => void startRecording("part3")}
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                          recording && recordingTarget === "part3"
                            ? "border-rose-500 bg-rose-600 text-white"
                            : "border-gray-200 bg-white text-gray-700"
                        }`}
                      >
                        <Mic className="h-4 w-4" />
                      </button>
                      <input
                        type="text"
                        value={part3Input}
                        onChange={(e) => setPart3Input(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && void submitPart3Answer()}
                        placeholder={isEn ? "Answer the Part 3 question..." : "尝试用正反对比或因果论证回答追问..."}
                        className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-base outline-none focus:border-violet-500 sm:text-sm"
                      />
                      <button
                        onClick={() => void submitPart3Answer()}
                        disabled={!part3Input.trim() || part3Sending}
                        className="h-10 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-40"
                      >
                        {part3Sending ? "..." : isEn ? "Reply" : "提交"}
                      </button>
                    </div>
                    {part3Error && (
                      <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                        {part3Error}
                      </p>
                    )}
                    {part3Reply && (
                      <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50/50 p-3 text-xs text-gray-800">
                        <p className="font-serif text-sm text-gray-900">{part3Reply.reply}</p>
                        {part3Reply.feedback && (
                          <p className="mt-1.5 text-violet-800">{part3Reply.feedback.tip}</p>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: SHADOWING STUDIO ================= */}
      {activeTab === "shadowing" && (isRoleplayActive || currentShadow) && (
        <div className="space-y-4">
          {/* Kid-friendly Chinese Usage Guide for Shadowing */}
          <div
            className={`rounded-2xl border border-sky-200 bg-sky-50/60 px-4 text-xs text-sky-950 transition-all ${
              showShadowGuide ? "py-3" : "py-2"
            }`}
          >
            <button
              type="button"
              onClick={() => setShowShadowGuide((v) => !v)}
              aria-expanded={showShadowGuide}
              className="flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 font-semibold text-sky-800">
                <BookOpen className="h-4 w-4 shrink-0" />
                <span>
                  {isXiaoxueStage
                    ? isEn
                      ? "Usage Guide & Check-in Rule (Shadowing)"
                      : "使用说明与今日打卡要求（影子跟读）"
                    : isEn
                    ? "Usage Guide & Check-in Rule (Roleplay Practice)"
                    : "使用说明与今日打卡要求（角色对练）"}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-medium text-sky-700">
                {showShadowGuide ? (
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
            {showShadowGuide && (
              <div className="mt-2.5 space-y-2">
                <p className="text-[11px] leading-relaxed text-sky-900/90">
                  {isRoleplayActive ? (
                    isEn ? (
                      <>
                        <strong>Roleplay Practice</strong> puts you inside real-life scenarios (daily life, travel, hotel, study, and business). AI plays one role and speaks first; you record your reply turn by turn until the whole conversation finishes, and <strong>every single line must reach {requiredShadowThreshold}%+</strong> to pass.
                      </>
                    ) : (
                      <>
                        <strong>角色对练</strong>模拟真实生活、旅游、酒店、学习与商务场景：AI 扮演对话搭档先说一句，你必须录制下一句回应并推进剧情，<strong>整段对话全部录完</strong>后统一检测，且<strong>每一句都必须达到 {requiredShadowThreshold}% 以上</strong>才算通关（未达标的句子支持单独「重录这句」）。
                      </>
                    )
                  ) : isXiaoxueStage ? (
                    isEn ? (
                      <>
                        <strong>Shadowing</strong> means closely imitating native pronunciation, word stress, linking, and intonation to build both <strong>spoken fluency</strong> and <strong>listening speed</strong>.
                      </>
                    ) : (
                      <>
                        <strong>影子跟读（Shadowing）</strong>就是像“影子”一样紧跟原声模仿发音、重音、连读和升降调，是同时提升<strong>英语口音</strong>和<strong>听力反应速度</strong>的黄金训练法。
                      </>
                    )
                  ) : isEn ? (
                    <>
                      <strong>Roleplay Practice (Listening Import)</strong> lets you practice sentences imported from Listening. Each line requires <strong>{requiredShadowThreshold}%+ match</strong> to pass.
                    </>
                  ) : (
                    <>
                      <strong>角色对练（精听联动）</strong>支持逐句跟读从听力精听导入的对话原句，每句匹配度需达到 <strong>{requiredShadowThreshold}% 及以上</strong>才算过关。
                    </>
                  )}
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-sky-700">
                      {isRoleplayActive
                        ? isEn
                          ? "1. Listen to AI Partner"
                          : "① 听搭档说上一句"
                        : isEn
                        ? "1. Listen & Read Tip"
                        : "① 听原声 + 看连读提示"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isRoleplayActive ? (
                        isEn ? (
                          <>Listen to AI&apos;s line first (adjust <code className="rounded bg-gray-100 px-1">0.8x/1.0x</code> speed anytime) and get into character.</>
                        ) : (
                          <>先听 AI 搭档说上一句（可随时调 <code className="rounded bg-gray-100 px-1">0.8x/1.0x</code> 语速），理解语境并准备回应。</>
                        )
                      ) : isEn ? (
                        <>
                          Click Listen Native first (switch to <code className="rounded bg-gray-100 px-1">0.8x</code> if needed) and check the yellow stress & linking tip.
                        </>
                      ) : (
                        <>
                          先点「1. 听原声示范」（不熟可点右上角切 <code className="rounded bg-gray-100 px-1">0.8x</code> 慢速），对照黄色提示听清哪里重读、哪里连读。
                        </>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-sky-700">
                      {isRoleplayActive
                        ? isEn
                          ? "2. Record Turn by Turn"
                          : "② 逐轮录音回应（支持盲说）"
                        : isEn
                        ? "2. Record & Compare"
                        : "② 录音模仿 + 回放对比"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isRoleplayActive ? (
                        isEn ? (
                          <>Record your line and tap Confirm to unlock AI&apos;s next reply. Toggle <strong>Blind Mode</strong> to hide English text for a real speaking challenge!</>
                        ) : (
                          <>录制你的下一句后点「确认进入下一轮」，AI 会自动接话；进阶可开启<strong>「遮盖英文 · 盲说挑战」</strong>，只看中文和关键词脱稿说！</>
                        )
                      ) : isEn ? (
                        <>
                          Click Record and speak aloud, then play back <strong>your own recording</strong> to compare with the native voice.
                        </>
                      ) : (
                        <>
                          点「2. 录音跟读」大声模仿一遍，录完点击下方播放器<strong>听自己的原声</strong>，对比和示范音哪里不一样。
                        </>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5 leading-relaxed">
                    <div className="font-semibold text-sky-700">
                      {isRoleplayActive
                        ? isEn
                          ? `3. Every Line ≥ ${requiredShadowThreshold}%`
                          : `③ 每句均达 ${requiredShadowThreshold}%+ 通关`
                        : isEn
                        ? `3. Score ${requiredShadowThreshold}%+ (5 Lines)`
                        : `③ 检测过关（每句 ${requiredShadowThreshold}%+）`}
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-600">
                      {isRoleplayActive ? (
                        isEn ? (
                          <>Finish <strong>all turns</strong> to unlock match checking. <strong>Every line</strong> must reach <strong>{requiredShadowThreshold}%+</strong> — redo any failed line individually!</>
                        ) : (
                          <>完成<strong>全部轮次</strong>后解锁检测，<strong>每一句均需达到 {requiredShadowThreshold}%+</strong> 才算通关；未达标的句子可点「重录这句」单独补录！</>
                        )
                      ) : isEn ? (
                        <>
                          Click Check Match to highlight missed words. Reach <strong>{requiredShadowThreshold}%+</strong> to pass a line; finish <strong>5 lines</strong> to pass today&apos;s check-in.
                        </>
                      ) : (
                        <>
                          点「3. 检测匹配度」，系统会标出疑似漏读词，达到 <strong>{requiredShadowThreshold}% 及以上</strong>即过关；当天练完 <strong>5 句</strong>即点亮本项「已达标」。
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    {isEn ? (
                      <>
                        <strong>Daily Check-in Rule: </strong>
                        Pass <strong>{TARGET_SHADOWING_LINES} lines</strong> with <strong>every spoken line ≥ {requiredShadowThreshold}%</strong> (finishing 1–2 full roleplay dialogues counts all student turns).{" "}
                        {isXiaoxueStage ? (
                          <strong>Both tabs (Scenario Q&amp;A &amp; Shadowing)</strong>
                        ) : (
                          <strong>All 3 tabs (Scenario Q&amp;A, Cue Card, Roleplay Practice)</strong>
                        )}{" "}
                        must pass to mark today&apos;s Speaking check-in complete.
                      </>
                    ) : (
                      <>
                        <strong>今日最低打卡要求：</strong>
                        累计完成 <strong>{TARGET_SHADOWING_LINES} 句</strong>检测且<strong>每句匹配度均达 {requiredShadowThreshold}% 及以上</strong>（完成 1–2 段完整角色对练即可累计达标；若网络不支持自动转文字，录完原声后点检测也计为达标），即可点亮本项「已达标」。
                        {isXiaoxueStage ? (
                          <strong>情景问答、影子跟读 2 项全部达标后</strong>
                        ) : (
                          <strong>情景问答、题卡陈述、角色对练 3 项全部达标后</strong>
                        )}
                        ，今日 AI 对话学习进度才会显示已完成。
                      </>
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {isRoleplayActive ? (
            <div className="space-y-4">
              {/* Roleplay Overall Progress Bar */}
              {(() => {
                const rpTotal = rpGradePool.length;
                const rpDone = rpGradePool.filter((d) => shadowMasteredSet.has(d.id)).length;
                const rpPct = rpTotal > 0 ? Math.round((rpDone / rpTotal) * 100) : 0;
                return (
                  <div className="rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-gray-900">
                          {isEn
                            ? `Roleplay Practice Progress: ${rpDone} / ${rpTotal} dialogues (${rpPct}%)`
                            : `角色对练总进度：已通关 ${rpDone} / ${rpTotal} 段（${rpPct}%）`}
                        </span>
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {isEn
                            ? `Pass Rule: Every line ≥ ${requiredShadowThreshold}%`
                            : `通关标准：每句 ≥ ${requiredShadowThreshold}%`}
                        </span>
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          {user?.id ? (isEn ? "Cloud Synced" : "账号云端已同步") : isEn ? "Saved Locally" : "本地保存"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={pickRandomRoleplay}
                        className="inline-flex min-h-[38px] touch-manipulation items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        <span>{isEn ? "Random Dialogue" : "随机换一段"}</span>
                      </button>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${rpPct}%` }}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Category Filters */}
              <div className="rounded-2xl border border-gray-200 bg-[#f7f7f8] px-3 py-2.5 sm:px-4 sm:py-3">
                <div className="flex flex-nowrap items-center justify-start gap-1.5 overflow-x-auto pb-0.5 [-webkit-overflow-scrolling:touch] sm:flex-wrap sm:overflow-visible sm:pb-0">
                  {stage === "ielts" && (
                    <span className="inline-flex min-h-[40px] shrink-0 items-center rounded-lg bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 sm:min-h-[38px] md:min-h-[40px]">
                      {isEn
                        ? `IELTS Roleplay Bank (${baseRoleplayPool.length})`
                        : `雅思高阶角色对练库（共 ${baseRoleplayPool.length} 段）`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setRpCategoryFilter("all")}
                    className={`min-h-[40px] shrink-0 touch-manipulation whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition sm:min-h-[38px] md:min-h-[40px] md:px-3.5 ${
                      rpCategoryFilter === "all"
                        ? "bg-gray-900 text-white shadow-sm"
                        : "bg-white text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {isEn ? "All Topics" : "全部场景"}
                  </button>
                  {availableRpCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setRpCategoryFilter(cat)}
                      className={`min-h-[40px] shrink-0 touch-manipulation whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition sm:min-h-[38px] md:min-h-[40px] md:px-3.5 ${
                        rpCategoryFilter === cat
                          ? "bg-gray-900 text-white shadow-sm"
                          : "bg-white text-gray-600 hover:bg-gray-100"
                      }`}
                    >
                      {isEn ? DIALOGUE_CATEGORY_META[cat].labelEn : DIALOGUE_CATEGORY_META[cat].labelZh}
                    </button>
                  ))}
                </div>
              </div>

              {/* Active Multi-Turn Roleplay Dialogue Card */}
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 md:p-6">
                {/* Header: Badges, Roles, Speed & Blind Challenge Toggle */}
                <div className="mb-4 flex flex-col gap-3 border-b border-gray-100 pb-4 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(() => {
                        const activeBadge = formatRoleplayBadge(
                          currentRoleplay.unitBadge,
                          currentRoleplay.category
                        );
                        const catLabel = isEn
                          ? DIALOGUE_CATEGORY_META[currentRoleplay.category].labelEn
                          : DIALOGUE_CATEGORY_META[currentRoleplay.category].labelZh;
                        return (
                          <>
                            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                              {activeBadge}
                            </span>
                            {activeBadge !== catLabel && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${DIALOGUE_CATEGORY_META[currentRoleplay.category].badgeClass}`}
                              >
                                {catLabel}
                              </span>
                            )}
                          </>
                        );
                      })()}
                      {shadowMasteredSet.has(currentRoleplay.id) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <Check className="h-3 w-3" />
                          {isEn ? "Completed" : "已通关"}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <h2 className="text-base font-bold text-gray-900 sm:text-lg">
                        {isEn ? currentRoleplay.titleEn : currentRoleplay.title}
                      </h2>
                      {!isEn && currentRoleplay.titleEn && (
                        <span className="text-xs font-medium text-gray-500 sm:text-sm">
                          {currentRoleplay.titleEn}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-gray-600 sm:text-[13px]">
                      {isEn ? currentRoleplay.scenarioEn : currentRoleplay.scenarioZh}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">
                    <button
                      type="button"
                      onClick={playFullRoleplayDialogue}
                      className={`inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        isPlayingFullRoleplay
                          ? "border-rose-300 bg-rose-50 text-rose-700"
                          : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                      }`}
                    >
                      {isPlayingFullRoleplay ? (
                        <Square className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isPlayingFullRoleplay
                          ? isEn
                            ? "Stop"
                            : "停止播放"
                          : isEn
                          ? "Play Full Dialogue"
                          : "播放整段示范"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRpBlindMode((v) => !v)}
                      className={`inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        rpBlindMode
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                      }`}
                    >
                      {rpBlindMode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      <span>
                        {rpBlindMode
                          ? isEn
                            ? "Blind Mode: ON"
                            : "盲说挑战：已遮盖英文"
                          : isEn
                          ? "Blind Mode"
                          : "遮盖英文 · 盲说挑战"}
                      </span>
                    </button>

                    <div className="inline-flex min-h-[40px] overflow-hidden rounded-xl border border-gray-200 bg-[#f7f7f8] text-xs">
                      {[0.8, 1.0, 1.1].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setShadowRate(r)}
                          className={`min-h-[38px] touch-manipulation px-3 py-1.5 font-mono ${shadowRate === r ? "bg-white font-semibold text-gray-900" : "text-gray-500"}`}
                        >
                          {r.toFixed(1)}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mb-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-900">
                  <strong>{isEn ? "Speaking Tip: " : "表达与连读提示："}</strong>
                  {isEn ? currentRoleplay.tipEn : currentRoleplay.tip}
                </div>
                <p className="mb-3 text-[11px] text-gray-400">
                  {isEn
                    ? "Tip: Click any dashed word in the dialogue to check its meaning & save to your vocab book."
                    : "提示：点击对话中的虚线重难点词汇，可随时查看音标与释义并加入生词本。"}
                </p>
                {renderShadowWordCard()}

                {/* Turn-by-Turn Interactive Dialogue Stream */}
                <div className="space-y-3">
                  {currentRoleplay.turns.map((turn, idx) => {
                    const maxVisibleIdx = rpAllRecorded
                      ? currentRoleplay.turns.length - 1
                      : rpActiveTurnIdx;
                    if (idx > maxVisibleIdx) return null;

                    if (turn.speaker === "ai") {
                      return (
                        <div key={idx} className="flex justify-start">
                          <div className="w-full max-w-2xl rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-600">
                                {turn.speakerName} · {isEn ? `Line ${idx + 1}` : `第 ${idx + 1} 句`}
                              </span>
                              <button
                                type="button"
                                onClick={() => speak(turn.text, shadowRate, "female", true)}
                                className="inline-flex min-h-[32px] touch-manipulation items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-700"
                              >
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>{isEn ? "Play" : "听这句"}</span>
                              </button>
                            </div>
                            <p className="break-words font-serif text-base font-semibold leading-relaxed text-gray-900 sm:text-lg">
                              {renderAnnotatedShadowText(turn.text, `rp-ai-${currentRoleplay.id}-${idx}`)}
                            </p>
                            {!isEn && turn.zh && (
                              <p className="mt-1 text-xs text-gray-500">{turn.zh}</p>
                            )}
                          </div>
                        </div>
                      );
                    }

                    const savedResp = rpResponses[idx];
                    const isTurnEditing = rpEditingTurnIdx === idx;
                    const turnScoreObj = rpResult?.turnScores.find((t) => t.turnIdx === idx);
                    const turnFailed = Boolean(turnScoreObj && turnScoreObj.score < requiredShadowThreshold);

                    if (savedResp && !isTurnEditing) {
                      return (
                        <div key={idx} className="flex justify-end">
                          <div
                            className={`w-full max-w-2xl rounded-2xl border p-3.5 sm:p-4 ${
                              turnFailed
                                ? "border-rose-300 bg-rose-50/50"
                                : "border-indigo-200 bg-indigo-50/50"
                            }`}
                          >
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-semibold ${
                                  turnFailed ? "text-rose-700" : "text-indigo-700"
                                }`}
                              >
                                {isEn ? `Your Reply · Line ${idx + 1}` : `你的回应 · 第 ${idx + 1} 句`}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {turnScoreObj && (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      turnScoreObj.score >= requiredShadowThreshold
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-rose-100 text-rose-700"
                                    }`}
                                  >
                                    {turnScoreObj.audioOnlyFallback
                                      ? isEn
                                        ? "✓ Recorded"
                                        : "✓ 已录音"
                                      : turnScoreObj.score >= requiredShadowThreshold
                                      ? `${turnScoreObj.score}% ✓`
                                      : isEn
                                      ? `${turnScoreObj.score}% (Need ${requiredShadowThreshold}%+)`
                                      : `${turnScoreObj.score}%（需 ≥${requiredShadowThreshold}%）`}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => startRedoRoleplayTurn(idx)}
                                  className={`inline-flex min-h-[30px] touch-manipulation items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                                    turnFailed
                                      ? "border-rose-300 bg-rose-600 text-white hover:bg-rose-700"
                                      : "border-gray-200 bg-white text-gray-600 hover:border-indigo-300 hover:text-indigo-700"
                                  }`}
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>{isEn ? "Redo Line" : "重录这句"}</span>
                                </button>
                              </div>
                            </div>
                            <p className="break-words text-sm font-medium text-gray-900">
                              {savedResp.text ||
                                (isEn ? "(Voice recording submitted)" : "（已提交原声录音）")}
                            </p>
                            {savedResp.audioUrl && (
                              <audio key={savedResp.audioUrl} controls playsInline src={savedResp.audioUrl} className="mt-2 h-10 w-full" />
                            )}
                            <div className="mt-2 rounded-lg bg-white/90 px-3 py-2 text-xs text-gray-600">
                              <span className="font-semibold text-gray-500">
                                {isEn ? "Target: " : "参考原句："}
                              </span>
                              <span className="font-serif text-gray-800">
                                {renderAnnotatedShadowText(turn.text, `rp-saved-${currentRoleplay.id}-${idx}`)}
                              </span>
                            </div>
                            {turnScoreObj && turnScoreObj.missedWords.length > 0 && (
                              <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-rose-700">
                                <span>{isEn ? "Missed:" : "漏读/模糊词："}</span>
                                {turnScoreObj.missedWords.slice(0, 6).map((w) => (
                                  <span
                                    key={w}
                                    className="rounded bg-white px-1.5 py-0.5 font-mono ring-1 ring-rose-200"
                                  >
                                    {w}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    // Active student turn waiting for recording (or single-turn redo)
                    return (
                      <div key={idx} className="flex justify-end">
                        <div className="w-full max-w-2xl rounded-2xl border-2 border-indigo-400 bg-white p-4 shadow-sm sm:p-5">
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                              {isTurnEditing
                                ? isEn
                                  ? `Redoing Line ${idx + 1} (Need ${requiredShadowThreshold}%+)`
                                  : `重录第 ${idx + 1} 句（需达 ${requiredShadowThreshold}%+）`
                                : isEn
                                ? `Your Turn (${rpStep + 1}/${rpStudentTurnIndices.length})`
                                : `轮到你回应（第 ${rpStep + 1} / ${rpStudentTurnIndices.length} 轮）`}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => speak(turn.text, shadowRate, "male", true)}
                                className="inline-flex min-h-[34px] touch-manipulation items-center gap-1 rounded-lg border border-gray-200 bg-[#f7f7f8] px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-700"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>{isEn ? "Play Reference" : "听参考示范"}</span>
                              </button>
                              {isTurnEditing && (
                                <button
                                  type="button"
                                  onClick={cancelRedoRoleplayTurn}
                                  className="inline-flex min-h-[34px] touch-manipulation items-center rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
                                >
                                  {isEn ? "Cancel" : "取消"}
                                </button>
                              )}
                            </div>
                          </div>

                          {rpBlindMode ? (
                            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-3">
                              <div className="text-xs font-semibold text-amber-800">
                                {isEn ? "Blind Challenge — Speak from meaning & cues:" : "盲说挑战（已遮盖英文，看中文与关键词开口说）："}
                              </div>
                              {!isEn && turn.zh && (
                                <p className="mt-1 text-sm font-medium text-gray-900">{turn.zh}</p>
                              )}
                              {(turn.hint || turn.hintEn) && (
                                <p className="mt-1 font-mono text-xs text-indigo-700">
                                  {isEn ? `Keywords: ${turn.hintEn || turn.hint}` : `关键词提示：${turn.hint || turn.hintEn}`}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div>
                              <p className="break-words font-serif text-lg font-semibold leading-relaxed text-gray-900 sm:text-xl">
                                {renderAnnotatedShadowText(turn.text, `rp-cur-${currentRoleplay.id}-${idx}`)}
                              </p>
                              {!isEn && turn.zh && (
                                <p className="mt-1 text-xs text-gray-600">{turn.zh}</p>
                              )}
                            </div>
                          )}

                          <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              disabled={recordingFinalizing}
                              onClick={() => void startRecording("roleplay")}
                              className={`inline-flex min-h-[44px] flex-1 touch-manipulation items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition disabled:opacity-60 sm:flex-initial sm:text-sm ${
                                recording && recordingTarget === "roleplay"
                                  ? "animate-pulse bg-rose-600 text-white"
                                  : recordingFinalizing && recordingTarget === "roleplay"
                                  ? "bg-amber-600 text-white"
                                  : "bg-indigo-600 text-white hover:bg-indigo-700"
                              }`}
                            >
                              {recording && recordingTarget === "roleplay" ? (
                                <>
                                  <Square className="h-4 w-4 fill-current" />
                                  <span>{isEn ? "Stop Recording" : "停止录音"}</span>
                                </>
                              ) : recordingFinalizing && recordingTarget === "roleplay" ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                  <span>{isEn ? "Processing Voice..." : "正在获取录音..."}</span>
                                </>
                              ) : (
                                <>
                                  <Mic className="h-4 w-4" />
                                  <span>{isEn ? "Record Reply" : "录音回应本句"}</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={confirmRoleplayTurn}
                              disabled={recordingFinalizing || (!rpCurrentText.trim() && !rpCurrentAudioUrl)}
                              className="inline-flex min-h-[44px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-gray-900 px-4 text-xs font-semibold text-white hover:bg-gray-800 disabled:opacity-40 sm:flex-initial sm:text-sm"
                            >
                              <Check className="h-4 w-4" />
                              <span>
                                {isTurnEditing
                                  ? isEn
                                    ? "Save Redo ✓"
                                    : "保存重录 ✓"
                                  : rpStep + 1 < rpStudentTurnIndices.length
                                  ? isEn
                                    ? "Confirm & Next Turn →"
                                    : "确认本句 · 下一轮 →"
                                  : isEn
                                  ? "Finish Last Line ✓"
                                  : "确认最后一句 ✓"}
                              </span>
                            </button>
                          </div>

                          {recording && recordingTarget === "roleplay" && wavRecorderRef.current && (
                            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-rose-200/80 bg-rose-50/70 px-3 py-1.5 text-[11px] text-rose-700">
                              <span className="shrink-0 font-medium">
                                {isEn ? "Mic Input" : "麦克风音量"}
                              </span>
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-rose-200/70">
                                <div
                                  className="h-full rounded-full bg-rose-500 transition-[width] duration-75"
                                  style={{ width: `${Math.max(4, micLevel)}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {isAppleMobileDevice && (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-1.5 text-[11px] text-slate-600">
                              <span>
                                {isThirdPartyAppleBrowser
                                  ? isEn
                                    ? "iPad Chrome Mode: WAV Audio Recording (live level + playback)"
                                    : "iPad Chrome 模式：原声 WAV 录音（实时拾音与回放）"
                                  : preferAudioOnlyOnApple
                                  ? isEn
                                    ? "iPad Mode: WAV Audio Recording (stable playback)"
                                    : "iPad 录音模式：原声 WAV 录音（更稳定，支持回放）"
                                  : isEn
                                  ? "iPad Mode: Live Speech-to-Text (Safari Dictation)"
                                  : "iPad 录音模式：实时语音转文字（Safari 听写）"}
                              </span>
                              {!isThirdPartyAppleBrowser && (
                                <button
                                  type="button"
                                  disabled={recording || recordingFinalizing}
                                  onClick={() => {
                                    setPreferAudioOnlyOnApple((prev) => !prev);
                                    setMicHint("");
                                  }}
                                  className="shrink-0 font-semibold text-indigo-600 underline-offset-2 hover:underline disabled:opacity-50"
                                >
                                  {preferAudioOnlyOnApple
                                    ? isEn
                                      ? "Switch to Speech-to-Text"
                                      : "切回语音转文字"
                                    : isEn
                                    ? "Switch to WAV Audio Mode"
                                    : "切换为原声 WAV 录音"}
                                </button>
                              )}
                            </div>
                          )}

                          {micHint && <p className="mt-2 text-xs text-amber-700">{micHint}</p>}

                          {rpCurrentAudioUrl && (
                            <audio
                              key={rpCurrentAudioUrl}
                              controls
                              playsInline
                              src={rpCurrentAudioUrl}
                              className="mt-2.5 h-10 w-full"
                            />
                          )}

                          <input
                            type="text"
                            value={rpCurrentText}
                            onChange={(e) => setRpCurrentText(e.target.value)}
                            placeholder={
                              isEn
                                ? "Recognized speech appears here (you can also edit)..."
                                : "录音识别的英文将显示在这里（也可手动微调）..."
                            }
                            className="mt-2.5 h-10 w-full rounded-lg border border-gray-200 bg-[#f7f7f8] px-3 text-base outline-none focus:border-indigo-500 focus:bg-white sm:h-9 sm:text-sm"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Full-Dialogue Match Check Bar (Unlocks ONLY after all turns complete) */}
                <div className="mt-5 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-gray-700">
                      {rpEditingTurnIdx !== null ? (
                        <span className="font-semibold text-indigo-700">
                          {isEn
                            ? "Finish saving your redone line above before re-checking the full dialogue."
                            : "请先保存上方正在重录的句子，再点击重新检测整段对话匹配度。"}
                        </span>
                      ) : rpAllRecorded ? (
                        <span className="font-semibold text-emerald-700">
                          {isEn
                            ? `All dialogue turns recorded! Every line must reach ${requiredShadowThreshold}%+ to pass.`
                            : `整段对话已全部录完！每句均需达到 ${requiredShadowThreshold}% 及以上才算通关。`}
                        </span>
                      ) : (
                        <span>
                          {isEn
                            ? `${rpStudentTurnIndices.length - rpStep} turn(s) left — finish the entire dialogue to unlock match checking.`
                            : `还差 ${rpStudentTurnIndices.length - rpStep} 轮回应，完成整段对话后即可解锁「检测整段对话匹配度」。`}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={evaluateRoleplayDialogue}
                      disabled={!rpAllRecorded || rpEditingTurnIdx !== null}
                      className="inline-flex min-h-[42px] touch-manipulation items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-500 sm:text-sm"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{isEn ? "Check Full Dialogue Match" : "检测整段对话匹配度"}</span>
                    </button>
                  </div>

                  {rpResult && (
                    <div
                      className={`mt-3 rounded-xl border p-3.5 text-xs ${
                        rpResult.passed
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-rose-200 bg-rose-50 text-rose-900"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                        <span>
                          {isEn
                            ? `Lines Passed: ${rpResult.passedCount}/${rpStudentTurnIndices.length} · Avg ${rpResult.overallScore}%${rpResult.avgWpm > 0 ? ` · ${rpResult.avgWpm} WPM` : ""}`
                            : `达标句数：${rpResult.passedCount}/${rpStudentTurnIndices.length} 句 · 均分 ${rpResult.overallScore}%${rpResult.avgWpm > 0 ? ` · 平均语速 ${rpResult.avgWpm} WPM` : ""}`}
                        </span>
                        <span>
                          {rpResult.passed
                            ? isEn
                              ? `✓ Passed! All lines ≥ ${requiredShadowThreshold}% (${rpStudentTurnIndices.length} turns credited)`
                              : `✓ 全部句子均达 ${requiredShadowThreshold}%+，整段通关！已计入 ${rpStudentTurnIndices.length} 句今日打卡`
                            : isEn
                            ? `Every line needs ${requiredShadowThreshold}%+ — tap "Redo Line" on any red turn above, then re-check!`
                            : `每句均需达 ${requiredShadowThreshold}%+ 才算通关，请点击上方红色未达标句子的「重录这句」单独补录后重测！`}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Dialogue Footer Navigation */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4">
                  <button
                    type="button"
                    onClick={() => selectRoleplayIdx(Math.max(0, rpDialogueIdx - 1))}
                    disabled={rpDialogueIdx === 0}
                    className="min-h-[38px] touch-manipulation rounded-lg border border-gray-200 px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                  >
                    {isEn ? "← Previous Dialogue" : "← 上一段对话"}
                  </button>

                  <button
                    type="button"
                    onClick={resetRoleplayProgress}
                    className="inline-flex min-h-[38px] touch-manipulation items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{isEn ? "Restart Dialogue" : "重练本段对话"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      selectRoleplayIdx(Math.min(roleplayDialogues.length - 1, rpDialogueIdx + 1))
                    }
                    disabled={rpDialogueIdx >= roleplayDialogues.length - 1}
                    className="min-h-[38px] touch-manipulation rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    {isEn ? "Next Dialogue →" : "下一段对话 →"}
                  </button>
                </div>
              </div>
            </div>
          ) : currentShadow ? (
            <>
          {handoff ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
              <span>
                {isEn
                  ? `Imported from Listening: "${handoff.title}" (${handoff.lines.length} lines)`
                  : `已从听力精听导入对话：「${handoff.title}」（共 ${handoff.lines.length} 句），可直接逐句跟读！`}
              </span>
              <button
                onClick={() => {
                  setHandoff(null);
                  jumpToShadowIdx(0);
                }}
                className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100"
              >
                {isEn ? "Back to Built-in Pack" : "切回内置跟读句库"}
              </button>
            </div>
          ) : (
            /* Overall Shadowing Mastery Progress Bar + Grade Filter */
            <div className="space-y-3">
              <div className="rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-gray-900">
                      {isXiaoxueStage
                        ? isEn
                          ? `Overall Shadowing Progress: ${shadowDoneCount} / ${shadowTotalCount} (${shadowPct}%)`
                          : `影子跟读总进度：已练 ${shadowDoneCount} / ${shadowTotalCount} 句（剩余 ${Math.max(0, shadowTotalCount - shadowDoneCount)} 句 · ${shadowPct}%）`
                        : isEn
                        ? `Overall Roleplay Practice Progress: ${shadowDoneCount} / ${shadowTotalCount} (${shadowPct}%)`
                        : `角色对练单句进度：已练 ${shadowDoneCount} / ${shadowTotalCount} 句（剩余 ${Math.max(0, shadowTotalCount - shadowDoneCount)} 句 · ${shadowPct}%）`}
                    </span>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      {user?.id ? (isEn ? "Cloud Synced" : "账号云端已同步") : isEn ? "Saved Locally" : "本地保存"}
                    </span>
                  </div>
                  {filteredShadowDoneCount < shadowingList.length && (
                    <button
                      onClick={jumpToNextUnmasteredShadow}
                      className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      {isEn ? "Next Unpracticed →" : "跳到下一未练句 →"}
                    </button>
                  )}
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-gray-200">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${shadowPct}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-gray-500">
                  {isEn
                    ? "Progress is saved per sentence ID for your account — future additions won't reset completed sentences."
                    : "进度按句子独立编号永久绑定当前账号保存，后续新增句库不会影响已学记录。"}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-[#f7f7f8] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {track === "pep9" && !isHighStage ? (
                    <span className="text-xs font-semibold text-indigo-700">
                      {isEn
                        ? `Junior High Shadowing Pack (${shadowingList.length} sentences)`
                        : `初中英语跟读句库（共 ${shadowingList.length} 句）`}
                    </span>
                  ) : isHighStage ? (
                    <span className="text-xs font-semibold text-indigo-700">
                      {isEn
                        ? `High School Practice Pack (${shadowingList.length} sentences)`
                        : `高中高频对练句库（共 ${shadowingList.length} 句）`}
                    </span>
                  ) : (
                    track === "xiaoxue" ? (
                    <span className="text-xs font-semibold text-emerald-700">
                      {isEn
                        ? `Primary Shadowing Pack (${shadowingList.length} sentences)`
                        : `小学英语跟读句库（共 ${shadowingList.length} 句）`}
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-violet-700">
                      {isEn ? `IELTS Band 7+ Pack (${shadowingList.length} sentences)` : `雅思 Band 7+ 地道句库（共 ${shadowingList.length} 句）`}
                    </span>
                  )
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">
                    {isEn ? `Total: ${shadowingList.length}` : `当前句库共 ${shadowingList.length} 句`}
                  </span>
                  <button
                    onClick={pickRandomShadow}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    {isEn ? "Random" : "随机换一句"}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  {formatOralUnitBadge(currentShadow.unitBadge, uiLang)}
                </span>
                <span className="text-xs font-medium text-gray-500">
                  {shadowIdx + 1} / {shadowingList.length}
                </span>
                {(shadowPassedIds.includes(currentShadow.id) || shadowMasteredSet.has(currentShadow.id)) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <Check className="h-3 w-3" />
                    {shadowPassedIds.includes(currentShadow.id)
                      ? isEn
                        ? "Passed Today"
                        : "本次已达标"
                      : isEn
                      ? "Practiced"
                      : "已练过"}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
                  {[0.8, 1.0, 1.1].map((r) => (
                    <button
                      key={r}
                      onClick={() => setShadowRate(r)}
                      className={`px-2.5 py-1 font-mono ${shadowRate === r ? "bg-white font-semibold text-gray-900" : "text-gray-500"}`}
                    >
                      {r.toFixed(1)}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="break-words font-serif text-xl leading-relaxed font-semibold text-gray-900 sm:text-2xl">
              {renderAnnotatedShadowText(currentShadow.sentence, `sh-${currentShadow.id}`)}
            </p>
            <p className="mt-1.5 text-[11px] text-gray-400">
              {isEn
                ? "Click any dashed word above to look up its meaning & save to your vocab book."
                : "点击句中虚线重难点词汇，可查看音标与释义并加入生词本。"}
            </p>
            {!isEn && currentShadow.zh && (
              <p className="mt-2 text-sm text-gray-600">{currentShadow.zh}</p>
            )}
            <div className="mt-3 mb-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-900">
              <strong>{isEn ? "Pronunciation Tip: " : "连读与语调提示："}</strong>
              {isEn ? currentShadow.tipEn : currentShadow.tip}
            </div>
            {renderShadowWordCard()}

            {/* Controls: Listen Native -> Record Yourself -> Score */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => speak(currentShadow.sentence, shadowRate)}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:border-indigo-400 hover:text-indigo-700"
              >
                <Play className="h-4 w-4" />
                {isEn ? "1. Play Native" : "1. 听原声示范"}
              </button>

              <button
                type="button"
                disabled={recordingFinalizing}
                onClick={() => void startRecording("shadow")}
                className={`inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-60 ${
                  recording && recordingTarget === "shadow"
                    ? "animate-pulse bg-rose-600 text-white"
                    : recordingFinalizing && recordingTarget === "shadow"
                    ? "bg-amber-600 text-white"
                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                }`}
              >
                {recording && recordingTarget === "shadow" ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    {isEn ? "Stop Recording" : "停止录音"}
                  </>
                ) : recordingFinalizing && recordingTarget === "shadow" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {isEn ? "Processing Voice..." : "正在获取录音..."}
                  </>
                ) : (
                  <>
                    <Waves className="h-4 w-4" />
                    {isEn ? "2. Record Shadowing" : "2. 录音跟读"}
                  </>
                )}
              </button>

              <button
                onClick={evaluateShadowing}
                disabled={recordingFinalizing || (!shadowSpoken.trim() && !shadowAudioUrl)}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-gray-900 px-5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isEn ? "3. Check Match" : "3. 检测匹配度"}
              </button>
            </div>

            {micHint && <p className="mt-2.5 text-xs text-amber-700">{micHint}</p>}

            {/* Playback & Transcript Box */}
            <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-gray-200 bg-[#f7f7f8] p-3.5">
                <div className="mb-1.5 text-xs font-semibold text-gray-700">
                  {isEn ? "Your Voice Playback (Compare with Native)" : "回放自己的录音（与原声对比语调）"}
                </div>
                {shadowAudioUrl ? (
                  <audio key={shadowAudioUrl} controls playsInline src={shadowAudioUrl} className="h-10 w-full" />
                ) : (
                  <p className="text-xs text-gray-400">
                    {isEn ? "Record yourself above to hear your own voice." : "点击「录音跟读」后，这里会出现你的录音播放器。"}
                  </p>
                )}
              </div>

              <div className="min-w-0 rounded-xl border border-gray-200 bg-[#f7f7f8] p-3.5">
                <div className="mb-1.5 text-xs font-semibold text-gray-700">
                  {isEn ? "Recognized / Typed Text" : "识别到的跟读文本（可手动微调）"}
                </div>
                <input
                  type="text"
                  value={shadowSpoken}
                  onChange={(e) => setShadowSpoken(e.target.value)}
                  placeholder={isEn ? "Spoken words appear here..." : "跟读语音转写将显示在这里..."}
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-base outline-none focus:border-indigo-500 sm:h-9 sm:text-sm"
                />
              </div>
            </div>

            {shadowResult && (
              <div
                className={`mt-4 rounded-xl border p-4 text-xs ${
                  shadowResult.score >= requiredShadowThreshold
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                {shadowResult.audioOnlyFallback ? (
                  <div className="font-semibold">
                    {isEn
                      ? "✓ Voice recording completed! Online speech-to-text is unavailable on this network — replay your audio above to compare with the native voice. This sentence is marked passed."
                      : "✓ 已完成原声跟读录音！当前网络暂不支持自动语音转文字，请点击上方播放器回放对比原声，本句已记为达标。"}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                      <span>
                        {isEn
                          ? `Match Score: ${shadowResult.score}% · ${shadowResult.wpm} WPM`
                          : `跟读匹配度：${shadowResult.score}% · 语速 ${shadowResult.wpm} WPM`}
                      </span>
                      <span>
                        {shadowResult.score >= requiredShadowThreshold
                          ? isEn
                            ? "✓ Passed!"
                            : "✓ 本句达标！"
                          : isEn
                          ? `Aim for ${requiredShadowThreshold}%+ — try once more!`
                          : `本阶段每句需达 ${requiredShadowThreshold}% 及以上才算过关，再录一遍试试！`}
                      </span>
                    </div>
                    {shadowResult.missedWords.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span>{isEn ? "Missed / unclear words:" : "疑似漏读或模糊词："}</span>
                        {shadowResult.missedWords.slice(0, 8).map((w) => (
                          <span
                            key={w}
                            className="rounded-md bg-white px-2 py-0.5 font-mono text-rose-700 ring-1 ring-rose-200"
                          >
                            {w}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Sentence Navigation */}
            <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4">
              <button
                onClick={() => jumpToShadowIdx(Math.max(0, shadowIdx - 1))}
                disabled={shadowIdx === 0}
                className="rounded-lg border border-gray-200 px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >
                {isEn ? "← Previous" : "← 上一句"}
              </button>

              <button
                onClick={() => {
                  setShadowSpoken("");
                  setShadowAudioUrl((prev) => {
                    revokeBlobUrl(prev);
                    return null;
                  });
                  setShadowResult(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isEn ? "Retry" : "重录本句"}
              </button>

              <button
                onClick={() => jumpToShadowIdx(Math.min(shadowingList.length - 1, shadowIdx + 1))}
                disabled={shadowIdx >= shadowingList.length - 1}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                {isEn ? "Next Sentence →" : "下一句 →"}
              </button>
            </div>
          </div>
            </>
          ) : null}
        </div>
      )}
        </>
      )}

      <GrandStageCelebrationOverlay
        open={grandOpen}
        module="speaking"
        onClose={closeGrandCelebration}
        onReplayAllFive={handleReplayAllFive}
      />
    </div>
  );
}
