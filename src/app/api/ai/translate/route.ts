import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateLLMText, getLLMConfig } from "@/lib/llm";
import { checkRateLimit, getClientIp, safeParseJson } from "@/lib/server-auth";

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function hmacSha256(key: string | Buffer, msg: string): Buffer {
  return crypto.createHmac("sha256", key).update(msg, "utf8").digest();
}

function getYoudaoConfig() {
  const appKey = process.env.YOUDAO_APP_KEY?.trim() || "";
  const appSecret = process.env.YOUDAO_APP_SECRET?.trim() || "";
  if (!appKey || !appSecret) return null;
  return { appKey, appSecret };
}

function getTencentConfig() {
  const secretId =
    process.env.TENCENT_SECRET_ID?.trim() ||
    process.env.TENCENTCLOUD_SECRET_ID?.trim() ||
    "";
  const secretKey =
    process.env.TENCENT_SECRET_KEY?.trim() ||
    process.env.TENCENTCLOUD_SECRET_KEY?.trim() ||
    "";
  const region = process.env.TENCENT_REGION?.trim() || "ap-guangzhou";
  const projectId = Number(process.env.TENCENT_PROJECT_ID || 0) || 0;
  if (!secretId || !secretKey) return null;
  return { secretId, secretKey, region, projectId };
}

function buildYoudaoInput(q: string): string {
  if (q.length <= 20) return q;
  return `${q.slice(0, 10)}${q.length}${q.slice(-10)}`;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker())
  );
  return results;
}

async function translateOneWithYoudaoOfficial(
  text: string,
  cfg: { appKey: string; appSecret: string }
): Promise<string> {
  const q = text.trim();
  if (!q) return "";
  const salt = crypto.randomUUID();
  const curtime = String(Math.floor(Date.now() / 1000));
  const input = buildYoudaoInput(q);
  const sign = sha256Hex(`${cfg.appKey}${input}${salt}${curtime}${cfg.appSecret}`);

  const params = new URLSearchParams({
    q,
    from: "en",
    to: "zh-CHS",
    appKey: cfg.appKey,
    salt,
    sign,
    signType: "v3",
    curtime,
  });

  const res = await fetch("https://openapi.youdao.com/api", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(12000),
  });

  const data = (await res.json()) as {
    errorCode?: string;
    translation?: string[];
  };
  if (!res.ok || data.errorCode !== "0" || !Array.isArray(data.translation)) {
    throw new Error(`YoudaoAPI(${data.errorCode || res.status})`);
  }
  return data.translation.join("\n").trim();
}

function splitTextForMyMemory(text: string, maxLen = 450): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const s of sentences) {
    if (s.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let i = 0; i < s.length; i += maxLen) {
        chunks.push(s.slice(i, i + maxLen));
      }
      continue;
    }
    const candidate = current ? `${current} ${s}` : s;
    if (candidate.length <= maxLen) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function translateChunkWithMyMemory(chunk: string): Promise<string> {
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", chunk);
  url.searchParams.set("langpair", "en|zh-CN");
  const contactEmail = process.env.MYMEMORY_EMAIL?.trim();
  if (contactEmail) {
    url.searchParams.set("de", contactEmail);
  }

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`MyMemory(${res.status})`);
  }

  const data = (await res.json()) as {
    responseStatus?: number | string;
    quotaFinished?: boolean;
    responseData?: { translatedText?: string };
  };

  const statusNum = Number(data.responseStatus);
  const translated = String(data.responseData?.translatedText || "").trim();
  const hasEnglishInput = /[A-Za-z]{3,}/.test(chunk);
  const hasChineseOutput = /[\u4e00-\u9fff]/.test(translated);

  if (
    data.quotaFinished ||
    statusNum !== 200 ||
    !translated ||
    /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated) ||
    (hasEnglishInput && !hasChineseOutput)
  ) {
    throw new Error(`MyMemory(${data.responseStatus ?? "quota_or_invalid"})`);
  }
  return translated;
}

async function translateOneWithMyMemory(text: string): Promise<string> {
  const chunks = splitTextForMyMemory(text, 450);
  if (chunks.length === 0) return "";
  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    translatedChunks.push(await translateChunkWithMyMemory(chunk));
  }
  return translatedChunks.join("").trim();
}

async function callTencentTmtAction(
  action: "TextTranslateBatch" | "TextTranslate",
  payloadObj: Record<string, unknown>,
  cfg: { secretId: string; secretKey: string; region: string }
) {
  const host = "tmt.tencentcloudapi.com";
  const service = "tmt";
  const version = "2018-03-21";
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const payload = JSON.stringify(payloadObj);

  const canonicalHeaders = `content-type:application/json; charset=utf-8\nhost:${host}\n`;
  const signedHeaders = "content-type;host";
  const hashedRequestPayload = sha256Hex(payload);
  const canonicalRequest = [
    "POST",
    "/",
    "",
    canonicalHeaders,
    signedHeaders,
    hashedRequestPayload,
  ].join("\n");

  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = [
    "TC3-HMAC-SHA256",
    String(timestamp),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`TC3${cfg.secretKey}`, date);
  const kService = hmacSha256(kDate, service);
  const kSigning = hmacSha256(kService, "tc3_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization = `TC3-HMAC-SHA256 Credential=${cfg.secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Host: host,
      "X-TC-Action": action,
      "X-TC-Version": version,
      "X-TC-Region": cfg.region,
      "X-TC-Timestamp": String(timestamp),
      Authorization: authorization,
    },
    body: payload,
    signal: AbortSignal.timeout(15000),
  });

  const data = (await res.json()) as {
    Response?: {
      Error?: { Code?: string; Message?: string };
      TargetTextList?: string[];
      TargetText?: string;
    };
  };

  if (!res.ok || data.Response?.Error) {
    const code = data.Response?.Error?.Code || String(res.status);
    const msg = data.Response?.Error?.Message || "腾讯云翻译接口调用失败";
    throw new Error(`TencentTMT(${code}): ${msg}`);
  }

  return data.Response || {};
}

async function translateWithTencentTmt(
  texts: string[],
  cfg: { secretId: string; secretKey: string; region: string; projectId: number }
): Promise<string[]> {
  const results: string[] = new Array(texts.length).fill("");
  const maxBatchChars = 1800;

  let batchTexts: string[] = [];
  let batchIndices: number[] = [];
  let batchChars = 0;

  const flushBatch = async () => {
    if (batchTexts.length === 0) return;
    const resp = await callTencentTmtAction(
      "TextTranslateBatch",
      {
        Source: "en",
        Target: "zh",
        ProjectId: cfg.projectId,
        SourceTextList: batchTexts,
      },
      cfg
    );
    const translated = resp.TargetTextList || [];
    batchIndices.forEach((origIdx, i) => {
      results[origIdx] = String(translated[i] || "").trim();
    });
    batchTexts = [];
    batchIndices = [];
    batchChars = 0;
  };

  for (let i = 0; i < texts.length; i++) {
    const text = texts[i].trim();
    if (!text) continue;

    if (text.length > maxBatchChars) {
      await flushBatch();
      const resp = await callTencentTmtAction(
        "TextTranslate",
        {
          SourceText: text,
          Source: "en",
          Target: "zh",
          ProjectId: cfg.projectId,
        },
        cfg
      );
      results[i] = String(resp.TargetText || "").trim();
      continue;
    }

    if (batchChars + text.length > maxBatchChars || batchTexts.length >= 20) {
      await flushBatch();
    }
    batchTexts.push(text);
    batchIndices.push(i);
    batchChars += text.length;
  }

  await flushBatch();
  return results;
}

async function translateWithLLM(texts: string[], stage?: string): Promise<string[]> {
  const stageHint =
    stage === "xiaoxue"
      ? "面向小学1-6年级学生，译文通俗自然。"
      : stage === "zhongkao"
      ? "面向初中生，译文准确流畅。"
      : stage === "gaokao"
      ? "面向高中生，译文准确书面。"
      : "面向雅思学习者，译文地道精准。";

  const { text } = await generateLLMText({
    systemPrompt: `你是专业英汉双语翻译老师。${stageHint}请将输入 JSON 数组 texts 中的每项英文翻译为中文，严格保持长度和顺序一一对应，只返回合法 JSON：{"translations": ["..."]}`,
    messages: [{ role: "user", content: JSON.stringify({ texts }) }],
    jsonMode: true,
    temperature: 0.2,
    timeoutMs: 30000,
  });

  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned) as { translations?: unknown[] };
  if (!Array.isArray(parsed.translations)) {
    throw new Error("翻译结果格式异常");
  }
  return texts.map((_, idx) => String(parsed.translations?.[idx] || "").trim());
}

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`ai-translate:${ip}`, 60, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "请求过于频繁，请稍后再试" }, { status: 429 });
    }

    const body = await safeParseJson<{ texts?: unknown; stage?: string }>(req);
    if (!body || !Array.isArray(body.texts) || body.texts.length === 0) {
      return NextResponse.json({ error: "当前翻译不可用" }, { status: 400 });
    }

    if (body.texts.length > 60) {
      return NextResponse.json({ error: "单次翻译条数过多" }, { status: 400 });
    }

    const texts = body.texts.map((t) => String(t ?? "").slice(0, 1500));
    const totalChars = texts.reduce((sum, s) => sum + s.length, 0);
    if (totalChars > 12000) {
      return NextResponse.json({ error: "单次翻译内容过长" }, { status: 400 });
    }

    // 1. 优先有道官方 API（若配置了密钥）
    const youdaoCfg = getYoudaoConfig();
    if (youdaoCfg) {
      try {
        const translations = await mapWithConcurrency(texts, 4, (t) =>
          translateOneWithYoudaoOfficial(t, youdaoCfg)
        );
        return NextResponse.json({ translations, provider: "youdao-official" });
      } catch {
        // 官方接口失败后继续尝试 MyMemory 免费翻译
      }
    }

    // 2. 免密钥免费翻译：MyMemory（中国大陆网络直连可用，不消耗 AI Token）
    try {
      const translations = await mapWithConcurrency(texts, 3, (t) =>
        translateOneWithMyMemory(t)
      );
      return NextResponse.json({ translations, provider: "mymemory" });
    } catch {
      // MyMemory 达到当日免费限额或不可用时，继续尝试腾讯翻译
    }

    // 2. 备选：腾讯翻译
    const tencentCfg = getTencentConfig();
    if (tencentCfg) {
      try {
        const translations = await translateWithTencentTmt(texts, tencentCfg);
        return NextResponse.json({ translations, provider: "tencent-tmt" });
      } catch {
        // 腾讯翻译不可用时继续尝试 AI 兜底
      }
    }

    // 3. 最后：AI 大模型兜底
    if (getLLMConfig()) {
      try {
        const translations = await translateWithLLM(texts, body.stage);
        return NextResponse.json({ translations, provider: "llm-fallback" });
      } catch {
        // 全部失败
      }
    }

    return NextResponse.json({ error: "当前翻译不可用" }, { status: 503 });
  } catch {
    return NextResponse.json({ error: "当前翻译不可用" }, { status: 500 });
  }
}
