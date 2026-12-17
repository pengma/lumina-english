import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig } from "@/lib/llm";
import { checkRateLimit, getClientIp } from "@/lib/server-auth";

const MAX_VOCAB_CACHE = 500;
const memoryCache = new Map<string, { definition: string; pos?: string }>();

function getCachedDef(key: string): { definition: string; pos?: string } | null {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  memoryCache.delete(key);
  memoryCache.set(key, hit);
  return hit;
}

function setCachedDef(key: string, val: { definition: string; pos?: string }): void {
  if (memoryCache.size >= MAX_VOCAB_CACHE) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  memoryCache.set(key, val);
}

async function fetchFromFreeDictionary(word: string): Promise<{ definition: string; pos?: string } | null> {
  try {
    const clean = word.trim().toLowerCase();
    if (!clean || /\s/.test(clean)) return null;
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      meanings?: Array<{
        partOfSpeech?: string;
        definitions?: Array<{ definition?: string }>;
      }>;
    }>;
    const firstMeaning = data?.[0]?.meanings?.[0];
    const def = firstMeaning?.definitions?.[0]?.definition?.trim();
    if (!def) return null;
    return {
      definition: def,
      pos: firstMeaning?.partOfSpeech,
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ai-vocab-en:${ip}`, 120, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const word = (searchParams.get("word") || "").trim().slice(0, 80);
  const pos = (searchParams.get("pos") || "").trim().slice(0, 30);

  if (!word) {
    return NextResponse.json({ error: "word is required" }, { status: 400 });
  }

  const cacheKey = `${word.toLowerCase()}::${pos}`;
  const cached = getCachedDef(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  const dictHit = await fetchFromFreeDictionary(word);
  if (dictHit) {
    setCachedDef(cacheKey, dictHit);
    return NextResponse.json(dictHit);
  }

  if (getLLMConfig()) {
    try {
      const { text } = await generateLLMText({
        systemPrompt:
          "You are an English dictionary. Provide one clear, concise English definition (max 18 words) for the given word or phrase. Return only the definition text, with no Chinese characters.",
        messages: [{ role: "user", content: pos ? `${word} (${pos})` : word }],
        temperature: 0.2,
        timeoutMs: 8000,
      });
      const cleaned = text.replace(/[\u4e00-\u9fff]+/g, "").trim();
      if (cleaned) {
        const result = { definition: cleaned, pos };
        setCachedDef(cacheKey, result);
        return NextResponse.json(result);
      }
    } catch {
      // fall through
    }
  }

  return NextResponse.json({ definition: "" });
}
