import { STAGE_CONFIG } from "@/data/seed";
import type { LearningStage, StageMeta } from "@/types/learning";
import type { XiaoxueGrade } from "@/lib/xiaoxue-grade";

export type UiLanguage = "zh" | "en";

export function normalizeUiLanguage(val: unknown, fallback: UiLanguage = "zh"): UiLanguage {
  if (val === "en" || val === "zh") return val;
  return fallback;
}

const STAGE_META_EN: Record<LearningStage, Omit<StageMeta, "id">> = {
  xiaoxue: {
    label: "Primary",
    subtitle: "Goal: Primary School (Grades 1-6) core vocabulary, basic grammar & skills",
    radarLabel: "Primary Standard",
    vocabBadge: "Primary Vocab",
  },
  zhongkao: {
    label: "Middle",
    subtitle: "Goal: Middle School 1,987 core words + reading detail location practice",
    radarLabel: "Middle School",
    vocabBadge: "Middle Vocab",
  },
  gaokao: {
    label: "High",
    subtitle: "Goal: High School 1,924 advanced words + complex sentence logic",
    radarLabel: "High School",
    vocabBadge: "High Vocab",
  },
  ielts: {
    label: "IELTS",
    subtitle: "Goal: IELTS academic paraphrasing + fast reading location training",
    radarLabel: "IELTS 6.5+ Band",
    vocabBadge: "IELTS Vocab",
  },
};

export function getStageMeta(stage: LearningStage, lang: UiLanguage): StageMeta {
  if (lang === "en") {
    return { id: stage, ...STAGE_META_EN[stage] };
  }
  return STAGE_CONFIG[stage];
}

export const XIAOXUE_GRADE_LABELS_EN: Record<XiaoxueGrade, string> = {
  1: "Grade 1",
  2: "Grade 2",
  3: "Grade 3",
  4: "Grade 4",
  5: "Grade 5",
  6: "Grade 6",
};

export function getGradeLabel(grade: XiaoxueGrade, lang: UiLanguage): string {
  if (lang === "en") return XIAOXUE_GRADE_LABELS_EN[grade];
  const zh: Record<XiaoxueGrade, string> = {
    1: "一年级",
    2: "二年级",
    3: "三年级",
    4: "四年级",
    5: "五年级",
    6: "六年级",
  };
  return zh[grade];
}

const GRAMMAR_CATEGORY_EN: Record<string, string> = {
  全部类型: "All Topics",
  定语从句: "Attributive Clause",
  宾语从句: "Object Clause",
  状语从句: "Adverbial Clause",
  名词性从句: "Noun Clause",
  时态与语态: "Tense & Voice",
  动词时态: "Verb Tenses",
  被动语态: "Passive Voice",
  非谓语动词: "Non-finite Verbs",
  虚拟语气: "Subjunctive Mood",
  情态动词: "Modal Verbs",
  介词与连词: "Prepositions & Conjunctions",
  冠词与代词: "Articles & Pronouns",
  主谓一致: "Subject-Verb Agreement",
  倒装与强调: "Inversion & Emphasis",
  特殊句式: "Special Sentences",
  形容词与副词: "Adjectives & Adverbs",
  一般现在时: "Simple Present",
  一般过去时: "Simple Past",
  一般将来时: "Simple Future",
  现在进行时: "Present Continuous",
  名词单复数: "Plural Nouns",
  基础介词: "Basic Prepositions",
  基础句型: "Basic Sentences",
  代词与be动词: "Pronouns & Be-Verbs",
  比较级与最高级: "Comparatives & Superlatives",
};

export function formatGrammarCategory(category: string, lang: UiLanguage): string {
  if (lang === "zh") return category;
  return GRAMMAR_CATEGORY_EN[category] || category;
}
