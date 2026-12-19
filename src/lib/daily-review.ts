import type { LearningStage } from "@/types/learning";

export type DailyReviewModule = "vocab" | "reading" | "grammar" | "listening" | "speaking";

export interface DailyReviewSubItem {
  prompt: string;
  userAnswer: string;
  correctAnswer?: string;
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

export function getLocalTimeHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function getDailyReviewKey(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule
): string {
  return `lumina_daily_review_${userId || "guest"}_${stage}_${module}`;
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
    return Array.isArray(parsed.records) ? parsed.records : [];
  } catch {
    return [];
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
  const next =
    idx >= 0
      ? existing.map((r, i) => (i === idx ? record : r))
      : [...existing, record];
  if (typeof window !== "undefined") {
    try {
      const payload: StoredDailyReviewPayload = {
        date: getLocalTodayStr(),
        stage,
        module,
        records: next.slice(-200),
      };
      localStorage.setItem(getDailyReviewKey(userId, stage, module), JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}
