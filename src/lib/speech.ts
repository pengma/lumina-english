export type EnglishAccent = "en-US" | "en-GB";
export type SpeechVoiceRole = "female" | "male";

const US_FEMALE_PREFERRED = [
  "ava (premium)",
  "ava (enhanced)",
  "samantha (enhanced)",
  "allison (enhanced)",
  "nicky (enhanced)",
  "aria online",
  "jenny online",
  "samantha",
  "ava",
  "allison",
  "nicky",
  "natural",
  "google us english",
];

const US_MALE_PREFERRED = [
  "aaron (enhanced)",
  "evan (enhanced)",
  "tom (enhanced)",
  "andrew online",
  "guy online",
  "christopher online",
  "alex",
  "aaron",
  "evan",
  "tom",
  "natural",
  "google us english",
];

const UK_FEMALE_PREFERRED = [
  "serena (enhanced)",
  "kate (enhanced)",
  "stephanie (enhanced)",
  "sonia online",
  "libby online",
  "serena",
  "kate",
  "martha",
  "natural",
  "google uk english female",
];

const UK_MALE_PREFERRED = [
  "daniel (enhanced)",
  "oliver (enhanced)",
  "arthur (enhanced)",
  "ryan online",
  "daniel",
  "oliver",
  "arthur",
  "natural",
  "google uk english male",
];

const AVOID_VOICES = [
  "fred",
  "junior",
  "albert",
  "kathy",
  "ralph",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "deranged",
  "good news",
  "bad news",
  "hysterical",
  "pipe organ",
  "trinoids",
  "whisper",
  "zarvox",
  "eddy",
  "flo",
  "grandma",
  "grandpa",
  "reed",
  "rocko",
  "sandy",
  "shelley",
  "jester",
  "organ",
  "superstar",
  "wobble",
];

let activeAudio: HTMLAudioElement | null = null;
let sharedAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let playbackGeneration = 0;
let clarityCtx: AudioContext | null = null;
const ttsBlobCache = new Map<string, string>();
const ttsProviderCache = new Map<string, string>();
let speechLoading = false;
const speechLoadingListeners = new Set<(loading: boolean) => void>();

function setSpeechLoading(loading: boolean) {
  if (speechLoading === loading) return;
  speechLoading = loading;
  speechLoadingListeners.forEach((listener) => {
    try {
      listener(loading);
    } catch {
      // ignore
    }
  });
}

export function getSpeechLoading(): boolean {
  return speechLoading;
}

export function subscribeSpeechLoading(listener: (loading: boolean) => void): () => void {
  speechLoadingListeners.add(listener);
  listener(speechLoading);
  return () => {
    speechLoadingListeners.delete(listener);
  };
}

function isIOSLike(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudio) {
    const el = new Audio();
    el.preload = "auto";
    el.setAttribute("playsinline", "true");
    sharedAudio = el;
  }
  return sharedAudio;
}

export function stopSpeaking() {
  playbackGeneration += 1;
  setSpeechLoading(false);
  activeUtterance = null;
  if (activeAbort) {
    try {
      activeAbort.abort();
    } catch {
      // ignore
    }
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      if (activeAudio !== sharedAudio) {
        activeAudio.removeAttribute("src");
        activeAudio.load();
      }
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function getPreferredVoices(accent: EnglishAccent, voiceRole?: SpeechVoiceRole): string[] {
  if (accent === "en-GB") {
    return voiceRole === "male" ? UK_MALE_PREFERRED : UK_FEMALE_PREFERRED;
  }
  return voiceRole === "male" ? US_MALE_PREFERRED : US_FEMALE_PREFERRED;
}

function scoreVoice(
  voice: SpeechSynthesisVoice,
  accent: EnglishAccent,
  localOnly = false,
  voiceRole?: SpeechVoiceRole
): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();

  if (AVOID_VOICES.some((bad) => name.includes(bad))) return -100;
  if (localOnly && !voice.localService) return -300;

  const targetPrefix = accent === "en-US" ? "en-us" : "en-gb";
  const exactLang = lang === targetPrefix || lang === targetPrefix.replace("-", "_");
  const isEnglish = lang.startsWith("en");
  if (!isEnglish) return -200;

  let score = exactLang ? 50 : 0;

  if (voice.localService) {
    score += 70;
  } else if (name.includes("google")) {
    score -= 80;
  } else if (name.includes("natural") || name.includes("online") || name.includes("microsoft")) {
    score += 95;
  }

  const preferred = getPreferredVoices(accent, voiceRole);
  for (let i = 0; i < preferred.length; i++) {
    if (name.includes(preferred[i])) {
      score += 100 - i * 3;
      break;
    }
  }

  if (
    name.includes("enhanced") ||
    name.includes("premium") ||
    name.includes("natural") ||
    name.includes("siri")
  ) {
    score += 35;
  }
  return score;
}

export function pickBestVoice(
  accent: EnglishAccent,
  localOnly = false,
  voiceRole?: SpeechVoiceRole
): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -999;

  for (const v of voices) {
    const s = scoreVoice(v, accent, localOnly, voiceRole);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return bestScore > -50 ? best : null;
}

function hasHighQualityBrowserDialogueVoice(
  accent: EnglishAccent,
  voiceRole?: SpeechVoiceRole
): boolean {
  const v = pickBestVoice(accent, false, voiceRole);
  if (!v) return false;
  const n = v.name.toLowerCase();
  return (
    n.includes("enhanced") ||
    n.includes("premium") ||
    n.includes("natural") ||
    n.includes("online") ||
    n.includes("siri") ||
    n.includes("samantha") ||
    n.includes("ava") ||
    n.includes("daniel") ||
    n.includes("serena") ||
    n.includes("alex") ||
    n.includes("aaron")
  );
}

function enhanceAudioClarity(audio: HTMLAudioElement): void {
  // iOS / iPadOS Safari 在异步播放中将 HTMLAudioElement 接入 suspended AudioContext 会导致完全静音，因此移动端苹果设备直接走原生输出
  if (typeof window === "undefined" || isIOSLike()) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!clarityCtx) {
      clarityCtx = new AudioCtx();
    }
    if (clarityCtx.state === "suspended") {
      void clarityCtx.resume();
    }
    if (clarityCtx.state !== "running") return;
    const source = clarityCtx.createMediaElementSource(audio);
    // 1. 95Hz 高通滤波，去除闷糊低频杂音
    const highpass = clarityCtx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 95;
    // 2. 3.2kHz 人声清晰度峰值提升，让英文辅音（s/t/k/th/f）更透亮
    const presence = clarityCtx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 3200;
    presence.Q.value = 1.0;
    presence.gain.value = 3.5;
    // 3. 6.5kHz 轻微高频空气感
    const air = clarityCtx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.value = 6500;
    air.gain.value = 1.5;
    // 4. 轻度动态压缩，平衡轻重音节与句尾音量
    const compressor = clarityCtx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;

    source
      .connect(highpass)
      .connect(presence)
      .connect(air)
      .connect(compressor)
      .connect(clarityCtx.destination);
  } catch {
    // 若浏览器限制或节点连接失败，回退为原生直接播放
  }
}

function speakWithBrowserTTS(
  text: string,
  accent: EnglishAccent,
  gen: number,
  options?: { rate?: number; onEnd?: () => void; voice?: SpeechVoiceRole }
) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || gen !== playbackGeneration) {
    return;
  }

  const synth = window.speechSynthesis;
  const pronounced = text
    .trim()
    .replace(/\bXi['’\s-]?an\b/gi, "Shee-ahn")
    .replace(/\bShaanxi\b/gi, "Shahn-shee")
    .replace(/\bQinling\b/gi, "Chin-ling")
    .replace(/\bQingdao\b/gi, "Ching-dow")
    .replace(/\bChongqing\b/gi, "Chong-ching")
    .replace(/\bSuzhou\b/gi, "Soo-joh")
    .replace(/\bHangzhou\b/gi, "Hahng-joh")
    .replace(/\bGuangzhou\b/gi, "Gwahng-joh")
    .replace(/\bShenzhen\b/gi, "Shun-jen");
  const isSingleWord = !pronounced.includes(" ");
  const normalizedText = isSingleWord || /[.!?]$/.test(pronounced) ? pronounced : `${pronounced}.`;
  const chunks = isSingleWord
    ? [normalizedText]
    : normalizedText.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const sentences = chunks.length > 0 ? chunks : [normalizedText];

  const speakWithVoice = (voice: SpeechSynthesisVoice | null, allowFallback: boolean, chunkIndex = 0) => {
    if (gen !== playbackGeneration) return;
    const chunkText = sentences[chunkIndex];
    if (!chunkText) {
      activeUtterance = null;
      options?.onEnd?.();
      return;
    }

    const utter = new SpeechSynthesisUtterance(chunkText);
    activeUtterance = utter;
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = accent;
    }
    utter.rate = options?.rate ?? (isSingleWord ? 0.92 : 0.98);
    utter.pitch = options?.voice === "male" ? 0.96 : 1.02;
    utter.volume = 1.0;

    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerFallback = () => {
      if (settled || !allowFallback || gen !== playbackGeneration) return;
      settled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      synth.cancel();
      const localVoice = pickBestVoice(accent, true, options?.voice);
      speakWithVoice(localVoice, false, chunkIndex);
    };

    utter.onstart = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    utter.onend = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (!settled && gen === playbackGeneration) {
        settled = true;
        if (chunkIndex + 1 < sentences.length) {
          speakWithVoice(voice, allowFallback, chunkIndex + 1);
        } else {
          activeUtterance = null;
          options?.onEnd?.();
        }
      }
    };

    utter.onerror = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (allowFallback && gen === playbackGeneration) {
        triggerFallback();
      } else if (!settled && gen === playbackGeneration) {
        settled = true;
        activeUtterance = null;
        options?.onEnd?.();
      }
    };

    if (allowFallback && voice && !voice.localService) {
      fallbackTimer = setTimeout(() => {
        if (!synth.speaking && gen === playbackGeneration) {
          triggerFallback();
        }
      }, 900);
    }

    synth.speak(utter);
  };

  const runSpeak = () => {
    if (gen !== playbackGeneration) return;
    const primaryVoice = pickBestVoice(accent, false, options?.voice);
    speakWithVoice(primaryVoice, true);
  };

  if (synth.getVoices().length === 0) {
    let started = false;
    const onVoices = () => {
      if (started) return;
      started = true;
      synth.removeEventListener("voiceschanged", onVoices);
      runSpeak();
    };
    synth.addEventListener("voiceschanged", onVoices);
    setTimeout(() => {
      if (started) return;
      started = true;
      synth.removeEventListener("voiceschanged", onVoices);
      runSpeak();
    }, 150);
  } else {
    runSpeak();
  }
}

const STUDIO_TTS_PROVIDERS = new Set([
  "edge-neural",
  "azure-neural",
  "openai-tts",
  "elevenlabs",
  "volcengine",
]);

function splitIntoTtsChunks(text: string, maxLen = 260): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buf = "";

  const pushLongSentence = (s: string) => {
    const words = s.split(/\s+/);
    let line = "";
    for (const w of words) {
      if (!line) {
        line = w;
      } else if (line.length + 1 + w.length <= maxLen) {
        line += ` ${w}`;
      } else {
        chunks.push(line);
        line = w;
      }
    }
    if (line) chunks.push(line);
  };

  for (const s of sentences) {
    if (s.length > maxLen) {
      if (buf) {
        chunks.push(buf);
        buf = "";
      }
      pushLongSentence(s);
    } else if (!buf) {
      buf = s;
    } else if (buf.length + 1 + s.length <= maxLen) {
      buf += ` ${s}`;
    } else {
      chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length > 0 ? chunks : [clean.slice(0, maxLen)];
}

function buildTtsUrl(
  clean: string,
  accent: EnglishAccent,
  options?: { sentenceMode?: boolean; dialogueMode?: boolean; voice?: SpeechVoiceRole }
): { url: string; cacheKey: string } {
  const modeTag = options?.dialogueMode ? "dialogue" : options?.sentenceMode ? "sentence" : "auto";
  const voiceTag = options?.voice || "female";
  const cacheKey = `${accent}::${modeTag}::${voiceTag}::${clean}`;
  const modeParam = options?.dialogueMode
    ? "&mode=dialogue"
    : options?.sentenceMode
    ? "&mode=sentence"
    : "";
  const voiceParam = options?.voice ? `&voice=${options.voice}` : "";
  const url = `/api/tts?v=6&text=${encodeURIComponent(clean)}&accent=${accent}${modeParam}${voiceParam}`;
  return { url, cacheKey };
}

export function prefetchEnglish(
  text: string,
  accent: EnglishAccent = "en-US",
  options?: { sentenceMode?: boolean; dialogueMode?: boolean; voice?: SpeechVoiceRole }
) {
  if (typeof window === "undefined") return;
  const clean = text.trim();
  if (!clean) return;
  const firstChunk = splitIntoTtsChunks(clean, 260)[0];
  if (!firstChunk) return;

  const { url, cacheKey } = buildTtsUrl(firstChunk, accent, options);
  if (ttsBlobCache.has(cacheKey)) return;

  fetch(url)
    .then(async (res) => {
      if (!res.ok) return;
      const provider = res.headers.get("X-TTS-Provider") || "";
      const blob = await res.blob();
      if (blob.size < 400 || ttsBlobCache.has(cacheKey)) return;
      if (ttsBlobCache.size > 180) {
        const firstKey = ttsBlobCache.keys().next().value;
        if (firstKey) {
          const oldUrl = ttsBlobCache.get(firstKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          ttsBlobCache.delete(firstKey);
          ttsProviderCache.delete(firstKey);
        }
      }
      ttsBlobCache.set(cacheKey, URL.createObjectURL(blob));
      if (provider) ttsProviderCache.set(cacheKey, provider);
    })
    .catch(() => {
      // ignore prefetch errors
    });
}

export function speakEnglish(
  text: string,
  accent: EnglishAccent = "en-US",
  options?: {
    rate?: number;
    onEnd?: () => void;
    preferBrowser?: boolean;
    sentenceMode?: boolean;
    dialogueMode?: boolean;
    voice?: SpeechVoiceRole;
  }
) {
  if (typeof window === "undefined") return;
  const clean = text.trim();
  if (!clean) return;

  stopSpeaking();
  const gen = playbackGeneration;
  // 在用户点击手势同步阶段提前初始化/唤醒共享 Audio 元素，避免 iOS Safari 在异步 fetch 后拦截播放
  const unlockedEl = getSharedAudio();
  if (unlockedEl && isIOSLike()) {
    try {
      unlockedEl.load();
    } catch {
      // ignore
    }
  }

  if (options?.preferBrowser && pickBestVoice(accent, false, options.voice)) {
    speakWithBrowserTTS(clean, accent, gen, options);
    return;
  }

  // 分句走统一神经语音引擎，避免长句突然掉回浏览器自带人声造成音色割裂
  const chunks = splitIntoTtsChunks(clean, 260);

  const playChunkAt = (chunkIndex: number) => {
    if (gen !== playbackGeneration) return;
    const chunkText = chunks[chunkIndex];
    if (!chunkText) {
      options?.onEnd?.();
      return;
    }

    // 预取下一句音频，保证连续播放顺滑无停顿
    if (chunkIndex + 1 < chunks.length) {
      prefetchEnglish(chunks[chunkIndex + 1], accent, options);
    }

    const advanceOrFinish = () => {
      if (gen !== playbackGeneration) return;
      if (chunkIndex + 1 < chunks.length) {
        playChunkAt(chunkIndex + 1);
      } else {
        options?.onEnd?.();
      }
    };

    const { url, cacheKey } = buildTtsUrl(chunkText, accent, options);

    const playBlobUrl = (blobUrl: string, provider: string) => {
      if (gen !== playbackGeneration) return;
      setSpeechLoading(false);
      const useShared = isIOSLike();
      const audio = useShared ? getSharedAudio() || new Audio(blobUrl) : new Audio(blobUrl);
      if (useShared) {
        audio.pause();
        audio.src = blobUrl;
        audio.currentTime = 0;
      }
      audio.setAttribute("playsinline", "true");
      audio.playbackRate = options?.rate ?? 1.0;
      // 24kHz 高保真神经人声本身已很清晰，仅在非 iOS 设备对低码率旧引擎启用清晰度 EQ
      if (!useShared && (options?.dialogueMode || options?.sentenceMode) && !STUDIO_TTS_PROVIDERS.has(provider)) {
        enhanceAudioClarity(audio);
      }
      activeAudio = audio;

      audio.onended = () => {
        if (activeAudio === audio) activeAudio = null;
        advanceOrFinish();
      };

      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        if (gen === playbackGeneration) {
          speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
        }
      };

      audio.play().catch(() => {
        if (activeAudio === audio) activeAudio = null;
        if (gen === playbackGeneration) {
          speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
        }
      });
    };

    const cached = ttsBlobCache.get(cacheKey);
    if (cached) {
      const cachedProvider = ttsProviderCache.get(cacheKey) || "";
      if (
        options?.dialogueMode &&
        cachedProvider === "fallback-dict" &&
        hasHighQualityBrowserDialogueVoice(accent, options.voice)
      ) {
        speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
        return;
      }
      playBlobUrl(cached, cachedProvider);
      return;
    }

    setSpeechLoading(true);
    const controller = new AbortController();
    activeAbort = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);

    fetch(url, {
      signal: controller.signal,
    })
      .then(async (res) => {
        clearTimeout(timeout);
        if (!res.ok) throw new Error("TTS HTTP error");
        const provider = res.headers.get("X-TTS-Provider") || "";
        // 对话模式下，若服务端回落到低码率词典单音色且设备具备高质量男女对话语音，则优先启用高质量本地双角色人声
        if (
          options?.dialogueMode &&
          provider === "fallback-dict" &&
          hasHighQualityBrowserDialogueVoice(accent, options.voice)
        ) {
          if (gen === playbackGeneration) {
            setSpeechLoading(false);
            speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
          }
          return;
        }
        const blob = await res.blob();
        if (blob.size < 400) throw new Error("TTS empty audio");
        const blobUrl = URL.createObjectURL(blob);
        if (ttsBlobCache.size > 180) {
          const firstKey = ttsBlobCache.keys().next().value;
          if (firstKey) {
            const oldUrl = ttsBlobCache.get(firstKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            ttsBlobCache.delete(firstKey);
            ttsProviderCache.delete(firstKey);
          }
        }
        ttsBlobCache.set(cacheKey, blobUrl);
        if (provider) ttsProviderCache.set(cacheKey, provider);
        playBlobUrl(blobUrl, provider);
      })
      .catch(() => {
        clearTimeout(timeout);
        if (gen === playbackGeneration) {
          setSpeechLoading(false);
          speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
        }
      });
  };

  playChunkAt(0);
}
