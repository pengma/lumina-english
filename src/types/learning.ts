export type LearningStage = "xiaoxue" | "zhongkao" | "gaokao" | "ielts";

export type DataSource = "supabase" | "seed";

export interface StageMeta {
  id: LearningStage;
  label: string;
  subtitle: string;
  radarLabel: string;
  vocabBadge: string;
}

export interface VocabWord {
  id: string;
  word: string;
  ipa: string;
  pos: string;
  meaning: string;
  exampleEn: string;
  exampleZh: string;
  collocation: string;
  ieltsSynonyms: string[];
  stage: LearningStage;
  gradeLevel?: number;
}

export interface SavedWord {
  word: string;
  ipa: string;
  meaning: string;
}

export interface EvidenceSpan {
  id: string;
  text: string;
}

export interface ReadingParagraph {
  id: string;
  text: string;
  zh?: string;
  evidence_spans?: EvidenceSpan[];
}

export interface GrammarNote {
  sentence: string;
  note: string;
}

export interface ReadingQuestion {
  id: string | number;
  type: string;
  question: string;
  options: string[];
  answer: number;
  evidenceId: string;
  explanation: string;
}

export interface ReadingPassage {
  id: string;
  title: string;
  titleZh?: string;
  kicker: string;
  stage: LearningStage;
  gradeLevel?: number;
  wordCount: number;
  estimatedMinutes: number;
  paragraphs: ReadingParagraph[];
  dictionary: Record<string, { ipa: string; meaning: string }>;
  grammarNotes: GrammarNote[];
  questions: ReadingQuestion[];
}

export type FSRSRating = "again" | "hard" | "good" | "easy";
