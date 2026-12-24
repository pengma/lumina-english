import type { LearningStage } from "@/types/learning";

export type MasteryModule =
  | "vocab"
  | "grammar"
  | "reading"
  | "listening"
  | "speaking_cue"
  | "speaking_shadow";

export interface ModulePracticePrefs {
  dailyTarget: number;
  includeMastered: boolean;
}

function getScope(userId?: string | null, stage?: LearningStage) {
  return `${userId || "guest"}_${stage || "all"}`;
}

export function getMasteredIds(module: MasteryModule, userId?: string | null, stage?: LearningStage): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`lumina_mastered_${module}_${getScope(userId, stage)}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function addMasteredIds(
  module: MasteryModule,
  ids: string[],
  userId?: string | null,
  stage?: LearningStage
): string[] {
  if (typeof window === "undefined") return ids;
  const current = new Set(getMasteredIds(module, userId, stage));
  for (const id of ids) current.add(String(id));
  const arr = Array.from(current);
  try {
    localStorage.setItem(`lumina_mastered_${module}_${getScope(userId, stage)}`, JSON.stringify(arr));
  } catch {
    // ignore
  }
  return arr;
}

export function removeMasteredIds(
  module: MasteryModule,
  idsToRemove: string[],
  userId?: string | null,
  stage?: LearningStage
): string[] {
  if (typeof window === "undefined") return [];
  const removeSet = new Set(idsToRemove.map(String));
  const remaining = getMasteredIds(module, userId, stage).filter((id) => !removeSet.has(String(id)));
  try {
    if (remaining.length === 0) {
      localStorage.removeItem(`lumina_mastered_${module}_${getScope(userId, stage)}`);
    } else {
      localStorage.setItem(`lumina_mastered_${module}_${getScope(userId, stage)}`, JSON.stringify(remaining));
    }
  } catch {
    // ignore
  }
  return remaining;
}

export function resetMasteredIds(module: MasteryModule, userId?: string | null, stage?: LearningStage): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(`lumina_mastered_${module}_${getScope(userId, stage)}`);
  } catch {
    // ignore
  }
}

export function getModulePrefs(
  module: MasteryModule,
  defaultTarget: number,
  userId?: string | null
): ModulePracticePrefs {
  if (typeof window === "undefined") {
    return { dailyTarget: defaultTarget, includeMastered: false };
  }
  try {
    const raw = localStorage.getItem(`lumina_prefs_${module}_${userId || "guest"}`);
    if (!raw) return { dailyTarget: defaultTarget, includeMastered: false };
    const parsed = JSON.parse(raw) as Partial<ModulePracticePrefs>;
    return {
      dailyTarget: typeof parsed.dailyTarget === "number" && parsed.dailyTarget > 0 ? parsed.dailyTarget : defaultTarget,
      includeMastered: Boolean(parsed.includeMastered),
    };
  } catch {
    return { dailyTarget: defaultTarget, includeMastered: false };
  }
}

export function saveModulePrefs(
  module: MasteryModule,
  prefs: ModulePracticePrefs,
  userId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`lumina_prefs_${module}_${userId || "guest"}`, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function pickRandomItems<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.max(0, count));
}
