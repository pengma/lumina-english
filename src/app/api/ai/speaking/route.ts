import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig, type ChatMessageInput } from "@/lib/llm";
import { checkRateLimit, getClientIp, normalizeStage, safeParseJson } from "@/lib/server-auth";
import type { LearningStage } from "@/types/learning";
import type { OralTrack } from "@/data/speaking-ielts";

type SpeakingMode = "conversation" | "part2" | "part3";

interface SpeakingRequest {
  message: string;
  history?: ChatMessageInput[];
  stage?: LearningStage;
  track?: OralTrack;
  mode?: SpeakingMode;
  scenarioTitle?: string;
  cuePrompt?: string;
  isFreeMode?: boolean;
  maxGrade?: number;
  lang?: "zh" | "en";
}

interface SpeakingScores {
  fluency: number;
  lexical: number;
  grammar: number;
  overall: number;
}

function clampBand(val: unknown, fallback: number): number {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(4.0, Math.min(9.0, num));
  return Math.round(clamped * 2) / 2;
}

function estimateLocalScores(message: string, isIelts: boolean): SpeakingScores {
  const words = message.trim().split(/\s+/).filter(Boolean);
  const wc = words.length;
  const hasConnector = /\b(because|although|however|actually|moreover|therefore|while|since|which|that)\b/i.test(message);
  const base = isIelts ? 5.5 : 6.0;
  const lenBonus = wc >= 35 ? 1.5 : wc >= 18 ? 1.0 : wc >= 10 ? 0.5 : 0;
  const connBonus = hasConnector ? 0.5 : 0;
  const fluency = clampBand(base + lenBonus, 6.0);
  const lexical = clampBand(base + (wc >= 14 ? 0.5 : 0) + connBonus, 6.0);
  const grammar = clampBand(base + connBonus + (wc >= 12 ? 0.5 : 0), 6.0);
  const overall = clampBand((fluency + lexical + grammar) / 3, 6.0);
  return { fluency, lexical, grammar, overall };
}

function buildSystemPrompt(params: {
  stage: LearningStage;
  track: OralTrack;
  mode: SpeakingMode;
  scenarioTitle: string;
  cuePrompt?: string;
  isFreeMode?: boolean;
  maxGrade?: number;
  lang: "zh" | "en";
}): string {
  const { stage, track, mode, scenarioTitle, cuePrompt, isFreeMode, maxGrade, lang } = params;
  const isIeltsTrack = track === "ielts" || stage === "ielts";

  if (lang === "en") {
    const gradeHintEn =
      stage === "xiaoxue" && typeof maxGrade === "number" && maxGrade >= 1 && maxGrade <= 6
        ? ` (The student is in Primary Grade ${maxGrade}; keep vocabulary age-appropriate.)`
        : "";
    const stageGuidelineEn = isIeltsTrack
      ? "You are a professional, friendly IELTS Speaking Examiner. Evaluate Fluency, Lexical Resource, and Grammar on a 4.5-8.5 scale (0.5 steps) and continue naturally."
      : stage === "xiaoxue"
      ? `You are a warm, encouraging primary school English teacher${gradeHintEn}. Reply in short, clear English and ask one simple follow-up question.`
      : "You are a friendly Grade 9 English speaking examiner and IELTS foundation coach. Reply in natural, slightly elevated English and give concise, encouraging feedback in English (5.0-8.5 scale).";

    const modeGuidelineEn =
      mode === "part2"
        ? `Current mode: Cue Card Part 2 monologue. Prompt: ${cuePrompt || scenarioTitle}. Praise one specific highlight, then ask one deeper Part 3 follow-up question.`
        : mode === "part3"
        ? `Current mode: Part 3 in-depth discussion on "${scenarioTitle}". Guide the student to explain causes, compare views, or consider broader impacts.`
        : isFreeMode
        ? `Current mode: Free English conversation (Topic: ${scenarioTitle}). Stay in character naturally and keep the dialogue flowing.`
        : `Current mode: Part 1 / Q&A (Topic: ${scenarioTitle}).`;

    return `${stageGuidelineEn}
${modeGuidelineEn}
Output STRICT valid JSON only (no Markdown fences, no extra text, and ZERO Chinese characters anywhere):
{
  "reply": "Natural English reply + 1 follow-up question (1-2 sentences)",
  "ideaKeywords": ["3-4 English keyword/phrase hints for the student's next turn (not full sentences)"],
  "feedback": {
    "clarity": "Short English label, e.g., Fluent & Clear / Room to Upgrade / Well Structured",
    "tip": "1-2 concise sentences in English with specific praise or a concrete grammar/connector tip",
    "upgradedExpression": "One natural, higher-band English model sentence",
    "keyPhrase": {
      "phrase": "1 idiomatic phrase or keyword from the model sentence",
      "meaning": "Brief English definition of this phrase (no Chinese)"
    },
    "scores": {
      "fluency": 6.5,
      "lexical": 6.0,
      "grammar": 6.5,
      "overall": 6.5
    }
  }
}`;
  }

  const gradeHint =
    stage === "xiaoxue" && typeof maxGrade === "number" && maxGrade >= 1 && maxGrade <= 6
      ? `（当前学生处于小学 ${maxGrade} 年级水平，请控制用词贴合 ${maxGrade} 年级难度）`
      : "";

  const stageGuideline = isIeltsTrack
    ? "你正在扮演一位专业且友好的雅思口语考官（IELTS Speaking Examiner）。请按雅思四项核心维度中的流利度（Fluency）、词汇多样性（Lexical Resource）、语法准确性（Grammar）给出 4.5-8.5 分制评估（0.5 分步进），并用自然英式或学术口语继续追问。"
    : stage === "xiaoxue"
    ? `你是一位温柔活泼的小学英语口语老师${gradeHint}。请用小学生能看懂的简短英文鼓励回复并自然提一个简单问题。`
    : "你是一位亲切的人教版九年级（初三中考）英语口语考官兼雅思启蒙教练。请结合人教版九年级教材核心句型（如 by+doing、used to、宾语从句、被动语态、定语从句）和自然表达，用初中生能听懂但略带进阶感的英文回复并追问，用简明中文指出可提升之处，并按 5.0-8.5 阶梯分值给出鼓励性评分。";

  const modeGuideline =
    mode === "part2"
      ? `当前为【题卡陈述 Part 2 模式】，题卡要求：${cuePrompt || scenarioTitle}。学生刚完成一段 1 分钟左右的独白陈述。请你先简要肯定其亮点，再基于其内容提出 1 个深入的 Part 3 延伸讨论问题。`
      : mode === "part3"
      ? `当前为【深度追问 Part 3 模式】，围绕话题「${scenarioTitle}」引导学生展开因果论证、正反对比或社会视角讨论。`
      : isFreeMode
      ? `当前为【自由情景对话模式】（主题：${scenarioTitle}）。请自然代入角色与学生展开真实英文对话，并适时引导延伸。`
      : `当前为【情景问答 / Part 1 模式】，主题：${scenarioTitle}。`;

  return `${stageGuideline}
${modeGuideline}
你必须严格输出合法 JSON，不要包含 Markdown 代码块或多余文字，字段如下：
{
  "reply": "用英文回复学生并自然提出下一个追问（1-2句）",
  "ideaKeywords": ["给学生下一轮回答的 3-4 个英文关键词或短语提示，不要给完整句子"],
  "feedback": {
    "clarity": "简短评价标签，如：表达流畅 / 句型可升级 / 逻辑清晰",
    "tip": "用中文给出 1-2 句具体改进或表扬建议（可指出语法小瑕疵或连词建议）",
    "upgradedExpression": "给出一句更地道的英文示范表达（可直接用于中考高分或雅思口语）",
    "keyPhrase": {
      "phrase": "从示范句中提炼出 1 个最值得加入生词本的地道短语或关键词",
      "meaning": "该短语的简明中文释义"
    },
    "scores": {
      "fluency": 6.5,
      "lexical": 6.0,
      "grammar": 6.5,
      "overall": 6.5
    }
  }
}`;
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ai-speaking:${ip}`, 60, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }

  const body = await safeParseJson<SpeakingRequest>(req);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
  if (!rawMessage) {
    return NextResponse.json({ error: "message is required" }, { status: 400 });
  }
  const message = rawMessage.slice(0, 2000);
  const stage = normalizeStage(body.stage, "zhongkao");
  const track = body.track;
  const mode: SpeakingMode =
    body.mode === "part2" || body.mode === "part3" ? body.mode : "conversation";
  const scenarioTitle = String(body.scenarioTitle || "Daily Conversation").slice(0, 120);
  const cuePrompt = typeof body.cuePrompt === "string" ? body.cuePrompt.slice(0, 800) : undefined;
  const isFreeMode = Boolean(body.isFreeMode);
  const maxGrade = typeof body.maxGrade === "number" ? body.maxGrade : undefined;
  const lang = body.lang === "en" ? "en" : "zh";
  const history: ChatMessageInput[] = Array.isArray(body.history)
    ? body.history
        .slice(-8)
        .filter((h): h is ChatMessageInput => Boolean(h && (h.role === "user" || h.role === "assistant")))
        .map((h) => ({ role: h.role, content: String(h.content || "").slice(0, 1000) }))
    : [];

  const isEn = lang === "en";
  const effectiveTrack: OralTrack =
    track ?? (stage === "ielts" ? "ielts" : stage === "xiaoxue" ? "xiaoxue" : "pep9");
  const isIelts = effectiveTrack === "ielts";
  const isXiaoxue = effectiveTrack === "xiaoxue" || stage === "xiaoxue";
  const wordCount = message.split(/\s+/).length;
  const fallbackScores = estimateLocalScores(message, isIelts);

  const cfg = getLLMConfig();
  if (!cfg) {
    const demoReply =
      mode === "part2"
        ? isIelts
          ? "Thank you for sharing such a detailed story! Moving on to a broader question: why do you think young people today find this topic so important in their daily lives?"
          : isXiaoxue
          ? "Great job! You spoke so clearly! One fun question: would you like to do this again with your best friend?"
          : "Well done on your mini-speech! Let's think a bit deeper: what advice would you give to another Grade 9 student facing a similar situation?"
        : isIelts
        ? "That's a very clear point! Could you give me a specific example from your recent experience, or explain how it has changed over the past few years?"
        : isXiaoxue
        ? "Nice try! I like your answer! Can you tell me one more thing about it?"
        : "Great answer! That sounds really helpful. Why do you think it works so well for you, and how often do you do it?";

    return NextResponse.json({
      scenarioTitle,
      stage,
      track: effectiveTrack,
      mode: "demo",
      reply: demoReply,
      ideaKeywords: isIelts
        ? ["for instance", "in the long run", "compared with the past", "broaden horizons"]
        : isXiaoxue
        ? ["I like...", "because it is fun", "every day", "with my family"]
        : ["for example", "used to", "make steady progress", "in my opinion"],
      feedback: {
        clarity: isEn
          ? wordCount >= (isXiaoxue ? 6 : 12)
            ? "Fluent & Clear (Demo)"
            : "Try Longer Sentences (Demo)"
          : wordCount >= (isXiaoxue ? 6 : 12)
          ? "流畅清晰（演示模式）"
          : "可适当拉长句子（演示模式）",
        tip: isEn
          ? isIelts
            ? "Local demo mode. Try adding an example with 'for instance' and contrasting ideas with 'although' or 'however'. Configure AI_API_KEY for live sentence-by-sentence feedback."
            : isXiaoxue
            ? "Local demo mode. Great effort! Try saying a complete sentence with 'I like...' or 'because...'."
            : "Local demo mode. Try expanding your answer with a reason clause ('because ...') or a past comparison ('used to ...')."
          : isIelts
          ? "当前为本地演示模式。建议用 for instance 举例并用 although / however 增加逻辑层次；配置 AI_API_KEY 后可获得实时逐句批改。"
          : isXiaoxue
          ? "当前为本地演示模式。说得很棒！试着用完整的小句子加上 because 说明原因，表达会更完整哦。"
          : "当前为本地演示模式。九年级中考口语建议补一个原因从句（because ...）或过去对比（used to ...）让回答更饱满。",
        upgradedExpression: isIelts
          ? "Taking a brief stroll in a nearby park really helps me unwind after an intense study session."
          : isXiaoxue
          ? "I like reading English storybooks after school because they are fun and easy."
          : "Practicing aloud for ten minutes every evening helps me build confidence and improve my pronunciation.",
        keyPhrase: isIelts
          ? { phrase: "unwind after", meaning: isEn ? "to relax after a stressful period" : "在……之后放松身心" }
          : isXiaoxue
          ? { phrase: "after school", meaning: isEn ? "when classes finish for the day" : "放学后" }
          : { phrase: "build confidence", meaning: isEn ? "to gradually become more self-assured" : "建立自信" },
        scores: fallbackScores,
      },
    });
  }

  try {
    const { text, provider, model } = await generateLLMText({
      systemPrompt: buildSystemPrompt({
        stage,
        track: effectiveTrack,
        mode,
        scenarioTitle,
        cuePrompt,
        isFreeMode,
        maxGrade,
        lang: isEn ? "en" : "zh",
      }),
      messages: [...history, { role: "user", content: message }],
      jsonMode: true,
      temperature: 0.65,
    });

    const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned) as {
      reply?: string;
      ideaKeywords?: string[];
      feedback?: {
        clarity?: string;
        tip?: string;
        upgradedExpression?: string;
        keyPhrase?: { phrase?: string; meaning?: string };
        scores?: Partial<SpeakingScores>;
      };
    };

    const rawScores = parsed.feedback?.scores;
    const scores: SpeakingScores = {
      fluency: clampBand(rawScores?.fluency, fallbackScores.fluency),
      lexical: clampBand(rawScores?.lexical, fallbackScores.lexical),
      grammar: clampBand(rawScores?.grammar, fallbackScores.grammar),
      overall: clampBand(rawScores?.overall, fallbackScores.overall),
    };

    const ideaKeywords = Array.isArray(parsed.ideaKeywords)
      ? parsed.ideaKeywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 5)
      : [];

    const keyPhrase =
      parsed.feedback?.keyPhrase?.phrase && parsed.feedback?.keyPhrase?.meaning
        ? {
            phrase: parsed.feedback.keyPhrase.phrase.trim(),
            meaning: parsed.feedback.keyPhrase.meaning.trim(),
          }
        : undefined;

    return NextResponse.json({
      scenarioTitle,
      stage,
      track: effectiveTrack,
      mode: "live",
      provider,
      model,
      reply: parsed.reply || "Good point! Could you tell me a little more about that?",
      ideaKeywords,
      feedback: {
        clarity: parsed.feedback?.clarity || (isEn ? "Clear Expression" : "表达清晰"),
        tip: parsed.feedback?.tip || (isEn ? "Natural response—keep going!" : "表达自然，继续保持！"),
        upgradedExpression: parsed.feedback?.upgradedExpression || message,
        keyPhrase,
        scores,
      },
    });
  } catch (err) {
    console.error("[api/ai/speaking]", err);
    return NextResponse.json(
      { error: isEn ? "AI speaking service is temporarily unavailable." : "AI 口语服务暂时不可用，请稍后重试。" },
      { status: 502 }
    );
  }
}
