import { normalizeEnglishTextForTTS } from "@/lib/tts-text-normalize";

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

let speechUnavailable = false;
const speechUnavailableListeners = new Set<(unavailable: boolean) => void>();

function setSpeechUnavailable(unavailable: boolean) {
  if (speechUnavailable === unavailable) return;
  speechUnavailable = unavailable;
  speechUnavailableListeners.forEach((listener) => {
    try {
      listener(unavailable);
    } catch {
      // ignore
    }
  });
}

export function clearSpeechUnavailable(): void {
  setSpeechUnavailable(false);
}

export function subscribeSpeechUnavailable(
  listener: (unavailable: boolean) => void
): () => void {
  speechUnavailableListeners.add(listener);
  listener(speechUnavailable);
  return () => {
    speechUnavailableListeners.delete(listener);
  };
}

export interface ActiveSpeechProvider {
  provider: string;
  fromCache: boolean;
}

let activeSpeechProvider: ActiveSpeechProvider | null = null;
const speechProviderListeners = new Set<(info: ActiveSpeechProvider | null) => void>();

function notifySpeechProviderListeners(): void {
  speechProviderListeners.forEach((listener) => {
    try {
      listener(activeSpeechProvider);
    } catch {
      // ignore
    }
  });
}

function setActiveSpeechProvider(provider: string, fromCache: boolean): void {
  if (!provider) return;
  if (
    activeSpeechProvider &&
    activeSpeechProvider.provider === provider &&
    activeSpeechProvider.fromCache === fromCache
  ) {
    return;
  }
  activeSpeechProvider = { provider, fromCache };
  notifySpeechProviderListeners();
}

function clearActiveSpeechProvider(): void {
  if (activeSpeechProvider === null) return;
  activeSpeechProvider = null;
  notifySpeechProviderListeners();
}

export function getActiveSpeechProvider(): ActiveSpeechProvider | null {
  return activeSpeechProvider;
}

export function subscribeSpeechProvider(
  listener: (info: ActiveSpeechProvider | null) => void
): () => void {
  speechProviderListeners.add(listener);
  listener(activeSpeechProvider);
  return () => {
    speechProviderListeners.delete(listener);
  };
}

export function formatSpeechProvider(
  info: ActiveSpeechProvider | null,
  isEn?: boolean
): string | null {
  if (!info || !info.provider) return null;
  switch (info.provider) {
    case "volcengine-v3":
      return isEn ? "Doubao Voice 3.0" : "豆包语音 3.0";
    case "volcengine-v2":
      return isEn ? "Doubao Voice 2.0" : "豆包语音 2.0";
    case "volcengine":
      return isEn ? "Doubao Voice" : "豆包语音";
    case "edge-neural":
      return isEn ? "Microsoft Edge" : "微软 Edge 语音";
    case "azure-neural":
      return isEn ? "Microsoft Azure" : "微软 Azure 语音";
    case "openai-tts":
      return isEn ? "OpenAI Voice" : "OpenAI 语音";
    case "elevenlabs":
      return isEn ? "ElevenLabs" : "ElevenLabs 语音";
    case "tencent-tts":
      return isEn ? "Tencent Voice" : "腾讯语音";
    case "fallback-youdao":
      return isEn ? "Youdao Dictionary" : "有道词典语音";
    case "fallback-baidu":
      return isEn ? "Baidu Dictionary" : "百度词典语音";
    case "fallback-dict":
      return isEn ? "Dictionary Voice" : "词典语音";
    case "browser-local":
      return isEn ? "Local Voice" : "本机语音";
    default:
      return info.provider;
  }
}

const LOCAL_TTS_PREF_KEY = "lumina_prefer_local_tts";
let preferLocalVoiceCache: boolean | null = null;
const preferLocalListeners = new Set<(enabled: boolean) => void>();

export function getPreferLocalVoice(): boolean {
  if (preferLocalVoiceCache !== null) return preferLocalVoiceCache;
  if (typeof window === "undefined") return false;
  try {
    preferLocalVoiceCache = window.localStorage.getItem(LOCAL_TTS_PREF_KEY) === "1";
  } catch {
    preferLocalVoiceCache = false;
  }
  return preferLocalVoiceCache;
}

export function setPreferLocalVoice(enabled: boolean): void {
  preferLocalVoiceCache = enabled;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCAL_TTS_PREF_KEY, enabled ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }
  preferLocalListeners.forEach((listener) => {
    try {
      listener(enabled);
    } catch {
      // ignore
    }
  });
}

export function subscribePreferLocalVoice(listener: (enabled: boolean) => void): () => void {
  preferLocalListeners.add(listener);
  listener(getPreferLocalVoice());
  return () => {
    preferLocalListeners.delete(listener);
  };
}

// IndexedDB 持久化音频缓存：听过或预取过的音频刷新页面不丢失，二次播放 0 流量秒开
const IDB_NAME = "lumina_tts_cache_v6";
const IDB_STORE = "audio";
const IDB_MAX_ENTRIES = 2000;
const IDB_TTL_STUDIO_MS = 30 * 24 * 60 * 60 * 1000;
const IDB_TTL_FALLBACK_MS = 6 * 60 * 60 * 1000;
const VOICE_SIG_STORAGE_KEY = "lumina_tts_voice_sig";
const VOICE_SIG_CHECKED_AT_KEY = "lumina_tts_voice_sig_checked_at";
const VOICE_SIG_CHECK_TTL_MS = 30 * 60 * 1000;
let idbOpenPromise: Promise<IDBDatabase | null> | null = null;
let activeVoiceSig = "";
let voiceSigSyncPromise: Promise<string> | null = null;

async function clearAllTtsCaches(): Promise<void> {
  ttsBlobCache.forEach((url) => URL.revokeObjectURL(url));
  ttsBlobCache.clear();
  ttsProviderCache.clear();
  const db = await openTtsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const req = tx.objectStore(IDB_STORE).clear();
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function ensureVoiceSigSynced(): Promise<string> {
  if (typeof window === "undefined") return Promise.resolve("");
  if (voiceSigSyncPromise) return voiceSigSyncPromise;
  voiceSigSyncPromise = (async () => {
    try {
      const stored = window.localStorage.getItem(VOICE_SIG_STORAGE_KEY) || "";
      if (stored && !activeVoiceSig) activeVoiceSig = stored;
      const lastCheckedRaw = window.sessionStorage.getItem(VOICE_SIG_CHECKED_AT_KEY);
      const lastChecked = lastCheckedRaw ? Number(lastCheckedRaw) : 0;
      if (stored && lastChecked > 0 && Date.now() - lastChecked < VOICE_SIG_CHECK_TTL_MS) {
        return stored;
      }
      const res = await fetch("/api/tts?meta=1");
      if (!res.ok) return activeVoiceSig;
      const data = (await res.json()) as { sig?: string };
      const nextSig = (data?.sig || "").trim();
      if (nextSig) {
        if (stored && stored !== nextSig) {
          await clearAllTtsCaches();
        }
        activeVoiceSig = nextSig;
        try {
          window.localStorage.setItem(VOICE_SIG_STORAGE_KEY, nextSig);
          window.sessionStorage.setItem(VOICE_SIG_CHECKED_AT_KEY, String(Date.now()));
        } catch {
          // ignore storage errors
        }
      }
      return activeVoiceSig;
    } catch {
      return activeVoiceSig;
    }
  })();
  return voiceSigSyncPromise;
}

if (typeof window !== "undefined") {
  try {
    activeVoiceSig = window.localStorage.getItem(VOICE_SIG_STORAGE_KEY) || "";
  } catch {
    // ignore
  }
  void ensureVoiceSigSynced();
}

interface PersistedAudioRecord {
  key: string;
  blob: Blob;
  provider: string;
  updatedAt: number;
  expiresAt: number;
}

function openTtsDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (idbOpenPromise) return idbOpenPromise;
  idbOpenPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          const store = db.createObjectStore(IDB_STORE, { keyPath: "key" });
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbOpenPromise;
}

async function idbGetAudio(key: string): Promise<{ blob: Blob; provider: string } | null> {
  const db = await openTtsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const rec = req.result as PersistedAudioRecord | undefined;
        if (!rec || !rec.blob || rec.blob.size < 400) {
          resolve(null);
          return;
        }
        if (rec.expiresAt && Date.now() > rec.expiresAt) {
          try {
            const delTx = db.transaction(IDB_STORE, "readwrite");
            delTx.objectStore(IDB_STORE).delete(key);
          } catch {
            // ignore
          }
          resolve(null);
          return;
        }
        resolve({ blob: rec.blob, provider: rec.provider || "" });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSetAudio(key: string, blob: Blob, provider: string): Promise<void> {
  if (blob.size < 400) return;
  const db = await openTtsDb();
  if (!db) return;
  const isStudio = STUDIO_TTS_PROVIDERS.has(provider) || provider === "tencent-tts";
  const now = Date.now();
  const record: PersistedAudioRecord = {
    key,
    blob,
    provider,
    updatedAt: now,
    expiresAt: now + (isStudio ? IDB_TTL_STUDIO_MS : IDB_TTL_FALLBACK_MS),
  };
  try {
    const tx = db.transaction(IDB_STORE, "readwrite");
    const store = tx.objectStore(IDB_STORE);
    store.put(record);
    const countReq = store.count();
    countReq.onsuccess = () => {
      const total = countReq.result || 0;
      if (total <= IDB_MAX_ENTRIES) return;
      const toDelete = total - IDB_MAX_ENTRIES;
      let deleted = 0;
      const idx = store.index("updatedAt");
      const cursorReq = idx.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor && deleted < toDelete) {
          cursor.delete();
          deleted += 1;
          cursor.continue();
        }
      };
    };
  } catch {
    // ignore quota / private-mode errors
  }
}

function providerMatches(actual: string | undefined, expected: string | undefined): boolean {
  if (!expected) return true;
  if (!actual) return false;
  const a = actual.toLowerCase();
  const e = expected.toLowerCase();
  return a === e || a.startsWith(e) || e.startsWith(a);
}

function putMemoryAudioCache(
  cacheKey: string,
  blob: Blob,
  provider: string,
  overwrite = false
): string {
  const existing = ttsBlobCache.get(cacheKey);
  if (existing && !overwrite) return existing;
  if (existing && overwrite) {
    URL.revokeObjectURL(existing);
    ttsBlobCache.delete(cacheKey);
    ttsProviderCache.delete(cacheKey);
  }
  if (ttsBlobCache.size > 180) {
    const firstKey = ttsBlobCache.keys().next().value;
    if (firstKey) {
      const oldUrl = ttsBlobCache.get(firstKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ttsBlobCache.delete(firstKey);
      ttsProviderCache.delete(firstKey);
    }
  }
  const blobUrl = URL.createObjectURL(blob);
  ttsBlobCache.set(cacheKey, blobUrl);
  if (provider) ttsProviderCache.set(cacheKey, provider);
  return blobUrl;
}

function isIOSLike(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isSafariLike(): boolean {
  if (typeof navigator === "undefined") return false;
  if (isIOSLike()) return true;
  const ua = navigator.userAgent || "";
  return /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua);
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
  clearActiveSpeechProvider();
  const hadUtterance = activeUtterance !== null;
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
  // Avoid poking iOS/iPadOS AVSpeechSynthesizer when browser speechSynthesis wasn't active,
  // which can otherwise disrupt AVAudioSession right before webkitSpeechRecognition starts.
  if (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    (hadUtterance || window.speechSynthesis.speaking || window.speechSynthesis.pending)
  ) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Completely releases HTMLAudioElement / sharedAudio media locks on iOS/iPadOS WebKit
 * so AVAudioSession can cleanly transition from Playback to PlayAndRecord / SpeechRecognition.
 */
export function releaseAudioSessionForRecording(): void {
  stopSpeaking();
  if (sharedAudio) {
    try {
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.pause();
      sharedAudio.removeAttribute("src");
      sharedAudio.load();
    } catch {
      // ignore
    }
  }
  if (typeof document !== "undefined") {
    document.querySelectorAll("audio").forEach((el) => {
      try {
        if (!el.paused) el.pause();
      } catch {
        // ignore
      }
    });
  }
}

/**
 * Primes sharedAudio inside a user-gesture handler on iOS/iPadOS after recording ends,
 * so delayed TTS playback (e.g. next Roleplay AI turn) continues to autoplay cleanly.
 */
export function primeAudioPlaybackForIOS(): void {
  if (!isSafariLike()) return;
  const audio = getSharedAudio();
  if (!audio) return;
  try {
    if (!audio.src) {
      audio.load();
    }
  } catch {
    // ignore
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
  // iOS / iPadOS / macOS Safari 在异步播放中将 HTMLAudioElement 接入 suspended AudioContext 可能导致静音，因此 Safari 系列直接走原生输出
  if (typeof window === "undefined" || isSafariLike()) return;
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
  options?: { rate?: number; onEnd?: () => void; voice?: SpeechVoiceRole; onProvider?: (provider: string) => void }
) {
  if (gen !== playbackGeneration) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    clearActiveSpeechProvider();
    setSpeechUnavailable(true);
    options?.onEnd?.();
    return;
  }
  options?.onProvider?.("browser-local");
  setActiveSpeechProvider("browser-local", false);

  const synth = window.speechSynthesis;
  const pronounced = normalizeEnglishTextForTTS(text.trim());
  const isSingleWord = !pronounced.includes(" ");
  const normalizedText = isSingleWord || /[.!?]$/.test(pronounced) ? pronounced : `${pronounced}.`;
  const chunks = isSingleWord
    ? [normalizedText]
    : (normalizedText.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [normalizedText])
        .map((s) => s.trim())
        .filter(Boolean);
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
    utter.rate = options?.rate ?? 1.0;
    utter.pitch = 1.0;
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
      setSpeechUnavailable(false);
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
          clearActiveSpeechProvider();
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
        clearActiveSpeechProvider();
        setSpeechUnavailable(true);
        options?.onEnd?.();
      }
    };

    if (allowFallback && voice && !voice.localService) {
      fallbackTimer = setTimeout(() => {
        if (!synth.speaking && gen === playbackGeneration) {
          triggerFallback();
        }
      }, 900);
    } else if (!allowFallback) {
      fallbackTimer = setTimeout(() => {
        if (!settled && !synth.speaking && gen === playbackGeneration) {
          settled = true;
          activeUtterance = null;
          clearActiveSpeechProvider();
          setSpeechUnavailable(true);
          options?.onEnd?.();
        }
      }, 1500);
    }

    try {
      synth.speak(utter);
    } catch {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (allowFallback && gen === playbackGeneration) {
        triggerFallback();
      } else if (!settled && gen === playbackGeneration) {
        settled = true;
        activeUtterance = null;
        clearActiveSpeechProvider();
        setSpeechUnavailable(true);
        options?.onEnd?.();
      }
    }
  };

  const runSpeak = () => {
    if (gen !== playbackGeneration) return;
    const primaryVoice = pickBestVoice(accent, false, options?.voice);
    speakWithVoice(primaryVoice, true);
  };

  if (synth.getVoices().length === 0) {
    let started = false;
    let voicesTimer: ReturnType<typeof setTimeout> | null = null;
    const onVoices = () => {
      if (started) return;
      started = true;
      if (voicesTimer) clearTimeout(voicesTimer);
      synth.removeEventListener("voiceschanged", onVoices);
      runSpeak();
    };
    synth.addEventListener("voiceschanged", onVoices);
    voicesTimer = setTimeout(() => {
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
  "volcengine-v3",
  "volcengine-v2",
  "volcengine",
  "edge-neural",
  "azure-neural",
  "openai-tts",
  "elevenlabs",
]);

function splitIntoTtsChunks(text: string, maxLen = 260): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = (clean.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [clean])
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
  options?: {
    sentenceMode?: boolean;
    dialogueMode?: boolean;
    voice?: SpeechVoiceRole;
    preferredProvider?: string;
    strictProvider?: boolean;
  }
): { url: string; cacheKey: string } {
  const modeTag = options?.dialogueMode ? "dialogue" : options?.sentenceMode ? "sentence" : "auto";
  const voiceTag = options?.voice || "female";
  const strictTag = options?.strictProvider && options?.preferredProvider ? `::strict:${options.preferredProvider}` : "";
  const cacheKey = `${accent}::${modeTag}::${voiceTag}${strictTag}::${clean}`;
  const modeParam = options?.dialogueMode
    ? "&mode=dialogue"
    : options?.sentenceMode
    ? "&mode=sentence"
    : "";
  const voiceParam = options?.voice ? `&voice=${options.voice}` : "";
  const providerParam = options?.preferredProvider
    ? `&provider=${encodeURIComponent(options.preferredProvider)}`
    : "";
  const strictParam = options?.strictProvider && options?.preferredProvider ? "&strict=1" : "";
  const sigParam = activeVoiceSig ? `&sig=${encodeURIComponent(activeVoiceSig)}` : "";
  const url = `/api/tts?v=12&text=${encodeURIComponent(clean)}&accent=${accent}${modeParam}${voiceParam}${providerParam}${strictParam}${sigParam}`;
  return { url, cacheKey };
}

const ttsInFlight = new Map<string, Promise<{ blobUrl: string; provider: string } | null>>();

const TTS_FETCH_TIMEOUT_MS = 15000;

function fetchTtsAudioDeduplicated(
  url: string,
  cacheKey: string,
  overwriteCache: boolean
): Promise<{ blobUrl: string; provider: string } | null> {
  const existing = ttsInFlight.get(cacheKey);
  if (existing && !overwriteCache) return existing;

  let reqPromise: Promise<{ blobUrl: string; provider: string } | null> | null = null;
  reqPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const provider = res.headers.get("X-TTS-Provider") || "";
      const blob = await res.blob();
      if (blob.size < 400) return null;
      const blobUrl = putMemoryAudioCache(cacheKey, blob, provider, overwriteCache);
      void idbSetAudio(cacheKey, blob, provider);
      return { blobUrl, provider };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (ttsInFlight.get(cacheKey) === reqPromise) {
        ttsInFlight.delete(cacheKey);
      }
    }
  })();

  ttsInFlight.set(cacheKey, reqPromise);
  return reqPromise;
}

export function prefetchEnglish(
  text: string,
  accent: EnglishAccent = "en-US",
  options?: {
    sentenceMode?: boolean;
    dialogueMode?: boolean;
    voice?: SpeechVoiceRole;
    preferredProvider?: string;
    strictProvider?: boolean;
  }
): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (getPreferLocalVoice()) return Promise.resolve(false);
  const clean = text.trim();
  if (!clean) return Promise.resolve(false);
  const firstChunk = splitIntoTtsChunks(clean, 260)[0];
  if (!firstChunk) return Promise.resolve(false);

  const { url, cacheKey } = buildTtsUrl(firstChunk, accent, options);
  if (
    (ttsBlobCache.has(cacheKey) &&
      providerMatches(ttsProviderCache.get(cacheKey), options?.preferredProvider)) ||
    ttsInFlight.has(cacheKey)
  ) {
    return Promise.resolve(false);
  }

  return idbGetAudio(cacheKey)
    .then((persisted) => {
      if (persisted && providerMatches(persisted.provider, options?.preferredProvider)) {
        putMemoryAudioCache(cacheKey, persisted.blob, persisted.provider, Boolean(options?.preferredProvider));
        return false;
      }
      return fetchTtsAudioDeduplicated(url, cacheKey, Boolean(options?.preferredProvider)).then(
        () => true
      );
    })
    .catch(() => false);
}

export interface PrefetchTtsItem {
  text: string;
  accent?: EnglishAccent;
  options?: {
    sentenceMode?: boolean;
    dialogueMode?: boolean;
    voice?: SpeechVoiceRole;
    preferredProvider?: string;
    strictProvider?: boolean;
  };
}

let activePrefetchQueueGen = 0;

function waitUntilPrefetchAllowed(isCancelled: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (isCancelled()) {
        resolve();
        return;
      }
      const hidden = typeof document !== "undefined" && document.hidden;
      if (!speechLoading && !hidden) {
        resolve();
        return;
      }
      window.setTimeout(check, 200);
    };
    check();
  });
}

/**
 * 后台静默按小并发批次预取一组语音到内存 + IndexedDB 缓存：
 * - 先等待音色签名同步完成，避免首屏竞态清空刚预取的缓存
 * - 全局单队列世代隔离，切页/切题立即中止旧队列，回到原页自动跳过已缓存项并断点续传
 * - 用户点击前台朗读（speechLoading）或 iPad 切后台/锁屏（document.hidden）时自动让路暂停
 */
export function startPrefetchEnglishQueue(
  items: PrefetchTtsItem[],
  config?: { batchSize?: number; delayMs?: number }
): () => void {
  if (typeof window === "undefined" || items.length === 0) return () => {};
  const queueGen = ++activePrefetchQueueGen;
  let cancelled = false;
  const isStopped = () => cancelled || queueGen !== activePrefetchQueueGen;
  const batchSize = Math.max(1, config?.batchSize ?? 2);
  const delayMs = Math.max(0, config?.delayMs ?? 200);

  const timer = window.setTimeout(() => {
    void (async () => {
      await ensureVoiceSigSynced();
      if (isStopped()) return;

      for (let i = 0; i < items.length; i += batchSize) {
        if (isStopped()) return;
        await waitUntilPrefetchAllowed(isStopped);
        if (isStopped()) return;

        const batch = items.slice(i, i + batchSize);
        const results = await Promise.all(
          batch.map((item) =>
            prefetchEnglish(item.text, item.accent ?? "en-US", item.options)
          )
        );
        // 仅当本批实际发起了网络请求时才短暂让出 80ms；命中本地缓存的条目零延迟快速跳过
        if (!isStopped() && results.some(Boolean)) {
          await new Promise((r) => window.setTimeout(r, 80));
        }
      }
    })();
  }, delayMs);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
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
    preferredProvider?: string;
    strictProvider?: boolean;
    onProvider?: (provider: string) => void;
  }
) {
  if (typeof window === "undefined") return;
  const clean = text.trim();
  if (!clean) return;

  setSpeechUnavailable(false);
  stopSpeaking();
  const gen = playbackGeneration;
  // 在用户点击手势同步阶段提前初始化/唤醒共享 Audio 元素，避免 iOS / macOS Safari 在异步 fetch 或连续分句播放时拦截音频
  const unlockedEl = getSharedAudio();
  if (unlockedEl && isSafariLike()) {
    try {
      unlockedEl.load();
    } catch {
      // ignore
    }
  }

  if (getPreferLocalVoice() || (options?.preferBrowser && pickBestVoice(accent, false, options.voice))) {
    speakWithBrowserTTS(clean, accent, gen, options);
    return;
  }

  // 分句走统一神经语音引擎，避免长句突然掉回浏览器自带人声造成音色割裂
  const chunks = splitIntoTtsChunks(clean, 260);
  let sessionProvider = options?.preferredProvider || "";

  const playChunkAt = (chunkIndex: number) => {
    if (gen !== playbackGeneration) return;
    const chunkText = chunks[chunkIndex];
    if (!chunkText) {
      clearActiveSpeechProvider();
      options?.onEnd?.();
      return;
    }

    const effectiveProvider = sessionProvider || options?.preferredProvider || "";

    // 预取下一句音频，保证连续播放顺滑无停顿
    if (chunkIndex + 1 < chunks.length) {
      prefetchEnglish(chunks[chunkIndex + 1], accent, {
        ...options,
        preferredProvider: effectiveProvider || undefined,
      });
    }

    const advanceOrFinish = () => {
      if (gen !== playbackGeneration) return;
      if (chunkIndex + 1 < chunks.length) {
        playChunkAt(chunkIndex + 1);
      } else {
        clearActiveSpeechProvider();
        options?.onEnd?.();
      }
    };

    const { url, cacheKey } = buildTtsUrl(chunkText, accent, {
      ...options,
      preferredProvider: effectiveProvider || undefined,
    });

    const playBlobUrl = (blobUrl: string, provider: string, fromCache: boolean) => {
      if (gen !== playbackGeneration) return;
      setSpeechLoading(false);
      if (provider) {
        if (!sessionProvider) sessionProvider = provider;
        options?.onProvider?.(provider);
        setActiveSpeechProvider(provider, fromCache);
      }
      const useShared = isSafariLike();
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

    const playWithFallbackCheck = (blobUrl: string, provider: string, fromCache: boolean) => {
      if (gen !== playbackGeneration) return;
      if (
        options?.dialogueMode &&
        provider.startsWith("fallback-") &&
        hasHighQualityBrowserDialogueVoice(accent, options.voice)
      ) {
        setSpeechLoading(false);
        speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
        return;
      }
      playBlobUrl(blobUrl, provider, fromCache);
    };

    const cached = ttsBlobCache.get(cacheKey);
    const cachedProvider = ttsProviderCache.get(cacheKey) || "";
    if (cached && providerMatches(cachedProvider, effectiveProvider || undefined)) {
      ttsBlobCache.delete(cacheKey);
      ttsBlobCache.set(cacheKey, cached);
      playWithFallbackCheck(cached, cachedProvider, true);
      return;
    }

    void idbGetAudio(cacheKey).then((persisted) => {
      if (gen !== playbackGeneration) return;
      if (persisted && providerMatches(persisted.provider, effectiveProvider || undefined)) {
        const blobUrl = putMemoryAudioCache(
          cacheKey,
          persisted.blob,
          persisted.provider,
          Boolean(effectiveProvider)
        );
        playWithFallbackCheck(blobUrl, persisted.provider, true);
        return;
      }

      setSpeechLoading(true);
      const reqPromise = fetchTtsAudioDeduplicated(url, cacheKey, Boolean(effectiveProvider));

      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const timeoutGuard = new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => resolve(null), 16000);
      });

      Promise.race([reqPromise, timeoutGuard])
        .then((res) => {
          if (timeoutId) clearTimeout(timeoutId);
          if (gen !== playbackGeneration) return;
          if (!res) {
            setSpeechLoading(false);
            speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
            return;
          }
          const { blobUrl, provider } = res;
          // 对话模式下，若服务端回落到低码率词典单音色且设备具备高质量男女对话语音，则优先启用高质量本地双角色人声
          if (
            options?.dialogueMode &&
            provider.startsWith("fallback-") &&
            hasHighQualityBrowserDialogueVoice(accent, options.voice)
          ) {
            setSpeechLoading(false);
            speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
            return;
          }
          playBlobUrl(blobUrl, provider, false);
        })
        .catch(() => {
          if (timeoutId) clearTimeout(timeoutId);
          if (gen === playbackGeneration) {
            setSpeechLoading(false);
            speakWithBrowserTTS(chunkText, accent, gen, { ...options, onEnd: advanceOrFinish });
          }
        });
    });
  };

  playChunkAt(0);
}
