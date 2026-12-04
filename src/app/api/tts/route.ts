import crypto from "node:crypto";
import { NextResponse } from "next/server";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

type VoiceRole = "female" | "male";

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

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawText = (searchParams.get("text") || "").trim();
  const accent = searchParams.get("accent") === "en-GB" ? "en-GB" : "en-US";
  const mode = searchParams.get("mode") || "";
  const voice: VoiceRole = searchParams.get("voice") === "male" ? "male" : "female";
  const dialogueMode = mode === "dialogue";

  if (!rawText || rawText.length > 300) {
    return NextResponse.json({ error: "Invalid text length" }, { status: 400 });
  }

  const text = normalizeChineseProperNounsForTTS(rawText);

  // 1. 若已配置火山引擎豆包语音合成（TTS），优先使用豆包自然语音
  const volcBuf = await fetchVolcengineTTS(text, accent, voice);
  if (volcBuf) {
    return new NextResponse(volcBuf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-TTS-Provider": "volcengine",
      },
    });
  }

  // 2. 若已配置 Azure 神经语音密钥，使用录音棚级 96kbps 神经语音（支持对话风格与男女双角色）
  const azureBuf = await fetchAzureNeuralTTS(text, accent, voice, dialogueMode);
  if (azureBuf) {
    return new NextResponse(azureBuf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-TTS-Provider": "azure-neural",
      },
    });
  }

  // 3. 若已配置腾讯云密钥且已开通语音合成，使用腾讯云精品英文男女声（WeRose / WeJack）
  const tencentBuf = await fetchTencentTTS(text, voice, dialogueMode);
  if (tencentBuf) {
    return new NextResponse(tencentBuf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
        "X-TTS-Provider": "tencent-tts",
      },
    });
  }

  // 4. 兜底：有道语音 / 百度语音（句子与对话模式统一走句子合成，避免词典单字串音）
  const isSentence = mode === "sentence" || dialogueMode || text.includes(" ") || /[.!?]/.test(text);
  const ttsText = isSentence ? `, ${text}` : text;
  const youdaoUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(ttsText)}&type=${
    accent === "en-GB" ? "1" : "2"
  }`;
  const baiduUrl = `https://fanyi.baidu.com/gettts?lan=${
    accent === "en-GB" ? "uk" : "en"
  }&text=${encodeURIComponent(ttsText)}&spd=5&source=web`;

  const orderedSources: Array<{ url: string; headers: Record<string, string> }> = [
    { url: youdaoUrl, headers: {} },
    { url: baiduUrl, headers: { Referer: "https://fanyi.baidu.com/" } },
  ];

  for (const src of orderedSources) {
    const buf = await fetchAudioBuffer(src.url, src.headers);
    if (buf) {
      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Cache-Control": "public, max-age=86400",
          "X-TTS-Provider": "fallback-dict",
        },
      });
    }
  }

  return NextResponse.json({ error: "TTS upstream unavailable" }, { status: 502 });
}
