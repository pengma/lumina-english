import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { LearningStage } from "@/types/learning";

const VALID_STAGES: LearningStage[] = ["xiaoxue", "zhongkao", "gaokao", "ielts"];
const VALID_MODULES = ["vocab", "grammar", "reading", "listening"] as const;
type PoolModule = (typeof VALID_MODULES)[number];

const CACHE_TTL_MS = 10 * 60 * 1000;

interface PoolMetaPayload {
  source: "supabase" | "empty";
  ids?: string[];
  items?: Array<{ id: string; category: string }>;
}

const memoryCache = new Map<string, { data: PoolMetaPayload; expiresAt: number }>();

const CACHE_HEADERS = {
  "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
  "Netlify-CDN-Cache-Control": "public, max-age=86400, stale-while-revalidate=604800, durable",
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawModule = searchParams.get("module") || "";
  const rawStage = searchParams.get("stage") || "";
  const rawGrade = searchParams.get("maxGrade");

  if (!VALID_MODULES.includes(rawModule as PoolModule) || !VALID_STAGES.includes(rawStage as LearningStage)) {
    return NextResponse.json({ error: "Invalid module or stage" }, { status: 400 });
  }

  const mod = rawModule as PoolModule;
  const stage = rawStage as LearningStage;
  const rawGradeNum =
    (stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao") &&
    rawGrade &&
    /^\d+$/.test(rawGrade)
      ? Number(rawGrade)
      : undefined;
  const parsedGrade =
    typeof rawGradeNum === "number" &&
    ((stage === "xiaoxue" && rawGradeNum >= 1 && rawGradeNum <= 6) ||
      (stage === "zhongkao" && rawGradeNum >= 7 && rawGradeNum <= 9) ||
      (stage === "gaokao" && rawGradeNum >= 10 && rawGradeNum <= 12))
      ? rawGradeNum
      : undefined;

  const cacheKey = `${mod}:${stage}:${parsedGrade ?? "all"}`;
  const hit = memoryCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return NextResponse.json(hit.data, { headers: CACHE_HEADERS });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.json({ source: "empty" } satisfies PoolMetaPayload, { headers: CACHE_HEADERS });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let payload: PoolMetaPayload = { source: "empty" };

    if (mod === "vocab") {
      let firstQ = supabase.from("vocab_words").select("id", { count: "exact" }).eq("stage", stage);
      if (typeof parsedGrade === "number") {
        firstQ = firstQ.eq("grade_level", parsedGrade);
      }
      const firstPage = await firstQ.range(0, 999);
      const total = firstPage.count ?? firstPage.data?.length ?? 0;
      const allIds: string[] = (firstPage.data ?? []).map((r) => String(r.id));

      if (total > 1000) {
        const extraPromises = [];
        for (let offset = 1000; offset < total; offset += 1000) {
          let nextQ = supabase.from("vocab_words").select("id").eq("stage", stage);
          if (typeof parsedGrade === "number") {
            nextQ = nextQ.eq("grade_level", parsedGrade);
          }
          extraPromises.push(nextQ.range(offset, offset + 999));
        }
        const extraResults = await Promise.all(extraPromises);
        for (const res of extraResults) {
          if (res.data) {
            for (const row of res.data) allIds.push(String(row.id));
          }
        }
      }

      if (allIds.length > 0) {
        payload = { source: "supabase", ids: allIds };
      }
    } else if (mod === "grammar") {
      let firstQ = supabase.from("grammar_questions").select("id, category", { count: "exact" }).eq("stage", stage);
      if (typeof parsedGrade === "number") {
        firstQ = firstQ.eq("grade_level", parsedGrade);
      }
      const firstPage = await firstQ.range(0, 999);
      const total = firstPage.count ?? firstPage.data?.length ?? 0;
      const items: Array<{ id: string; category: string }> = (firstPage.data ?? []).map((r) => ({
        id: String(r.id),
        category: String(r.category),
      }));

      if (total > 1000) {
        const extraPromises = [];
        for (let offset = 1000; offset < total; offset += 1000) {
          let nextQ = supabase.from("grammar_questions").select("id, category").eq("stage", stage);
          if (typeof parsedGrade === "number") {
            nextQ = nextQ.eq("grade_level", parsedGrade);
          }
          extraPromises.push(nextQ.range(offset, offset + 999));
        }
        const extraResults = await Promise.all(extraPromises);
        for (const res of extraResults) {
          if (res.data) {
            for (const row of res.data) {
              items.push({ id: String(row.id), category: String(row.category) });
            }
          }
        }
      }

      if (items.length > 0) {
        payload = { source: "supabase", items };
      }
    } else if (mod === "reading") {
      let q = supabase.from("reading_passages").select("id").eq("stage", stage);
      if (typeof parsedGrade === "number") {
        q = q.eq("grade_level", parsedGrade);
      }
      const { data, error } = await q.limit(1000);
      let ids = (data ?? []).map((r) => String(r.id));
      if (!error && ids.length === 0) {
        const fallbackRes = await supabase.from("reading_passages").select("id").limit(1000);
        ids = (fallbackRes.data ?? []).map((r) => String(r.id));
      }
      if (ids.length > 0) {
        payload = { source: "supabase", ids };
      }
    } else if (mod === "listening") {
      let q = supabase.from("listening_dialogues").select("id").eq("stage", stage);
      if (typeof parsedGrade === "number") {
        q = q.eq("grade_level", parsedGrade);
      }
      const { data, error } = await q.limit(1000);
      if (!error && data && data.length > 0) {
        payload = { source: "supabase", ids: data.map((r) => String(r.id)) };
      }
    }

    if (payload.source === "supabase") {
      memoryCache.set(cacheKey, { data: payload, expiresAt: Date.now() + CACHE_TTL_MS });
    }
    return NextResponse.json(payload, { headers: CACHE_HEADERS });
  } catch {
    return NextResponse.json({ source: "empty" } satisfies PoolMetaPayload, { headers: CACHE_HEADERS });
  }
}
