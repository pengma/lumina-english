import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig } from "@/lib/llm";
import { checkRateLimit, getClientIp, normalizeStage, safeParseJson } from "@/lib/server-auth";
import type { GrammarQuestion } from "@/data/modules";
import type { LearningStage } from "@/types/learning";

const STAGE_DESC: Record<LearningStage, string> = {
  xiaoxue:
    "中国小学1-6年级英语水平（参考陕西西安陕旅版小学英语教材，核心语法：be动词am/is/are、人称与物主代词、名词单复数、冠词a/an/the、常见方位与时间介词、There be句型、一般现在时与三单、现在进行时、一般过去时、一般将来时be going to/will、情态动词can/should、形容词比较级、特殊疑问句）",
  zhongkao: "中国初中中考英语水平（核心语法：时态语态、宾语从句、状语从句、简单定语从句、非谓语基础、情态动词）",
  gaokao: "中国高中高考英语水平（核心语法：非谓语动词、定语从句、名词性从句、倒装与虚拟语气、时态语态进阶）",
  ielts: "雅思（IELTS）学术英语水平（重点考察高分复杂句式 GRA：非限制性定语从句、虚拟倒装、分词结果状语、让步对比衔接）",
};

interface RawGrammarItem {
  category?: string;
  topic?: string;
  beforeBlank?: string;
  afterBlank?: string;
  options?: string[];
  answer?: number;
  rule?: string;
  explanation?: string;
  ieltsUpgrade?: string;
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ai-grammar:${ip}`, 30, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }

  const body = await safeParseJson<{
    stage?: LearningStage;
    category?: string;
    count?: number;
    topic?: string;
    maxGrade?: number;
  }>(req);
  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const stage = normalizeStage(body.stage, "zhongkao");
  const category = typeof body.category === "string" ? body.category.trim().slice(0, 60) || "全部类型" : "全部类型";
  const count = body.count ?? 5;
  const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 120) : "";
  const maxGrade = typeof body.maxGrade === "number" ? body.maxGrade : undefined;

  const cfg = getLLMConfig();
  if (!cfg) {
    return NextResponse.json(
      { error: "未配置 AI_API_KEY，请在 .env.local 中启用大模型后再使用 AI 出题。" },
      { status: 400 }
    );
  }

  const safeCount = Math.min(Math.max(Number(count) || 10, 1), 30);
  const gradeLimitHint =
    stage === "xiaoxue" && typeof maxGrade === "number" && maxGrade >= 1 && maxGrade <= 6
      ? `（当前限定小学 ${maxGrade} 年级范围，请严格控制词汇与语法难度贴合 ${maxGrade} 年级）`
      : "";
  const focusHint = topic
    ? `请围绕用户指定考点/主题「${topic}」出题。`
    : category && category !== "全部类型"
    ? `请全部围绕语法分类「${category}」出题。`
    : "请覆盖该学段常见核心语法类型。";

  const systemPrompt = `你是一位经验丰富的英语命题专家。请根据「${STAGE_DESC[stage]}${gradeLimitHint}」生成 ${safeCount} 道高质量英文单项选择语法填空题。
${focusHint}
你必须严格输出合法 JSON（不要包含 Markdown 代码块），格式如下：
{
  "questions": [
    {
      "category": "语法分类（如：定语从句 / 时态与语态 / 非谓语动词 / 状语从句 / 宾语从句 / 特殊句式与情态动词）",
      "topic": "具体考点标签，如：定语从句 · 关系代词",
      "beforeBlank": "空格前的英文部分（若空格在句首则为空字符串 \"\"）",
      "afterBlank": "空格后的英文部分（含句末标点）",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "answer": 0,
      "rule": "一句核心语法规则总结（中文）",
      "explanation": "清晰解析为何选该答案以及为何排除干扰项（中文）",
      "ieltsUpgrade": "一句更高阶地道的英文同义升级表达"
    }
  ]
}
要求：每题必须有且仅有 4 个互不相同的选项，answer 为 0 到 3 的整数索引，句子自然地道、无歧义。`;

  try {
    const { text, provider, model } = await generateLLMText({
      systemPrompt,
      messages: [{ role: "user", content: `请生成 ${safeCount} 道语法选择题。` }],
      jsonMode: true,
      temperature: 0.7,
      timeoutMs: safeCount > 10 ? 50000 : 30000,
    });

    const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned) as { questions?: RawGrammarItem[] };
    const rawList = Array.isArray(parsed.questions) ? parsed.questions : [];

    const now = Date.now();
    const questions: GrammarQuestion[] = rawList
      .filter((item) => Array.isArray(item.options) && item.options.length >= 4)
      .map((item, idx) => {
        const opts = item.options!.slice(0, 4).map((o) => String(o).trim());
        const ans =
          typeof item.answer === "number" && item.answer >= 0 && item.answer < 4 ? item.answer : 0;
        const before = String(item.beforeBlank ?? "").trim();
        const after = String(item.afterBlank ?? "").trim();
        return {
          id: `ai-g-${now}-${idx}`,
          stage,
          category: String(item.category || (category !== "全部类型" ? category : "AI 专项语法")).trim(),
          topic: String(item.topic || "AI 生成语法题").trim(),
          sentenceParts: [
            { text: before ? `${before} ` : "", role: "subject" },
            { text: "", role: "blank" },
            { text: after ? ` ${after}` : "", role: "clause" },
          ],
          options: opts,
          answer: ans,
          rule: String(item.rule || "结合语境与句子结构判断语法搭配。").trim(),
          explanation: String(item.explanation || "请结合核心规则理解本题。").trim(),
          ieltsUpgrade: String(item.ieltsUpgrade || "").trim(),
        };
      });

    if (questions.length === 0) {
      return NextResponse.json({ error: "AI 返回题目格式异常，请重试。" }, { status: 502 });
    }

    return NextResponse.json({ questions, provider, model });
  } catch (err) {
    console.error("[api/ai/generate-grammar]", err);
    return NextResponse.json({ error: "AI 生成语法题暂时失败，请稍后重试。" }, { status: 502 });
  }
}
