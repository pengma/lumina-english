import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig } from "@/lib/llm";
import { checkRateLimit, getClientIp, normalizeStage, safeParseJson } from "@/lib/server-auth";
import type { LearningStage, ReadingPassage } from "@/types/learning";

const STAGE_READING_DESC: Record<LearningStage, string> = {
  xiaoxue:
    "陕西西安小学（1-6年级，陕旅版/新课标）英语阅读理解（约 70-130 词，2-3 段，用词简单生动，贴近校园、家庭、季节、动物或西安历史文化与日常生活，3 道四选一阅读理解题）",
  zhongkao: "中国初中中考英语阅读理解（约 180-240 词，3 段，词汇贴近初中课标，3 道四选一阅读理解题）",
  gaokao: "中国高中高考英语阅读理解（约 260-340 词，3-4 段，含适度长难句与推理判断题，4 道四选一阅读理解题）",
  ielts: "雅思（IELTS）学术阅读风格（约 320-420 词，4 段，学术论证风格，4 道四选一阅读理解题）",
};

interface RawReadingResponse {
  title?: string;
  kicker?: string;
  paragraphs?: Array<{ text?: string }>;
  dictionary?: Record<string, { ipa?: string; meaning?: string }>;
  grammarNotes?: Array<{ sentence?: string; note?: string }>;
  questions?: Array<{
    type?: string;
    question?: string;
    options?: string[];
    answer?: number;
    explanation?: string;
  }>;
}

async function generateOnePassage(
  stage: LearningStage,
  topic: string,
  index: number,
  maxGrade?: number
): Promise<{ passage: ReadingPassage; provider: string; model: string }> {
  const gradeLimitHint =
    stage === "xiaoxue" && typeof maxGrade === "number" && maxGrade >= 1 && maxGrade <= 6
      ? `（当前限定小学 ${maxGrade} 年级范围，请严格控制生词量与句型难度贴合 ${maxGrade} 年级）`
      : "";
  const topicPrompt = topic.trim()
    ? `文章主题请围绕：「${topic.trim()}」（第 ${index + 1} 篇，请确保角度或故事独立不重复）。`
    : `请自选一个有趣且贴近该学段考试的常见话题（如校园成长、科技生活、环保、文化故事等，第 ${index + 1} 篇请保持题材新颖）。`;

  const systemPrompt = `你是一位英语阅读理解命题专家。请严格按照「${STAGE_READING_DESC[stage]}${gradeLimitHint}」创作一篇原创英文阅读理解短文及配套题目。
${topicPrompt}
你必须严格输出合法 JSON（不要包含 Markdown 代码块），结构如下：
{
  "title": "英文标题",
  "kicker": "英文短标签，如 CAMPUS LIFE / TECHNOLOGY",
  "paragraphs": [
    { "text": "第一段英文正文" },
    { "text": "第二段英文正文" },
    { "text": "第三段英文正文" }
  ],
  "dictionary": {
    "exampleword": { "ipa": "/ɪɡˈzɑːmpl/", "meaning": "n. 中文释义" }
  },
  "grammarNotes": [
    { "sentence": "摘录文中1句典型长难句", "note": "中文结构拆解与考点说明" }
  ],
  "questions": [
    {
      "type": "细节理解 / 推理判断 / 主旨大意 / 词义猜测",
      "question": "英文题干",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "answer": 0,
      "explanation": "中文解析，说明原文依据及排除理由"
    }
  ]
}
要求：dictionary 中的 key 必须是文章里真实出现过的小写英文单词（4-6个）；questions 必须每题有 4 个选项且 answer 为 0-3 整数。`;

  const { text, provider, model } = await generateLLMText({
    systemPrompt,
    messages: [{ role: "user", content: `请生成第 ${index + 1} 篇完整阅读理解及题目。` }],
    jsonMode: true,
    temperature: 0.75,
    timeoutMs: 35000,
  });

  const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned) as RawReadingResponse;

  const rawParas = Array.isArray(parsed.paragraphs) ? parsed.paragraphs : [];
  const paragraphs = rawParas
    .map((p, i) => ({ id: `ai-p-${index}-${i + 1}`, text: String(p.text || "").trim() }))
    .filter((p) => p.text.length > 0);

  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  const questions = rawQuestions
    .filter((q) => Array.isArray(q.options) && q.options.length >= 4 && q.question)
    .map((q, idx) => ({
      id: `ai-q-${index}-${idx + 1}`,
      type: String(q.type || "阅读理解").trim(),
      question: String(q.question || "").trim(),
      options: q.options!.slice(0, 4).map((o) => String(o).trim()),
      answer: typeof q.answer === "number" && q.answer >= 0 && q.answer < 4 ? q.answer : 0,
      evidenceId: "",
      explanation: String(q.explanation || "请结合原文段落理解本题。").trim(),
    }));

  if (paragraphs.length === 0 || questions.length === 0) {
    throw new Error("AI 返回阅读理解格式异常，请重试。");
  }

  const fullText = paragraphs.map((p) => p.text).join(" ");
  const wordCount = fullText.split(/\s+/).filter(Boolean).length;

  const dictionary: Record<string, { ipa: string; meaning: string }> = {};
  if (parsed.dictionary && typeof parsed.dictionary === "object") {
    for (const [k, v] of Object.entries(parsed.dictionary)) {
      const key = k.trim().toLowerCase();
      if (key && v && v.meaning) {
        dictionary[key] = {
          ipa: String(v.ipa || "").trim(),
          meaning: String(v.meaning).trim(),
        };
      }
    }
  }

  const grammarNotes = Array.isArray(parsed.grammarNotes)
    ? parsed.grammarNotes
        .filter((g) => g.sentence && g.note)
        .map((g) => ({
          sentence: String(g.sentence).trim(),
          note: String(g.note).trim(),
        }))
    : [];

  return {
    provider,
    model,
    passage: {
      id: `ai-r-${Date.now()}-${index}`,
      title: String(parsed.title || "AI Generated Reading Passage").trim(),
      kicker: String(parsed.kicker || "AI ORIGINAL").trim(),
      stage,
      wordCount,
      estimatedMinutes: Math.max(3, Math.ceil(wordCount / 75)),
      paragraphs,
      dictionary,
      grammarNotes,
      questions,
    },
  };
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ai-reading:${ip}`, 30, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }

  const body = await safeParseJson<{
    stage?: LearningStage;
    topic?: string;
    count?: number;
    maxGrade?: number;
  }>(req);
  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const stage = normalizeStage(body.stage, "zhongkao");
  const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 120) : "";
  const count = body.count ?? 1;
  const maxGrade = typeof body.maxGrade === "number" ? body.maxGrade : undefined;

  const cfg = getLLMConfig();
  if (!cfg) {
    return NextResponse.json(
      { error: "未配置 AI_API_KEY，请在 .env.local 中启用大模型后再使用 AI 出题。" },
      { status: 400 }
    );
  }

  const safeCount = Math.min(Math.max(Number(count) || 1, 1), 5);

  try {
    const results = await Promise.all(
      Array.from({ length: safeCount }, (_, idx) => generateOnePassage(stage, topic, idx, maxGrade))
    );
    const passages = results.map((r) => r.passage);
    return NextResponse.json({
      passages,
      passage: passages[0],
      provider: results[0]?.provider,
      model: results[0]?.model,
    });
  } catch (err) {
    console.error("[api/ai/generate-reading]", err);
    return NextResponse.json({ error: "AI 生成阅读理解暂时失败，请稍后重试。" }, { status: 502 });
  }
}
