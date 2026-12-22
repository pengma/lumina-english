import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { SEED_READING_PASSAGE, SEED_VOCAB } from "@/data/seed";
import type { DataSource, LearningStage } from "@/types/learning";

const VALID_STAGES: LearningStage[] = ["xiaoxue", "zhongkao", "gaokao", "ielts"];
const CACHE_TTL_MS = 10 * 60 * 1000;

interface SummaryPayload {
  vocabCount: number;
  readingTitle: string;
  readingQuestionCount: number;
  source: DataSource;
}

const memoryCache = new Map<string, { data: SummaryPayload; expiresAt: number }>();

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
  "Netlify-CDN-Cache-Control": "public, max-age=86400, stale-while-revalidate=604800, durable",
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawStage = searchParams.get("stage") || "zhongkao";
  const stage: LearningStage = VALID_STAGES.includes(rawStage as LearningStage)
    ? (rawStage as LearningStage)
    : "zhongkao";

  const hit = memoryCache.get(stage);
  if (hit && hit.expiresAt > Date.now()) {
    return NextResponse.json(hit.data, { headers: CACHE_HEADERS });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const fallback: SummaryPayload = {
    vocabCount: SEED_VOCAB.length,
    readingTitle: SEED_READING_PASSAGE.title,
    readingQuestionCount: SEED_READING_PASSAGE.questions.length,
    source: "seed",
  };

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json(fallback, { headers: CACHE_HEADERS });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const [vocabCountRes, latestPassageRes] = await Promise.all([
      supabase.from("vocab_words").select("id", { count: "exact", head: true }).eq("stage", stage),
      supabase
        .from("reading_passages")
        .select("id, title")
        .eq("stage", stage)
        .order("created_at", { ascending: false })
        .limit(1),
    ]);

    let firstPassage = latestPassageRes.data?.[0];
    if (!firstPassage) {
      const fallbackPassageRes = await supabase
        .from("reading_passages")
        .select("id, title")
        .order("created_at", { ascending: false })
        .limit(1);
      firstPassage = fallbackPassageRes.data?.[0];
    }

    let readingQuestionCount = SEED_READING_PASSAGE.questions.length;
    if (firstPassage?.id) {
      const { count } = await supabase
        .from("reading_questions")
        .select("id", { count: "exact", head: true })
        .eq("passage_id", firstPassage.id);
      if (typeof count === "number") {
        readingQuestionCount = count;
      }
    }

    const stageVocabCount = vocabCountRes.count ?? 0;
    const payload: SummaryPayload = {
      vocabCount: stageVocabCount > 0 ? stageVocabCount : SEED_VOCAB.length,
      readingTitle: firstPassage?.title ?? SEED_READING_PASSAGE.title,
      readingQuestionCount,
      source: firstPassage || stageVocabCount > 0 ? "supabase" : "seed",
    };

    memoryCache.set(stage, { data: payload, expiresAt: Date.now() + CACHE_TTL_MS });
    return NextResponse.json(payload, { headers: CACHE_HEADERS });
  } catch {
    return NextResponse.json(fallback, { headers: CACHE_HEADERS });
  }
}
