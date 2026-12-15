"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Play, Repeat, Eye, EyeOff, Volume2, CheckCircle2, Shuffle, RotateCcw, Award, Languages, Loader2 } from "lucide-react";
import type { ListeningItem } from "@/data/modules";
import {
  clearCloudMasteredIds,
  fetchCloudMasteredIds,
  fetchListeningPoolForPractice,
  upsertCloudMasteredIds,
} from "@/lib/repository";
import {
  addMasteredIds,
  getMasteredIds,
  getModulePrefs,
  resetMasteredIds,
  saveModulePrefs,
} from "@/lib/mastery";
import { prefetchEnglish, speakEnglish, stopSpeaking, type SpeechVoiceRole } from "@/lib/speech";
import { formatListeningTopic, hasChinese } from "@/lib/i18n";
import { useLearning } from "@/context/LearningContext";
import type { DataSource, LearningStage } from "@/types/learning";

const LISTENING_TARGETS = [5, 7, 9];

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
}

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getListeningSessionKey(userId: string | null | undefined, stage: LearningStage): string {
  return `lumina_listening_session_${userId || "guest"}_${stage}`;
}

function readCachedListeningSession(
  userId: string | null | undefined,
  stage: LearningStage
): CachedListeningSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getListeningSessionKey(userId, stage));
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
  session: CachedListeningSession
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getListeningSessionKey(userId, session.stage), JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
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

const FEMALE_SPEAKER_HINTS = [
  "kitty", "alice", "emma", "amy", "mia", "chloe", "lily", "lucy", "sarah", "anna",
  "lisa", "kate", "mary", "sophie", "olivia", "emily", "claire", "helen", "rachel",
  "mom", "mother", "girl", "woman", "miss", "ms", "mrs", "receptionist", "librarian", "waitress",
];

const MALE_SPEAKER_HINTS = [
  "colin", "kevin", "leo", "noah", "lucas", "tom", "jack", "david", "ben", "alex",
  "sam", "mike", "john", "peter", "james", "daniel", "ryan", "chris", "mark",
  "dad", "father", "boy", "man", "mr", "waiter", "coach", "driver",
];

function inferSpeakerVoice(speaker: string): SpeechVoiceRole | null {
  const lower = speaker.trim().toLowerCase();
  if (!lower) return null;
  if (FEMALE_SPEAKER_HINTS.some((k) => lower === k || lower.includes(k))) return "female";
  if (MALE_SPEAKER_HINTS.some((k) => lower === k || lower.includes(k))) return "male";
  return null;
}

function buildSpeakerVoiceMap(lines: ListeningItem["lines"]): Record<string, SpeechVoiceRole> {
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

export default function ListeningPage() {
  const { user, stage, uiLang, setListeningDone, setListeningStarted } = useLearning();
  const isEn = uiLang === "en";

  const [dailyTarget, setDailyTarget] = useState(5);
  const [includeMastered, setIncludeMastered] = useState(false);
  const [masteredIds, setMasteredIds] = useState<string[]>([]);
  const [completedSessionIds, setCompletedSessionIds] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [source, setSource] = useState<DataSource>("seed");
  const [sessionItems, setSessionItems] = useState<ListeningItem[]>([]);
  const [loadingPool, setLoadingPool] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const [accent, setAccent] = useState<"en-US" | "en-GB">("en-US");
  const [rate, setRate] = useState<number>(1.0);
  const [showTranscript, setShowTranscript] = useState(true);
  const [showZh, setShowZh] = useState(false);
  const [lineTranslations, setLineTranslations] = useState<Record<string, Record<number, string>>>({});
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
  const [activeLineId, setActiveLineId] = useState<number | null>(null);
  const [loopLineId, setLoopLineId] = useState<number | null>(null);
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [verified, setVerified] = useState(false);
  const loopLineRef = useRef<number | null>(null);
  const loopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playAllActiveRef = useRef(false);
  const loadSeqRef = useRef(0);
  const activeDialogueIdRef = useRef<string | null>(null);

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
      setSource(res.source);
      setSessionItems(res.items);
      setSelectedIdx(0);
      setInputs({});
      setVerified(false);
      setShowZh(false);
      setTranslating(false);
      setTranslateError(null);
      setTranslateProviderHint(null);
      setLoadingPool(false);

      writeCachedListeningSession(user?.id, {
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
      });
    },
    [user?.id, stage]
  );

  useEffect(() => {
    const prefs = getModulePrefs("listening", 5, user?.id);
    const effectiveTarget = LISTENING_TARGETS.includes(prefs.dailyTarget) ? prefs.dailyTarget : 5;
    if (effectiveTarget !== prefs.dailyTarget) {
      saveModulePrefs("listening", { dailyTarget: effectiveTarget, includeMastered: prefs.includeMastered }, user?.id);
    }
    setDailyTarget(effectiveTarget);
    setIncludeMastered(prefs.includeMastered);

    const cached = readCachedListeningSession(user?.id, stage);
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
      setTotalCount(cached.totalCount);
      setMasteredIds(cached.masteredIds);
      setCompletedSessionIds(
        Array.isArray(cached.completedSessionIds)
          ? cached.completedSessionIds
          : cached.verified && cached.items[Math.min(cached.selectedIdx, cached.items.length - 1)]
          ? [cached.items[Math.min(cached.selectedIdx, cached.items.length - 1)].id]
          : []
      );
      setSource(cached.source);
      setSessionItems(cached.items);
      setSelectedIdx(Math.min(cached.selectedIdx, cached.items.length - 1));
      setInputs(cached.inputs);
      setVerified(cached.verified);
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
          setMasteredIds(merged);
        });
      }
      return;
    }

    void loadSession(effectiveTarget, prefs.includeMastered);
  }, [stage, user?.id, loadSession, setListeningStarted]);

  useEffect(() => {
    if (loadingPool || sessionItems.length === 0) return;
    writeCachedListeningSession(user?.id, {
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
    });
  }, [
    loadingPool,
    user?.id,
    stage,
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

  const handleResetAll = () => {
    resetMasteredIds("listening", user?.id, stage);
    if (user?.id) {
      void clearCloudMasteredIds(user.id, "listening", stage);
    }
    setIncludeMastered(false);
    saveModulePrefs("listening", { dailyTarget, includeMastered: false }, user?.id);
    void loadSession(dailyTarget, false);
  };

  const masteredCount = masteredIds.length;
  const remainingCount = Math.max(0, totalCount - masteredCount);
  const remainingPct =
    totalCount > 0 ? Math.max(0, Math.min(100, Number(((remainingCount / totalCount) * 100).toFixed(1)))) : 0;
  const allMastered = totalCount > 0 && masteredCount >= totalCount;
  const sessionTotal = sessionItems.length;
  const sessionDoneCount = completedSessionIds.filter((id) => sessionItems.some((it) => it.id === id)).length;
  const sessionPct = sessionTotal > 0 ? Math.min(100, Math.round((sessionDoneCount / sessionTotal) * 100)) : 0;

  const dialogue = sessionItems[selectedIdx];
  activeDialogueIdRef.current = dialogue?.id ?? null;
  const speakerVoiceMap = dialogue ? buildSpeakerVoiceMap(dialogue.lines) : {};

  useEffect(() => {
    if (!dialogue || loadingPool) return;
    const voiceMap = buildSpeakerVoiceMap(dialogue.lines);
    dialogue.lines.slice(0, 4).forEach((line) => {
      prefetchEnglish(line.text, accent, {
        dialogueMode: true,
        sentenceMode: true,
        voice: voiceMap[line.speaker.trim()] || "female",
      });
    });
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

  const speakLine = (text: string, lineId: number, speaker: string, loop = false) => {
    setListeningStarted();
    stopAudio();
    setActiveLineId(lineId);
    if (loop) {
      loopLineRef.current = lineId;
      setLoopLineId(lineId);
    }
    const voice = speakerVoiceMap[speaker.trim()] || "female";

    const run = () => {
      speakEnglish(text, accent, {
        rate,
        dialogueMode: true,
        sentenceMode: true,
        voice,
        onEnd: () => {
          if (loop && loopLineRef.current === lineId) {
            loopTimerRef.current = setTimeout(() => {
              if (loopLineRef.current === lineId) {
                run();
              }
            }, 520);
          } else if (!loop) {
            setActiveLineId(null);
          }
        },
      });
    };
    run();
  };

  const playAll = () => {
    if (!dialogue || dialogue.lines.length === 0) return;
    setListeningStarted();
    stopAudio();
    playAllActiveRef.current = true;

    const playStep = (idx: number) => {
      if (!playAllActiveRef.current || idx >= dialogue.lines.length) {
        playAllActiveRef.current = false;
        setActiveLineId(null);
        return;
      }
      const line = dialogue.lines[idx];
      const nextLine = dialogue.lines[idx + 1];
      const voice = speakerVoiceMap[line.speaker.trim()] || "female";
      if (nextLine) {
        prefetchEnglish(nextLine.text, accent, {
          dialogueMode: true,
          sentenceMode: true,
          voice: speakerVoiceMap[nextLine.speaker.trim()] || "female",
        });
      }
      setActiveLineId(idx);
      speakEnglish(line.text, accent, {
        rate,
        dialogueMode: true,
        sentenceMode: true,
        voice,
        onEnd: () => {
          if (!playAllActiveRef.current) return;
          const isTurnSwitch = nextLine && nextLine.speaker.trim() !== line.speaker.trim();
          const pauseMs = isTurnSwitch ? 380 : 220;
          loopTimerRef.current = setTimeout(() => {
            playStep(idx + 1);
          }, pauseMs);
        },
      });
    };
    playStep(0);
  };

  const requiredLineIndices = dialogue
    ? dialogue.lines
        .map((l, idx) => (l.blankWord?.trim() ? idx : -1))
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
    setInputs({});
    setVerified(false);
    setShowZh(false);
    setTranslating(false);
    setTranslateError(null);
    setTranslateProviderHint(null);
  };

  const handleGoToNextPendingTrack = () => {
    if (nextPendingIdx < 0) return;
    stopAudio();
    setSelectedIdx(nextPendingIdx);
    setInputs({});
    setVerified(false);
    setShowZh(false);
    setTranslating(false);
    setTranslateError(null);
    setTranslateProviderHint(null);
  };

  const handleToggleZh = async () => {
    if (showZh) {
      setShowZh(false);
      return;
    }
    setTranslateError(null);
    if (!dialogue) return;
    const targetDialogueId = dialogue.id;
    const cached = lineTranslations[targetDialogueId] || {};
    const missingLines = dialogue.lines
      .map((l, idx) => ({ l, idx }))
      .filter(({ l, idx }) => !l.zh?.trim() && !cached[idx]);
    if (missingLines.length === 0) {
      setShowZh(true);
      return;
    }
    setTranslating(true);
    try {
      const res = await fetch("/api/ai/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texts: missingLines.map(({ l }) => l.text),
          stage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.translations)) {
        if (activeDialogueIdRef.current === targetDialogueId) {
          setTranslateError(isEn ? "Translation unavailable right now" : "当前翻译不可用");
        }
        return;
      }
      const merged = { ...cached };
      missingLines.forEach(({ idx }, i) => {
        if (data.translations[i]) merged[idx] = data.translations[i];
      });
      setLineTranslations((prev) => ({ ...prev, [targetDialogueId]: merged }));
      if (activeDialogueIdRef.current === targetDialogueId) {
        setShowZh(true);
        showProviderHint(data.provider);
      }
    } catch {
      if (activeDialogueIdRef.current === targetDialogueId) {
        setTranslateError(isEn ? "Translation unavailable right now" : "当前翻译不可用");
      }
    } finally {
      if (activeDialogueIdRef.current === targetDialogueId) {
        setTranslating(false);
      }
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-7">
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
            <span className="px-2 text-gray-400">{isEn ? "Tracks" : "篇数"}</span>
            {LISTENING_TARGETS.map((num) => (
              <button
                key={num}
                onClick={() => handleTargetChange(num)}
                className={`rounded-md px-2 py-1 font-mono font-medium ${
                  dailyTarget === num ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
                }`}
              >
                {num}
              </button>
            ))}
          </div>

          <div className="inline-flex overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {[0.8, 1.0, 1.2].map((r) => (
              <button
                key={r}
                onClick={() => setRate(r)}
                className={`px-2.5 py-1 font-mono font-medium ${rate === r ? "bg-white text-gray-900" : "text-gray-500"}`}
              >
                {r.toFixed(1)}x
              </button>
            ))}
          </div>

          <div className="inline-flex overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {(["en-US", "en-GB"] as const).map((a) => (
              <button
                key={a}
                onClick={() => setAccent(a)}
                className={`px-2.5 py-1 font-medium ${accent === a ? "bg-white text-gray-900" : "text-gray-500"}`}
              >
                {a === "en-US" ? (isEn ? "US" : "美音") : isEn ? "UK" : "英音"}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowTranscript((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showTranscript ? (isEn ? "Blind" : "盲听") : isEn ? "Show" : "显示"}
          </button>

          <button
            onClick={handleToggleZh}
            disabled={translating}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-1 text-xs font-semibold transition ${
              showZh
                ? "border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200/70"
                : "border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600"
            } disabled:opacity-50`}
          >
            {translating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
            {translating
              ? isEn
                ? "Translating..."
                : "翻译中..."
              : showZh
              ? isEn
                ? "Hide Chinese"
                : "隐藏中文译文"
              : isEn
              ? "Translate"
              : "一键中文翻译"}
          </button>
          {translateProviderHint && (
            <span className="text-xs text-gray-500">{translateProviderHint}</span>
          )}
        </div>
      </div>

      {/* Mastery Bar (Countdown) + Session Bar (L->R) */}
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
                  stopAudio();
                  setSelectedIdx(Number(e.target.value));
                  setInputs({});
                  setVerified(false);
                  setShowZh(false);
                  setTranslating(false);
                  setTranslateError(null);
                  setTranslateProviderHint(null);
                }}
                className="max-w-full rounded border border-gray-200 bg-white px-2 py-0.5 text-[11px] text-gray-700"
              >
                {sessionItems.map((it, i) => (
                  <option key={it.id} value={i}>
                    {completedSessionIds.includes(it.id) ? "✓ " : ""}
                    {isEn ? `Track ${i + 1}: ` : `第 ${i + 1} 篇：`}
                    {it.title.slice(0, 22)}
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
              {isEn ? "Shuffle" : "换一篇"}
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
      ) : allMastered && !includeMastered && !dialogue ? (
        <div className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-white p-10 text-center shadow-sm">
          <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
            <Award className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-semibold text-gray-900">
            {isEn ? "All Listening Tracks Completed (100%)" : "本阶段听力素材已全部完成（100%）"}
          </h2>
          <p className="mt-2 font-serif text-base italic text-indigo-600">
            &ldquo;Sharp ears! Consistent listening unlocks natural speaking.&rdquo;
          </p>
          <p className="mt-2 text-xs text-gray-500">
            {isEn
              ? `You've finished all ${totalCount} listening tracks in this stage. Reset progress or check "Include completed".`
              : `你已完成本阶段全部 ${totalCount} 篇精听训练，可重置进度重新开始或勾选「包含已听篇目」继续听写。`}
          </p>
          <div className="mt-6 flex gap-3">
            <button
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white"
            >
              <RotateCcw className="h-4 w-4" />
              {isEn ? "Restart" : "重新开始学习"}
            </button>
            <button
              onClick={handleToggleInclude}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700"
            >
              {isEn ? "Practice Completed" : "抽取已听篇目"}
            </button>
          </div>
        </div>
      ) : dialogue ? (
        <>
          <div className="mb-6 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  {formatListeningTopic(dialogue.topic, stage, uiLang)}
                </div>
                {isEn && showZh && hasChinese(dialogue.topic) && (
                  <div className="mt-0.5 text-xs font-medium text-gray-500">{dialogue.topic}</div>
                )}
                <h1 className="mt-1 font-serif text-xl font-bold text-gray-900">{dialogue.title}</h1>
                <p className="mt-1 text-xs text-gray-500">
                  {isEn
                    ? "Listen to the full dialogue first, then play line by line and fill in the missing keywords."
                    : "先整段盲听一遍，再逐句精听并填出每个句子中的核心关键词。"}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={playAll}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isEn ? "Play All" : "播放整段"}
                </button>
                {activeLineId !== null && (
                  <button
                    onClick={stopAudio}
                    className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700"
                  >
                    {isEn ? "Stop" : "停止"}
                  </button>
                )}
              </div>
            </div>
          </div>

          {translateError && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">
              {translateError}
            </div>
          )}

          <div className="space-y-3">
            {dialogue.lines.map((line, lineIdx) => {
              const safeBlank = line.blankWord ? line.blankWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";
              const startsWord = /^[A-Za-z0-9_]/.test(line.blankWord || "");
              const endsWord = /[A-Za-z0-9_]$/.test(line.blankWord || "");
              const blankRegex = safeBlank
                ? new RegExp(`(${startsWord ? "\\b" : ""}${safeBlank}${endsWord ? "\\b" : ""})`, "i")
                : null;
              const parts = blankRegex ? line.text.split(blankRegex) : [line.text];
              let blankRendered = false;
              const userVal = inputs[lineIdx] || "";
              const isCorrect = userVal.trim().toLowerCase() === line.blankWord.toLowerCase();
              const isPlaying = activeLineId === lineIdx;
              const isLooping = loopLineId === lineIdx;

              return (
                <div
                  key={`${dialogue.id}-${lineIdx}`}
                  className={`rounded-2xl border p-5 transition ${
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
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => speakLine(line.text, lineIdx, line.speaker, false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-600"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        {isEn ? "Play" : "单句播放"}
                      </button>
                      <button
                        onClick={() => (isLooping ? stopAudio() : speakLine(line.text, lineIdx, line.speaker, true))}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          isLooping
                            ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                            : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        {isLooping ? (isEn ? "Looping" : "循环中") : isEn ? "Loop" : "单句循环"}
                      </button>
                    </div>
                  </div>

                  {showTranscript ? (
                    <p className="font-serif text-[16px] leading-relaxed text-gray-900">
                      {parts.map((part, idx) => {
                        const isBlankSlot =
                          !blankRendered &&
                          Boolean(line.blankWord) &&
                          part.toLowerCase() === line.blankWord.toLowerCase();
                        if (isBlankSlot) blankRendered = true;
                        return isBlankSlot ? (
                          <span key={idx} className="mx-1 inline-flex items-center gap-1">
                            <input
                              type="text"
                              value={userVal}
                              disabled={verified}
                              onChange={(e) => {
                                if (verified) return;
                                setListeningStarted();
                                setInputs((prev) => ({ ...prev, [lineIdx]: e.target.value }));
                              }}
                              placeholder={isEn ? "Type word" : "听写填空"}
                              className={`w-28 rounded-md border px-2 py-0.5 font-sans text-sm outline-none ${
                                !verified
                                  ? "border-indigo-300 bg-indigo-50/40 focus:border-indigo-600"
                                  : isCorrect
                                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                                  : "border-rose-400 bg-rose-50 text-rose-800"
                              } disabled:cursor-default`}
                            />
                            {verified && !isCorrect && (
                              <span className="font-sans text-xs font-semibold text-emerald-700">({line.blankWord})</span>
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
                        ? "Blind listening mode active. Click \"Play\" above to focus on listening."
                        : "盲听模式已开启，点击右侧「单句播放」专注听辨细节。"}
                    </p>
                  )}

                  {showZh && (line.zh?.trim() || lineTranslations[dialogue.id]?.[lineIdx]) && (
                    <p className="mt-2 text-sm font-bold leading-relaxed text-gray-900">
                      {line.zh?.trim() || lineTranslations[dialogue.id]?.[lineIdx]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-gray-500">
              {verified ? (
                isCurrentAllCorrect ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {isEn
                      ? `Dictation passed: ${correctCount} / ${requiredLineIndices.length} correct!`
                      : `听写全对通过：答对 ${correctCount} / ${requiredLineIndices.length} 空（本篇已记为完成）`}
                  </span>
                ) : (
                  <span className="font-medium text-rose-700">
                    {isEn
                      ? `Dictation checked: ${correctCount} / ${requiredLineIndices.length} correct — 100% required to pass`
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
            {!verified && (
              <button
                onClick={() => {
                  if (filledCount < requiredLineIndices.length) return;
                  setVerified(true);
                  if (isCurrentAllCorrect) {
                    const nextCompleted = completedSessionIds.includes(dialogue.id)
                      ? completedSessionIds
                      : [...completedSessionIds, dialogue.id];
                    setCompletedSessionIds(nextCompleted);
                    if (sessionItems.every((it) => nextCompleted.includes(it.id))) {
                      setListeningDone(true);
                    }
                    const updated = addMasteredIds("listening", [dialogue.id], user?.id, stage);
                    setMasteredIds(updated);
                    if (user?.id) {
                      void upsertCloudMasteredIds(user.id, "listening", stage, [dialogue.id]);
                    }
                  }
                }}
                disabled={filledCount < requiredLineIndices.length}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-700 disabled:opacity-40"
              >
                {isEn ? "Check Dictation" : "核对听写答案"}
              </button>
            )}
          </div>

          {verified && !isCurrentAllCorrect && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
              <p className="font-semibold">
                {isEn
                  ? `Got ${correctCount} / ${requiredLineIndices.length}. All blanks must be filled correctly in one check to count as completed.`
                  : `本篇答对 ${correctCount} / ${requiredLineIndices.length} 空，未全对不计入完成，需重新听写直到一次性全对。`}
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
                  : "✓ 本篇听写一次性全对，已计入完成！"}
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
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
              {isEn
                ? "✓ All listening tracks in today's batch passed with 100%!"
                : "✓ 今日全部听力篇目已一次性全对完成！"}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
