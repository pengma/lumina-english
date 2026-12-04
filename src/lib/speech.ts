export type EnglishAccent = "en-US" | "en-GB";

const US_PREFERRED = [
  "samantha (enhanced)",
  "ava (premium)",
  "ava (enhanced)",
  "allison (enhanced)",
  "nicky (enhanced)",
  "aria online",
  "jenny online",
  "guy online",
  "samantha",
  "ava",
  "allison",
  "nicky",
  "aaron",
  "alex",
  "natural",
  "google us english",
];

const UK_PREFERRED = [
  "daniel (enhanced)",
  "serena (enhanced)",
  "kate (enhanced)",
  "libby online",
  "sonia online",
  "ryan online",
  "daniel",
  "serena",
  "kate",
  "oliver",
  "martha",
  "arthur",
  "natural",
  "google uk english female",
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
let activeAbort: AbortController | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let playbackGeneration = 0;
const ttsBlobCache = new Map<string, string>();

export function stopSpeaking() {
  playbackGeneration += 1;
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
      activeAudio.removeAttribute("src");
      activeAudio.load();
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

function scoreVoice(voice: SpeechSynthesisVoice, accent: EnglishAccent, localOnly = false): number {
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

  const preferred = accent === "en-US" ? US_PREFERRED : UK_PREFERRED;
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

export function pickBestVoice(accent: EnglishAccent, localOnly = false): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -999;

  for (const v of voices) {
    const s = scoreVoice(v, accent, localOnly);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return bestScore > -50 ? best : null;
}

function speakWithBrowserTTS(
  text: string,
  accent: EnglishAccent,
  gen: number,
  options?: { rate?: number; onEnd?: () => void }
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
    utter.pitch = 1.0;
    utter.volume = 1.0;

    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerFallback = () => {
      if (settled || !allowFallback || gen !== playbackGeneration) return;
      settled = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      synth.cancel();
      const localVoice = pickBestVoice(accent, true);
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
    const primaryVoice = pickBestVoice(accent, false);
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

export function prefetchEnglish(
  text: string,
  accent: EnglishAccent = "en-US",
  options?: { sentenceMode?: boolean }
) {
  if (typeof window === "undefined") return;
  const clean = text.trim();
  if (!clean || clean.length > 300) return;

  const modeTag = options?.sentenceMode ? "sentence" : "auto";
  const cacheKey = `${accent}::${modeTag}::${clean}`;
  if (ttsBlobCache.has(cacheKey)) return;

  const modeParam = options?.sentenceMode ? "&mode=sentence" : "";
  fetch(`/api/tts?v=4&text=${encodeURIComponent(clean)}&accent=${accent}${modeParam}`)
    .then(async (res) => {
      if (!res.ok) return;
      const blob = await res.blob();
      if (blob.size < 400 || ttsBlobCache.has(cacheKey)) return;
      if (ttsBlobCache.size > 120) {
        const firstKey = ttsBlobCache.keys().next().value;
        if (firstKey) {
          const oldUrl = ttsBlobCache.get(firstKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          ttsBlobCache.delete(firstKey);
        }
      }
      ttsBlobCache.set(cacheKey, URL.createObjectURL(blob));
    })
    .catch(() => {
      // ignore prefetch errors
    });
}

export function speakEnglish(
  text: string,
  accent: EnglishAccent = "en-US",
  options?: { rate?: number; onEnd?: () => void; preferBrowser?: boolean; sentenceMode?: boolean }
) {
  if (typeof window === "undefined") return;
  const clean = text.trim();
  if (!clean) return;

  stopSpeaking();
  const gen = playbackGeneration;

  if (options?.preferBrowser && pickBestVoice(accent, false)) {
    speakWithBrowserTTS(clean, accent, gen, options);
    return;
  }

  if (clean.length <= 300) {
    const modeTag = options?.sentenceMode ? "sentence" : "auto";
    const cacheKey = `${accent}::${modeTag}::${clean}`;
    const playBlobUrl = (blobUrl: string) => {
      if (gen !== playbackGeneration) return;
      const audio = new Audio(blobUrl);
      audio.playbackRate = options?.rate ?? 1.0;
      activeAudio = audio;

      audio.onended = () => {
        if (activeAudio === audio) activeAudio = null;
        if (gen === playbackGeneration) {
          options?.onEnd?.();
        }
      };

      audio.onerror = () => {
        if (activeAudio === audio) activeAudio = null;
        if (gen === playbackGeneration) {
          speakWithBrowserTTS(clean, accent, gen, options);
        }
      };

      audio.play().catch(() => {
        if (activeAudio === audio) activeAudio = null;
        if (gen === playbackGeneration) {
          speakWithBrowserTTS(clean, accent, gen, options);
        }
      });
    };

    const cached = ttsBlobCache.get(cacheKey);
    if (cached) {
      playBlobUrl(cached);
      return;
    }

    const controller = new AbortController();
    activeAbort = controller;
    const timeout = setTimeout(() => controller.abort(), 5000);

    const modeParam = options?.sentenceMode ? "&mode=sentence" : "";
    fetch(`/api/tts?v=4&text=${encodeURIComponent(clean)}&accent=${accent}${modeParam}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        clearTimeout(timeout);
        if (!res.ok) throw new Error("TTS HTTP error");
        const blob = await res.blob();
        if (blob.size < 400) throw new Error("TTS empty audio");
        const blobUrl = URL.createObjectURL(blob);
        if (ttsBlobCache.size > 120) {
          const firstKey = ttsBlobCache.keys().next().value;
          if (firstKey) {
            const oldUrl = ttsBlobCache.get(firstKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            ttsBlobCache.delete(firstKey);
          }
        }
        ttsBlobCache.set(cacheKey, blobUrl);
        playBlobUrl(blobUrl);
      })
      .catch(() => {
        clearTimeout(timeout);
        if (gen === playbackGeneration) {
          speakWithBrowserTTS(clean, accent, gen, options);
        }
      });
    return;
  }

  speakWithBrowserTTS(clean, accent, gen, options);
}
