import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig } from "@/lib/llm";

const memoryCache = new Map<string, { definition: string; pos?: string }>();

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
  const { searchParams } = new URL(req.url);
  const word = (searchParams.get("word") || "").trim();
  const pos = (searchParams.get("pos") || "").trim();

  if (!word) {
    return NextResponse.json({ error: "word is required" }, { status: 400 });
  }

  const cacheKey = `${word.toLowerCase()}::${pos}`;
  const cached = memoryCache.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  const dictHit = await fetchFromFreeDictionary(word);
  if (dictHit) {
    memoryCache.set(cacheKey, dictHit);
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
        memoryCache.set(cacheKey, result);
        return NextResponse.json(result);
      }
    } catch {
      // fall through
    }
  }

  return NextResponse.json({ definition: "" });
}
