import type { FSRSRating } from "@/types/learning";

export interface ReviewScheduleResult {
  nextIntervalDays: number;
  label: string;
  requeueInSession: boolean;
}

/**
 * 轻量 FSRS 间隔重复调度函数（MVP 版）
 * 后续可无缝替换为 ts-fsrs 并持久化到 Supabase user_vocab_progress 表
 */
export function scheduleNextReview(
  rating: FSRSRating,
  currentIntervalDays = 1
): ReviewScheduleResult {
  switch (rating) {
    case "again":
      return { nextIntervalDays: 0, label: "本轮重现", requeueInSession: true };
    case "hard":
      return {
        nextIntervalDays: Math.max(1, Math.round(currentIntervalDays * 1.2)),
        label: "1 天后",
        requeueInSession: false,
      };
    case "good":
      return {
        nextIntervalDays: Math.max(4, Math.round(currentIntervalDays * 2.5)),
        label: "4 天后",
        requeueInSession: false,
      };
    case "easy":
      return {
        nextIntervalDays: Math.max(12, Math.round(currentIntervalDays * 4)),
        label: "12 天后",
        requeueInSession: false,
      };
  }
}
