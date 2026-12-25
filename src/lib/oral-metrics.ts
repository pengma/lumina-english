import type { OralTrack } from "@/data/speaking-ielts";

export interface SpeakingMetricRecord {
  date: string;
  ts: number;
  mode: "conversation" | "part2" | "part3" | "shadowing";
  track: OralTrack;
  wordCount: number;
  wpm: number;
  fillerCount: number;
  fluency?: number;
  lexical?: number;
  grammar?: number;
  overall?: number;
  shadowScore?: number;
}

export interface ListeningMetricRecord {
  date: string;
  ts: number;
  mode: "dictation" | "section1";
  examMode: boolean;
  accuracy: number;
  correctFields: number;
  totalFields: number;
}

interface OralMetricsStore {
  speaking: SpeakingMetricRecord[];
  listening: ListeningMetricRecord[];
}

export interface OralGrowthSnapshot {
  speakingSessions: number;
  listeningSessions: number;
  avgWpm: number;
  avgSpeakingScore: number | null;
  avgShadowScore: number | null;
  avgListeningAccuracy: number | null;
  examModeCompletions: number;
  recentDays: {
    date: string;
    label: string;
    speakingCount: number;
    listeningCount: number;
    avgScore: number | null;
  }[];
}

export interface ShadowingHandoffPayload {
  title: string;
  source: "listening";
  accent: "en-US" | "en-GB";
  lines: { speaker: string; text: string; zh?: string }[];
}

const HANDOFF_KEY = "lumina_listening_to_shadowing_v1";

function getTodayDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getStorageKey(userId?: string | null): string {
  return `lumina_oral_metrics_${userId || "guest"}_v1`;
}

function readStore(userId?: string | null): OralMetricsStore {
  if (typeof window === "undefined") return { speaking: [], listening: [] };
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return { speaking: [], listening: [] };
    const parsed = JSON.parse(raw) as Partial<OralMetricsStore>;
    return {
      speaking: Array.isArray(parsed.speaking) ? parsed.speaking : [],
      listening: Array.isArray(parsed.listening) ? parsed.listening : [],
    };
  } catch {
    return { speaking: [], listening: [] };
  }
}

function writeStore(store: OralMetricsStore, userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed: OralMetricsStore = {
      speaking: store.speaking.slice(-120),
      listening: store.listening.slice(-120),
    };
    localStorage.setItem(getStorageKey(userId), JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function recordSpeakingMetric(
  entry: Omit<SpeakingMetricRecord, "date" | "ts">,
  userId?: string | null
): void {
  const store = readStore(userId);
  store.speaking.push({
    ...entry,
    date: getTodayDateStr(),
    ts: Date.now(),
  });
  writeStore(store, userId);
}

export function recordListeningMetric(
  entry: Omit<ListeningMetricRecord, "date" | "ts">,
  userId?: string | null
): void {
  const store = readStore(userId);
  store.listening.push({
    ...entry,
    date: getTodayDateStr(),
    ts: Date.now(),
  });
  writeStore(store, userId);
}

export function getOralGrowthSnapshot(userId?: string | null): OralGrowthSnapshot {
  const store = readStore(userId);
  const wpmItems = store.speaking.filter((s) => s.wpm > 0);
  const avgWpm =
    wpmItems.length > 0
      ? Math.round(wpmItems.reduce((acc, s) => acc + s.wpm, 0) / wpmItems.length)
      : 0;

  const overallItems = store.speaking.filter((s) => typeof s.overall === "number" && s.overall > 0);
  const avgSpeakingScore =
    overallItems.length > 0
      ? Number(
          (
            overallItems.reduce((acc, s) => acc + (s.overall || 0), 0) / overallItems.length
          ).toFixed(1)
        )
      : null;

  const shadowItems = store.speaking.filter(
    (s) => typeof s.shadowScore === "number" && s.shadowScore >= 0
  );
  const avgShadowScore =
    shadowItems.length > 0
      ? Math.round(
          shadowItems.reduce((acc, s) => acc + (s.shadowScore || 0), 0) / shadowItems.length
        )
      : null;

  const avgListeningAccuracy =
    store.listening.length > 0
      ? Math.round(
          store.listening.reduce((acc, l) => acc + l.accuracy, 0) / store.listening.length
        )
      : null;

  const examModeCompletions = store.listening.filter((l) => l.examMode).length;

  const recentDays: OralGrowthSnapshot["recentDays"] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const label = `${d.getMonth() + 1}/${d.getDate()}`;
    const daySpeak = store.speaking.filter((s) => s.date === dateStr);
    const dayListen = store.listening.filter((l) => l.date === dateStr);
    const scores: number[] = [];
    daySpeak.forEach((s) => {
      if (typeof s.shadowScore === "number") scores.push(s.shadowScore);
      else if (typeof s.overall === "number") scores.push(Math.round((s.overall / 9) * 100));
    });
    dayListen.forEach((l) => scores.push(l.accuracy));
    recentDays.push({
      date: dateStr,
      label,
      speakingCount: daySpeak.length,
      listeningCount: dayListen.length,
      avgScore:
        scores.length > 0
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : null,
    });
  }

  return {
    speakingSessions: store.speaking.length,
    listeningSessions: store.listening.length,
    avgWpm,
    avgSpeakingScore,
    avgShadowScore,
    avgListeningAccuracy,
    examModeCompletions,
    recentDays,
  };
}

const FILLER_REGEX = /\b(um+|uh+|er+|erm+|like|you know|actually|basically)\b/gi;

export function analyzeSpeechFluency(
  text: string,
  durationSec?: number
): {
  wordCount: number;
  fillerCount: number;
  wpm: number;
} {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => /[A-Za-z0-9]/.test(w));
  const wordCount = words.length;
  const fillers = text.match(FILLER_REGEX) || [];
  const fillerCount = fillers.length;
  const safeDuration =
    typeof durationSec === "number" && durationSec >= 1.5
      ? durationSec
      : Math.max(2, wordCount / 2.1);
  const wpm = wordCount > 0 ? Math.min(240, Math.round((wordCount / safeDuration) * 60)) : 0;
  return { wordCount, fillerCount, wpm };
}

const CONTRACTION_MAP: Array<[RegExp, string]> = [
  [/\bi'm\b/g, "i am"],
  [/\byou're\b/g, "you are"],
  [/\bwe're\b/g, "we are"],
  [/\bthey're\b/g, "they are"],
  [/\bhe's\b/g, "he is"],
  [/\bshe's\b/g, "she is"],
  [/\bit's\b/g, "it is"],
  [/\bthat's\b/g, "that is"],
  [/\bthere's\b/g, "there is"],
  [/\bwhat's\b/g, "what is"],
  [/\bhere's\b/g, "here is"],
  [/\blet's\b/g, "let us"],
  [/\bdon't\b/g, "do not"],
  [/\bdoesn't\b/g, "does not"],
  [/\bdidn't\b/g, "did not"],
  [/\bcan't\b/g, "can not"],
  [/\bcannot\b/g, "can not"],
  [/\bwon't\b/g, "will not"],
  [/\bwouldn't\b/g, "would not"],
  [/\bcouldn't\b/g, "could not"],
  [/\bshouldn't\b/g, "should not"],
  [/\bisn't\b/g, "is not"],
  [/\baren't\b/g, "are not"],
  [/\bwasn't\b/g, "was not"],
  [/\bweren't\b/g, "were not"],
  [/\bhaven't\b/g, "have not"],
  [/\bhasn't\b/g, "has not"],
  [/\bhadn't\b/g, "had not"],
  [/\bi've\b/g, "i have"],
  [/\byou've\b/g, "you have"],
  [/\bwe've\b/g, "we have"],
  [/\bthey've\b/g, "they have"],
  [/\bi'll\b/g, "i will"],
  [/\byou'll\b/g, "you will"],
  [/\bwe'll\b/g, "we will"],
  [/\bthey'll\b/g, "they will"],
  [/\bhe'll\b/g, "he will"],
  [/\bshe'll\b/g, "she will"],
  [/\bit'll\b/g, "it will"],
  [/\bi'd\b/g, "i would"],
  [/\byou'd\b/g, "you would"],
  [/\bwe'd\b/g, "we would"],
  [/\bthey'd\b/g, "they would"],
];

function tokenizeWords(text: string): string[] {
  let normalized = text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/-/g, " ");
  for (const [pattern, replacement] of CONTRACTION_MAP) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function scoreShadowingMatch(
  target: string,
  spoken: string
): {
  score: number;
  matchedCount: number;
  totalCount: number;
  missedWords: string[];
} {
  const targetWords = tokenizeWords(target);
  const spokenWords = tokenizeWords(spoken);
  if (targetWords.length === 0) {
    return { score: 0, matchedCount: 0, totalCount: 0, missedWords: [] };
  }
  // 使用词频多重集合匹配：目标句里重复出现的词必须读出对应次数才计分，避免仅读一次高频词就重复得分
  const spokenCounts = new Map<string, number>();
  for (const sw of spokenWords) {
    spokenCounts.set(sw, (spokenCounts.get(sw) ?? 0) + 1);
  }
  const missedWords: string[] = [];
  let matchedCount = 0;
  for (const w of targetWords) {
    const remaining = spokenCounts.get(w) ?? 0;
    if (remaining > 0) {
      matchedCount++;
      spokenCounts.set(w, remaining - 1);
    } else if (!missedWords.includes(w)) {
      missedWords.push(w);
    }
  }
  const score = Math.round((matchedCount / targetWords.length) * 100);
  return { score, matchedCount, totalCount: targetWords.length, missedWords };
}

export function saveShadowingHandoff(payload: ShadowingHandoffPayload): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function consumeShadowingHandoff(): ShadowingHandoffPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(HANDOFF_KEY);
    const parsed = JSON.parse(raw) as ShadowingHandoffPayload;
    if (!parsed || !Array.isArray(parsed.lines) || parsed.lines.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}
