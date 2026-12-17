import type { WrongQuestionRecord } from "@/lib/repository";
import type { LearningStage } from "@/types/learning";

export interface GrammarWeakSpot {
  label: string;
  matchedCategory: string | null;
  questionCount: number;
  totalWrongs: number;
  isCurrentStage: boolean;
}

export interface ReadingWeakSpot {
  questionCount: number;
  totalWrongs: number;
}

export interface WeakSpotsSummary {
  topGrammarWeakSpot: GrammarWeakSpot | null;
  readingWeakSpot: ReadingWeakSpot | null;
  totalUnresolved: number;
}

function extractGrammarGroup(title: string, availableCategories?: string[]): { label: string; matchedCategory: string | null } {
  const clean = (title || "").trim();
  const validCats = (availableCategories || []).filter((c) => c && c !== "全部类型");

  // 1. 精确或前缀/包含匹配已有语法分类
  for (const cat of validCats) {
    if (clean === cat || clean.startsWith(cat) || clean.includes(cat)) {
      return { label: cat, matchedCategory: cat };
    }
  }

  // 2. 拆出 "定语从句 · 关系代词" 的主考点前缀
  const primary = clean.split(/[·・:：\-—]/)[0]?.trim() || clean;
  for (const cat of validCats) {
    if (primary && (cat.includes(primary) || primary.includes(cat))) {
      return { label: cat, matchedCategory: cat };
    }
  }

  return { label: primary || "语法专项", matchedCategory: null };
}

export function analyzeWeakSpots(
  records: WrongQuestionRecord[],
  stage: LearningStage,
  availableGrammarCategories?: string[]
): WeakSpotsSummary {
  const unresolved = records.filter((r) => !r.resolved);
  if (unresolved.length === 0) {
    return {
      topGrammarWeakSpot: null,
      readingWeakSpot: null,
      totalUnresolved: 0,
    };
  }

  const stageGrammar = unresolved.filter((r) => r.module === "grammar" && r.stage === stage);
  const allGrammar = unresolved.filter((r) => r.module === "grammar");
  const targetGrammar = stageGrammar.length > 0 ? stageGrammar : allGrammar;
  const isCurrentStage = stageGrammar.length > 0;

  let topGrammarWeakSpot: GrammarWeakSpot | null = null;
  if (targetGrammar.length > 0) {
    const groups = new Map<
      string,
      { label: string; matchedCategory: string | null; questionCount: number; totalWrongs: number }
    >();

    for (const rec of targetGrammar) {
      const { label, matchedCategory } = extractGrammarGroup(rec.title, availableGrammarCategories);
      const key = matchedCategory || label;
      const existing = groups.get(key);
      const wrongs = Math.max(1, rec.wrongCount || 1);
      if (existing) {
        existing.questionCount += 1;
        existing.totalWrongs += wrongs;
        if (!existing.matchedCategory && matchedCategory) {
          existing.matchedCategory = matchedCategory;
        }
      } else {
        groups.set(key, {
          label,
          matchedCategory,
          questionCount: 1,
          totalWrongs: wrongs,
        });
      }
    }

    const sorted = Array.from(groups.values()).sort(
      (a, b) => b.totalWrongs - a.totalWrongs || b.questionCount - a.questionCount
    );
    if (sorted[0]) {
      topGrammarWeakSpot = {
        ...sorted[0],
        isCurrentStage,
      };
    }
  }

  const stageReading = unresolved.filter((r) => r.module === "reading" && r.stage === stage);
  const targetReading = stageReading.length > 0 ? stageReading : unresolved.filter((r) => r.module === "reading");
  const readingWeakSpot: ReadingWeakSpot | null =
    targetReading.length > 0
      ? {
          questionCount: targetReading.length,
          totalWrongs: targetReading.reduce((acc, r) => acc + Math.max(1, r.wrongCount || 1), 0),
        }
      : null;

  return {
    topGrammarWeakSpot,
    readingWeakSpot,
    totalUnresolved: unresolved.length,
  };
}
