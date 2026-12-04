import { NextResponse } from "next/server";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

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

async function fetchAzureNeuralTTS(text: string, accent: "en-US" | "en-GB"): Promise<ArrayBuffer | null> {
  const key = process.env.AZURE_SPEECH_KEY?.trim();
  const region = process.env.AZURE_SPEECH_REGION?.trim();
  if (!key || !region) return null;

  const voiceName = accent === "en-GB" ? "en-GB-SoniaNeural" : "en-US-JennyNeural";
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const ssml = `<speak version='1.0' xml:lang='${accent}'><voice xml:lang='${accent}' name='${voiceName}'>${escaped}</voice></speak>`;

  try {
    const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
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

async function fetchVolcengineTTS(text: string, accent: "en-US" | "en-GB"): Promise<ArrayBuffer | null> {
  const appId = process.env.VOLCENGINE_TTS_APP_ID?.trim();
  const accessToken = process.env.VOLCENGINE_TTS_ACCESS_TOKEN?.trim();
  if (!appId || !accessToken) return null;

  const cluster = process.env.VOLCENGINE_TTS_CLUSTER?.trim() || "volcano_tts";
  const voiceType =
    accent === "en-GB"
      ? process.env.VOLCENGINE_TTS_VOICE_UK?.trim() || "BV504_streaming"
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

  if (!rawText || rawText.length > 300) {
    return NextResponse.json({ error: "Invalid text length" }, { status: 400 });
  }

  const text = normalizeChineseProperNounsForTTS(rawText);

  // 1. 若已配置火山引擎豆包语音合成（TTS），优先使用豆包自然语音
  const volcBuf = await fetchVolcengineTTS(text, accent);
  if (volcBuf) {
    return new NextResponse(volcBuf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  }

  // 2. 若已配置 Azure 神经语音密钥，使用录音棚级 JennyNeural / SoniaNeural
  const azureBuf = await fetchAzureNeuralTTS(text, accent);
  if (azureBuf) {
    return new NextResponse(azureBuf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "public, max-age=86400",
      },
    });
  }

  // 句子模式或带句末标点的短句（如 "Hello!"）统一加前置逗号，强制走同一套句子合成音色，避免与单词词典录音串音
  const isSentence = mode === "sentence" || text.includes(" ") || /[.!?]/.test(text);
  const ttsText = isSentence ? `, ${text}` : text;
  const youdaoUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(ttsText)}&type=${
    accent === "en-GB" ? "1" : "2"
  }`;
  const baiduUrl = `https://fanyi.baidu.com/gettts?lan=${
    accent === "en-GB" ? "uk" : "en"
  }&text=${encodeURIComponent(ttsText)}&spd=5&source=web`;

  // 3. 统一优先使用有道语音（单词与整句保持同一音色），百度语音作为兜底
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
        },
      });
    }
  }

  return NextResponse.json({ error: "TTS upstream unavailable" }, { status: 502 });
}
