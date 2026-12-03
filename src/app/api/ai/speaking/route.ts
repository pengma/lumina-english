import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig, type ChatMessageInput } from "@/lib/llm";
import type { LearningStage } from "@/types/learning";

interface SpeakingRequest {
  message: string;
  history?: ChatMessageInput[];
  stage?: LearningStage;
  scenarioTitle?: string;
}

function buildSystemPrompt(
  stage: LearningStage,
  scenarioTitle: string,
  isFreeMode?: boolean,
  maxGrade?: number
): string {
  const gradeHint =
    stage === "xiaoxue" && typeof maxGrade === "number" && maxGrade >= 2 && maxGrade <= 6
      ? `（当前学生处于小学 1-${maxGrade} 年级水平，请控制用词不超过 ${maxGrade} 年级难度）`
      : "";
  const stageGuideline =
    stage === "ielts"
      ? "你正在扮演一位友好的雅思口语考官（IELTS Speaking Examiner），按雅思流利度、词汇多样性（Lexical Resource）、语法准确性（GRA）给建议，并用自然英式或学术口语继续追问。"
      : stage === "gaokao"
      ? "你是一位高中英语口语学伴，鼓励学生使用更丰富的从句和逻辑连接词（however, furthermore, personally），给出简明中文点评并继续用英文追问。"
      : stage === "xiaoxue"
      ? `你是一位温柔活泼的小学英语口语老师（熟悉陕西西安小学1-6年级教材话题）${gradeHint}。请用小学生能看懂的简短英文（每句不超过12词）鼓励回复并自然提一个简单问题，同时用温暖简短的中文表扬孩子并给出1句更地道的简单示范句。`
      : "你是一位亲切的中考英语口语考官/学伴。请用初中生能听懂的简单自然英文回复并追问 1 个相关问题，同时用简短中文指出可改进之处和 1 句更地道的示范句。";

  const contextLine = isFreeMode
    ? `当前为自由情景对话模式（主题：${scenarioTitle}）。请自然代入该情景或话题角色与学生展开真实英文对话，并适时引导延伸。`
    : `当前对话主题：${scenarioTitle}。`;

  return `${stageGuideline}
${contextLine}
你必须严格输出合法 JSON，不要包含 Markdown 代码块或多余文字，字段如下：
{
  "reply": "用英文回复学生并自然提出下一个追问（1-2句）",
  "feedback": {
    "clarity": "简短评价标签，如：表达清晰 / 语法小瑕疵 / 地道自然",
    "tip": "用中文给出 1-2 句具体改进或表扬建议",
    "upgradedExpression": "给出一句更地道的英文示范表达"
  }
}`;
}

export async function POST(req: Request) {
  const {
    message,
    history = [],
    stage = "zhongkao",
    scenarioTitle = "日常对话",
    isFreeMode = false,
    maxGrade,
  } = (await req.json()) as SpeakingRequest & { isFreeMode?: boolean; maxGrade?: number };

  if (!message?.trim()) {
    return NextResponse.json({ error: "message is required" }, { status: 400 });
  }

  const wordCount = message.trim().split(/\s+/).length;
  const isIelts = stage === "ielts";

  const cfg = getLLMConfig();
  if (!cfg) {
    return NextResponse.json({
      scenarioTitle,
      stage,
      mode: "demo",
      reply: isIelts
        ? "That's a very clear point! Could you give me a specific example from your recent experience, or explain how it has changed over the past few years?"
        : "Great answer! That sounds really enjoyable. Why do you like doing that, and who do you usually do it with?",
      feedback: {
        clarity: wordCount >= 8 ? "流畅清晰（演示模式）" : "可适当拉长句子（演示模式）",
        tip: isIelts
          ? "当前未配置 AI_API_KEY，返回本地演示建议。配置后可获得针对每句话的实时雅思口语批改。"
          : "当前未配置 AI_API_KEY，返回本地演示建议。中考口语建议多补一个原因从句（because ...）让回答更饱满。",
        upgradedExpression: isIelts
          ? "Taking a brief stroll in a nearby park really helps me unwind after an intense study session."
          : "Spending time outdoors after school helps me relax and stay focused the next day.",
      },
    });
  }

  try {
    const recentHistory = history.slice(-8);
    const { text, provider, model } = await generateLLMText({
      systemPrompt: buildSystemPrompt(stage, scenarioTitle, isFreeMode, maxGrade),
      messages: [...recentHistory, { role: "user", content: message }],
      jsonMode: true,
      temperature: 0.65,
    });

    const cleaned = text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as {
      reply?: string;
      feedback?: { clarity?: string; tip?: string; upgradedExpression?: string };
    };

    return NextResponse.json({
      scenarioTitle,
      stage,
      mode: "live",
      provider,
      model,
      reply: parsed.reply || "Good point! Could you tell me a little more about that?",
      feedback: {
        clarity: parsed.feedback?.clarity || "表达清晰",
        tip: parsed.feedback?.tip || "表达自然，继续保持！",
        upgradedExpression: parsed.feedback?.upgradedExpression || message,
      },
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "AI speaking request failed";
    return NextResponse.json({ error: errMsg }, { status: 502 });
  }
}
