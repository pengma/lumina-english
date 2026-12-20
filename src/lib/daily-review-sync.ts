import { createClient } from "@/lib/supabase/client";
import {
  GRAMMAR_QUESTIONS,
  LISTENING_DIALOGUES,
  type GrammarQuestion,
  type ListeningLine,
} from "@/data/modules";
import { SHADOWING_SENTENCES, SPEAKING_CUE_CARDS } from "@/data/speaking-ielts";
import { JUNIOR_ROLEPLAY_DIALOGUES } from "@/data/speaking-junior-dialogues";
import { HIGH_ROLEPLAY_DIALOGUES } from "@/data/speaking-high-dialogues";
import { formatGrammarCategory, formatReadingKicker, type UiLanguage } from "@/lib/i18n";
import type { LearningStage, ReadingPassage, VocabWord } from "@/types/learning";
import {
  getLocalTimeHHMM,
  getLocalTodayStr,
  mergeDailyReviewRecords,
  readDailyReviewRecords,
  type DailyReviewModule,
  type DailyReviewRecord,
} from "./daily-review";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const ALL_ROLEPLAY_DIALOGUES = [...JUNIOR_ROLEPLAY_DIALOGUES, ...HIGH_ROLEPLAY_DIALOGUES];

function stripOptionLetterPrefix(text: string): string {
  return String(text ?? "").replace(/^[A-Fa-f][.、:：)]\s*/, "").trim();
}

function getStartOfLocalTodayIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function maskBlankWord(text: string, blankWord?: string): string {
  const clean = (blankWord || "").trim();
  if (!clean) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b${escaped}\\b`, "i");
  if (re.test(text)) return text.replace(re, "______");
  return text.replace(new RegExp(escaped, "i"), "______");
}

function buildVocabExplanation(exampleEn?: string | null, exampleZh?: string | null, isEn?: boolean): string | undefined {
  const parts = [exampleEn?.trim(), !isEn ? exampleZh?.trim() : undefined].filter(Boolean) as string[];
  return parts.length > 0 ? parts.join("\n") : undefined;
}

function backfillFromLocalCaches(
  userId: string | null | undefined,
  stage: LearningStage,
  module: DailyReviewModule,
  isEn: boolean,
  uiLang: UiLanguage
): DailyReviewRecord[] {
  if (typeof window === "undefined") return [];
  const uid = userId || "guest";
  const today = getLocalTodayStr();
  const out: DailyReviewRecord[] = [];

  try {
    if (module === "vocab") {
      const prefix = `lumina_vocab_session_${uid}_${stage}`;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          date?: string;
          batchWords?: VocabWord[];
          todayStudiedIds?: string[];
          todayCompletionIds?: string[];
        };
        if (parsed.date !== today || !Array.isArray(parsed.batchWords)) continue;
        const byId = new Map(parsed.batchWords.map((w) => [w.id, w]));
        for (const wid of parsed.todayStudiedIds ?? []) {
          const w = byId.get(wid);
          if (!w) continue;
          out.push({
            id: `flash_${w.id}`,
            title: w.word,
            subtitle: [w.ipa, isEn ? undefined : w.meaning].filter(Boolean).join(" · "),
            completedAt: getLocalTimeHHMM(),
            summary: isEn ? "Flashcard" : "记忆卡片",
            items: [
              {
                prompt: isEn ? `Flashcard recall: ${w.word}` : `记忆卡片：${w.word}（${w.meaning}）`,
                userAnswer: isEn ? "Mastered" : "已掌握",
                correctAnswer: isEn ? w.meaning : `${w.pos ? `${w.pos} ` : ""}${w.meaning}`,
                referenceLabel: isEn ? "Meaning: " : "词义：",
                explanation: buildVocabExplanation(w.exampleEn, w.exampleZh, isEn),
                isCorrect: true,
              },
            ],
          });
        }
        for (const wid of parsed.todayCompletionIds ?? []) {
          const w = byId.get(wid);
          if (!w) continue;
          out.push({
            id: `comp_${w.id}`,
            title: w.word,
            subtitle: [w.ipa, isEn ? undefined : w.meaning].filter(Boolean).join(" · "),
            completedAt: getLocalTimeHHMM(),
            summary: isEn ? "Word Fill" : "单词补全",
            items: [
              {
                prompt: isEn ? `Word Fill: ${w.word}` : `单词拼写补全（${w.meaning}）`,
                userAnswer: w.word,
                correctAnswer: w.word,
                explanation: buildVocabExplanation(w.exampleEn, w.exampleZh, isEn),
                isCorrect: true,
              },
            ],
          });
        }
      }
    } else if (module === "reading") {
      const prefix = `lumina_reading_session_${uid}_${stage}`;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          date?: string;
          passages?: ReadingPassage[];
          completedSessionIds?: string[];
        };
        if (parsed.date !== today || !Array.isArray(parsed.passages)) continue;
        const doneSet = new Set(parsed.completedSessionIds ?? []);
        for (const p of parsed.passages) {
          if (!doneSet.has(p.id)) continue;
          out.push({
            id: p.id,
            title: p.title,
            subtitle: formatReadingKicker(p.kicker, stage, uiLang),
            completedAt: getLocalTimeHHMM(),
            summary:
              p.questions.length > 0
                ? isEn
                  ? `${p.questions.length}/${p.questions.length} correct`
                  : `${p.questions.length}/${p.questions.length} 题全对`
                : isEn
                ? "Completed"
                : "已读完成",
            items:
              p.questions.length > 0
                ? p.questions.map((q) => {
                    const cleanOpts = q.options.map(stripOptionLetterPrefix);
                    const ansText = `${LETTERS[q.answer] ?? ""}. ${cleanOpts[q.answer] ?? ""}`;
                    return {
                      prompt: q.question,
                      userAnswer: ansText,
                      correctAnswer: ansText,
                      explanation: q.explanation || undefined,
                      isCorrect: true,
                      options: cleanOpts,
                      userOptionIndex: q.answer,
                      correctOptionIndex: q.answer,
                    };
                  })
                : [
                    {
                      prompt: p.title,
                      userAnswer: isEn ? "Marked as read" : "已完成本篇阅读打卡",
                      isCorrect: true,
                    },
                  ],
          });
        }
      }
    } else if (module === "grammar") {
      const prefix = `lumina_grammar_session_${uid}_${stage}`;
      const localSeedById = new Map(GRAMMAR_QUESTIONS.map((q) => [q.id, q]));
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          date?: string;
          questions?: GrammarQuestion[];
          passedIds?: string[];
        };
        if (parsed.date !== today || !Array.isArray(parsed.passedIds)) continue;
        const byId = new Map<string, GrammarQuestion>(localSeedById);
        for (const q of parsed.questions ?? []) {
          byId.set(q.id, q);
        }
        for (const qid of parsed.passedIds) {
          const q = byId.get(qid);
          if (!q) continue;
          const promptText = (q.sentenceParts ?? [])
            .map((p) => (p.role === "blank" ? "______" : p.text ?? ""))
            .join("");
          const cleanOpts = (q.options ?? []).map(stripOptionLetterPrefix);
          const ansText = `${LETTERS[q.answer] ?? ""}. ${cleanOpts[q.answer] ?? ""}`;
          const expl = [q.rule, q.explanation].filter(Boolean).join(" · ") || undefined;
          out.push({
            id: q.id,
            title: formatGrammarCategory(q.category, uiLang),
            subtitle: isEn ? undefined : q.topic,
            completedAt: getLocalTimeHHMM(),
            summary: isEn ? "Correct" : "答对通过",
            items: [
              {
                prompt: promptText,
                userAnswer: ansText,
                correctAnswer: ansText,
                explanation: expl,
                isCorrect: true,
                options: cleanOpts,
                userOptionIndex: q.answer,
                correctOptionIndex: q.answer,
              },
            ],
          });
        }
      }
    } else if (module === "listening") {
      const prefix = `lumina_listening_session_${uid}_${stage}`;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          date?: string;
          items?: Array<{ id: string; title: string; lines: ListeningLine[] }>;
          completedSessionIds?: string[];
        };
        if (parsed.date !== today || !Array.isArray(parsed.items)) continue;
        const doneSet = new Set(parsed.completedSessionIds ?? []);
        for (const d of parsed.items) {
          if (!doneSet.has(d.id)) continue;
          const blankLines = (d.lines ?? []).filter((l) => (l.blankWord || "").trim().length > 0);
          out.push({
            id: `dict_${d.id}`,
            title: d.title,
            subtitle: isEn ? "Intensive Dictation" : "精听填空",
            completedAt: getLocalTimeHHMM(),
            summary:
              blankLines.length > 0
                ? isEn
                  ? `${blankLines.length}/${blankLines.length} correct`
                  : `${blankLines.length}/${blankLines.length} 空全对`
                : isEn
                ? "Completed"
                : "已完成",
            items:
              blankLines.length > 0
                ? blankLines.map((l) => ({
                    prompt: `${l.speaker}: ${maskBlankWord(l.text, l.blankWord)}`,
                    userAnswer: l.blankWord,
                    correctAnswer: l.blankWord,
                    explanation: !isEn && l.zh ? l.zh : undefined,
                    isCorrect: true,
                  }))
                : [
                    {
                      prompt: d.title,
                      userAnswer: isEn ? "Completed listening" : "已完成精听打卡",
                      isCorrect: true,
                    },
                  ],
          });
        }
      }
    } else if (module === "speaking") {
      const raw = localStorage.getItem(`lumina_speaking_daily_parts_${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          date?: string;
          part1?: boolean;
          part2?: boolean;
          shadow?: boolean;
          part1Done?: boolean;
          part2Done?: boolean;
          shadowDone?: boolean;
          shadowPassedIds?: string[];
        };
        if (parsed.date === today) {
          const p1Done = Boolean(parsed.part1Done ?? parsed.part1);
          const p2Done = Boolean(parsed.part2Done ?? parsed.part2);
          const shadowDone = Boolean(parsed.shadowDone ?? parsed.shadow);

          if (p1Done) {
            out.push({
              id: "p1_today_done",
              title: isEn ? "Part 1 · Scenario Q&A" : "Part 1 · 情景问答",
              subtitle: isEn ? "Completed earlier today" : "今日已完成达标",
              completedAt: getLocalTimeHHMM(),
              summary: isEn ? "Passed" : "已达标",
              items: [
                {
                  prompt: isEn ? "Daily Scenario Q&A Check-in" : "今日情景问答打卡任务",
                  userAnswer: isEn ? "Completed" : "已完成打卡",
                  isCorrect: true,
                },
              ],
            });
          }
          if (p2Done) {
            out.push({
              id: "p2_today_done",
              title: isEn ? "Part 2 · Cue Card Speech" : "Part 2 · 题卡独白陈述",
              subtitle: isEn ? "Completed earlier today" : "今日已完成达标",
              completedAt: getLocalTimeHHMM(),
              summary: isEn ? "Passed" : "已达标",
              items: [
                {
                  prompt: isEn ? "Daily Cue Card Check-in" : "今日题卡独白打卡任务",
                  userAnswer: isEn ? "Completed" : "已完成打卡",
                  isCorrect: true,
                },
              ],
            });
          }

          const shadowById = new Map(SHADOWING_SENTENCES.map((s) => [s.id, s]));
          const roleplayById = new Map(ALL_ROLEPLAY_DIALOGUES.map((d) => [d.id, d]));
          let matchedSpecificShadow = false;
          for (const sid of parsed.shadowPassedIds ?? []) {
            const s = shadowById.get(sid);
            if (s) {
              matchedSpecificShadow = true;
              out.push({
                id: `shadow_${s.id}`,
                title: isEn ? "Shadowing Passed" : "跟读模仿达标",
                subtitle: s.unitBadge,
                completedAt: getLocalTimeHHMM(),
                summary: isEn ? "Passed" : "已达标",
                items: [
                  {
                    prompt: s.sentence,
                    userAnswer: s.sentence,
                    correctAnswer: s.sentence,
                    explanation: isEn ? s.tipEn : s.tip,
                    isCorrect: true,
                  },
                ],
              });
              continue;
            }
            const rp = roleplayById.get(sid);
            if (rp) {
              matchedSpecificShadow = true;
              const studentTurns = rp.turns.filter((t) => t.speaker === "student");
              out.push({
                id: `roleplay_${rp.id}`,
                title: isEn ? rp.titleEn : rp.title,
                subtitle: rp.unitBadge,
                completedAt: getLocalTimeHHMM(),
                summary: isEn ? "Roleplay Passed" : "角色对话达标",
                items: studentTurns.map((t) => ({
                  prompt: isEn ? t.text : `${t.text}（${t.zh}）`,
                  userAnswer: t.text,
                  correctAnswer: t.text,
                  explanation: isEn ? rp.tipEn : rp.tip,
                  isCorrect: true,
                })),
              });
            }
          }

          if (shadowDone && !matchedSpecificShadow) {
            out.push({
              id: "shadow_today_done",
              title: isEn ? "Part 3 · Shadowing Practice" : "Part 3 · 跟读模仿",
              subtitle: isEn ? "Completed earlier today" : "今日已完成达标",
              completedAt: getLocalTimeHHMM(),
              summary: isEn ? "Passed" : "已达标",
              items: [
                {
                  prompt: isEn ? "Daily Shadowing Check-in" : "今日跟读模仿打卡任务",
                  userAnswer: isEn ? "Completed" : "已完成打卡",
                  isCorrect: true,
                },
              ],
            });
          }
        }
      }
    }
  } catch {
    // ignore malformed legacy cache
  }

  return out;
}

async function backfillFromCloud(
  userId: string,
  stage: LearningStage,
  module: DailyReviewModule,
  existing: DailyReviewRecord[],
  isEn: boolean,
  uiLang: UiLanguage
): Promise<DailyReviewRecord[]> {
  const supabase = createClient();
  if (!supabase) return [];

  const startIso = getStartOfLocalTodayIso();
  const out: DailyReviewRecord[] = [];

  try {
    if (module === "vocab") {
      const { data: progRows } = await supabase
        .from("user_vocab_progress")
        .select("word_id, last_reviewed_at, state")
        .eq("user_id", userId)
        .gte("last_reviewed_at", startIso)
        .eq("state", "review")
        .limit(200);

      const wordIds = Array.from(new Set((progRows ?? []).map((r) => String(r.word_id))));
      if (wordIds.length === 0) return [];
      const timeById = new Map(
        (progRows ?? []).map((r) => [String(r.word_id), getLocalTimeHHMM(r.last_reviewed_at)])
      );

      const existingWordIds = new Set(
        existing.map((r) => r.id.replace(/^(flash_|comp_|cloud_vocab_)/, ""))
      );
      const missingIds = wordIds.filter((id) => !existingWordIds.has(id));
      if (missingIds.length === 0) return [];

      const { data: words } = await supabase
        .from("vocab_words")
        .select("id, word, ipa, pos, meaning, example_en, example_zh, stage")
        .in("id", missingIds)
        .eq("stage", stage);

      for (const w of words ?? []) {
        const id = String(w.id);
        out.push({
          id: `cloud_vocab_${id}`,
          title: w.word,
          subtitle: [w.ipa, isEn ? undefined : w.meaning].filter(Boolean).join(" · "),
          completedAt: timeById.get(id) || getLocalTimeHHMM(),
          summary: isEn ? "Completed" : "已掌握打卡",
          items: [
            {
              prompt: isEn ? `Vocabulary: ${w.word}` : `词汇打卡：${w.word}（${w.meaning}）`,
              userAnswer: w.word,
              correctAnswer: isEn ? w.meaning : `${w.pos ? `${w.pos} ` : ""}${w.meaning}`,
              referenceLabel: isEn ? "Meaning: " : "词义：",
              explanation: buildVocabExplanation(w.example_en, w.example_zh, isEn),
              isCorrect: true,
            },
          ],
        });
      }
    } else if (module === "reading") {
      const { data: mRows } = await supabase
        .from("user_item_mastery")
        .select("item_id, mastered_at")
        .eq("user_id", userId)
        .eq("module", "reading")
        .eq("stage", stage)
        .gte("mastered_at", startIso)
        .limit(100);

      const existingIds = new Set(existing.map((r) => r.id));
      const missingIds = (mRows ?? [])
        .map((r) => String(r.item_id))
        .filter((id) => !existingIds.has(id));
      if (missingIds.length === 0) return [];

      const timeById = new Map(
        (mRows ?? []).map((r) => [String(r.item_id), getLocalTimeHHMM(r.mastered_at)])
      );

      const [{ data: passages }, { data: questions }] = await Promise.all([
        supabase
          .from("reading_passages")
          .select("id, title, kicker")
          .in("id", missingIds),
        supabase
          .from("reading_questions")
          .select("id, passage_id, sort_order, prompt, options, correct_index, explanation")
          .in("passage_id", missingIds)
          .order("sort_order", { ascending: true }),
      ]);

      for (const p of passages ?? []) {
        const pid = String(p.id);
        const qs = (questions ?? []).filter((q) => String(q.passage_id) === pid);
        out.push({
          id: pid,
          title: p.title,
          subtitle: formatReadingKicker(p.kicker, stage, uiLang),
          completedAt: timeById.get(pid) || getLocalTimeHHMM(),
          summary:
            qs.length > 0
              ? isEn
                ? `${qs.length}/${qs.length} correct`
                : `${qs.length}/${qs.length} 题全对`
              : isEn
              ? "Completed"
              : "已读完成",
          items:
            qs.length > 0
              ? qs.map((q) => {
                  const rawOpts = Array.isArray(q.options) ? q.options : [];
                  const cleanOpts = rawOpts.map(stripOptionLetterPrefix);
                  const ansIdx = Number(q.correct_index) || 0;
                  const ansText = `${LETTERS[ansIdx] ?? ""}. ${cleanOpts[ansIdx] ?? ""}`;
                  return {
                    prompt: q.prompt,
                    userAnswer: ansText,
                    correctAnswer: ansText,
                    explanation: q.explanation || undefined,
                    isCorrect: true,
                    options: cleanOpts,
                    userOptionIndex: ansIdx,
                    correctOptionIndex: ansIdx,
                  };
                })
              : [
                  {
                    prompt: p.title,
                    userAnswer: isEn ? "Marked as read" : "已完成本篇阅读打卡",
                    isCorrect: true,
                  },
                ],
        });
      }
    } else if (module === "grammar") {
      const { data: mRows } = await supabase
        .from("user_item_mastery")
        .select("item_id, mastered_at")
        .eq("user_id", userId)
        .eq("module", "grammar")
        .eq("stage", stage)
        .gte("mastered_at", startIso)
        .limit(200);

      const existingIds = new Set(existing.map((r) => r.id));
      const missingIds = (mRows ?? [])
        .map((r) => String(r.item_id))
        .filter((id) => !existingIds.has(id));
      if (missingIds.length === 0) return [];

      const timeById = new Map(
        (mRows ?? []).map((r) => [String(r.item_id), getLocalTimeHHMM(r.mastered_at)])
      );

      const { data: qRows } = await supabase
        .from("grammar_questions")
        .select("id, category, topic, sentence_parts, options, answer, rule, explanation")
        .in("id", missingIds);

      for (const q of qRows ?? []) {
        const qid = String(q.id);
        const parts = Array.isArray(q.sentence_parts)
          ? (q.sentence_parts as Array<{ text?: string; role?: string }>)
          : [];
        const promptText = parts
          .map((p) => (p.role === "blank" ? "______" : p.text ?? ""))
          .join("");
        const rawOpts = Array.isArray(q.options) ? q.options : [];
        const cleanOpts = rawOpts.map(stripOptionLetterPrefix);
        const ansIdx = Number(q.answer) || 0;
        const ansText = `${LETTERS[ansIdx] ?? ""}. ${cleanOpts[ansIdx] ?? ""}`;
        const expl = [q.rule, q.explanation].filter(Boolean).join(" · ") || undefined;
        out.push({
          id: qid,
          title: formatGrammarCategory(q.category, uiLang),
          subtitle: isEn ? undefined : q.topic,
          completedAt: timeById.get(qid) || getLocalTimeHHMM(),
          summary: isEn ? "Correct" : "答对通过",
          items: [
            {
              prompt: promptText,
              userAnswer: ansText,
              correctAnswer: ansText,
              explanation: expl,
              isCorrect: true,
              options: cleanOpts,
              userOptionIndex: ansIdx,
              correctOptionIndex: ansIdx,
            },
          ],
        });
      }
    } else if (module === "listening") {
      const { data: mRows } = await supabase
        .from("user_item_mastery")
        .select("item_id, mastered_at")
        .eq("user_id", userId)
        .eq("module", "listening")
        .eq("stage", stage)
        .gte("mastered_at", startIso)
        .limit(100);

      const existingIds = new Set(existing.map((r) => r.id));
      const missingIds = (mRows ?? [])
        .map((r) => String(r.item_id))
        .filter((id) => !existingIds.has(`dict_${id}`));
      if (missingIds.length === 0) return [];

      const timeById = new Map(
        (mRows ?? []).map((r) => [String(r.item_id), getLocalTimeHHMM(r.mastered_at)])
      );

      const localById = new Map(LISTENING_DIALOGUES.map((d) => [d.id, d]));
      const cloudIds = missingIds.filter((id) => !localById.has(id));
      const cloudMap = new Map<string, { id: string; title: string; lines: ListeningLine[] }>();
      if (cloudIds.length > 0) {
        const { data: rows } = await supabase
          .from("listening_dialogues")
          .select("id, title, lines")
          .in("id", cloudIds);
        for (const r of rows ?? []) {
          cloudMap.set(String(r.id), {
            id: String(r.id),
            title: r.title,
            lines: Array.isArray(r.lines) ? (r.lines as ListeningLine[]) : [],
          });
        }
      }

      for (const id of missingIds) {
        const d = localById.get(id) ?? cloudMap.get(id);
        if (!d) continue;
        const blankLines = (d.lines ?? []).filter((l) => (l.blankWord || "").trim().length > 0);
        out.push({
          id: `dict_${id}`,
          title: d.title,
          subtitle: isEn ? "Intensive Dictation" : "精听填空",
          completedAt: timeById.get(id) || getLocalTimeHHMM(),
          summary:
            blankLines.length > 0
              ? isEn
                ? `${blankLines.length}/${blankLines.length} correct`
                : `${blankLines.length}/${blankLines.length} 空全对`
              : isEn
              ? "Completed"
              : "已完成",
          items:
            blankLines.length > 0
              ? blankLines.map((l) => ({
                  prompt: `${l.speaker}: ${maskBlankWord(l.text, l.blankWord)}`,
                  userAnswer: l.blankWord,
                  correctAnswer: l.blankWord,
                  explanation: !isEn && l.zh ? l.zh : undefined,
                  isCorrect: true,
                }))
              : [
                  {
                    prompt: d.title,
                    userAnswer: isEn ? "Completed listening" : "已完成精听打卡",
                    isCorrect: true,
                  },
                ],
        });
      }
    } else if (module === "speaking") {
      const trackStage: LearningStage = stage === "ielts" ? "ielts" : "zhongkao";
      const { data: mRows } = await supabase
        .from("user_item_mastery")
        .select("module, item_id, mastered_at")
        .eq("user_id", userId)
        .in("module", ["speaking_cue", "speaking_shadow"])
        .in("stage", Array.from(new Set([stage, trackStage])))
        .gte("mastered_at", startIso)
        .limit(100);

      const existingIds = new Set(existing.map((r) => r.id));
      const cueById = new Map(SPEAKING_CUE_CARDS.map((c) => [c.id, c]));
      const shadowById = new Map(SHADOWING_SENTENCES.map((s) => [s.id, s]));
      const roleplayById = new Map(ALL_ROLEPLAY_DIALOGUES.map((d) => [d.id, d]));

      for (const r of mRows ?? []) {
        const id = String(r.item_id);
        const hhmm = getLocalTimeHHMM(r.mastered_at);
        if (r.module === "speaking_cue") {
          const recId = `p2_${id}`;
          if (existingIds.has(recId)) continue;
          const cue = cueById.get(id);
          if (!cue) continue;
          out.push({
            id: recId,
            title: `Part 2 · ${isEn ? cue.titleEn : cue.title || cue.titleEn}`,
            subtitle: isEn ? "Cue Card Speech" : "题卡独白陈述",
            completedAt: hhmm,
            summary: isEn ? "Completed" : "已达标",
            items: [
              {
                prompt: cue.prompt,
                userAnswer: isEn ? "Completed earlier today" : "今日已完成该题卡打卡",
                isCorrect: true,
              },
            ],
          });
        } else if (r.module === "speaking_shadow") {
          const s = shadowById.get(id);
          if (s) {
            const recId = `shadow_${id}`;
            if (existingIds.has(recId)) continue;
            out.push({
              id: recId,
              title: isEn ? "Shadowing Passed" : "跟读模仿达标",
              subtitle: s.unitBadge,
              completedAt: hhmm,
              summary: isEn ? "Passed" : "已达标",
              items: [
                {
                  prompt: s.sentence,
                  userAnswer: s.sentence,
                  correctAnswer: s.sentence,
                  explanation: isEn ? s.tipEn : s.tip,
                  isCorrect: true,
                },
              ],
            });
            continue;
          }
          const rp = roleplayById.get(id);
          if (rp) {
            const recId = `roleplay_${id}`;
            if (existingIds.has(recId)) continue;
            const studentTurns = rp.turns.filter((t) => t.speaker === "student");
            out.push({
              id: recId,
              title: isEn ? rp.titleEn : rp.title,
              subtitle: rp.unitBadge,
              completedAt: hhmm,
              summary: isEn ? "Roleplay Passed" : "角色对话达标",
              items: studentTurns.map((t) => ({
                prompt: isEn ? t.text : `${t.text}（${t.zh}）`,
                userAnswer: t.text,
                correctAnswer: t.text,
                explanation: isEn ? rp.tipEn : rp.tip,
                isCorrect: true,
              })),
            });
          }
        }
      }
    }
  } catch {
    // ignore network / schema errors cleanly
  }

  return out;
}

/**
 * 读取当天已打卡记录，并自动从本地旧会话缓存与 Supabase 云端当天掌握记录中回填（兼容部署前已完成打卡或跨设备登录的账号）。
 */
export async function hydrateDailyReviewRecords(params: {
  userId: string | null | undefined;
  stage: LearningStage;
  module: DailyReviewModule;
  uiLang: UiLanguage;
}): Promise<DailyReviewRecord[]> {
  const { userId, stage, module, uiLang } = params;
  const isEn = uiLang === "en";

  const localBackfill = backfillFromLocalCaches(userId, stage, module, isEn, uiLang);
  let merged =
    localBackfill.length > 0
      ? mergeDailyReviewRecords(userId, stage, module, localBackfill)
      : readDailyReviewRecords(userId, stage, module);

  if (userId) {
    const cloudBackfill = await backfillFromCloud(userId, stage, module, merged, isEn, uiLang);
    if (cloudBackfill.length > 0) {
      merged = mergeDailyReviewRecords(userId, stage, module, cloudBackfill);
    }
  }

  return merged;
}
