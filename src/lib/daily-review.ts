import type { LearningStage } from "@/types/learning";

export type DailyReviewModule = "vocab" | "reading" | "grammar" | "listening" | "speaking";

export interface DailyReviewSubItem {
  prompt: string;
  userAnswer: string;
  correctAnswer?: string;
  referenceLabel?: string;
  explanation?: string;
  isCorrect?: boolean;
  options?: string[];
  userOptionIndex?: number;
  correctOptionIndex?: number;
}

export interface DailyReviewRecord {
  id: string;
  title: string;
  subtitle?: string;
  completedAt: string;
  summary?: string;
  items: DailyReviewSubItem[];
}

interface StoredDailyReviewPayload {
  date: string;
  stage: LearningStage;
  module: DailyReviewModule;
  records: DailyReviewRecord[];
}

export function getLocalTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function getLocalTimeHHMM(dateInput?: Date | string): string {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function getDailyReviewKey(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule
): string {
  return `lumina_daily_review_${userId || "guest"}_${stage}_${module}`;
}

function pruneSupersededSpeakingPlaceholders(records: DailyReviewRecord[]): DailyReviewRecord[] {
  const hasRealP1 = records.some((r) => r.id.startsWith("p1_") && r.id !== "p1_today_done");
  const hasRealP2 = records.some((r) => r.id.startsWith("p2_") && r.id !== "p2_today_done");
  const hasRealShadow = records.some(
    (r) => (r.id.startsWith("shadow_") || r.id.startsWith("roleplay_")) && r.id !== "shadow_today_done"
  );
  return records.filter((r) => {
    if (r.id === "p1_today_done" && hasRealP1) return false;
    if (r.id === "p2_today_done" && hasRealP2) return false;
    if (r.id === "shadow_today_done" && hasRealShadow) return false;
    return true;
  });
}

export function readDailyReviewRecords(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule
): DailyReviewRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(getDailyReviewKey(userId, stage, module));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredDailyReviewPayload;
    if (parsed.date !== getLocalTodayStr() || parsed.stage !== stage || parsed.module !== module) {
      return [];
    }
    const list = Array.isArray(parsed.records) ? parsed.records : [];
    return module === "speaking" ? pruneSupersededSpeakingPlaceholders(list) : list;
  } catch {
    return [];
  }
}

function saveDailyReviewRecords(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule,
  records: DailyReviewRecord[]
): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = module === "speaking" ? pruneSupersededSpeakingPlaceholders(records) : records;
    const payload: StoredDailyReviewPayload = {
      date: getLocalTodayStr(),
      stage,
      module,
      records: cleaned.slice(-200),
    };
    localStorage.setItem(getDailyReviewKey(userId, stage, module), JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertDailyReviewRecord(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule,
  record: DailyReviewRecord
): DailyReviewRecord[] {
  const existing = readDailyReviewRecords(userId, stage, module);
  const idx = existing.findIndex((r) => r.id === record.id);
  const rawNext =
    idx >= 0
      ? existing.map((r, i) => (i === idx ? record : r))
      : [...existing, record];
  const next = module === "speaking" ? pruneSupersededSpeakingPlaceholders(rawNext) : rawNext;
  saveDailyReviewRecords(userId, stage, module, next);
  return next;
}

/**
 * 将历史/云端回填的当天打卡记录合并进本地存储（若同 ID 已有更完整的实时作答记录，则保留实时记录）。
 */
export function mergeDailyReviewRecords(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule,
  incoming: DailyReviewRecord[]
): DailyReviewRecord[] {
  const existing = readDailyReviewRecords(userId, stage, module);
  if (incoming.length === 0) return existing;
  const existingIds = new Set(existing.map((r) => r.id));
  const additions = incoming.filter((r) => !existingIds.has(r.id));
  if (additions.length === 0) return existing;
  const rawNext = [...additions, ...existing];
  const next = module === "speaking" ? pruneSupersededSpeakingPlaceholders(rawNext) : rawNext;
  saveDailyReviewRecords(userId, stage, module, next);
  return next;
}
