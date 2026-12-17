export type AIProvider = "gemini" | "openai";

export interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

export interface LLMConfig {
  provider: AIProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export function getLLMConfig(): LLMConfig | null {
  const explicitProvider = process.env.AI_PROVIDER?.toLowerCase();
  const apiKey =
    process.env.AI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    "";

  if (!apiKey || apiKey === "your-llm-api-key") {
    return null;
  }

  let provider: AIProvider = "openai";
  if (explicitProvider === "gemini" || explicitProvider === "openai") {
    provider = explicitProvider;
  } else if (process.env.GEMINI_API_KEY || apiKey.startsWith("AIza")) {
    provider = "gemini";
  }

  if (provider === "gemini") {
    return {
      provider: "gemini",
      apiKey,
      baseUrl: (process.env.AI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, ""),
      model: process.env.AI_MODEL || "gemini-2.5-flash",
    };
  }

  return {
    provider: "openai",
    apiKey,
    baseUrl: (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
    model: process.env.AI_MODEL || "gpt-4o-mini",
  };
}

export async function generateLLMText(params: {
  systemPrompt: string;
  messages: ChatMessageInput[];
  jsonMode?: boolean;
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ text: string; provider: AIProvider; model: string }> {
  const cfg = getLLMConfig();
  if (!cfg) {
    throw new Error("AI_API_KEY_MISSING");
  }

  const temperature = params.temperature ?? 0.5;
  const timeoutMs = params.timeoutMs ?? 30000;

  if (cfg.provider === "gemini") {
    const endpoint = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent`;

    const contents = params.messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents,
      generationConfig: {
        temperature,
        ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cfg.apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    if (!text) throw new Error("Gemini returned empty response");
    return { text, provider: "gemini", model: cfg.model };
  }

  // OpenAI-compatible (OpenAI, DeepSeek, Qwen, Moonshot, SiliconFlow, Volcengine Ark, etc.)
  const endpoint = `${cfg.baseUrl}/chat/completions`;
  const isVolcesDoubaoSeed =
    cfg.baseUrl.includes("volces.com") && cfg.model.toLowerCase().includes("doubao-seed");

  const body: Record<string, unknown> = {
    model: cfg.model,
    temperature,
    messages: [
      { role: "system", content: params.systemPrompt },
      ...params.messages.map((m) => ({ role: m.role, content: m.content })),
    ],
    ...(params.jsonMode ? { response_format: { type: "json_object" } } : {}),
    ...(isVolcesDoubaoSeed ? { thinking: { type: "disabled" } } : {}),
  };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI-compatible API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content?.trim() || "";
  if (!text) throw new Error("Model returned empty response");
  return { text, provider: "openai", model: cfg.model };
}
