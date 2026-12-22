import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { checkRateLimit, getClientIp } from "@/lib/server-auth";
import { normalizeEnglishTextForTTS } from "@/lib/tts-text-normalize";

export const runtime = "nodejs";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

type VoiceRole = "female" | "male";

// 服务端内存 LRU 音频缓存：相同文本与音色秒级返回，确保声音 100% 统一且零延迟
const MAX_AUDIO_CACHE = 240;
const audioCache = new Map<string, { buf: ArrayBuffer; provider: string }>();
const inFlightAudio = new Map<string, Promise<{ buf: ArrayBuffer; provider: string } | null>>();

// 豆包语音串行队列：防止预取+朗读并发触发 QPS/并发限流（429），保证整篇文章稳定由同一豆包音色合成
let volcQueue: Promise<unknown> = Promise.resolve();
function enqueueVolcengine<T>(task: () => Promise<T>): Promise<T> {
  const run = volcQueue.then(async () => {
    try {
      return await task();
    } finally {
      await new Promise((r) => setTimeout(r, 60));
    }
  });
  volcQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

// 豆包语音自动熔断：仅在真正的余额耗尽/鉴权失败时静默冷却 30 分钟；429 并发限流走退避重试不触发长熔断
const VOLC_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const VOLC_TRANSIENT_FAILURE_THRESHOLD = 6;
const VOLC_TRANSIENT_COOLDOWN_MS = 2 * 60 * 1000;
let volcConsecutiveFailures = 0;
let volcCircuitOpenUntil = 0;

function recordVolcSuccess() {
  volcConsecutiveFailures = 0;
  volcCircuitOpenUntil = 0;
}

function recordVolcFailure(quotaOrAuthExhausted: boolean) {
  if (quotaOrAuthExhausted) {
    volcConsecutiveFailures = VOLC_TRANSIENT_FAILURE_THRESHOLD;
    volcCircuitOpenUntil = Date.now() + VOLC_QUOTA_COOLDOWN_MS;
    return;
  }
  volcConsecutiveFailures += 1;
  if (volcConsecutiveFailures >= VOLC_TRANSIENT_FAILURE_THRESHOLD) {
    volcCircuitOpenUntil = Date.now() + VOLC_TRANSIENT_COOLDOWN_MS;
  }
}

function isVolcQuotaOrAuthError(status: number, bodyText: string): boolean {
  if (
    /quota[_ ]?exceeded|text_words_lifetime|insufficient|exhausted|balance|overdue|arrears|unauthorized|forbidden|credit\s*not\s*enough/i.test(
      bodyText
    )
  ) {
    return true;
  }
  if (status === 401 || status === 402 || status === 403) {
    return true;
  }
  return false;
}

function isVolcRateLimitError(status: number, bodyText: string): boolean {
  if (isVolcQuotaOrAuthError(status, bodyText)) return false;
  if (status === 429) return true;
  return /rate\s*limit|too\s*many\s*requests|qps|concurren|throttl|busy/i.test(bodyText);
}

// Edge TTS 自动熔断：受限网络下连续失败 2 次后暂停尝试 5 分钟，连上 VPN 或恢复网络后可自动重新探测
const EDGE_TTS_FAILURE_THRESHOLD = 2;
const EDGE_TTS_COOLDOWN_MS = 5 * 60 * 1000;
let edgeConsecutiveFailures = 0;
let edgeCircuitOpenUntil = 0;

function recordEdgeSuccess() {
  edgeConsecutiveFailures = 0;
  edgeCircuitOpenUntil = 0;
}

function recordEdgeFailure() {
  edgeConsecutiveFailures += 1;
  if (edgeConsecutiveFailures >= EDGE_TTS_FAILURE_THRESHOLD) {
    edgeCircuitOpenUntil = Date.now() + EDGE_TTS_COOLDOWN_MS;
  }
}

function getCachedAudio(key: string): { buf: ArrayBuffer; provider: string } | null {
  const hit = audioCache.get(key);
  if (!hit) return null;
  // Refresh LRU order
  audioCache.delete(key);
  audioCache.set(key, hit);
  return hit;
}

function setCachedAudio(key: string, buf: ArrayBuffer, provider: string): void {
  if (audioCache.size >= MAX_AUDIO_CACHE) {
    const oldest = audioCache.keys().next().value;
    if (oldest) audioCache.delete(oldest);
  }
  audioCache.set(key, { buf, provider });
}

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function hmacSha256(key: string | Buffer, msg: string): Buffer {
  return crypto.createHmac("sha256", key).update(msg, "utf8").digest();
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function fetchAudioBuffer(url: string, headers: Record<string, string> = {}): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA, ...headers },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 400) return null;
    if (!ct.includes("audio") && !ct.includes("octet-stream")) return null;
    return buf;
  } catch {
    return null;
  }
}

/**
 * 微软 Edge 高清神经语音（24kHz 96kbps MP3，免费免密钥，全站美/英音男女声高度统一自然）
 */
async function fetchEdgeNeuralTTS(
  text: string,
  accent: "en-US" | "en-GB",
  voice: VoiceRole,
  dialogueMode: boolean
): Promise<ArrayBuffer | null> {
  if (Date.now() < edgeCircuitOpenUntil) {
    return null;
  }

  const voiceName =
    accent === "en-GB"
      ? voice === "male"
        ? process.env.EDGE_TTS_VOICE_UK_MALE?.trim() || "en-GB-RyanNeural"
        : process.env.EDGE_TTS_VOICE_UK?.trim() || "en-GB-SoniaNeural"
      : voice === "male"
      ? process.env.EDGE_TTS_VOICE_US_MALE?.trim() || "en-US-GuyNeural"
      : process.env.EDGE_TTS_VOICE_US?.trim() || "en-US-JennyNeural";

  const tts = new MsEdgeTTS();
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const synthPromise = (async () => {
      // 24kHz 48kbps 单声道 MP3 在人声朗读场景下听感与 96kbps 几乎无差异，但体积直接减半（省 50% 流量且首句加载更快）
      await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(
        text,
        dialogueMode ? { rate: "-3%" } : undefined
      );
      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        audioStream.on("data", (chunk: Buffer) => chunks.push(chunk));
        audioStream.on("end", resolve);
        audioStream.on("error", reject);
      });
      const merged = Buffer.concat(chunks);
      if (merged.byteLength < 400) return null;
      return merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength);
    })();

    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 4500);
    });

    const result = await Promise.race([synthPromise, timeoutPromise]);
    if (result) {
      recordEdgeSuccess();
      return result;
    }
    recordEdgeFailure();
    console.warn("[TTS] edge-neural returned empty or timed out");
    return null;
  } catch (err) {
    recordEdgeFailure();
    console.warn("[TTS] edge-neural error:", err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    if (timer) clearTimeout(timer);
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

/**
 * OpenAI 高清自然语音（支持 gpt-4o-mini-tts / tts-1-hd / tts-1，需配置 OPENAI_TTS_API_KEY）
 */
async function fetchOpenAITTS(
  text: string,
  accent: "en-US" | "en-GB",
  voice: VoiceRole
): Promise<ArrayBuffer | null> {
  const apiKey = process.env.OPENAI_TTS_API_KEY?.trim();
  if (!apiKey) return null;

  const baseUrl = (process.env.OPENAI_TTS_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_TTS_MODEL?.trim() || "gpt-4o-mini-tts";
  const voiceName =
    accent === "en-GB"
      ? voice === "male"
        ? "fable"
        : "shimmer"
      : voice === "male"
      ? "onyx"
      : "nova";

  try {
    const body: Record<string, unknown> = {
      model,
      voice: voiceName,
      input: text,
      response_format: "mp3",
    };
    if (model.includes("gpt-4o")) {
      body.instructions =
        accent === "en-GB"
          ? "Speak in clear, natural standard British English with crisp articulation for English learners."
          : "Speak in clear, natural standard American English with crisp articulation for English learners.";
    }

    const res = await fetch(`${baseUrl}/audio/speech`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return buf.byteLength >= 400 ? buf : null;
  } catch {
    return null;
  }
}

/**
 * ElevenLabs 超拟真人声（需配置 ELEVENLABS_API_KEY）
 */
async function fetchElevenLabsTTS(
  text: string,
  accent: "en-US" | "en-GB",
  voice: VoiceRole
): Promise<ArrayBuffer | null> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) return null;

  const modelId = process.env.ELEVENLABS_MODEL_ID?.trim() || "eleven_flash_v2_5";
  const voiceId =
    accent === "en-GB"
      ? voice === "male"
        ? process.env.ELEVENLABS_VOICE_UK_MALE?.trim() || "onwK4e9ZLuTAKqWW03F9" // Daniel
        : process.env.ELEVENLABS_VOICE_UK?.trim() || "Xb7hH8MSUJpSbSDYk0k2" // Alice
      : voice === "male"
      ? process.env.ELEVENLABS_VOICE_US_MALE?.trim() || "TxGEqnHWrfWFTfGW9XjX" // Josh
      : process.env.ELEVENLABS_VOICE_US?.trim() || "21m00Tcm4TlvDq8ikWAM"; // Rachel

  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: modelId,
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.78,
            style: 0.15,
            use_speaker_boost: true,
          },
        }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return buf.byteLength >= 400 ? buf : null;
  } catch {
    return null;
  }
}

async function fetchAzureNeuralTTS(
  text: string,
  accent: "en-US" | "en-GB",
  voice: VoiceRole,
  dialogueMode: boolean
): Promise<ArrayBuffer | null> {
  const key = process.env.AZURE_SPEECH_KEY?.trim();
  const region = process.env.AZURE_SPEECH_REGION?.trim();
  if (!key || !region) return null;

  const voiceName =
    accent === "en-GB"
      ? voice === "male"
        ? "en-GB-RyanNeural"
        : "en-GB-SoniaNeural"
      : voice === "male"
      ? "en-US-GuyNeural"
      : "en-US-JennyNeural";
  const escaped = escapeXml(text);
  const inner = dialogueMode
    ? `<mstts:express-as style='chat'><prosody rate='-2%'>${escaped}</prosody></mstts:express-as>`
    : escaped;
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xmlns:mstts='https://www.w3.org/2001/mstts' xml:lang='${accent}'><voice xml:lang='${accent}' name='${voiceName}'>${inner}</voice></speak>`;

  try {
    const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
      },
      body: ssml,
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return buf.byteLength >= 400 ? buf : null;
  } catch {
    return null;
  }
}

function parseVolcengineV3AudioChunks(rawText: string): Buffer | null {
  const chunks: Buffer[] = [];
  // 语音合成 3.0 返回 JSONL（{"event":"audio","audio":"<base64>"}），
  // 语音合成 2.0 返回 JSON 流（{"code":0,"data":"<base64>"}）
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const cleaned = line.startsWith("data:") ? line.slice(5).trim() : line;
    if (!cleaned || cleaned === "[DONE]") continue;
    try {
      const obj = JSON.parse(cleaned) as {
        event?: string;
        audio?: string | null;
        code?: number;
        data?: string | null;
      };
      if (obj.event === "audio" && typeof obj.audio === "string" && obj.audio.length > 0) {
        chunks.push(Buffer.from(obj.audio, "base64"));
      } else if (typeof obj.data === "string" && obj.data.length > 0) {
        chunks.push(Buffer.from(obj.data, "base64"));
      }
    } catch {
      // Fallback: if multiple JSON objects are concatenated on one line
      const matches = cleaned.match(/\{[^{}]*"(?:audio|data)"\s*:\s*"[^"]+"[^{}]*\}/g);
      if (matches) {
        for (const m of matches) {
          try {
            const obj = JSON.parse(m) as { audio?: string; data?: string };
            const b64 = obj.audio || obj.data;
            if (typeof b64 === "string" && b64.length > 0) {
              chunks.push(Buffer.from(b64, "base64"));
            }
          } catch {
            // ignore malformed fragment
          }
        }
      }
    }
  }

  if (chunks.length === 0) return null;
  const merged = Buffer.concat(chunks);
  return merged.byteLength >= 400 ? merged : null;
}

async function fetchVolcengineTTS(
  text: string,
  accent: "en-US" | "en-GB",
  voice: VoiceRole
): Promise<{ buf: ArrayBuffer; provider: string } | null> {
  const appId = process.env.VOLCENGINE_TTS_APP_ID?.trim();
  const accessToken = process.env.VOLCENGINE_TTS_ACCESS_TOKEN?.trim();
  const apiKey = process.env.VOLCENGINE_TTS_API_KEY?.trim();
  const resourceId = process.env.VOLCENGINE_TTS_RESOURCE_ID?.trim();
  const modelId = process.env.VOLCENGINE_TTS_MODEL_ID?.trim();

  if (!apiKey && (!appId || !accessToken)) return null;
  if (Date.now() < volcCircuitOpenUntil) return null;

  // 1) 语音合成 3.0（doubao-seed-tts-3.0）：
  // 只要配置了 VOLCENGINE_TTS_MODEL_ID，或者配置了 VOLCENGINE_TTS_API_KEY 且未指定 2.0 Resource ID，就走 3.0 接口
  const isV3Stream =
    Boolean(modelId) ||
    Boolean(resourceId && resourceId.includes("3.0")) ||
    Boolean(apiKey && !resourceId);

  if (isV3Stream) {
    const defaultV3Voice = "multi_female_tuanzi_v3_uranus_bigtts";
    let voiceId = "";
    if (voice === "male") {
      // 优先使用配置的豆包 3.0 男声音色（原生音色直出，不改语速/音调）；若未配置则交由后续支持男声的引擎处理
      const maleVoice =
        accent === "en-GB"
          ? process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim() ||
            process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim()
          : process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim() ||
            process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim();
      if (!maleVoice) return null;
      voiceId = maleVoice;
    } else {
      const ukFemale =
        process.env.VOLCENGINE_TTS_VOICE_UK_FEMALE?.trim() ||
        process.env.VOLCENGINE_TTS_VOICE_UK?.trim();
      const usFemale =
        process.env.VOLCENGINE_TTS_VOICE_US_FEMALE?.trim() ||
        process.env.VOLCENGINE_TTS_VOICE_US?.trim();
      voiceId =
        accent === "en-GB"
          ? ukFemale || usFemale || defaultV3Voice
          : usFemale || ukFemale || defaultV3Voice;
    }

    const baseUrl = (
      process.env.VOLCENGINE_TTS_BASE_URL?.trim() || "https://voice.cn-beijing.volces.com"
    ).replace(/\/+$/, "");

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers["X-Api-Key"] = apiKey;
    } else if (appId && accessToken) {
      headers["X-Api-App-Id"] = appId;
      headers["X-Api-Access-Key"] = accessToken;
    }

    const retryDelaysMs = [550, 1200];
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, retryDelaysMs[attempt - 1]));
      }
      const outcome = await enqueueVolcengine(async () => {
        try {
          const res = await fetch(
            `${baseUrl}/api/v3/text-to-speech/${encodeURIComponent(voiceId)}/streaming`,
            {
              method: "POST",
              headers,
              body: JSON.stringify({
                text,
                model_id: modelId || "doubao-seed-tts-3.0",
                enable_subtitle: false,
              }),
              signal: AbortSignal.timeout(9000),
            }
          );

          const rawText = await res.text();
          if (!res.ok) {
            if (isVolcQuotaOrAuthError(res.status, rawText)) {
              recordVolcFailure(true);
              return { done: true as const, value: null };
            }
            const retryable = isVolcRateLimitError(res.status, rawText) || res.status >= 500;
            return { done: !retryable as boolean, value: null, rateLimited: isVolcRateLimitError(res.status, rawText) };
          }
          const merged = parseVolcengineV3AudioChunks(rawText);
          if (!merged) {
            if (isVolcQuotaOrAuthError(200, rawText)) {
              recordVolcFailure(true);
              return { done: true as const, value: null };
            }
            return { done: false, value: null, rateLimited: isVolcRateLimitError(200, rawText) };
          }
          recordVolcSuccess();
          return {
            done: true as const,
            value: { buf: new Uint8Array(merged).buffer, provider: "volcengine-v3" },
          };
        } catch {
          return { done: false, value: null, rateLimited: false };
        }
      });

      if (outcome.value) return outcome.value;
      if (outcome.done || attempt === retryDelaysMs.length) {
        if (!outcome.rateLimited) {
          recordVolcFailure(false);
        }
        return null;
      }
    }
    return null;
  }

  // 2) 豆包语音合成模型 2.0（seed-tts-2.0，V3 单向流式接口）
  if (resourceId) {
    const ukFemaleV2 =
      process.env.VOLCENGINE_TTS_VOICE_UK_FEMALE?.trim() ||
      process.env.VOLCENGINE_TTS_VOICE_UK?.trim();
    const usFemaleV2 =
      process.env.VOLCENGINE_TTS_VOICE_US_FEMALE?.trim() ||
      process.env.VOLCENGINE_TTS_VOICE_US?.trim();
    const speaker =
      accent === "en-GB"
        ? voice === "male"
          ? process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim() ||
            process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim() ||
            "en_male_bruce_uranus_bigtts"
          : ukFemaleV2 || usFemaleV2 || "en_female_stokie_uranus_bigtts"
        : voice === "male"
        ? process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim() ||
          process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim() ||
          "en_male_tim_uranus_bigtts"
        : usFemaleV2 || ukFemaleV2 || "en_female_dacey_uranus_bigtts";

    const retryDelaysMs = [550, 1200];
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, retryDelaysMs[attempt - 1]));
      }
      const outcome = await enqueueVolcengine(async () => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "X-Api-Resource-Id": resourceId,
          "X-Api-Request-Id": crypto.randomUUID(),
        };
        if (apiKey) {
          headers["X-Api-Key"] = apiKey;
        } else if (appId && accessToken) {
          headers["X-Api-App-Id"] = appId;
          headers["X-Api-Access-Key"] = accessToken;
        }
        try {
          const res = await fetch("https://openspeech.bytedance.com/api/v3/tts/unidirectional", {
            method: "POST",
            headers,
            body: JSON.stringify({
              user: { uid: "lumina-english" },
              req_params: {
                text,
                speaker,
                audio_params: {
                  format: "mp3",
                  sample_rate: 24000,
                  bit_rate: 96000,
                },
              },
            }),
            signal: AbortSignal.timeout(9000),
          });

          const rawText = await res.text();
          if (!res.ok) {
            if (isVolcQuotaOrAuthError(res.status, rawText)) {
              recordVolcFailure(true);
              return { done: true as const, value: null };
            }
            const retryable = isVolcRateLimitError(res.status, rawText) || res.status >= 500;
            return {
              done: !retryable as boolean,
              value: null,
              rateLimited: isVolcRateLimitError(res.status, rawText),
            };
          }
          const merged = parseVolcengineV3AudioChunks(rawText);
          if (!merged) {
            if (isVolcQuotaOrAuthError(200, rawText)) {
              recordVolcFailure(true);
              return { done: true as const, value: null };
            }
            return { done: false, value: null, rateLimited: isVolcRateLimitError(200, rawText) };
          }
          recordVolcSuccess();
          return {
            done: true as const,
            value: { buf: new Uint8Array(merged).buffer, provider: "volcengine-v2" },
          };
        } catch {
          return { done: false, value: null, rateLimited: false };
        }
      });

      if (outcome.value) return outcome.value;
      if (outcome.done || attempt === retryDelaysMs.length) {
        if (!outcome.rateLimited) {
          recordVolcFailure(false);
        }
        return null;
      }
    }
    return null;
  }

  // V1 经典版（volcano_tts）
  if (!appId || !accessToken) return null;
  const cluster = process.env.VOLCENGINE_TTS_CLUSTER?.trim() || "volcano_tts";
  const voiceType =
    accent === "en-GB"
      ? voice === "male"
        ? process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim() || "BV504_streaming"
        : process.env.VOLCENGINE_TTS_VOICE_UK_FEMALE?.trim() ||
          process.env.VOLCENGINE_TTS_VOICE_UK?.trim() ||
          "BV504_streaming"
      : voice === "male"
      ? process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim() || "BV503_streaming"
      : process.env.VOLCENGINE_TTS_VOICE_US_FEMALE?.trim() ||
        process.env.VOLCENGINE_TTS_VOICE_US?.trim() ||
        "BV503_streaming";

  try {
    const res = await fetch("https://openspeech.bytedance.com/api/v1/tts", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer;${accessToken}`,
      },
      body: JSON.stringify({
        app: {
          appid: appId,
          token: accessToken,
          cluster,
        },
        user: {
          uid: "lumina-english",
        },
        audio: {
          voice_type: voiceType,
          encoding: "mp3",
          rate: 24000,
          speed_ratio: 1.0,
          volume_ratio: 1.0,
          pitch_ratio: 1.0,
        },
        request: {
          reqid: crypto.randomUUID(),
          text,
          text_type: "plain",
          operation: "query",
        },
      }),
      signal: AbortSignal.timeout(5000),
    });

    const rawText = await res.text();
    if (!res.ok) {
      recordVolcFailure(isVolcQuotaOrAuthError(res.status, rawText));
      return null;
    }
    const data = JSON.parse(rawText) as { code?: number; data?: string };
    if (data.code !== 3000 || !data.data) {
      recordVolcFailure(isVolcQuotaOrAuthError(200, rawText));
      return null;
    }

    const audioBuf = Buffer.from(data.data, "base64");
    if (audioBuf.byteLength < 400) return null;
    recordVolcSuccess();
    return { buf: new Uint8Array(audioBuf).buffer, provider: "volcengine" };
  } catch {
    recordVolcFailure(false);
    return null;
  }
}

const TENCENT_AUTH_COOLDOWN_MS = 5 * 60 * 1000;
let tencentCircuitOpenUntil = 0;

async function fetchTencentTTS(
  text: string,
  voice: VoiceRole,
  dialogueMode: boolean
): Promise<ArrayBuffer | null> {
  if (Date.now() < tencentCircuitOpenUntil) return null;
  const secretId =
    process.env.TENCENT_SECRET_ID?.trim() ||
    process.env.TENCENTCLOUD_SECRET_ID?.trim() ||
    "";
  const secretKey =
    process.env.TENCENT_SECRET_KEY?.trim() ||
    process.env.TENCENTCLOUD_SECRET_KEY?.trim() ||
    "";
  if (!secretId || !secretKey) return null;

  const region = process.env.TENCENT_REGION?.trim() || "ap-guangzhou";
  const host = "tts.tencentcloudapi.com";
  const service = "tts";
  const action = "TextToVoice";
  const version = "2019-08-23";
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);

  // 腾讯云精品英文男女音色：101051 WeRose（英文女声）/ 101050 WeJack（英文男声）
  const voiceType =
    voice === "male"
      ? Number(process.env.TENCENT_TTS_VOICE_MALE || 101050)
      : Number(process.env.TENCENT_TTS_VOICE_FEMALE || 101051);

  const payloadObj = {
    Text: text,
    SessionId: crypto.randomUUID(),
    ModelType: 1,
    Volume: 1,
    Speed: dialogueMode ? -0.15 : 0,
    ProjectId: Number(process.env.TENCENT_PROJECT_ID || 0) || 0,
    VoiceType: voiceType,
    PrimaryLanguage: 2,
    SampleRate: 16000,
    Codec: "mp3",
  };
  const payload = JSON.stringify(payloadObj);

  const canonicalHeaders = `content-type:application/json; charset=utf-8\nhost:${host}\n`;
  const signedHeaders = "content-type;host";
  const canonicalRequest = [
    "POST",
    "/",
    "",
    canonicalHeaders,
    signedHeaders,
    sha256Hex(payload),
  ].join("\n");

  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = [
    "TC3-HMAC-SHA256",
    String(timestamp),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`TC3${secretKey}`, date);
  const kService = hmacSha256(kDate, service);
  const kSigning = hmacSha256(kService, "tc3_request");
  const signature = crypto
    .createHmac("sha256", kSigning)
    .update(stringToSign, "utf8")
    .digest("hex");

  const authorization = `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  try {
    const res = await fetch(`https://${host}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Host: host,
        "X-TC-Action": action,
        "X-TC-Version": version,
        "X-TC-Region": region,
        "X-TC-Timestamp": String(timestamp),
        Authorization: authorization,
      },
      body: payload,
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      Response?: { Audio?: string; Error?: { Code?: string } };
    };
    if (data.Response?.Error?.Code && /AuthFailure|Unauthorized/i.test(data.Response.Error.Code)) {
      tencentCircuitOpenUntil = Date.now() + TENCENT_AUTH_COOLDOWN_MS;
      return null;
    }
    if (!data.Response?.Audio || data.Response.Error) return null;

    const audioBuf = Buffer.from(data.Response.Audio, "base64");
    if (audioBuf.byteLength < 400) return null;
    return audioBuf.buffer.slice(audioBuf.byteOffset, audioBuf.byteOffset + audioBuf.byteLength);
  } catch {
    return null;
  }
}



function audioResponse(buf: ArrayBuffer, provider: string) {
  const isFallback = provider.startsWith("fallback-");
  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": isFallback
        ? "public, max-age=3600, s-maxage=3600"
        : "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400",
      "Netlify-CDN-Cache-Control": isFallback
        ? "public, max-age=3600"
        : "public, max-age=2592000, durable",
      "X-TTS-Provider": provider,
    },
  });
}

function getVoiceConfigSignature(): string {
  const parts = [
    "edge-48k",
    process.env.TTS_PROVIDER?.trim() || "",
    process.env.VOLCENGINE_TTS_RESOURCE_ID?.trim() || "",
    process.env.VOLCENGINE_TTS_MODEL_ID?.trim() || "",
    process.env.VOLCENGINE_TTS_VOICE_US_FEMALE?.trim() ||
      process.env.VOLCENGINE_TTS_VOICE_US?.trim() ||
      "",
    process.env.VOLCENGINE_TTS_VOICE_UK_FEMALE?.trim() ||
      process.env.VOLCENGINE_TTS_VOICE_UK?.trim() ||
      "",
    process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim() || "",
    process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim() || "",
  ];
  return sha256Hex(parts.join("|")).slice(0, 10);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  if (searchParams.get("meta") === "1") {
    return NextResponse.json(
      { sig: getVoiceConfigSignature() },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=3600",
          "Netlify-CDN-Cache-Control": "public, max-age=3600, durable",
        },
      }
    );
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`tts:${ip}`, 180, 5 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many TTS requests" }, { status: 429 });
  }

  const rawText = (searchParams.get("text") || "").trim();
  const accent = searchParams.get("accent") === "en-GB" ? "en-GB" : "en-US";
  const mode = searchParams.get("mode") || "";
  const voice: VoiceRole = searchParams.get("voice") === "male" ? "male" : "female";
  const dialogueMode = mode === "dialogue";
  const pinnedProvider = (searchParams.get("provider") || "").trim().toLowerCase();
  const strictProvider = searchParams.get("strict") === "1";

  if (!rawText || rawText.length > 350) {
    return NextResponse.json({ error: "Invalid text length" }, { status: 400 });
  }

  const text = normalizeEnglishTextForTTS(rawText);
  const cacheKey = `${accent}::${voice}::${dialogueMode ? "d" : "s"}::${text}`;
  const cached = getCachedAudio(cacheKey);
  if (
    cached &&
    (!pinnedProvider ||
      cached.provider.toLowerCase() === pinnedProvider ||
      cached.provider.toLowerCase().startsWith(pinnedProvider) ||
      pinnedProvider.startsWith(cached.provider.toLowerCase()))
  ) {
    return audioResponse(cached.buf, cached.provider);
  }

  const inflightHit = inFlightAudio.get(cacheKey);
  if (inflightHit) {
    const shared = await inflightHit;
    if (
      shared &&
      (!pinnedProvider ||
        shared.provider.toLowerCase() === pinnedProvider ||
        shared.provider.toLowerCase().startsWith(pinnedProvider) ||
        pinnedProvider.startsWith(shared.provider.toLowerCase()))
    ) {
      return audioResponse(shared.buf, shared.provider);
    }
  }

  const preferred = (process.env.TTS_PROVIDER || "").trim().toLowerCase();

  // 默认优先级：微软 Edge 神经语音（免费高清，男女声齐全）-> 豆包语音 3.0/2.0 -> 腾讯云精品英文语音 -> 其他已配置云端引擎 -> 有道/百度词典音色
  const tryChain: Array<{
    name: string;
    run: () => Promise<{ buf: ArrayBuffer; provider: string } | null>;
  }> = [
    {
      name: "edge-neural",
      run: async () => {
        const buf = await fetchEdgeNeuralTTS(text, accent, voice, dialogueMode);
        return buf ? { buf, provider: "edge-neural" } : null;
      },
    },
    { name: "volcengine", run: () => fetchVolcengineTTS(text, accent, voice) },
    {
      name: "tencent-tts",
      run: async () => {
        const buf = await fetchTencentTTS(text, voice, dialogueMode);
        return buf ? { buf, provider: "tencent-tts" } : null;
      },
    },
    {
      name: "azure-neural",
      run: async () => {
        const buf = await fetchAzureNeuralTTS(text, accent, voice, dialogueMode);
        return buf ? { buf, provider: "azure-neural" } : null;
      },
    },
    {
      name: "openai-tts",
      run: async () => {
        const buf = await fetchOpenAITTS(text, accent, voice);
        return buf ? { buf, provider: "openai-tts" } : null;
      },
    },
    {
      name: "elevenlabs",
      run: async () => {
        const buf = await fetchElevenLabsTTS(text, accent, voice);
        return buf ? { buf, provider: "elevenlabs" } : null;
      },
    },
  ];

  const isSentence = mode === "sentence" || dialogueMode || text.includes(" ") || /[.!?]/.test(text);
  const ttsText = isSentence ? `, ${text}` : text;
  const youdaoUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(ttsText)}&type=${
    accent === "en-GB" ? "1" : "2"
  }`;
  const baiduUrl = `https://fanyi.baidu.com/gettts?lan=${
    accent === "en-GB" ? "uk" : "en"
  }&text=${encodeURIComponent(ttsText)}&spd=5&source=web`;
  const fallbackChain = [
    { name: "fallback-youdao", url: youdaoUrl, headers: {} as Record<string, string> },
    { name: "fallback-baidu", url: baiduUrl, headers: { Referer: "https://fanyi.baidu.com/" } },
  ];

  // 若客户端锁定了同一篇朗读/同一角色所使用的引擎，优先尝试该引擎并支持一次瞬时重试，避免中途变声
  let hasPinnedTryChainItem = false;
  if (pinnedProvider) {
    if (pinnedProvider.startsWith("fallback-")) {
      const fb = fallbackChain.find((f) => f.name === pinnedProvider);
      if (fb) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const buf = await fetchAudioBuffer(fb.url, fb.headers);
          if (buf) {
            setCachedAudio(cacheKey, buf, fb.name);
            return audioResponse(buf, fb.name);
          }
          if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
        }
      }
    } else {
      const idx = tryChain.findIndex(
        (p) => p.name === pinnedProvider || pinnedProvider.startsWith(p.name)
      );
      if (idx >= 0) {
        if (strictProvider) {
          const picked = tryChain[idx];
          tryChain.length = 0;
          tryChain.push(picked);
        } else if (idx > 0) {
          const [picked] = tryChain.splice(idx, 1);
          tryChain.unshift(picked);
        }
        hasPinnedTryChainItem = true;
      } else if (strictProvider) {
        tryChain.length = 0;
      }
    }
  } else if (preferred) {
    // 若用户通过 TTS_PROVIDER 指定了首选引擎，置顶优先尝试
    const idx = tryChain.findIndex((p) => p.name.startsWith(preferred));
    if (idx > 0) {
      const [picked] = tryChain.splice(idx, 1);
      tryChain.unshift(picked);
    }
  }

  const synthTask = (async (): Promise<{ buf: ArrayBuffer; provider: string } | null> => {
    for (let i = 0; i < tryChain.length; i++) {
      const provider = tryChain[i];
      let result = await provider.run();
      if (!result && i === 0 && hasPinnedTryChainItem && !strictProvider) {
        await new Promise((r) => setTimeout(r, 250));
        result = await provider.run();
      }
      if (result) {
        setCachedAudio(cacheKey, result.buf, result.provider);
        return result;
      }
    }

    // 严格锁定供应商模式（如阅读理解仅允许腾讯 TTS + 浏览器合成）不回落到豆包/微软/词典
    if (strictProvider) {
      return null;
    }

    // 最终兜底：有道词典音色 -> 百度词典音色（确保所有网络环境下都能听到声音）
    for (const src of fallbackChain) {
      const buf = await fetchAudioBuffer(src.url, src.headers);
      if (buf) {
        setCachedAudio(cacheKey, buf, src.name);
        return { buf, provider: src.name };
      }
    }
    return null;
  })();

  inFlightAudio.set(cacheKey, synthTask);
  try {
    const finalResult = await synthTask;
    if (finalResult) {
      return audioResponse(finalResult.buf, finalResult.provider);
    }
    return NextResponse.json(
      { error: strictProvider ? "Strict TTS provider unavailable" : "TTS upstream unavailable" },
      { status: strictProvider ? 503 : 502 }
    );
  } finally {
    if (inFlightAudio.get(cacheKey) === synthTask) {
      inFlightAudio.delete(cacheKey);
    }
  }
}
