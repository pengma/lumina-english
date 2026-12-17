import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig } from "@/lib/llm";
import { checkRateLimit, getClientIp, normalizeStage, safeParseJson } from "@/lib/server-auth";
import type { LearningStage } from "@/types/learning";

const STAGE_LABEL: Record<LearningStage, string> = {
  xiaoxue: "小学（1-6年级）",
  zhongkao: "初中中考",
  gaokao: "高中高考",
  ielts: "雅思（IELTS）",
};

const STAGE_SYSTEM_PROMPTS: Record<LearningStage, string> = {
  xiaoxue:
    "你是一位亲切、善于启发孩子的陕西西安小学英语老师。请用小学生能轻松听懂的温暖中文，简明讲清下面这个句子或题目的核心规律、正确答案原因以及一个小口诀（150字以内，通俗易懂）。",
  zhongkao:
    "你是一位耐心、清晰的中国初中英语名师。请用初三学生听得懂的中文，简明拆解下面这个英语句子或题目，讲清主干结构、核心考点、正确答案依据及常见易错点（180字以内，分点清晰）。",
  gaokao:
    "你是一位高中英语教研员。请用清晰的中文分析下面句子或题目，点明主干、从句/非谓语结构、逻辑依据与干扰项排除方法（200字以内）。",
  ielts:
    "你是一位雅思 8 分辅导老师。请用中文简明解析该句的复杂句法结构（GRA 加分点）或阅读定位逻辑，并给出 1 个更地道的雅思同义改写或解题技巧（220字以内）。",
};

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ai-explain:${ip}`, 60, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }

  const body = await safeParseJson<{
    sentence?: string;
    stage?: LearningStage;
    type?: "grammar" | "reading";
    context?: string;
    question?: string;
    options?: string[];
    answer?: string;
    chosen?: string;
    lang?: "zh" | "en";
  }>(req);

  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const sentence = typeof body.sentence === "string" ? body.sentence.trim().slice(0, 1200) : "";
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 800) : "";
  const stage = normalizeStage(body.stage, "zhongkao");
  const type = body.type === "reading" ? "reading" : "grammar";
  const context = typeof body.context === "string" ? body.context.slice(0, 2200) : "";
  const options = Array.isArray(body.options)
    ? body.options.slice(0, 6).map((o) => String(o ?? "").slice(0, 300))
    : undefined;
  const answer = typeof body.answer === "string" ? body.answer.slice(0, 300) : undefined;
  const chosen = typeof body.chosen === "string" ? body.chosen.slice(0, 300) : undefined;
  const isEn = body.lang === "en";

  if (!sentence && !question) {
    return NextResponse.json({ error: "sentence or question is required" }, { status: 400 });
  }

  const cfg = getLLMConfig();
  if (!cfg) {
    return NextResponse.json({
      stage,
      mode: "demo",
      explanation: isEn
        ? "Demo mode: configure AI_API_KEY in .env.local to enable live AI explanations."
        : `[本地演示模式] 尚未在 .env.local 配置 AI_API_KEY。配置后将按「${STAGE_LABEL[stage]}」标准实时解析。`,
    });
  }

  const userPrompt =
    type === "reading"
      ? `请按「${STAGE_LABEL[stage]}」难度解析这道阅读理解题：
文章内容：
${context}

题目：${question || sentence}
选项：${options ? options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join(" | ") : "无"}
正确答案：${answer || "未提供"}
${chosen ? `学生选择：${chosen}` : ""}
请用中文简洁说明：1）原文定位依据；2）为什么正确答案对；3）干扰项为什么错。`
      : question
      ? `请按「${STAGE_LABEL[stage]}」难度解析这道语法题：
完整正确句子：${sentence}
${options ? `选项：${options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join(" | ")}` : ""}
${answer ? `正确答案：${answer}` : ""}
${chosen ? `学生选择：${chosen}` : ""}
请用中文简洁拆解：1）句子主干与考点；2）正确答案的语法依据；3）易错干扰项分析。`
      : `请解析句子：${sentence}`;

  const systemPrompt = isEn
    ? "You are an expert English tutor. Explain the sentence, grammar point, or reading question clearly and concisely in English (under 150 words). No Chinese characters."
    : STAGE_SYSTEM_PROMPTS[stage];

  const finalPrompt = isEn
    ? type === "reading"
      ? `Explain this reading comprehension question in English:\nPassage:\n${context}\n\nQuestion: ${question || sentence}\nOptions: ${options ? options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join(" | ") : "N/A"}\nCorrect Answer: ${answer || "N/A"}\n${chosen ? `Student Choice: ${chosen}` : ""}\nBriefly explain: 1) evidence in the passage; 2) why the correct answer is right; 3) why distractors are wrong.`
      : `Explain this grammar question in English:\nSentence: ${sentence}\n${options ? `Options: ${options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join(" | ")}` : ""}\n${answer ? `Correct Answer: ${answer}` : ""}\n${chosen ? `Student Choice: ${chosen}` : ""}\nBriefly explain the grammar rule and why the correct answer fits.`
    : userPrompt;

  try {
    const { text, provider, model } = await generateLLMText({
      systemPrompt,
      messages: [{ role: "user", content: finalPrompt }],
      temperature: 0.4,
    });

    return NextResponse.json({
      stage,
      mode: "live",
      provider,
      model,
      explanation: text,
    });
  } catch (err) {
    console.error("[api/ai/explain]", err);
    return NextResponse.json(
      { error: isEn ? "AI explanation service is temporarily unavailable." : "AI 解析服务暂时不可用，请稍后重试。" },
      { status: 502 }
    );
  }
}
