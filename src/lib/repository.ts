import { createClient } from "@/lib/supabase/client";
import { SEED_READING_PASSAGE, SEED_VOCAB } from "@/data/seed";
import { GRAMMAR_QUESTIONS, LISTENING_DIALOGUES, type GrammarQuestion, type ListeningItem } from "@/data/modules";
import type { DataSource, FSRSRating, LearningStage, ReadingPassage, SavedWord, VocabWord } from "@/types/learning";

interface VocabRow {
  id: string;
  word: string;
  ipa: string;
  pos: string;
  meaning: string;
  example_en: string;
  example_zh: string;
  collocation: string | null;
  ielts_synonyms: string[] | null;
  stage: LearningStage;
  grade_level?: number | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CachedPoolMeta {
  source: "supabase" | "empty";
  ids?: string[];
  items?: Array<{ id: string; category: string }>;
}

const CLIENT_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MASTERY_CACHE_TTL_MS = 5 * 60 * 1000;
const PREFETCH_BATCH_TTL_MS = 10 * 60 * 1000;
const PREWARM_THROTTLE_MS = 3 * 60 * 1000;
const POOL_META_LS_PREFIX = "lumina_pool_meta_v1:";
const SUMMARY_LS_PREFIX = "lumina_dash_summary_v1:";
const poolMetaCache = new Map<string, { data: CachedPoolMeta; expiresAt: number }>();
const poolMetaInflight = new Map<string, Promise<CachedPoolMeta | null>>();
const cloudMasteryCache = new Map<string, { ids: Set<string>; expiresAt: number }>();
const cloudVocabMasteryCache = new Map<string, { ids: Set<string>; expiresAt: number }>();
const cloudMasteryStageInflight = new Map<string, Promise<void>>();
const cloudVocabInflight = new Map<string, Promise<string[]>>();
const prewarmedStageKeys = new Map<string, number>();

type PrefetchMod = "vocab" | "grammar" | "reading" | "listening";
interface PrefetchedBatchEntry {
  mod: PrefetchMod;
  userId: string;
  stage: LearningStage;
  expiresAt: number;
  promise: Promise<unknown>;
}
const prefetchedPracticeBatches = new Map<string, PrefetchedBatchEntry>();

const ALL_CLOUD_MASTERY_MODULES: CloudMasteryModule[] = [
  "grammar",
  "reading",
  "listening",
  "speaking_cue",
  "speaking_shadow",
];

const dashboardSummaryCache = new Map<
  LearningStage,
  {
    data: { vocabCount: number; readingTitle: string; readingQuestionCount: number; source: DataSource };
    expiresAt: number;
  }
>();

function buildPrefetchBatchKey(params: {
  mod: PrefetchMod;
  userId?: string | null;
  stage: LearningStage;
  maxGrade?: number;
  dailyTarget: number;
  includeMastered: boolean;
  category?: string;
}): string {
  const uid = params.userId || "guest";
  const gradeTag = typeof params.maxGrade === "number" ? String(params.maxGrade) : "all";
  const catTag = params.mod === "grammar" ? params.category || "全部类型" : "";
  return `${params.mod}:${uid}:${params.stage}:${gradeTag}:${params.dailyTarget}:${params.includeMastered ? "1" : "0"}:${catTag}`;
}

function invalidatePrefetchedModuleBatches(mod: PrefetchMod, userId?: string | null, stage?: LearningStage): void {
  const uid = userId || "guest";
  for (const [key, entry] of prefetchedPracticeBatches.entries()) {
    if (entry.mod !== mod) continue;
    if (userId && entry.userId !== uid) continue;
    if (stage && entry.stage !== stage) continue;
    prefetchedPracticeBatches.delete(key);
  }
}

function hasStaleLocalMastery(
  mod: PrefetchMod,
  stage: LearningStage,
  maxGrade: number | undefined,
  localMasteredIds: string[],
  prefetchedMasteredIds: string[]
): boolean {
  if (localMasteredIds.length === 0) return false;
  const prefetchedSet = new Set(prefetchedMasteredIds);
  const isGradeStage = stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao";
  const gradeParam = isGradeStage && typeof maxGrade === "number" ? String(maxGrade) : "";
  const cacheKey = `${mod}:${stage}:${gradeParam || "all"}`;
  const poolHit = poolMetaCache.get(cacheKey);
  if (!poolHit) return false;
  const poolIdSet = new Set(
    Array.isArray(poolHit.data.ids)
      ? poolHit.data.ids
      : Array.isArray(poolHit.data.items)
      ? poolHit.data.items.map((it) => it.id)
      : []
  );
  if (poolIdSet.size === 0) return false;
  for (const id of localMasteredIds) {
    if (poolIdSet.has(id) && !prefetchedSet.has(id)) {
      return true;
    }
  }
  return false;
}

export function clearClientMasteryCaches(): void {
  cloudMasteryCache.clear();
  cloudVocabMasteryCache.clear();
  cloudMasteryStageInflight.clear();
  cloudVocabInflight.clear();
  prewarmedStageKeys.clear();
  prefetchedPracticeBatches.clear();
}

async function getAllCloudVocabMasteredIds(userId: string): Promise<string[]> {
  const hit = cloudVocabMasteryCache.get(userId);
  if (hit && hit.expiresAt > Date.now()) {
    return Array.from(hit.ids);
  }
  const existing = cloudVocabInflight.get(userId);
  if (existing) return existing;

  const supabase = createClient();
  if (!supabase) return [];

  const req = (async () => {
    try {
      const ids = new Set<string>();
      const pageSize = 1000;
      for (let offset = 0; offset < 10000; offset += pageSize) {
        const { data, error } = await supabase
          .from("user_vocab_progress")
          .select("word_id")
          .eq("user_id", userId)
          .eq("state", "review")
          .range(offset, offset + pageSize - 1);
        if (error || !data) {
          return Array.from(ids);
        }
        for (const r of data) ids.add(String(r.word_id));
        if (data.length < pageSize) break;
      }
      cloudVocabMasteryCache.set(userId, {
        ids,
        expiresAt: Date.now() + MASTERY_CACHE_TTL_MS,
      });
      return Array.from(ids);
    } catch {
      return [];
    } finally {
      cloudVocabInflight.delete(userId);
    }
  })();

  cloudVocabInflight.set(userId, req);
  return req;
}

async function fetchAllStageCloudMastery(userId: string, stage: LearningStage): Promise<void> {
  const inflightKey = `${userId}:${stage}`;
  const existing = cloudMasteryStageInflight.get(inflightKey);
  if (existing) return existing;

  const supabase = createClient();
  if (!supabase) return;

  const req = (async () => {
    try {
      const buckets = new Map<CloudMasteryModule, Set<string>>();
      for (const m of ALL_CLOUD_MASTERY_MODULES) {
        buckets.set(m, new Set<string>());
      }
      const pageSize = 1000;
      let hadError = false;
      for (let offset = 0; offset < 10000; offset += pageSize) {
        const { data, error } = await supabase
          .from("user_item_mastery")
          .select("module, item_id")
          .eq("user_id", userId)
          .eq("stage", stage)
          .range(offset, offset + pageSize - 1);
        if (error || !data) {
          hadError = true;
          break;
        }
        for (const row of data) {
          const mod = row.module as CloudMasteryModule;
          const bucket = buckets.get(mod);
          if (bucket) bucket.add(String(row.item_id));
        }
        if (data.length < pageSize) break;
      }
      if (!hadError) {
        const expiresAt = Date.now() + MASTERY_CACHE_TTL_MS;
        for (const [mod, set] of buckets.entries()) {
          cloudMasteryCache.set(`${userId}:${mod}:${stage}`, { ids: set, expiresAt });
        }
      }
    } catch {
      // ignore transient network errors
    } finally {
      cloudMasteryStageInflight.delete(inflightKey);
    }
  })();

  cloudMasteryStageInflight.set(inflightKey, req);
  return req;
}

function readLocalCache<T>(storageKey: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: T; expiresAt?: number };
    if (parsed && typeof parsed.expiresAt === "number" && parsed.expiresAt > Date.now() && parsed.data) {
      return parsed.data;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeLocalCache<T>(storageKey: string, data: T, ttlMs: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ data, expiresAt: Date.now() + ttlMs })
    );
  } catch {
    // ignore quota / private mode errors
  }
}

async function fetchCachedPoolMeta(
  mod: "vocab" | "grammar" | "reading" | "listening",
  stage: LearningStage,
  maxGrade?: number
): Promise<CachedPoolMeta | null> {
  if (typeof window === "undefined") return null;
  const isGradeStage = stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao";
  const gradeParam = isGradeStage && typeof maxGrade === "number" ? String(maxGrade) : "";
  const cacheKey = `${mod}:${stage}:${gradeParam || "all"}`;
  const hit = poolMetaCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }
  const persisted = readLocalCache<CachedPoolMeta>(`${POOL_META_LS_PREFIX}${cacheKey}`);
  if (persisted && persisted.source === "supabase") {
    poolMetaCache.set(cacheKey, { data: persisted, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
    return persisted;
  }
  const inflight = poolMetaInflight.get(cacheKey);
  if (inflight) return inflight;

  const req = (async () => {
    try {
      const qs = new URLSearchParams({ module: mod, stage });
      if (gradeParam) qs.set("maxGrade", gradeParam);
      const res = await fetch(`/api/content/pool-meta?${qs.toString()}`);
      if (!res.ok) return null;
      const data = (await res.json()) as CachedPoolMeta;
      if (data.source === "supabase") {
        poolMetaCache.set(cacheKey, { data, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
        writeLocalCache(`${POOL_META_LS_PREFIX}${cacheKey}`, data, CLIENT_CACHE_TTL_MS);
        return data;
      }
      return null;
    } catch {
      return null;
    } finally {
      poolMetaInflight.delete(cacheKey);
    }
  })();

  poolMetaInflight.set(cacheKey, req);
  return req;
}

export async function fetchCachedPoolMetaIds(
  mod: "vocab" | "grammar" | "reading" | "listening",
  stage: LearningStage,
  maxGrade?: number
): Promise<string[]> {
  const meta = await fetchCachedPoolMeta(mod, stage, maxGrade);
  if (!meta) return [];
  if (Array.isArray(meta.ids)) return meta.ids;
  if (Array.isArray(meta.items)) return meta.items.map((it) => it.id);
  return [];
}

function mapVocabRow(row: VocabRow): VocabWord {
  return {
    id: row.id,
    word: row.word,
    ipa: row.ipa,
    pos: row.pos,
    meaning: row.meaning,
    exampleEn: row.example_en,
    exampleZh: row.example_zh,
    collocation: row.collocation ?? "",
    ieltsSynonyms: row.ielts_synonyms ?? [],
    stage: row.stage,
    gradeLevel: row.grade_level ?? undefined,
  };
}

/**
 * 优先从 Supabase 读取指定阶段词库（支持免登录公共只读）；若已登录则优先排序到期/未学单词
 */
export async function fetchVocabByStage(
  stage: LearningStage,
  limit = 20,
  userId?: string | null
): Promise<{ words: VocabWord[]; source: DataSource }> {
  const supabase = createClient();
  if (!supabase) {
    return { words: SEED_VOCAB, source: "seed" };
  }

  try {
    let { data, error } = await supabase
      .from("vocab_words")
      .select("id, word, ipa, pos, meaning, example_en, example_zh, collocation, ielts_synonyms, stage")
      .eq("stage", stage)
      .order("created_at", { ascending: true })
      .limit(limit);

    if (!error && (!data || data.length === 0)) {
      const fallbackRes = await supabase
        .from("vocab_words")
        .select("id, word, ipa, pos, meaning, example_en, example_zh, collocation, ielts_synonyms, stage")
        .order("created_at", { ascending: true })
        .limit(limit);
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error || !data || data.length === 0) {
      return { words: SEED_VOCAB, source: "seed" };
    }

    let words = (data as VocabRow[]).map(mapVocabRow);

    // 若已登录，按 user_vocab_progress 的 due_at 将到期词与新词排在前面
    if (userId) {
      const { data: progressRows } = await supabase
        .from("user_vocab_progress")
        .select("word_id, due_at")
        .eq("user_id", userId)
        .in(
          "word_id",
          words.map((w) => w.id)
        );

      if (progressRows && progressRows.length > 0) {
        const dueMap = new Map<string, number>();
        for (const p of progressRows) {
          dueMap.set(p.word_id, new Date(p.due_at).getTime());
        }
        const now = Date.now();
        words = [...words].sort((a, b) => {
          const da = dueMap.get(a.id) ?? now - 1;
          const db = dueMap.get(b.id) ?? now - 1;
          return da - db;
        });
      }
    }

    return { words, source: "supabase" };
  } catch {
    return { words: SEED_VOCAB, source: "seed" };
  }
}

/**
 * 随机抽取指定数量的词汇（默认过滤已掌握词汇），并返回当前阶段总词数与已掌握词数
 */
export async function fetchVocabPoolForPractice(params: {
  stage: LearningStage;
  maxGrade?: number;
  dailyTarget: number;
  includeMastered: boolean;
  localMasteredIds: string[];
  excludeIds?: string[];
  userId?: string | null;
  skipPrefetchConsume?: boolean;
}): Promise<{
  words: VocabWord[];
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
}> {
  const isXiaoxueFiltered =
    (params.stage === "xiaoxue" || params.stage === "zhongkao" || params.stage === "gaokao") &&
    typeof params.maxGrade === "number";

  if (!params.skipPrefetchConsume && (!params.excludeIds || params.excludeIds.length === 0)) {
    const prefetchKey = buildPrefetchBatchKey({
      mod: "vocab",
      userId: params.userId,
      stage: params.stage,
      maxGrade: isXiaoxueFiltered ? params.maxGrade : undefined,
      dailyTarget: params.dailyTarget,
      includeMastered: params.includeMastered,
    });
    const entry = prefetchedPracticeBatches.get(prefetchKey);
    if (entry && entry.expiresAt > Date.now()) {
      prefetchedPracticeBatches.delete(prefetchKey);
      const prefetched = (await entry.promise) as {
        words: VocabWord[];
        totalCount: number;
        masteredIds: string[];
        source: DataSource;
      } | null;
      if (prefetched && prefetched.source === "supabase") {
        const localSetCheck = new Set(params.localMasteredIds);
        const hasConflict =
          (!params.includeMastered && prefetched.words.some((w) => localSetCheck.has(w.id))) ||
          hasStaleLocalMastery(
            "vocab",
            params.stage,
            isXiaoxueFiltered ? params.maxGrade : undefined,
            params.localMasteredIds,
            prefetched.masteredIds
          );
        if (!hasConflict) {
          return prefetched;
        }
      }
    }
  }

  const supabase = createClient();
  const localSet = new Set(params.localMasteredIds);
  const excludeSet = new Set(params.excludeIds ?? []);

  const filterLocal = () => {
    const stageSeed = SEED_VOCAB.filter((w) => w.stage === params.stage);
    const base = stageSeed.length > 0 ? stageSeed : SEED_VOCAB;
    return isXiaoxueFiltered ? base.filter((w) => (w.gradeLevel ?? 3) === params.maxGrade!) : base;
  };

  if (!supabase) {
    const all = filterLocal();
    const masteredIds = all.filter((w) => localSet.has(w.id)).map((w) => w.id);
    const pool = all.filter((w) => !excludeSet.has(w.id) && (params.includeMastered || !localSet.has(w.id)));
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return {
      words: copy.slice(0, params.dailyTarget),
      totalCount: all.length,
      masteredIds,
      source: "seed",
    };
  }

  try {
    // 优先走同源服务端缓存的词库 ID 池，并行拉取用户云端已掌握词条，消除跨海多轮翻页 RTT
    const [cachedMeta, cloudVocabIds] = await Promise.all([
      fetchCachedPoolMeta("vocab", params.stage, isXiaoxueFiltered ? params.maxGrade : undefined),
      params.userId ? getAllCloudVocabMasteredIds(params.userId) : Promise.resolve([]),
    ]);

    let allStageIds: string[] = cachedMeta?.ids ?? [];
    if (allStageIds.length === 0) {
      let idQuery = supabase.from("vocab_words").select("id", { count: "exact" }).eq("stage", params.stage);
      if (isXiaoxueFiltered) {
        idQuery = idQuery.eq("grade_level", params.maxGrade!);
      }
      const firstPageRes = await idQuery.range(0, 999);
      const totalStageCount = firstPageRes.count ?? firstPageRes.data?.length ?? 0;
      allStageIds = (firstPageRes.data ?? []).map((r) => r.id);

      if (totalStageCount > 1000) {
        const extraPromises = [];
        for (let offset = 1000; offset < totalStageCount; offset += 1000) {
          let nextQ = supabase.from("vocab_words").select("id").eq("stage", params.stage);
          if (isXiaoxueFiltered) {
            nextQ = nextQ.eq("grade_level", params.maxGrade!);
          }
          extraPromises.push(nextQ.range(offset, offset + 999));
        }
        const extraResults = await Promise.all(extraPromises);
        for (const res of extraResults) {
          if (res.data) {
            for (const row of res.data) allStageIds.push(row.id);
          }
        }
      }
    }

    if (allStageIds.length === 0) {
      const local = filterLocal();
      return {
        words: local.slice(0, params.dailyTarget),
        totalCount: local.length,
        masteredIds: [],
        source: "seed",
      };
    }

    const masteredSet = new Set<string>(localSet);
    for (const wid of cloudVocabIds) masteredSet.add(wid);

    const stageIdSet = new Set(allStageIds);
    const masteredIds = Array.from(masteredSet).filter((id) => stageIdSet.has(id));
    const candidateIds = allStageIds.filter(
      (id) => !excludeSet.has(id) && (params.includeMastered || !masteredSet.has(id))
    );

    const shuffled = [...candidateIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const pickedIds = shuffled.slice(0, params.dailyTarget);

    if (pickedIds.length === 0) {
      return {
        words: [],
        totalCount: allStageIds.length,
        masteredIds,
        source: "supabase",
      };
    }

    const { data: wordRows } = await supabase
      .from("vocab_words")
      .select("id, word, ipa, pos, meaning, example_en, example_zh, collocation, ielts_synonyms, stage")
      .in("id", pickedIds);

    const byId = new Map<string, VocabWord>();
    for (const row of (wordRows ?? []) as VocabRow[]) {
      byId.set(row.id, mapVocabRow(row));
    }
    const orderedWords = pickedIds.map((id) => byId.get(id)).filter((w): w is VocabWord => Boolean(w));

    return {
      words: orderedWords,
      totalCount: allStageIds.length,
      masteredIds,
      source: "supabase",
    };
  } catch {
    return {
      words: SEED_VOCAB.slice(0, params.dailyTarget),
      totalCount: SEED_VOCAB.length,
      masteredIds: [],
      source: "seed",
    };
  }
}

export async function resetStageVocabProgress(userId: string, wordIds: string[]): Promise<void> {
  const cachedVocab = cloudVocabMasteryCache.get(userId);
  if (cachedVocab) {
    for (const id of wordIds) cachedVocab.ids.delete(String(id));
  }
  invalidatePrefetchedModuleBatches("vocab", userId);
  const supabase = createClient();
  if (!supabase || wordIds.length === 0) return;
  try {
    for (let i = 0; i < wordIds.length; i += 300) {
      const chunk = wordIds.slice(i, i + 300);
      await supabase.from("user_vocab_progress").delete().eq("user_id", userId).in("word_id", chunk);
    }
  } catch {
    // ignore
  }
}

/**
 * 持久化单次 FSRS 单词复习记录到 user_vocab_progress
 */
export async function saveVocabReviewProgress(params: {
  userId: string;
  wordId: string;
  rating: FSRSRating;
  nextIntervalDays: number;
}): Promise<boolean> {
  if (!UUID_REGEX.test(params.wordId)) return false;
  const supabase = createClient();
  if (!supabase) return false;

  try {
    const { data: existing } = await supabase
      .from("user_vocab_progress")
      .select("reps, lapses, stability")
      .eq("user_id", params.userId)
      .eq("word_id", params.wordId)
      .maybeSingle();

    const reps = (existing?.reps ?? 0) + 1;
    const lapses = (existing?.lapses ?? 0) + (params.rating === "again" ? 1 : 0);
    const dueAt = new Date(Date.now() + params.nextIntervalDays * 24 * 60 * 60 * 1000).toISOString();

    const { error } = await supabase.from("user_vocab_progress").upsert(
      {
        user_id: params.userId,
        word_id: params.wordId,
        stability: params.nextIntervalDays,
        interval_days: params.nextIntervalDays,
        reps,
        lapses,
        state: params.rating === "again" ? "relearning" : "review",
        due_at: dueAt,
        last_reviewed_at: new Date().toISOString(),
      },
      { onConflict: "user_id,word_id" }
    );

    if (!error) {
      const cachedVocab = cloudVocabMasteryCache.get(params.userId);
      if (cachedVocab) {
        if (params.rating === "again") {
          cachedVocab.ids.delete(params.wordId);
        } else {
          cachedVocab.ids.add(params.wordId);
        }
      }
      invalidatePrefetchedModuleBatches("vocab", params.userId);
    }

    return !error;
  } catch {
    return false;
  }
}

/**
 * 批量将本地已掌握但云端缺失的单词同步至 user_vocab_progress（不覆盖已有 FSRS 复习记录）
 */
export async function upsertCloudVocabMasteredIds(userId: string, wordIds: string[]): Promise<void> {
  const validIds = Array.from(new Set(wordIds.filter((id) => UUID_REGEX.test(id))));
  if (validIds.length === 0) return;
  const cachedVocab = cloudVocabMasteryCache.get(userId);
  if (cachedVocab) {
    for (const id of validIds) cachedVocab.ids.add(id);
  }
  invalidatePrefetchedModuleBatches("vocab", userId);
  const supabase = createClient();
  if (!supabase) return;
  try {
    const existingSet = new Set<string>();
    for (let i = 0; i < validIds.length; i += 300) {
      const chunk = validIds.slice(i, i + 300);
      const { data } = await supabase
        .from("user_vocab_progress")
        .select("word_id")
        .eq("user_id", userId)
        .eq("state", "review")
        .in("word_id", chunk);
      if (data) {
        for (const r of data) existingSet.add(String(r.word_id));
      }
    }
    const missing = validIds.filter((id) => !existingSet.has(id));
    if (missing.length === 0) return;
    const nowIso = new Date().toISOString();
    const dueIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    for (let i = 0; i < missing.length; i += 200) {
      const rows = missing.slice(i, i + 200).map((wordId) => ({
        user_id: userId,
        word_id: wordId,
        stability: 1,
        interval_days: 1,
        reps: 1,
        lapses: 0,
        state: "review",
        due_at: dueIso,
        last_reviewed_at: nowIso,
      }));
      await supabase.from("user_vocab_progress").upsert(rows, { onConflict: "user_id,word_id" });
    }
  } catch {
    // ignore
  }
}

/**
 * 读取与保存个人生词本
 */
export async function fetchUserSavedWords(userId: string): Promise<SavedWord[] | null> {
  const supabase = createClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("saved_words")
      .select("word, ipa, meaning")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error || !data) return null;
    return data.map((row) => ({
      word: row.word,
      ipa: row.ipa ?? "",
      meaning: row.meaning,
    }));
  } catch {
    return null;
  }
}

export async function upsertUserSavedWord(userId: string, item: SavedWord): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase.from("saved_words").upsert(
      {
        user_id: userId,
        word: item.word,
        ipa: item.ipa,
        meaning: item.meaning,
      },
      { onConflict: "user_id,word" }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function upsertUserSavedWordsBatch(userId: string, items: SavedWord[]): Promise<void> {
  if (items.length === 0) return;
  const supabase = createClient();
  if (!supabase) return;
  try {
    for (let i = 0; i < items.length; i += 200) {
      const rows = items.slice(i, i + 200).map((item) => ({
        user_id: userId,
        word: item.word,
        ipa: item.ipa,
        meaning: item.meaning,
      }));
      await supabase.from("saved_words").upsert(rows, { onConflict: "user_id,word" });
    }
  } catch {
    // ignore
  }
}

export async function deleteUserSavedWord(userId: string, word: string): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase.from("saved_words").delete().eq("user_id", userId).eq("word", word);
    return !error;
  } catch {
    return false;
  }
}

export type StudyModuleKey = "vocab" | "grammar" | "reading" | "listening" | "speaking";

export interface DailyProgressState {
  vocab: boolean;
  grammar: boolean;
  reading: boolean;
  listening: boolean;
  speaking: boolean;
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface UserStudyStats {
  today: DailyProgressState;
  streakDays: number;
  heatmap14Days: HeatmapDay[];
  recentFullDates: string[];
}

function getLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildEmptyHeatmap14Days(): HeatmapDay[] {
  const days: HeatmapDay[] = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    days.push({ date: getLocalDateString(dt), count: 0 });
  }
  return days;
}

export async function fetchUserStudyStats(userId: string): Promise<UserStudyStats | null> {
  const supabase = createClient();
  if (!supabase) return null;

  try {
    const todayStr = getLocalDateString();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);
    const startStr = getLocalDateString(startDate);

    const [logsRes, fullDaysRes] = await Promise.all([
      supabase
        .from("daily_study_logs")
        .select("study_date, vocab_done, grammar_done, reading_done, listening_done, speaking_done, completed_count")
        .eq("user_id", userId)
        .gte("study_date", startStr)
        .order("study_date", { ascending: false }),
      supabase
        .from("daily_study_logs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("completed_count", 5),
    ]);

    if (logsRes.error || !logsRes.data) return null;

    const byDate = new Map<string, (typeof logsRes.data)[number]>();
    for (const row of logsRes.data) {
      byDate.set(row.study_date, row);
    }

    const todayRow = byDate.get(todayStr);
    const today: DailyProgressState = {
      vocab: Boolean(todayRow?.vocab_done),
      grammar: Boolean(todayRow?.grammar_done),
      reading: Boolean(todayRow?.reading_done),
      listening: Boolean(todayRow?.listening_done),
      speaking: Boolean(todayRow?.speaking_done),
    };

    // 累计全勤学习天数：历史所有完成全部 5 个模块（completed_count >= 5）的天数总和
    // 中途未登录或未全部学完的日子不累计、也不清零
    const streakDays = !fullDaysRes.error && typeof fullDaysRes.count === "number" ? fullDaysRes.count : 0;

    const recentFullDates = logsRes.data
      .filter((row) => (row.completed_count ?? 0) >= 5 && typeof row.study_date === "string")
      .map((row) => row.study_date);

    const heatmap14Days = buildEmptyHeatmap14Days().map((d) => ({
      date: d.date,
      count: byDate.get(d.date)?.completed_count ?? 0,
    }));

    return { today, streakDays, heatmap14Days, recentFullDates };
  } catch {
    return null;
  }
}

export async function upsertModuleCompletion(
  userId: string,
  nextToday: DailyProgressState
): Promise<{ ok: boolean; streakDays?: number }> {
  const supabase = createClient();
  if (!supabase) return { ok: false };

  try {
    const todayStr = getLocalDateString();
    const completedCount = Object.values(nextToday).filter(Boolean).length;

    const { error } = await supabase.from("daily_study_logs").upsert(
      {
        user_id: userId,
        study_date: todayStr,
        vocab_done: nextToday.vocab,
        grammar_done: nextToday.grammar,
        reading_done: nextToday.reading,
        listening_done: nextToday.listening,
        speaking_done: nextToday.speaking,
        completed_count: completedCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,study_date" }
    );

    if (error) return { ok: false };

    const { count: fullDaysCount, error: countErr } = await supabase
      .from("daily_study_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("completed_count", 5);

    const streakDays = !countErr && typeof fullDaysCount === "number" ? fullDaysCount : undefined;

    const profilePatch: {
      id: string;
      updated_at: string;
      last_study_date?: string;
      streak_days?: number;
    } = {
      id: userId,
      updated_at: new Date().toISOString(),
    };
    if (completedCount > 0) {
      profilePatch.last_study_date = todayStr;
    }
    if (typeof streakDays === "number") {
      profilePatch.streak_days = streakDays;
    }

    await supabase.from("profiles").upsert(profilePatch, { onConflict: "id" });

    return { ok: true, streakDays };
  } catch {
    return { ok: false };
  }
}

/**
 * 按年月查询用户当月每天的打卡完成项数（用于实时月度日历）
 */
export async function fetchMonthStudyLogs(
  userId: string,
  year: number,
  monthZeroIndexed: number
): Promise<Record<string, number>> {
  const supabase = createClient();
  if (!supabase) return {};

  try {
    const startStr = `${year}-${String(monthZeroIndexed + 1).padStart(2, "0")}-01`;
    const lastDay = new Date(year, monthZeroIndexed + 1, 0).getDate();
    const endStr = `${year}-${String(monthZeroIndexed + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    const { data, error } = await supabase
      .from("daily_study_logs")
      .select("study_date, completed_count")
      .eq("user_id", userId)
      .gte("study_date", startStr)
      .lte("study_date", endStr);

    if (error || !data) return {};
    const map: Record<string, number> = {};
    for (const row of data) {
      map[row.study_date] = row.completed_count ?? 0;
    }
    return map;
  } catch {
    return {};
  }
}

function hasValidReadingOptions(options: unknown): options is string[] {
  return (
    Array.isArray(options) &&
    options.length >= 2 &&
    options.every((opt) => String(opt ?? "").replace(/[^\p{L}\p{N}]/gu, "").length > 0)
  );
}

/**
 * 优先从 Supabase 读取阅读理解文章与关联题目（支持免登录公共只读）
 */
export async function fetchReadingByStage(
  stage: LearningStage
): Promise<{ passages: ReadingPassage[]; source: DataSource }> {
  const supabase = createClient();
  if (!supabase) {
    return { passages: [SEED_READING_PASSAGE], source: "seed" };
  }

  try {
    let { data: passageRows, error } = await supabase
      .from("reading_passages")
      .select("id, title, title_zh, kicker, stage, word_count, estimated_minutes, paragraphs, dictionary, grammar_notes")
      .eq("stage", stage)
      .order("created_at", { ascending: false })
      .limit(500);

    if (error) {
      const compatRes = await supabase
        .from("reading_passages")
        .select("id, title, kicker, stage, word_count, estimated_minutes, paragraphs, dictionary, grammar_notes")
        .eq("stage", stage)
        .order("created_at", { ascending: false })
        .limit(500);
      passageRows = compatRes.data as typeof passageRows;
      error = compatRes.error;
    }

    if (!error && (!passageRows || passageRows.length === 0)) {
      const fallbackRes = await supabase
        .from("reading_passages")
        .select("id, title, title_zh, kicker, stage, word_count, estimated_minutes, paragraphs, dictionary, grammar_notes")
        .order("created_at", { ascending: false })
        .limit(500);
      passageRows = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error || !passageRows || passageRows.length === 0) {
      return { passages: [SEED_READING_PASSAGE], source: "seed" };
    }

    const passageIds = passageRows.map((p) => p.id);
    const { data: questionRows } = await supabase
      .from("reading_questions")
      .select("id, passage_id, sort_order, question_type, prompt, options, correct_index, evidence_id, explanation")
      .in("passage_id", passageIds)
      .order("sort_order", { ascending: true });

    const passages: ReadingPassage[] = passageRows.map((p) => {
      const qs = (questionRows ?? [])
        .filter((q) => q.passage_id === p.id && hasValidReadingOptions(q.options))
        .map((q) => ({
          id: q.id,
          type: q.question_type,
          question: q.prompt,
          options: Array.isArray(q.options) ? q.options : [],
          answer: q.correct_index,
          evidenceId: q.evidence_id ?? "",
          explanation: q.explanation,
        }));

      return {
        id: p.id,
        title: p.title,
        titleZh: (p as { title_zh?: string | null }).title_zh ?? undefined,
        kicker: p.kicker,
        stage: p.stage as LearningStage,
        wordCount: p.word_count,
        estimatedMinutes: p.estimated_minutes,
        paragraphs: Array.isArray(p.paragraphs) ? p.paragraphs : [],
        dictionary: (p.dictionary as Record<string, { ipa: string; meaning: string }>) ?? {},
        grammarNotes: Array.isArray(p.grammar_notes) ? p.grammar_notes : [],
        questions: qs,
      };
    });

    return { passages, source: "supabase" };
  } catch {
    return { passages: [SEED_READING_PASSAGE], source: "seed" };
  }
}

/**
 * 按需随机抽取指定数量的阅读理解（先查 ID 池并过滤已读，再只拉取选中篇目的正文和题目，秒开省流量）
 */
export async function fetchReadingPoolForPractice(params: {
  stage: LearningStage;
  maxGrade?: number;
  dailyTarget: number;
  includeMastered: boolean;
  localMasteredIds: string[];
  userId?: string | null;
  skipPrefetchConsume?: boolean;
}): Promise<{
  passages: ReadingPassage[];
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
}> {
  const isXiaoxueFiltered =
    (params.stage === "xiaoxue" || params.stage === "zhongkao" || params.stage === "gaokao") &&
    typeof params.maxGrade === "number";

  if (!params.skipPrefetchConsume) {
    const prefetchKey = buildPrefetchBatchKey({
      mod: "reading",
      userId: params.userId,
      stage: params.stage,
      maxGrade: isXiaoxueFiltered ? params.maxGrade : undefined,
      dailyTarget: params.dailyTarget,
      includeMastered: params.includeMastered,
    });
    const entry = prefetchedPracticeBatches.get(prefetchKey);
    if (entry && entry.expiresAt > Date.now()) {
      prefetchedPracticeBatches.delete(prefetchKey);
      const prefetched = (await entry.promise) as {
        passages: ReadingPassage[];
        totalCount: number;
        masteredIds: string[];
        source: DataSource;
      } | null;
      if (prefetched && prefetched.source === "supabase") {
        const localSetCheck = new Set(params.localMasteredIds);
        const hasConflict =
          (!params.includeMastered && prefetched.passages.some((p) => localSetCheck.has(p.id))) ||
          hasStaleLocalMastery(
            "reading",
            params.stage,
            isXiaoxueFiltered ? params.maxGrade : undefined,
            params.localMasteredIds,
            prefetched.masteredIds
          );
        if (!hasConflict) {
          return prefetched;
        }
      }
    }
  }

  const supabase = createClient();
  const localSet = new Set(params.localMasteredIds);

  if (!supabase) {
    const all = [SEED_READING_PASSAGE];
    const masteredIds = all.filter((p) => localSet.has(p.id)).map((p) => p.id);
    const pool = params.includeMastered ? all : all.filter((p) => !localSet.has(p.id));
    return {
      passages: pool.slice(0, params.dailyTarget),
      totalCount: all.length,
      masteredIds,
      source: "seed",
    };
  }

  try {
    const [cachedMeta, cloudMastered] = await Promise.all([
      fetchCachedPoolMeta("reading", params.stage, isXiaoxueFiltered ? params.maxGrade : undefined),
      params.userId ? fetchCloudMasteredIds(params.userId, "reading", params.stage) : Promise.resolve([]),
    ]);

    let allIds: string[] = cachedMeta?.ids ?? [];
    if (allIds.length === 0) {
      let idQuery = supabase.from("reading_passages").select("id").eq("stage", params.stage);
      if (isXiaoxueFiltered) {
        idQuery = idQuery.eq("grade_level", params.maxGrade!);
      }
      const idRes = await idQuery.limit(1000);
      allIds = (idRes.data ?? []).map((r) => String(r.id));
      if (!idRes.error && allIds.length === 0) {
        const fallbackRes = await supabase.from("reading_passages").select("id").limit(1000);
        allIds = (fallbackRes.data ?? []).map((r) => String(r.id));
      }
    }

    if (allIds.length === 0) {
      return {
        passages: [SEED_READING_PASSAGE],
        totalCount: 1,
        masteredIds: [],
        source: "seed",
      };
    }

    const masteredSet = new Set<string>(localSet);
    for (const cid of cloudMastered) masteredSet.add(cid);

    const stageIdSet = new Set(allIds);
    const masteredIds = Array.from(masteredSet).filter((id) => stageIdSet.has(id));
    const candidateIds = params.includeMastered
      ? allIds
      : allIds.filter((id) => !masteredSet.has(id));

    const shuffled = [...candidateIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const pickedIds = shuffled.slice(0, params.dailyTarget);

    if (pickedIds.length === 0) {
      return {
        passages: [],
        totalCount: allIds.length,
        masteredIds,
        source: "supabase",
      };
    }

    const [passageRes, { data: questionRows }] = await Promise.all([
      supabase
        .from("reading_passages")
        .select("id, title, title_zh, kicker, stage, word_count, estimated_minutes, paragraphs, dictionary, grammar_notes")
        .in("id", pickedIds),
      supabase
        .from("reading_questions")
        .select("id, passage_id, sort_order, question_type, prompt, options, correct_index, evidence_id, explanation")
        .in("passage_id", pickedIds)
        .order("sort_order", { ascending: true }),
    ]);
    let passageRows = passageRes.data;
    if (passageRes.error) {
      const compat = await supabase
        .from("reading_passages")
        .select("id, title, kicker, stage, word_count, estimated_minutes, paragraphs, dictionary, grammar_notes")
        .in("id", pickedIds);
      passageRows = compat.data as typeof passageRows;
    }

    const byId = new Map<string, ReadingPassage>();
    for (const p of passageRows ?? []) {
      const qs = (questionRows ?? [])
        .filter((q) => q.passage_id === p.id && hasValidReadingOptions(q.options))
        .map((q) => ({
          id: q.id,
          type: q.question_type,
          question: q.prompt,
          options: Array.isArray(q.options) ? q.options : [],
          answer: q.correct_index,
          evidenceId: q.evidence_id ?? "",
          explanation: q.explanation,
        }));
      byId.set(String(p.id), {
        id: p.id,
        title: p.title,
        titleZh: (p as { title_zh?: string | null }).title_zh ?? undefined,
        kicker: p.kicker,
        stage: p.stage as LearningStage,
        wordCount: p.word_count,
        estimatedMinutes: p.estimated_minutes,
        paragraphs: Array.isArray(p.paragraphs) ? p.paragraphs : [],
        dictionary: (p.dictionary as Record<string, { ipa: string; meaning: string }>) ?? {},
        grammarNotes: Array.isArray(p.grammar_notes) ? p.grammar_notes : [],
        questions: qs,
      });
    }

    const ordered = pickedIds.map((id) => byId.get(id)).filter((p): p is ReadingPassage => Boolean(p));
    const validOrdered = ordered.filter((p) => p.questions.length > 0);
    return {
      passages: validOrdered.length > 0 ? validOrdered : ordered,
      totalCount: allIds.length,
      masteredIds,
      source: "supabase",
    };
  } catch {
    return {
      passages: [SEED_READING_PASSAGE],
      totalCount: 1,
      masteredIds: [],
      source: "seed",
    };
  }
}

/**
 * 首页摘要：统计当前阶段词库数量与最新阅读篇目
 */
export async function fetchDashboardSummary(stage: LearningStage): Promise<{
  vocabCount: number;
  readingTitle: string;
  readingQuestionCount: number;
  source: DataSource;
}> {
  const fallback = {
    vocabCount: SEED_VOCAB.length,
    readingTitle: SEED_READING_PASSAGE.title,
    readingQuestionCount: SEED_READING_PASSAGE.questions.length,
    source: "seed" as DataSource,
  };

  const memHit = dashboardSummaryCache.get(stage);
  if (memHit && memHit.expiresAt > Date.now()) {
    return memHit.data;
  }

  const persistedSummary = readLocalCache<{
    vocabCount: number;
    readingTitle: string;
    readingQuestionCount: number;
    source: DataSource;
  }>(`${SUMMARY_LS_PREFIX}${stage}`);
  if (persistedSummary) {
    dashboardSummaryCache.set(stage, {
      data: persistedSummary,
      expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
    });
    return persistedSummary;
  }

  if (typeof window !== "undefined") {
    try {
      const res = await fetch(`/api/content/summary?stage=${encodeURIComponent(stage)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          vocabCount: number;
          readingTitle: string;
          readingQuestionCount: number;
          source: DataSource;
        };
        dashboardSummaryCache.set(stage, { data, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
        writeLocalCache(`${SUMMARY_LS_PREFIX}${stage}`, data, CLIENT_CACHE_TTL_MS);
        return data;
      }
    } catch {
      // fallback to lightweight direct query
    }
  }

  const supabase = createClient();
  if (!supabase) return fallback;

  try {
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
      const fallbackRes = await supabase
        .from("reading_passages")
        .select("id, title")
        .order("created_at", { ascending: false })
        .limit(1);
      firstPassage = fallbackRes.data?.[0];
    }

    let readingQuestionCount = SEED_READING_PASSAGE.questions.length;
    if (firstPassage?.id) {
      const { count } = await supabase
        .from("reading_questions")
        .select("id", { count: "exact", head: true })
        .eq("passage_id", firstPassage.id);
      if (typeof count === "number") readingQuestionCount = count;
    }

    const stageVocabCount = vocabCountRes.count ?? 0;
    const result = {
      vocabCount: stageVocabCount > 0 ? stageVocabCount : SEED_VOCAB.length,
      readingTitle: firstPassage?.title ?? SEED_READING_PASSAGE.title,
      readingQuestionCount,
      source: (firstPassage || stageVocabCount > 0 ? "supabase" : "seed") as DataSource,
    };
    dashboardSummaryCache.set(stage, { data: result, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
    return result;
  } catch {
    return fallback;
  }
}

/**
 * 优先从 Supabase 读取语法专项题库；表未创建或无数据时回退到本地题库
 */
export async function fetchGrammarByStage(
  stage: LearningStage
): Promise<{ questions: GrammarQuestion[]; source: DataSource }> {
  const localFallback = GRAMMAR_QUESTIONS.filter((q) => q.stage === stage);
  const supabase = createClient();
  if (!supabase) {
    return { questions: localFallback, source: "seed" };
  }

  try {
    let { data, error } = await supabase
      .from("grammar_questions")
      .select("id, stage, category, topic, sentence_parts, options, answer, rule, explanation, ielts_upgrade, sentence_zh")
      .eq("stage", stage);

    if (error) {
      const compat = await supabase
        .from("grammar_questions")
        .select("id, stage, category, topic, sentence_parts, options, answer, rule, explanation, ielts_upgrade")
        .eq("stage", stage);
      data = compat.data as typeof data;
      error = compat.error;
    }

    if (error || !data || data.length === 0) {
      return { questions: localFallback, source: "seed" };
    }

    const mapped: GrammarQuestion[] = data.map((row) => ({
      id: row.id,
      stage: row.stage as LearningStage,
      category: row.category,
      topic: row.topic,
      sentenceParts: row.sentence_parts,
      options: row.options,
      answer: row.answer,
      rule: row.rule,
      explanation: row.explanation,
      ieltsUpgrade: row.ielts_upgrade,
      sentenceZh: (row as { sentence_zh?: string | null }).sentence_zh ?? undefined,
    }));
    return { questions: mapped, source: "supabase" };
  } catch {
    return { questions: localFallback, source: "seed" };
  }
}

/**
 * 优先从 Supabase 读取听力精听素材；表未创建或无数据时回退到本地素材
 */
export async function fetchListeningByStage(
  stage: LearningStage
): Promise<{ items: ListeningItem[]; source: DataSource }> {
  const localFallback = LISTENING_DIALOGUES.filter((d) => d.stage === stage);
  const supabase = createClient();
  if (!supabase) {
    return { items: localFallback, source: "seed" };
  }

  try {
    const { data, error } = await supabase
      .from("listening_dialogues")
      .select("id, stage, title, topic, lines")
      .eq("stage", stage);

    if (error || !data || data.length === 0) {
      return { items: localFallback, source: "seed" };
    }

    const mapped: ListeningItem[] = data.map((row) => ({
      id: row.id,
      stage: row.stage as LearningStage,
      title: row.title,
      topic: row.topic,
      lines: row.lines,
    }));
    const seenIds = new Set(mapped.map((d) => d.id));
    const merged = [...mapped, ...localFallback.filter((d) => !seenIds.has(d.id))];
    return { items: merged, source: "supabase" };
  } catch {
    return { items: localFallback, source: "seed" };
  }
}

/**
 * 按需随机抽取指定数量的语法题（先查 ID+分类池并过滤已做，再只拉取选中题目的详情）
 */
export async function fetchGrammarPoolForPractice(params: {
  stage: LearningStage;
  maxGrade?: number;
  category: string;
  dailyTarget: number;
  includeMastered: boolean;
  localMasteredIds: string[];
  userId?: string | null;
  skipPrefetchConsume?: boolean;
}): Promise<{
  questions: GrammarQuestion[];
  totalCount: number;
  categoryTotalCount: number;
  categoryItemIds: string[];
  categories: string[];
  masteredIds: string[];
  categoryMasteredCount: number;
  source: DataSource;
}> {
  const isXiaoxueFiltered =
    (params.stage === "xiaoxue" || params.stage === "zhongkao" || params.stage === "gaokao") &&
    typeof params.maxGrade === "number";

  if (!params.skipPrefetchConsume) {
    const prefetchKey = buildPrefetchBatchKey({
      mod: "grammar",
      userId: params.userId,
      stage: params.stage,
      maxGrade: isXiaoxueFiltered ? params.maxGrade : undefined,
      dailyTarget: params.dailyTarget,
      includeMastered: params.includeMastered,
      category: params.category,
    });
    const entry = prefetchedPracticeBatches.get(prefetchKey);
    if (entry && entry.expiresAt > Date.now()) {
      prefetchedPracticeBatches.delete(prefetchKey);
      const prefetched = (await entry.promise) as {
        questions: GrammarQuestion[];
        totalCount: number;
        categoryTotalCount: number;
        categoryItemIds: string[];
        categories: string[];
        masteredIds: string[];
        categoryMasteredCount: number;
        source: DataSource;
      } | null;
      if (prefetched && prefetched.source === "supabase") {
        const localSetCheck = new Set(params.localMasteredIds);
        const hasConflict =
          (!params.includeMastered && prefetched.questions.some((q) => localSetCheck.has(q.id))) ||
          hasStaleLocalMastery(
            "grammar",
            params.stage,
            isXiaoxueFiltered ? params.maxGrade : undefined,
            params.localMasteredIds,
            prefetched.masteredIds
          );
        if (!hasConflict) {
          return prefetched;
        }
      }
    }
  }

  const supabase = createClient();
  const localSet = new Set(params.localMasteredIds);

  const fallbackAll = GRAMMAR_QUESTIONS.filter(
    (q) => q.stage === params.stage && (!isXiaoxueFiltered || (q.gradeLevel ?? 3) === params.maxGrade!)
  );
  const runFallback = () => {
    const categories = ["全部类型", ...Array.from(new Set(fallbackAll.map((q) => q.category)))];
    const catPool =
      params.category === "全部类型"
        ? fallbackAll
        : fallbackAll.filter((q) => q.category === params.category);
    const masteredIds = fallbackAll.filter((q) => localSet.has(q.id)).map((q) => q.id);
    const catMasteredCount = catPool.filter((q) => localSet.has(q.id)).length;
    const pool = params.includeMastered ? catPool : catPool.filter((q) => !localSet.has(q.id));
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return {
      questions: copy.slice(0, params.dailyTarget),
      totalCount: fallbackAll.length,
      categoryTotalCount: catPool.length,
      categoryItemIds: catPool.map((q) => q.id),
      categories,
      masteredIds,
      categoryMasteredCount: catMasteredCount,
      source: "seed" as DataSource,
    };
  };

  if (!supabase) return runFallback();

  try {
    const [cachedMeta, cloudMastered] = await Promise.all([
      fetchCachedPoolMeta("grammar", params.stage, isXiaoxueFiltered ? params.maxGrade : undefined),
      params.userId ? fetchCloudMasteredIds(params.userId, "grammar", params.stage) : Promise.resolve([]),
    ]);

    let metaRows = cachedMeta?.items ?? [];
    if (metaRows.length === 0) {
      let metaQuery = supabase.from("grammar_questions").select("id, category").eq("stage", params.stage);
      if (isXiaoxueFiltered) {
        metaQuery = metaQuery.eq("grade_level", params.maxGrade!);
      }
      const metaRes = await metaQuery.limit(1000);
      if (metaRes.error || !metaRes.data || metaRes.data.length === 0) return runFallback();
      metaRows = metaRes.data.map((r) => ({ id: String(r.id), category: String(r.category) }));
    }

    const categories = ["全部类型", ...Array.from(new Set(metaRows.map((r) => String(r.category))))];
    const masteredSet = new Set<string>(localSet);
    for (const cid of cloudMastered) masteredSet.add(cid);

    const allStageIds = metaRows.map((r) => String(r.id));
    const stageIdSet = new Set(allStageIds);
    const masteredIds = Array.from(masteredSet).filter((id) => stageIdSet.has(id));

    const categoryRows =
      params.category === "全部类型"
        ? metaRows
        : metaRows.filter((r) => String(r.category) === params.category);
    const categoryIds = categoryRows.map((r) => String(r.id));
    const categoryMasteredCount = categoryIds.filter((id) => masteredSet.has(id)).length;
    const candidateIds = params.includeMastered
      ? categoryIds
      : categoryIds.filter((id) => !masteredSet.has(id));

    const shuffled = [...candidateIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const pickedIds = shuffled.slice(0, params.dailyTarget);

    if (pickedIds.length === 0) {
      return {
        questions: [],
        totalCount: allStageIds.length,
        categoryTotalCount: categoryIds.length,
        categoryItemIds: categoryIds,
        categories,
        masteredIds,
        categoryMasteredCount,
        source: "supabase",
      };
    }

    const qRes = await supabase
      .from("grammar_questions")
      .select("id, stage, category, topic, sentence_parts, options, answer, rule, explanation, ielts_upgrade, sentence_zh")
      .in("id", pickedIds);
    let qRows = qRes.data;
    if (qRes.error) {
      const compat = await supabase
        .from("grammar_questions")
        .select("id, stage, category, topic, sentence_parts, options, answer, rule, explanation, ielts_upgrade")
        .in("id", pickedIds);
      qRows = compat.data as typeof qRows;
    }

    const byId = new Map<string, GrammarQuestion>();
    for (const row of qRows ?? []) {
      byId.set(String(row.id), {
        id: row.id,
        stage: row.stage as LearningStage,
        category: row.category,
        topic: row.topic,
        sentenceParts: row.sentence_parts,
        options: row.options,
        answer: row.answer,
        rule: row.rule,
        explanation: row.explanation,
        ieltsUpgrade: row.ielts_upgrade,
        sentenceZh: (row as { sentence_zh?: string | null }).sentence_zh ?? undefined,
      });
    }
    const ordered = pickedIds.map((id) => byId.get(id)).filter((q): q is GrammarQuestion => Boolean(q));

    return {
      questions: ordered,
      totalCount: allStageIds.length,
      categoryTotalCount: categoryIds.length,
      categoryItemIds: categoryIds,
      categories,
      masteredIds,
      categoryMasteredCount,
      source: "supabase",
    };
  } catch {
    return runFallback();
  }
}

/**
 * 按需随机抽取指定数量的听力素材（先查 ID 池并过滤已听，再只拉取选中篇目的对话详情）
 */
export async function fetchListeningPoolForPractice(params: {
  stage: LearningStage;
  maxGrade?: number;
  dailyTarget: number;
  includeMastered: boolean;
  localMasteredIds: string[];
  userId?: string | null;
  skipPrefetchConsume?: boolean;
}): Promise<{
  items: ListeningItem[];
  totalCount: number;
  masteredIds: string[];
  source: DataSource;
}> {
  const isXiaoxueFiltered =
    (params.stage === "xiaoxue" || params.stage === "zhongkao" || params.stage === "gaokao") &&
    typeof params.maxGrade === "number";

  if (!params.skipPrefetchConsume) {
    const prefetchKey = buildPrefetchBatchKey({
      mod: "listening",
      userId: params.userId,
      stage: params.stage,
      maxGrade: isXiaoxueFiltered ? params.maxGrade : undefined,
      dailyTarget: params.dailyTarget,
      includeMastered: params.includeMastered,
    });
    const entry = prefetchedPracticeBatches.get(prefetchKey);
    if (entry && entry.expiresAt > Date.now()) {
      prefetchedPracticeBatches.delete(prefetchKey);
      const prefetched = (await entry.promise) as {
        items: ListeningItem[];
        totalCount: number;
        masteredIds: string[];
        source: DataSource;
      } | null;
      if (prefetched && (prefetched.source === "supabase" || prefetched.items.length > 0)) {
        const localSetCheck = new Set(params.localMasteredIds);
        const hasConflict =
          (!params.includeMastered && prefetched.items.some((d) => localSetCheck.has(d.id))) ||
          hasStaleLocalMastery(
            "listening",
            params.stage,
            isXiaoxueFiltered ? params.maxGrade : undefined,
            params.localMasteredIds,
            prefetched.masteredIds
          );
        if (!hasConflict) {
          return prefetched;
        }
      }
    }
  }

  const supabase = createClient();
  const localSet = new Set(params.localMasteredIds);
  const fallbackAll = LISTENING_DIALOGUES.filter(
    (d) =>
      d.stage === params.stage &&
      (!isXiaoxueFiltered ||
        (d.gradeLevel !== undefined
          ? d.gradeLevel === params.maxGrade!
          : params.stage === "xiaoxue"
          ? 3 === params.maxGrade!
          : params.stage === "zhongkao"
          ? 9 === params.maxGrade!
          : true))
  );
  const localById = new Map(fallbackAll.map((d) => [d.id, d]));

  const runFallback = () => {
    const masteredIds = fallbackAll.filter((d) => localSet.has(d.id)).map((d) => d.id);
    const pool = params.includeMastered ? fallbackAll : fallbackAll.filter((d) => !localSet.has(d.id));
    const copy = [...pool];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return {
      items: copy.slice(0, params.dailyTarget),
      totalCount: fallbackAll.length,
      masteredIds,
      source: "seed" as DataSource,
    };
  };

  if (!supabase) return runFallback();

  try {
    const [cachedMeta, cloudMastered] = await Promise.all([
      fetchCachedPoolMeta("listening", params.stage, isXiaoxueFiltered ? params.maxGrade : undefined),
      params.userId ? fetchCloudMasteredIds(params.userId, "listening", params.stage) : Promise.resolve([]),
    ]);

    let supabaseIds = cachedMeta?.ids ?? [];
    if (supabaseIds.length === 0) {
      let idQuery = supabase.from("listening_dialogues").select("id").eq("stage", params.stage);
      if (isXiaoxueFiltered) {
        idQuery = idQuery.eq("grade_level", params.maxGrade!);
      }
      const idRes = await idQuery.limit(1000);
      if (!idRes.error && idRes.data && idRes.data.length > 0) {
        supabaseIds = idRes.data.map((r) => String(r.id));
      }
    }

    // 合并云端题库与本地内置扩展题库（如初三 100 篇精听），按 ID 去重并保留既有掌握记录
    const allIds = Array.from(new Set([...supabaseIds, ...fallbackAll.map((d) => d.id)]));
    if (allIds.length === 0) return runFallback();

    const masteredSet = new Set<string>(localSet);
    for (const cid of cloudMastered) masteredSet.add(cid);

    const stageIdSet = new Set(allIds);
    const masteredIds = Array.from(masteredSet).filter((id) => stageIdSet.has(id));
    const candidateIds = params.includeMastered
      ? allIds
      : allIds.filter((id) => !masteredSet.has(id));

    const shuffled = [...candidateIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const pickedIds = shuffled.slice(0, params.dailyTarget);

    if (pickedIds.length === 0) {
      return {
        items: [],
        totalCount: allIds.length,
        masteredIds,
        source: supabaseIds.length > 0 ? "supabase" : "seed",
      };
    }

    const byId = new Map<string, ListeningItem>();
    const supabasePickedIds: string[] = [];
    for (const id of pickedIds) {
      const localItem = localById.get(id);
      if (localItem) {
        byId.set(id, localItem);
      } else {
        supabasePickedIds.push(id);
      }
    }

    if (supabasePickedIds.length > 0) {
      const { data: rows } = await supabase
        .from("listening_dialogues")
        .select("id, stage, title, topic, lines")
        .in("id", supabasePickedIds);

      for (const row of rows ?? []) {
        byId.set(String(row.id), {
          id: row.id,
          stage: row.stage as LearningStage,
          title: row.title,
          topic: row.topic,
          lines: row.lines,
        });
      }
    }

    const ordered = pickedIds.map((id) => byId.get(id)).filter((d): d is ListeningItem => Boolean(d));

    return {
      items: ordered,
      totalCount: allIds.length,
      masteredIds,
      source: supabaseIds.length > 0 ? "supabase" : "seed",
    };
  } catch {
    return runFallback();
  }
}

export type CloudMasteryModule =
  | "grammar"
  | "reading"
  | "listening"
  | "speaking_cue"
  | "speaking_shadow";

export async function fetchCloudVocabMasteredIds(
  userId: string,
  stage?: LearningStage,
  maxGrade?: number
): Promise<string[]> {
  try {
    // 优先走分页安全的全量词库掌握缓存 + 24h 本地池 ID 交集：
    // 1) 避免 Supabase PostgREST 默认 1000 条截断导致已掌握超过 1000 词时永远无法 100% 通关
    // 2) 复用首页预热缓存，命中时 0ms 完成校验
    const [allMasteredIds, stagePoolIds] = await Promise.all([
      getAllCloudVocabMasteredIds(userId),
      stage ? fetchCachedPoolMetaIds("vocab", stage, maxGrade) : Promise.resolve<string[] | null>(null),
    ]);

    if (!stage) return allMasteredIds;
    if (allMasteredIds.length === 0) return [];

    if (stagePoolIds && stagePoolIds.length > 0) {
      const stageIdSet = new Set(stagePoolIds);
      return allMasteredIds.filter((id) => stageIdSet.has(id));
    }

    // 兜底：若 pool-meta 不可用（例如 SSR 或接口短暂异常），并发分片查询过滤
    const supabase = createClient();
    if (!supabase) return [];
    const chunkPromises = [];
    for (let i = 0; i < allMasteredIds.length; i += 300) {
      const chunk = allMasteredIds.slice(i, i + 300);
      let q = supabase.from("vocab_words").select("id").in("id", chunk).eq("stage", stage);
      if ((stage === "xiaoxue" || stage === "zhongkao" || stage === "gaokao") && typeof maxGrade === "number") {
        q = q.eq("grade_level", maxGrade);
      }
      chunkPromises.push(q);
    }
    const chunkResults = await Promise.all(chunkPromises);
    const matchedIds: string[] = [];
    for (const res of chunkResults) {
      if (res.data) {
        for (const w of res.data) matchedIds.push(String(w.id));
      }
    }
    return matchedIds;
  } catch {
    return [];
  }
}

export async function fetchCloudMasteredIds(
  userId: string,
  module: CloudMasteryModule,
  stage: LearningStage
): Promise<string[]> {
  const cacheKey = `${userId}:${module}:${stage}`;
  const hit = cloudMasteryCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return Array.from(hit.ids);
  }
  await fetchAllStageCloudMastery(userId, stage);
  const after = cloudMasteryCache.get(cacheKey);
  if (after) {
    return Array.from(after.ids);
  }
  const supabase = createClient();
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from("user_item_mastery")
      .select("item_id")
      .eq("user_id", userId)
      .eq("module", module)
      .eq("stage", stage)
      .limit(5000);
    if (error || !data) return [];
    return data.map((r) => String(r.item_id));
  } catch {
    return [];
  }
}

export async function upsertCloudMasteredIds(
  userId: string,
  module: CloudMasteryModule,
  stage: LearningStage,
  itemIds: string[]
): Promise<void> {
  const cached = cloudMasteryCache.get(`${userId}:${module}:${stage}`);
  if (cached) {
    for (const id of itemIds) cached.ids.add(String(id));
  }
  if (module === "grammar" || module === "reading" || module === "listening") {
    invalidatePrefetchedModuleBatches(module, userId, stage);
  }
  const supabase = createClient();
  if (!supabase || itemIds.length === 0) return;
  try {
    const uniqueIds = Array.from(new Set(itemIds.map((id) => String(id))));
    const nowIso = new Date().toISOString();
    for (let i = 0; i < uniqueIds.length; i += 200) {
      const rows = uniqueIds.slice(i, i + 200).map((id) => ({
        user_id: userId,
        module,
        stage,
        item_id: id,
        mastered_at: nowIso,
      }));
      await supabase
        .from("user_item_mastery")
        .upsert(rows, { onConflict: "user_id,module,stage,item_id" });
    }
  } catch {
    // ignore if table not created yet
  }
}

export async function clearCloudMasteredItemIds(
  userId: string,
  module: CloudMasteryModule,
  stage: LearningStage,
  itemIds: string[]
): Promise<void> {
  const cached = cloudMasteryCache.get(`${userId}:${module}:${stage}`);
  if (cached) {
    for (const id of itemIds) cached.ids.delete(String(id));
  }
  if (module === "grammar" || module === "reading" || module === "listening") {
    invalidatePrefetchedModuleBatches(module, userId, stage);
  }
  const supabase = createClient();
  if (!supabase || itemIds.length === 0) return;
  try {
    const uniqueIds = Array.from(new Set(itemIds.map((id) => String(id))));
    for (let i = 0; i < uniqueIds.length; i += 200) {
      await supabase
        .from("user_item_mastery")
        .delete()
        .eq("user_id", userId)
        .eq("module", module)
        .eq("stage", stage)
        .in("item_id", uniqueIds.slice(i, i + 200));
    }
  } catch {
    // ignore
  }
}

export async function clearCloudMasteredIds(
  userId: string,
  module: CloudMasteryModule,
  stage: LearningStage
): Promise<void> {
  const cached = cloudMasteryCache.get(`${userId}:${module}:${stage}`);
  if (cached) {
    cached.ids.clear();
  }
  if (module === "grammar" || module === "reading" || module === "listening") {
    invalidatePrefetchedModuleBatches(module, userId, stage);
  }
  const supabase = createClient();
  if (!supabase) return;
  try {
    await supabase
      .from("user_item_mastery")
      .delete()
      .eq("user_id", userId)
      .eq("module", module)
      .eq("stage", stage);
  } catch {
    // ignore
  }
}

export interface WrongQuestionRecord {
  id: string;
  module: "grammar" | "reading";
  stage: LearningStage;
  itemId: string;
  title: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  chosenIndex: number;
  explanation: string;
  wrongCount: number;
  resolved: boolean;
  updatedAt: string;
}

export async function fetchWrongQuestions(userId: string): Promise<WrongQuestionRecord[]> {
  const supabase = createClient();
  if (!supabase) return [];
  try {
    const { data, error } = await supabase
      .from("user_wrong_questions")
      .select("id, module, stage, item_id, title, prompt, options, correct_index, chosen_index, explanation, wrong_count, resolved, updated_at")
      .eq("user_id", userId)
      .order("resolved", { ascending: true })
      .order("updated_at", { ascending: false });

    if (error || !data) return [];
    return data.map((r) => ({
      id: r.id,
      module: r.module as "grammar" | "reading",
      stage: r.stage as LearningStage,
      itemId: r.item_id,
      title: r.title,
      prompt: r.prompt,
      options: Array.isArray(r.options) ? r.options : [],
      correctIndex: r.correct_index,
      chosenIndex: r.chosen_index,
      explanation: r.explanation,
      wrongCount: r.wrong_count,
      resolved: r.resolved,
      updatedAt: r.updated_at,
    }));
  } catch {
    return [];
  }
}

export async function recordWrongQuestion(
  userId: string,
  item: {
    module: "grammar" | "reading";
    stage: LearningStage;
    itemId: string;
    title: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    chosenIndex: number;
    explanation: string;
  }
): Promise<void> {
  const supabase = createClient();
  if (!supabase) return;
  try {
    const { data: existing } = await supabase
      .from("user_wrong_questions")
      .select("wrong_count")
      .eq("user_id", userId)
      .eq("module", item.module)
      .eq("item_id", item.itemId)
      .maybeSingle();

    await supabase.from("user_wrong_questions").upsert(
      {
        user_id: userId,
        module: item.module,
        stage: item.stage,
        item_id: item.itemId,
        title: item.title,
        prompt: item.prompt,
        options: item.options,
        correct_index: item.correctIndex,
        chosen_index: item.chosenIndex,
        explanation: item.explanation,
        wrong_count: (existing?.wrong_count ?? 0) + 1,
        resolved: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,module,item_id" }
    );
  } catch {
    // ignore
  }
}

export async function setWrongQuestionResolved(
  userId: string,
  id: string,
  resolved: boolean
): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("user_wrong_questions")
      .update({ resolved, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteWrongQuestion(userId: string, id: string): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("user_wrong_questions")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    return !error;
  } catch {
    return false;
  }
}

const VALID_STAGES: LearningStage[] = ["xiaoxue", "zhongkao", "gaokao", "ielts"];

export function isValidLearningStage(val: unknown): val is LearningStage {
  return typeof val === "string" && VALID_STAGES.includes(val as LearningStage);
}

/**
 * 读取用户云端保存的当前学段（小学 / 初中 / 高中 / 雅思）
 */
export async function fetchUserStage(userId: string): Promise<LearningStage | null> {
  const supabase = createClient();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("current_stage")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data) return null;
    return isValidLearningStage(data.current_stage) ? data.current_stage : null;
  } catch {
    return null;
  }
}

/**
 * 保存用户切换的学段到云端 profiles.current_stage，实现跨端跨设备记忆
 */
export async function upsertUserStage(userId: string, stage: LearningStage): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase.from("profiles").upsert(
      {
        id: userId,
        current_stage: stage,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    return !error;
  } catch {
    return false;
  }
}

/**
 * 将用户学习偏好（小学年级、题库范围、语法分类等）同步到 Supabase Auth user_metadata，实现跨设备记忆
 */
export async function updateUserAuthPreferences(data: Record<string, unknown>): Promise<boolean> {
  const supabase = createClient();
  if (!supabase) return false;
  try {
    const { error } = await supabase.auth.updateUser({ data });
    return !error;
  } catch {
    return false;
  }
}

export interface PrewarmBatchPlan {
  vocab?: { dailyTarget: number; includeMastered: boolean; localMasteredIds: string[] };
  grammar?: { dailyTarget: number; includeMastered: boolean; category: string; localMasteredIds: string[] };
  reading?: { dailyTarget: number; includeMastered: boolean; localMasteredIds: string[] };
  listening?: { dailyTarget: number; includeMastered: boolean; localMasteredIds: string[] };
}

/**
 * 在首页空闲时后台静默预热：
 * 1) 预热 4 个题库的 ID 池（24h 本地缓存，命中即 0ms）+ 1 次合并拉取本学段云端已掌握进度
 * 2) 提前抽好今日未完成模块的第一批题目放入一次性内存缓冲，点进模块直接 0ms 秒出题
 */
export async function prewarmStagePools(params: {
  userId?: string | null;
  stage: LearningStage;
  maxGrade?: number;
  batches?: PrewarmBatchPlan;
}): Promise<void> {
  if (typeof window === "undefined") return;
  const uid = params.userId || "guest";
  const isGradeStage =
    params.stage === "xiaoxue" || params.stage === "zhongkao" || params.stage === "gaokao";
  const effectiveGrade = isGradeStage && typeof params.maxGrade === "number" ? params.maxGrade : undefined;
  const throttleKey = `${uid}:${params.stage}:${effectiveGrade ?? "all"}`;
  const lastPrewarmAt = prewarmedStageKeys.get(throttleKey) ?? 0;

  try {
    if (Date.now() - lastPrewarmAt >= PREWARM_THROTTLE_MS) {
      prewarmedStageKeys.set(throttleKey, Date.now());
      const warmupTasks: Promise<unknown>[] = [
        fetchCachedPoolMeta("vocab", params.stage, effectiveGrade),
        fetchCachedPoolMeta("grammar", params.stage, effectiveGrade),
        fetchCachedPoolMeta("reading", params.stage, effectiveGrade),
        fetchCachedPoolMeta("listening", params.stage, effectiveGrade),
      ];
      if (params.userId) {
        warmupTasks.push(
          fetchAllStageCloudMastery(params.userId, params.stage),
          getAllCloudVocabMasteredIds(params.userId)
        );
      }
      await Promise.allSettled(warmupTasks);
    }

    const plan = params.batches;
    if (!plan) return;

    const now = Date.now();
    const batchTasks: Promise<unknown>[] = [];

    const scheduleBatch = (
      mod: PrefetchMod,
      key: string,
      runner: () => Promise<unknown>
    ) => {
      const existing = prefetchedPracticeBatches.get(key);
      if (existing && existing.expiresAt > now) return;
      const promise = runner().catch(() => null);
      prefetchedPracticeBatches.set(key, {
        mod,
        userId: uid,
        stage: params.stage,
        expiresAt: now + PREFETCH_BATCH_TTL_MS,
        promise,
      });
      batchTasks.push(promise);
    };

    if (plan.vocab) {
      const p = plan.vocab;
      const key = buildPrefetchBatchKey({
        mod: "vocab",
        userId: params.userId,
        stage: params.stage,
        maxGrade: effectiveGrade,
        dailyTarget: p.dailyTarget,
        includeMastered: p.includeMastered,
      });
      scheduleBatch("vocab", key, () =>
        fetchVocabPoolForPractice({
          stage: params.stage,
          maxGrade: effectiveGrade,
          dailyTarget: p.dailyTarget,
          includeMastered: p.includeMastered,
          localMasteredIds: p.localMasteredIds,
          userId: params.userId,
          skipPrefetchConsume: true,
        })
      );
    }

    if (plan.grammar) {
      const p = plan.grammar;
      const key = buildPrefetchBatchKey({
        mod: "grammar",
        userId: params.userId,
        stage: params.stage,
        maxGrade: effectiveGrade,
        dailyTarget: p.dailyTarget,
        includeMastered: p.includeMastered,
        category: p.category,
      });
      scheduleBatch("grammar", key, () =>
        fetchGrammarPoolForPractice({
          stage: params.stage,
          maxGrade: effectiveGrade,
          category: p.category,
          dailyTarget: p.dailyTarget,
          includeMastered: p.includeMastered,
          localMasteredIds: p.localMasteredIds,
          userId: params.userId,
          skipPrefetchConsume: true,
        })
      );
    }

    if (plan.reading) {
      const p = plan.reading;
      const key = buildPrefetchBatchKey({
        mod: "reading",
        userId: params.userId,
        stage: params.stage,
        maxGrade: effectiveGrade,
        dailyTarget: p.dailyTarget,
        includeMastered: p.includeMastered,
      });
      scheduleBatch("reading", key, () =>
        fetchReadingPoolForPractice({
          stage: params.stage,
          maxGrade: effectiveGrade,
          dailyTarget: p.dailyTarget,
          includeMastered: p.includeMastered,
          localMasteredIds: p.localMasteredIds,
          userId: params.userId,
          skipPrefetchConsume: true,
        })
      );
    }

    if (plan.listening) {
      const p = plan.listening;
      const key = buildPrefetchBatchKey({
        mod: "listening",
        userId: params.userId,
        stage: params.stage,
        maxGrade: effectiveGrade,
        dailyTarget: p.dailyTarget,
        includeMastered: p.includeMastered,
      });
      scheduleBatch("listening", key, () =>
        fetchListeningPoolForPractice({
          stage: params.stage,
          maxGrade: effectiveGrade,
          dailyTarget: p.dailyTarget,
          includeMastered: p.includeMastered,
          localMasteredIds: p.localMasteredIds,
          userId: params.userId,
          skipPrefetchConsume: true,
        })
      );
    }

    if (batchTasks.length > 0) {
      await Promise.allSettled(batchTasks);
    }
  } catch {
    // ignore background prewarm errors
  }
}
