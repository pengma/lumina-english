/**
 * Lightweight WebAudio PCM -> 16-bit mono WAV recorder.
 * Designed specifically for iOS / iPadOS Safari & Chrome (WKWebView), where
 * MediaRecorder ("audio/mp4") frequently produces 0-byte or corrupt blobs
 * after HTMLAudioElement playback due to AVAudioSession / AVAssetWriter bugs.
 */

export interface WavStopResult {
  blob: Blob | null;
  sampleCount: number;
  peakLevel: number;
  durationMs: number;
  debugInfo: string;
}

export interface WavRecorderHandle {
  stop: () => Promise<WavStopResult>;
  abort: () => void;
}

type AudioSessionLike = {
  type?: string;
};

export function setNativeAudioSessionType(type: "play-and-record" | "playback" | "auto"): void {
  if (typeof navigator === "undefined") return;
  const session = (navigator as unknown as { audioSession?: AudioSessionLike }).audioSession;
  if (!session) return;
  try {
    session.type = type;
  } catch {
    // Ignore on browsers that don't support navigator.audioSession
  }
}

/**
 * MUST be invoked synchronously inside a user click/tap handler on iOS/iPadOS
 * so WebKit unlocks the AudioContext under the transient user-gesture token.
 */
export function createUnlockedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

function mergeFloat32Chunks(chunks: Float32Array[], totalLength: number): Float32Array {
  const result = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (targetRate >= inputRate || inputRate <= 0) return buffer;
  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.min(buffer.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataByteLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export async function startWebAudioWavRecording(options: {
  audioCtx: AudioContext | null;
  onLevel?: (level0To100: number) => void;
  isCancelled?: () => boolean;
}): Promise<WavRecorderHandle> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("MEDIA_DEVICES_UNAVAILABLE");
  }

  const ctx = options.audioCtx || createUnlockedAudioContext();
  if (!ctx) {
    throw new Error("AUDIO_CONTEXT_UNAVAILABLE");
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const errName = (err as { name?: string })?.name || "";
    if (errName === "OverconstrainedError" || errName === "TypeError") {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } else {
      throw err;
    }
  }

  if (options.isCancelled?.()) {
    stream.getTracks().forEach((tr) => tr.stop());
    void ctx.close().catch(() => {});
    throw new Error("RECORDING_CANCELLED");
  }

  // On iOS/iPadOS, getUserMedia triggers an AVAudioSession switch that can briefly
  // suspend or interrupt AudioContext; explicitly resume right after stream acquisition.
  if (ctx.state !== "running") {
    try {
      await ctx.resume();
    } catch {
      // Retry once after a tiny tick
      await new Promise((r) => setTimeout(r, 80));
      await ctx.resume().catch(() => {});
    }
  }

  const audioTrack = stream.getAudioTracks()[0];
  const chunks: Float32Array[] = [];
  let totalSamples = 0;
  let maxPeak = 0;
  let active = true;
  let lastLevelEmit = 0;
  const startedAt = Date.now();

  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessorNode works reliably across all iOS/iPadOS Safari & WKWebView Chrome versions
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const zeroGain = ctx.createGain();
  zeroGain.gain.value = 0;

  const handleStateChange = () => {
    if (!active) return;
    if (ctx.state === "suspended" || (ctx.state as string) === "interrupted") {
      void ctx.resume().catch(() => {});
    }
  };
  ctx.addEventListener("statechange", handleStateChange);

  processor.onaudioprocess = (ev) => {
    if (!active) return;
    const input = ev.inputBuffer.getChannelData(0);
    if (!input || input.length === 0) return;

    const copy = new Float32Array(input.length);
    let sumSq = 0;
    let localPeak = 0;
    for (let i = 0; i < input.length; i++) {
      const s = input[i];
      copy[i] = s;
      const abs = s < 0 ? -s : s;
      if (abs > localPeak) localPeak = abs;
      sumSq += s * s;
    }
    if (localPeak > maxPeak) maxPeak = localPeak;
    chunks.push(copy);
    totalSamples += copy.length;

    const now = Date.now();
    if (options.onLevel && now - lastLevelEmit >= 80) {
      lastLevelEmit = now;
      const rms = Math.sqrt(sumSq / input.length);
      const level = Math.min(100, Math.round(rms * 380));
      options.onLevel(level);
    }
  };

  source.connect(processor);
  processor.connect(zeroGain);
  zeroGain.connect(ctx.destination);

  const teardown = () => {
    if (!active) return;
    active = false;
    ctx.removeEventListener("statechange", handleStateChange);
    try {
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      zeroGain.disconnect();
    } catch {
      // ignore
    }
    stream.getTracks().forEach((tr) => {
      try {
        tr.stop();
      } catch {
        // ignore
      }
    });
    void ctx.close().catch(() => {});
    options.onLevel?.(0);
  };

  return {
    stop: async (): Promise<WavStopResult> => {
      const ctxStateBeforeStop = ctx.state;
      const trackState = audioTrack?.readyState || "none";
      const trackMuted = audioTrack ? String(audioTrack.muted) : "none";
      const inputRate = ctx.sampleRate || 44100;
      const durationMs = Math.max(0, Date.now() - startedAt);

      teardown();

      const debugInfo = `ctx=${ctxStateBeforeStop},track=${trackState},muted=${trackMuted},samples=${totalSamples},peak=${maxPeak.toFixed(3)}`;
      if (totalSamples === 0) {
        return { blob: null, sampleCount: 0, peakLevel: maxPeak, durationMs, debugInfo };
      }

      const merged = mergeFloat32Chunks(chunks, totalSamples);
      const targetRate = inputRate > 16000 ? 16000 : inputRate;
      const resampled = downsampleBuffer(merged, inputRate, targetRate);
      const blob = encodeMonoWav(resampled, targetRate);
      return {
        blob,
        sampleCount: totalSamples,
        peakLevel: maxPeak,
        durationMs,
        debugInfo,
      };
    },
    abort: () => {
      teardown();
    },
  };
}
