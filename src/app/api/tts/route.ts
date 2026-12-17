import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

export const runtime = "nodejs";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

type VoiceRole = "female" | "male";

// 服务端内存 LRU 音频缓存：相同文本与音色秒级返回，确保声音 100% 统一且零延迟
const MAX_AUDIO_CACHE = 240;
const audioCache = new Map<string, { buf: ArrayBuffer; provider: string }>();

// Edge TTS 自动熔断：连续失败或超时达到阈值后暂停尝试 10 分钟，避免受限网络环境每次白等 5.5 秒
const EDGE_TTS_FAILURE_THRESHOLD = 2;
const EDGE_TTS_COOLDOWN_MS = 10 * 60 * 1000;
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
      await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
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
      timer = setTimeout(() => resolve(null), 5500);
    });

    const result = await Promise.race([synthPromise, timeoutPromise]);
    if (result) {
      recordEdgeSuccess();
      return result;
    }
    recordEdgeFailure();
    return null;
  } catch {
    recordEdgeFailure();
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

async function fetchVolcengineTTS(
  text: string,
  accent: "en-US" | "en-GB",
  voice: VoiceRole
): Promise<ArrayBuffer | null> {
  const appId = process.env.VOLCENGINE_TTS_APP_ID?.trim();
  const accessToken = process.env.VOLCENGINE_TTS_ACCESS_TOKEN?.trim();
  if (!appId || !accessToken) return null;

  const cluster = process.env.VOLCENGINE_TTS_CLUSTER?.trim() || "volcano_tts";
  const voiceType =
    accent === "en-GB"
      ? voice === "male"
        ? process.env.VOLCENGINE_TTS_VOICE_UK_MALE?.trim() || "BV504_streaming"
        : process.env.VOLCENGINE_TTS_VOICE_UK?.trim() || "BV504_streaming"
      : voice === "male"
      ? process.env.VOLCENGINE_TTS_VOICE_US_MALE?.trim() || "BV503_streaming"
      : process.env.VOLCENGINE_TTS_VOICE_US?.trim() || "BV503_streaming";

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

    if (!res.ok) return null;
    const data = (await res.json()) as { code?: number; data?: string };
    if (data.code !== 3000 || !data.data) return null;

    const audioBuf = Buffer.from(data.data, "base64");
    if (audioBuf.byteLength < 400) return null;
    return audioBuf.buffer.slice(audioBuf.byteOffset, audioBuf.byteOffset + audioBuf.byteLength);
  } catch {
    return null;
  }
}

async function fetchTencentTTS(
  text: string,
  voice: VoiceRole,
  dialogueMode: boolean
): Promise<ArrayBuffer | null> {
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
    if (!data.Response?.Audio || data.Response.Error) return null;

    const audioBuf = Buffer.from(data.Response.Audio, "base64");
    if (audioBuf.byteLength < 400) return null;
    return audioBuf.buffer.slice(audioBuf.byteOffset, audioBuf.byteOffset + audioBuf.byteLength);
  } catch {
    return null;
  }
}

function normalizeChineseProperNounsForTTS(raw: string): string {
  return raw
    .replace(/\bXi['’\s-]?an\b/gi, "Shee-ahn")
    .replace(/\bShaanxi\b/gi, "Shahn-shee")
    .replace(/\bQinling\b/gi, "Chin-ling")
    .replace(/\bQingdao\b/gi, "Ching-dow")
    .replace(/\bChongqing\b/gi, "Chong-ching")
    .replace(/\bSuzhou\b/gi, "Soo-joh")
    .replace(/\bHangzhou\b/gi, "Hahng-joh")
    .replace(/\bGuangzhou\b/gi, "Gwahng-joh")
    .replace(/\bShenzhen\b/gi, "Shun-jen");
}

function audioResponse(buf: ArrayBuffer, provider: string) {
  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=86400",
      "X-TTS-Provider": provider,
    },
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawText = (searchParams.get("text") || "").trim();
  const accent = searchParams.get("accent") === "en-GB" ? "en-GB" : "en-US";
  const mode = searchParams.get("mode") || "";
  const voice: VoiceRole = searchParams.get("voice") === "male" ? "male" : "female";
  const dialogueMode = mode === "dialogue";

  if (!rawText || rawText.length > 350) {
    return NextResponse.json({ error: "Invalid text length" }, { status: 400 });
  }

  const text = normalizeChineseProperNounsForTTS(rawText);
  const cacheKey = `${accent}::${voice}::${dialogueMode ? "d" : "s"}::${text}`;
  const cached = getCachedAudio(cacheKey);
  if (cached) {
    return audioResponse(cached.buf, cached.provider);
  }

  const preferred = (process.env.TTS_PROVIDER || "").trim().toLowerCase();

  const tryChain: Array<{ name: string; run: () => Promise<ArrayBuffer | null> }> = [
    { name: "elevenlabs", run: () => fetchElevenLabsTTS(text, accent, voice) },
    { name: "openai-tts", run: () => fetchOpenAITTS(text, accent, voice) },
    { name: "azure-neural", run: () => fetchAzureNeuralTTS(text, accent, voice, dialogueMode) },
    { name: "volcengine", run: () => fetchVolcengineTTS(text, accent, voice) },
    { name: "edge-neural", run: () => fetchEdgeNeuralTTS(text, accent, voice, dialogueMode) },
    { name: "tencent-tts", run: () => fetchTencentTTS(text, voice, dialogueMode) },
  ];

  // 若用户通过 TTS_PROVIDER 指定了首选引擎（例如 tencent / edge / openai / azure / elevenlabs / volcengine），置顶优先尝试
  if (preferred) {
    const idx = tryChain.findIndex((p) => p.name.startsWith(preferred));
    if (idx > 0) {
      const [picked] = tryChain.splice(idx, 1);
      tryChain.unshift(picked);
    }
  }

  for (const provider of tryChain) {
    const buf = await provider.run();
    if (buf) {
      setCachedAudio(cacheKey, buf, provider.name);
      return audioResponse(buf, provider.name);
    }
  }

  // 最终兜底：有道语音 / 百度语音（仅当所有神经语音通道均不可用时触发）
  const isSentence = mode === "sentence" || dialogueMode || text.includes(" ") || /[.!?]/.test(text);
  const ttsText = isSentence ? `, ${text}` : text;
  const youdaoUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(ttsText)}&type=${
    accent === "en-GB" ? "1" : "2"
  }`;
  const baiduUrl = `https://fanyi.baidu.com/gettts?lan=${
    accent === "en-GB" ? "uk" : "en"
  }&text=${encodeURIComponent(ttsText)}&spd=5&source=web`;

  for (const src of [
    { url: youdaoUrl, headers: {} as Record<string, string> },
    { url: baiduUrl, headers: { Referer: "https://fanyi.baidu.com/" } },
  ]) {
    const buf = await fetchAudioBuffer(src.url, src.headers);
    if (buf) {
      setCachedAudio(cacheKey, buf, "fallback-dict");
      return audioResponse(buf, "fallback-dict");
    }
  }

  return NextResponse.json({ error: "TTS upstream unavailable" }, { status: 502 });
}
