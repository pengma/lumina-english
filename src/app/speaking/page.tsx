"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  Clock,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  Waves,
} from "lucide-react";
import {
  SHADOWING_SENTENCES,
  SPEAKING_CUE_CARDS,
  SPEAKING_PART1_TOPICS,
  type OralTrack,
  type ShadowingSentence,
} from "@/data/speaking-ielts";
import {
  analyzeSpeechFluency,
  consumeShadowingHandoff,
  recordSpeakingMetric,
  scoreShadowingMatch,
  type ShadowingHandoffPayload,
} from "@/lib/oral-metrics";
import { speakEnglish, stopSpeaking, type EnglishAccent } from "@/lib/speech";
import { useLearning } from "@/context/LearningContext";

type LabTab = "part1" | "part2" | "shadowing";

interface SpeakingFeedback {
  clarity: string;
  tip: string;
  upgradedExpression: string;
  keyPhrase?: { phrase: string; meaning: string };
  scores?: {
    fluency: number;
    lexical: number;
    grammar: number;
    overall: number;
  };
}

interface ChatMessage {
  role: "ai" | "user";
  text: string;
  audioUrl?: string;
  fluency?: { wordCount: number; wpm: number; fillerCount: number };
  feedback?: SpeakingFeedback;
}

const TARGET_CONVERSATION_TURNS = 4;
const TARGET_SHADOWING_LINES = 5;

export default function SpeakingPage() {
  const {
    user,
    stage,
    uiLang,
    activeXiaoxueGrade,
    savedWords,
    addSavedWord,
    setSpeakingDone,
    setSpeakingStarted,
  } = useLearning();
  const isEn = uiLang === "en";

  const [track, setTrack] = useState<OralTrack>(stage === "ielts" ? "ielts" : "pep9");
  const [activeTab, setActiveTab] = useState<LabTab>("part1");
  const [accent, setAccent] = useState<EnglishAccent>(stage === "ielts" ? "en-GB" : "en-US");

  // Sync default track & accent when global stage changes
  useEffect(() => {
    const nextTrack: OralTrack = stage === "ielts" ? "ielts" : "pep9";
    setTrack(nextTrack);
    setAccent(stage === "ielts" ? "en-GB" : "en-US");
  }, [stage]);

  // Strict check-in counters
  const [validTurns, setValidTurns] = useState(0);
  const [part2Completed, setPart2Completed] = useState(false);
  const [shadowPassedIds, setShadowPassedIds] = useState<string[]>([]);

  // --- Tab 1: Part 1 / Scenario Chat ---
  const trackPart1Topics = useMemo(
    () => SPEAKING_PART1_TOPICS.filter((t) => t.track === track),
    [track]
  );
  const [scenarioId, setScenarioId] = useState<string>(SPEAKING_PART1_TOPICS[0].id);
  const [customTopic, setCustomTopic] = useState("");
  const [activeFreeTopic, setActiveFreeTopic] = useState("");
  const isFreeMode = scenarioId === "free-custom";
  const currentTopic =
    trackPart1Topics.find((t) => t.id === scenarioId) ?? trackPart1Topics[0] ?? SPEAKING_PART1_TOPICS[0];

  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "ai", text: currentTopic.opening },
  ]);
  const [ideaKeywords, setIdeaKeywords] = useState<string[]>(currentTopic.ideaKeywords);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [activeModel, setActiveModel] = useState<string | null>(null);

  // --- Tab 2: Part 2 & 3 Cue Cards ---
  const trackCueCards = useMemo(
    () => SPEAKING_CUE_CARDS.filter((c) => c.track === track),
    [track]
  );
  const [cueCardId, setCueCardId] = useState<string>(SPEAKING_CUE_CARDS[0].id);
  const currentCue =
    trackCueCards.find((c) => c.id === cueCardId) ?? trackCueCards[0] ?? SPEAKING_CUE_CARDS[0];
  const [cuePhase, setCuePhase] = useState<"idle" | "prep" | "speaking" | "review">("idle");
  const [prepLeft, setPrepLeft] = useState(currentCue.prepSeconds);
  const [speakElapsed, setSpeakElapsed] = useState(0);
  const [scratchpad, setScratchpad] = useState("");
  const [part2Transcript, setPart2Transcript] = useState("");
  const [part2AudioUrl, setPart2AudioUrl] = useState<string | null>(null);
  const [part2Feedback, setPart2Feedback] = useState<SpeakingFeedback | null>(null);
  const [part2Fluency, setPart2Fluency] = useState<{
    wordCount: number;
    wpm: number;
    fillerCount: number;
  } | null>(null);
  const [part2Submitting, setPart2Submitting] = useState(false);
  const [part3Idx, setPart3Idx] = useState(0);
  const [part3Input, setPart3Input] = useState("");
  const [part3Reply, setPart3Reply] = useState<{ reply: string; feedback?: SpeakingFeedback } | null>(null);
  const [part3Sending, setPart3Sending] = useState(false);

  // --- Tab 3: Shadowing ---
  const [handoff, setHandoff] = useState<ShadowingHandoffPayload | null>(null);
  const shadowingList: ShadowingSentence[] = useMemo(() => {
    if (handoff && handoff.lines.length > 0) {
      return handoff.lines.map((l, idx) => ({
        id: `handoff-${idx}`,
        track,
        unitBadge: isEn ? `Listening Import · ${l.speaker}` : `精听联动 · ${l.speaker}`,
        sentence: l.text,
        zh: l.zh || "",
        tip: "先听原声模仿停顿与重音，再录音对比自己的语调与连读。",
        tipEn: "Listen to the stress and pauses first, then record and compare.",
      }));
    }
    return SHADOWING_SENTENCES.filter((s) => s.track === track);
  }, [handoff, track, isEn]);

  const [shadowIdx, setShadowIdx] = useState(0);
  const [shadowRate, setShadowRate] = useState(0.92);
  const [shadowSpoken, setShadowSpoken] = useState("");
  const [shadowAudioUrl, setShadowAudioUrl] = useState<string | null>(null);
  const [shadowResult, setShadowResult] = useState<{
    score: number;
    matchedCount: number;
    totalCount: number;
    missedWords: string[];
    wpm: number;
  } | null>(null);

  // --- Shared Audio Recorder + Speech Recognition ---
  const [recording, setRecording] = useState(false);
  const [recordingTarget, setRecordingTarget] = useState<"part1" | "part2" | "shadow" | "part3" | null>(null);
  const [micHint, setMicHint] = useState("");
  const [pendingAudioUrl, setPendingAudioUrl] = useState<string | null>(null);
  const [pendingRecordSec, setPendingRecordSec] = useState<number>(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<any>(null);
  const recordStartRef = useRef<number>(0);
  const recordedTranscriptRef = useRef<string>("");
  const speakActiveRef = useRef(false);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Check URL query & Listening handoff on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get("mode");
    const imported = consumeShadowingHandoff();
    if (imported) {
      setHandoff(imported);
      setAccent(imported.accent);
      setActiveTab("shadowing");
      setShadowIdx(0);
    } else if (modeParam === "shadowing" || modeParam === "part2" || modeParam === "part1") {
      setActiveTab(modeParam);
    }
  }, []);

  // Reset selected topic/cue/shadow index when track changes
  useEffect(() => {
    const firstTopic = SPEAKING_PART1_TOPICS.find((t) => t.track === track);
    if (firstTopic && !isFreeMode) {
      setScenarioId(firstTopic.id);
      setMessages([{ role: "ai", text: firstTopic.opening }]);
      setIdeaKeywords(firstTopic.ideaKeywords);
    }
    const firstCue = SPEAKING_CUE_CARDS.find((c) => c.track === track);
    if (firstCue) {
      setCueCardId(firstCue.id);
      setCuePhase("idle");
      setPrepLeft(firstCue.prepSeconds);
      setSpeakElapsed(0);
      setPart2Feedback(null);
      setPart2Transcript("");
      setPart2AudioUrl(null);
      setPart3Idx(0);
      setPart3Reply(null);
    }
    if (!handoff) {
      setShadowIdx(0);
      setShadowSpoken("");
      setShadowAudioUrl(null);
      setShadowResult(null);
    }
  }, [track, isFreeMode, handoff]);

  // Prep & Speaking timers for Part 2
  useEffect(() => {
    if (cuePhase !== "prep") return;
    if (prepLeft <= 0) {
      setCuePhase("speaking");
      setSpeakElapsed(0);
      return;
    }
    const t = setTimeout(() => setPrepLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cuePhase, prepLeft]);

  useEffect(() => {
    if (cuePhase !== "speaking") return;
    const t = setInterval(() => setSpeakElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [cuePhase]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const stopReplySpeech = useCallback(() => {
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    speakActiveRef.current = false;
    stopSpeaking();
  }, []);

  const stopRecording = useCallback(() => {
    const durationSec = recordStartRef.current
      ? Math.max(1, (Date.now() - recordStartRef.current) / 1000)
      : 0;
    setPendingRecordSec(durationSec);

    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    setRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      stopReplySpeech();
      stopRecording();
    };
  }, [stopReplySpeech, stopRecording]);

  const speak = useCallback(
    (text: string, customRate = 0.96) => {
      stopReplySpeech();
      const trimmed = text.trim();
      if (!trimmed) return;

      const chunks: string[] = [];
      if (trimmed.length <= 240) {
        chunks.push(trimmed);
      } else {
        const sentences = trimmed
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const s of sentences) chunks.push(s);
      }

      speakActiveRef.current = true;
      const playChunk = (idx: number) => {
        if (!speakActiveRef.current || idx >= chunks.length) {
          speakActiveRef.current = false;
          return;
        }
        speakEnglish(chunks[idx], accent, {
          rate: customRate,
          sentenceMode: true,
          onEnd: () => {
            if (!speakActiveRef.current) return;
            speakTimerRef.current = setTimeout(() => playChunk(idx + 1), 200);
          },
        });
      };
      playChunk(0);
    },
    [accent, stopReplySpeech]
  );

  const startRecording = useCallback(
    async (target: "part1" | "part2" | "shadow" | "part3") => {
      if (recording) {
        stopRecording();
        return;
      }
      stopReplySpeech();
      setMicHint("");
      setSpeakingStarted();
      setRecordingTarget(target);
      recordStartRef.current = Date.now();
      recordedTranscriptRef.current = "";

      // 1. Start MediaRecorder for real voice playback
      if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          mediaStreamRef.current = stream;
          audioChunksRef.current = [];
          const recorder = new MediaRecorder(stream);
          mediaRecorderRef.current = recorder;
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          recorder.onstop = () => {
            if (audioChunksRef.current.length === 0) return;
            const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
            const url = URL.createObjectURL(blob);
            if (target === "part1") setPendingAudioUrl(url);
            else if (target === "part2") setPart2AudioUrl(url);
            else if (target === "shadow") setShadowAudioUrl(url);
          };
          recorder.start();
        } catch {
          setMicHint(
            isEn
              ? "Microphone permission denied. Please allow mic access or type your response."
              : "未获取到麦克风权限，请在浏览器中允许麦克风或直接打字输入。"
          );
          setRecording(false);
          setRecordingTarget(null);
          return;
        }
      }

      setRecording(true);

      // 2. Start Web Speech Recognition in parallel if supported
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = accent;
          rec.continuous = target === "part2";
          rec.interimResults = true;
          rec.onresult = (e: any) => {
            let full = "";
            for (let i = 0; i < e.results.length; i++) {
              full += e.results[i][0]?.transcript || "";
            }
            const clean = full.trim();
            recordedTranscriptRef.current = clean;
            if (!clean) return;
            if (target === "part1") setInput(clean);
            else if (target === "part2") setPart2Transcript(clean);
            else if (target === "shadow") setShadowSpoken(clean);
            else if (target === "part3") setPart3Input(clean);
          };
          rec.onerror = (e: any) => {
            if (e?.error === "network") {
              setMicHint(
                isEn
                  ? "Voice recorded! Online speech-to-text is unavailable on this network — you can still play back your recording and type/edit below."
                  : "已开启本地录音（可回放原声）！当前网络暂不支持在线转文字，你可录完回放并在下方补充文字。"
              );
            }
          };
          speechRecRef.current = rec;
          rec.start();
        } catch {
          // Audio recording still works without STT
        }
      } else {
        setMicHint(
          isEn
            ? "Recording audio for playback! Speech-to-text is unavailable in this browser — type your text below."
            : "已开启录音（支持回放听自己发音）！当前浏览器不支持自动转文字，可在下方打字配合评分。"
        );
      }
    },
    [recording, stopRecording, stopReplySpeech, setSpeakingStarted, accent, isEn]
  );

  // Desktop Spacebar shortcut for quick recording toggle (when not typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      const target =
        activeTab === "part1" ? "part1" : activeTab === "part2" ? "part2" : "shadow";
      if (recording) stopRecording();
      else void startRecording(target);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, recording, startRecording, stopRecording]);

  // Save expression to vocabulary book
  const isPhraseSaved = useCallback(
    (phrase: string) =>
      savedWords.some((w) => w.word.toLowerCase() === phrase.trim().toLowerCase()),
    [savedWords]
  );

  const handleSavePhrase = (phrase: string, meaning: string) => {
    const clean = phrase.trim();
    if (!clean) return;
    addSavedWord({ word: clean, ipa: "", meaning: meaning || (isEn ? "Speaking expression" : "口语地道表达") });
  };

  // --- Tab 1 actions ---
  const startFreeChat = (topicInput?: string) => {
    stopReplySpeech();
    const topic = (topicInput ?? customTopic).trim();
    setActiveFreeTopic(topic);
    setScenarioId("free-custom");
    setMessages([
      {
        role: "ai",
        text: !topic
          ? "Hi! Let's have a free English conversation. What would you like to talk about today?"
          : `Great! Let's talk about "${topic}". Tell me your first thoughts in English!`,
      },
    ]);
    setIdeaKeywords(["in my opinion", "for example", "because", "on the other hand"]);
    setInput("");
    setPendingAudioUrl(null);
  };

  const switchTopic = (id: string) => {
    stopReplySpeech();
    const next = trackPart1Topics.find((t) => t.id === id) ?? trackPart1Topics[0];
    if (!next) return;
    setScenarioId(next.id);
    setMessages([{ role: "ai", text: next.opening }]);
    setIdeaKeywords(next.ideaKeywords);
    setInput("");
    setPendingAudioUrl(null);
  };

  const sendPart1Message = async () => {
    const content = input.trim();
    if (!content || sending) return;
    if (recording) stopRecording();

    const fluency = analyzeSpeechFluency(content, pendingRecordSec || undefined);
    const attachedAudio = pendingAudioUrl || undefined;
    const nextHistory = messages.map((m) => ({
      role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
      content: m.text,
    }));

    setSpeakingStarted();
    setInput("");
    setPendingAudioUrl(null);
    setPendingRecordSec(0);
    setSending(true);
    setMessages((prev) => [...prev, { role: "user", text: content, audioUrl: attachedAudio, fluency }]);

    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          history: nextHistory,
          stage,
          track,
          mode: "conversation",
          scenarioTitle: isFreeMode ? activeFreeTopic || "自由英文对话" : currentTopic.title,
          isFreeMode,
          maxGrade: stage === "xiaoxue" ? activeXiaoxueGrade : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "ai",
            text: isEn
              ? `AI connection failed: ${data.error || "Check API key"}`
              : `连接 AI 失败：${data.error || "请检查密钥配置"}`,
          },
        ]);
        return;
      }

      if (data.mode === "live" && data.model) setActiveModel(data.model);
      else if (data.mode === "demo") setActiveModel("__demo__");

      if (Array.isArray(data.ideaKeywords) && data.ideaKeywords.length > 0) {
        setIdeaKeywords(data.ideaKeywords);
      }

      setMessages((prev) => [...prev, { role: "ai", text: data.reply, feedback: data.feedback }]);

      // Record metric & strict check-in threshold (>= 5 words counts as a valid turn)
      recordSpeakingMetric(
        {
          mode: "conversation",
          track,
          wordCount: fluency.wordCount,
          wpm: fluency.wpm,
          fillerCount: fluency.fillerCount,
          fluency: data.feedback?.scores?.fluency,
          lexical: data.feedback?.scores?.lexical,
          grammar: data.feedback?.scores?.grammar,
          overall: data.feedback?.scores?.overall,
        },
        user?.id
      );

      if (fluency.wordCount >= 5) {
        setValidTurns((prev) => {
          const next = prev + 1;
          if (next >= TARGET_CONVERSATION_TURNS) setSpeakingDone(true);
          return next;
        });
      }
      speak(data.reply);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          text: isEn
            ? "Network error: unable to reach the AI partner."
            : "网络异常：暂时无法连接 AI 口语伙伴，请稍后重试。",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  // --- Tab 2 actions (Part 2 & 3) ---
  const selectCueCard = (id: string) => {
    stopReplySpeech();
    if (recording) stopRecording();
    const next = trackCueCards.find((c) => c.id === id) ?? trackCueCards[0];
    if (!next) return;
    setCueCardId(next.id);
    setCuePhase("idle");
    setPrepLeft(next.prepSeconds);
    setSpeakElapsed(0);
    setScratchpad("");
    setPart2Transcript("");
    setPart2AudioUrl(null);
    setPart2Feedback(null);
    setPart2Fluency(null);
    setPart3Idx(0);
    setPart3Input("");
    setPart3Reply(null);
  };

  const submitPart2Speech = async () => {
    const content = part2Transcript.trim();
    if (!content || part2Submitting) return;
    if (recording) stopRecording();

    const fluency = analyzeSpeechFluency(content, speakElapsed || pendingRecordSec || undefined);
    setPart2Fluency(fluency);
    setPart2Submitting(true);
    setSpeakingStarted();

    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          stage,
          track,
          mode: "part2",
          scenarioTitle: currentCue.title,
          cuePrompt: currentCue.prompt,
        }),
      });
      const data = await res.json();
      if (res.ok && data.feedback) {
        setPart2Feedback(data.feedback);
        setCuePhase("review");
        if (data.mode === "live" && data.model) setActiveModel(data.model);
        else if (data.mode === "demo") setActiveModel("__demo__");

        recordSpeakingMetric(
          {
            mode: "part2",
            track,
            wordCount: fluency.wordCount,
            wpm: fluency.wpm,
            fillerCount: fluency.fillerCount,
            fluency: data.feedback?.scores?.fluency,
            lexical: data.feedback?.scores?.lexical,
            grammar: data.feedback?.scores?.grammar,
            overall: data.feedback?.scores?.overall,
          },
          user?.id
        );

        if (fluency.wordCount >= 18) {
          setPart2Completed(true);
          setSpeakingDone(true);
        }
        if (data.reply) speak(data.reply);
      }
    } finally {
      setPart2Submitting(false);
    }
  };

  const submitPart3Answer = async () => {
    const content = part3Input.trim();
    if (!content || part3Sending) return;
    if (recording) stopRecording();

    const q = currentCue.part3Questions[part3Idx] || currentCue.part3Questions[0];
    const fluency = analyzeSpeechFluency(content, pendingRecordSec || undefined);
    setPart3Sending(true);
    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          history: [{ role: "assistant", content: q }],
          stage,
          track,
          mode: "part3",
          scenarioTitle: currentCue.title,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setPart3Reply({ reply: data.reply, feedback: data.feedback });
        recordSpeakingMetric(
          {
            mode: "part3",
            track,
            wordCount: fluency.wordCount,
            wpm: fluency.wpm,
            fillerCount: fluency.fillerCount,
            fluency: data.feedback?.scores?.fluency,
            lexical: data.feedback?.scores?.lexical,
            grammar: data.feedback?.scores?.grammar,
            overall: data.feedback?.scores?.overall,
          },
          user?.id
        );
        if (data.reply) speak(data.reply);
      }
    } finally {
      setPart3Sending(false);
    }
  };

  // --- Tab 3 actions (Shadowing) ---
  const currentShadow = shadowingList[Math.min(shadowIdx, Math.max(0, shadowingList.length - 1))];

  const evaluateShadowing = () => {
    if (!currentShadow) return;
    if (recording) stopRecording();
    const spoken = shadowSpoken.trim();
    const fluency = analyzeSpeechFluency(spoken, pendingRecordSec || undefined);
    const match = spoken
      ? scoreShadowingMatch(currentShadow.sentence, spoken)
      : { score: shadowAudioUrl ? 80 : 0, matchedCount: 0, totalCount: 0, missedWords: [] };

    setShadowResult({ ...match, wpm: fluency.wpm });
    setSpeakingStarted();

    recordSpeakingMetric(
      {
        mode: "shadowing",
        track,
        wordCount: fluency.wordCount,
        wpm: fluency.wpm,
        fillerCount: fluency.fillerCount,
        shadowScore: match.score,
      },
      user?.id
    );

    if (match.score >= 70) {
      setShadowPassedIds((prev) => {
        const next = prev.includes(currentShadow.id) ? prev : [...prev, currentShadow.id];
        if (next.length >= Math.min(TARGET_SHADOWING_LINES, shadowingList.length)) {
          setSpeakingDone(true);
        }
        return next;
      });
    }
  };

  const checkinReady =
    validTurns >= TARGET_CONVERSATION_TURNS ||
    part2Completed ||
    shadowPassedIds.length >= Math.min(TARGET_SHADOWING_LINES, Math.max(1, shadowingList.length));

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col px-3.5 py-4 sm:px-6 sm:py-6">
      {/* Top Bar: Back + Track Toggle + Accent + Strict Check-in Status */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            {isEn ? "← Dashboard" : "← 返回首页"}
          </Link>

          {/* Track Switcher: PEP Grade 9 vs IELTS */}
          <div className="inline-flex rounded-xl border border-gray-200 bg-[#f7f7f8] p-0.5 text-xs">
            <button
              onClick={() => {
                setTrack("pep9");
                setAccent("en-US");
              }}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                track === "pep9" ? "bg-white text-indigo-700 shadow-sm" : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {isEn ? "PEP Grade 9" : "人教九年级（中考）"}
            </button>
            <button
              onClick={() => {
                setTrack("ielts");
                setAccent("en-GB");
              }}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                track === "ielts" ? "bg-white text-violet-700 shadow-sm" : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {isEn ? "IELTS Track" : "雅思 IELTS 进阶"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
            {(["en-US", "en-GB"] as const).map((a) => (
              <button
                key={a}
                onClick={() => setAccent(a)}
                className={`px-2.5 py-1 font-medium ${accent === a ? "bg-white text-gray-900" : "text-gray-500"}`}
              >
                {a === "en-US" ? (isEn ? "US" : "美音") : isEn ? "UK" : "英音"}
              </button>
            ))}
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              checkinReady
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {checkinReady
              ? isEn
                ? "Today's Speaking Complete"
                : "今日口语打卡已达标"
              : activeTab === "part1"
              ? isEn
                ? `Valid turns: ${validTurns}/${TARGET_CONVERSATION_TURNS}`
                : `有效对话：${validTurns}/${TARGET_CONVERSATION_TURNS} 轮`
              : activeTab === "part2"
              ? isEn
                ? "Complete 1 timed speech to check in"
                : "完成 1 次题卡陈述即打卡"
              : isEn
              ? `Shadowing: ${shadowPassedIds.length}/${Math.min(TARGET_SHADOWING_LINES, shadowingList.length)}`
              : `跟读达标：${shadowPassedIds.length}/${Math.min(TARGET_SHADOWING_LINES, shadowingList.length)} 句`}
          </span>
        </div>
      </div>

      {/* 3-Tab Mode Switcher */}
      <div className="mb-4 grid grid-cols-3 gap-2 rounded-2xl border border-gray-200 bg-[#f7f7f8] p-1.5">
        {[
          {
            id: "part1" as const,
            label: isEn ? "Part 1 / Roleplay" : "情景问答 · Part 1",
            sub: isEn ? "AI Coach + Idea Bank" : "教材话题 · 灵感关键词",
          },
          {
            id: "part2" as const,
            label: isEn ? "Part 2 & 3 Cue Card" : "题卡陈述 · Part 2 & 3",
            sub: isEn ? "60s Prep + Timed Speech" : "60秒构思 · 计时独白",
          },
          {
            id: "shadowing" as const,
            label: isEn ? "Shadowing Studio" : "影子跟读 · Shadowing",
            sub: isEn ? "Record & Compare Audio" : "原声录音对比 · 精听联动",
          },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              stopReplySpeech();
              if (recording) stopRecording();
              setActiveTab(tab.id);
            }}
            className={`rounded-xl px-2.5 py-2 text-left transition sm:px-4 sm:py-2.5 ${
              activeTab === tab.id
                ? "bg-white text-gray-900 shadow-sm ring-1 ring-indigo-200"
                : "text-gray-600 hover:bg-white/60"
            }`}
          >
            <div className="text-xs font-semibold sm:text-sm">{tab.label}</div>
            <div className="mt-0.5 hidden text-[11px] text-gray-400 sm:block">{tab.sub}</div>
          </button>
        ))}
      </div>

      {/* ================= TAB 1: PART 1 / SCENARIO CHAT ================= */}
      {activeTab === "part1" && (
        <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:grid lg:min-h-[640px] lg:grid-cols-[290px_1fr]">
          {/* Topic Picker */}
          <aside className="shrink-0 border-b border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4 lg:overflow-y-auto lg:border-r lg:border-b-0">
            <div className="mb-3 rounded-xl border border-indigo-200 bg-white p-3">
              <button
                onClick={() => startFreeChat(customTopic)}
                className={`w-full text-left ${isFreeMode ? "text-indigo-700" : "text-gray-900"}`}
              >
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                  {isEn ? "✨ Free Topic" : "✨ 自由/自定义话题"}
                </span>
                <div className="mt-1 text-xs font-semibold">
                  {isEn ? "Open Conversation" : "自由输入任何想聊的话题"}
                </div>
              </button>
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && startFreeChat()}
                  placeholder={isEn ? "e.g. Weekend / Movies" : "如：中考志愿 / 喜欢的运动"}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-xs outline-none focus:border-indigo-500"
                />
                <button
                  onClick={() => startFreeChat()}
                  className="h-9 shrink-0 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  {isEn ? "Go" : "开始"}
                </button>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-2 lg:overflow-visible lg:pb-0">
              {trackPart1Topics.map((tp) => (
                <button
                  key={tp.id}
                  onClick={() => switchTopic(tp.id)}
                  className={`w-56 shrink-0 rounded-xl border p-3 text-left transition sm:w-64 lg:w-full ${
                    !isFreeMode && tp.id === currentTopic.id
                      ? "border-indigo-500 bg-white shadow-sm"
                      : "border-gray-200 bg-white/75 hover:bg-white"
                  }`}
                >
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                    {tp.unitBadge}
                  </span>
                  <div className="mt-1.5 text-xs font-semibold text-gray-900">
                    {isEn ? tp.titleEn : tp.title}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-gray-500">
                    {isEn ? tp.descriptionEn : tp.description}
                  </p>
                </button>
              ))}
            </div>
          </aside>

          {/* Chat Pane */}
          <section className="flex min-h-[58dvh] flex-1 flex-col lg:min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 sm:px-5">
              <div>
                <div className="text-[11px] font-semibold text-indigo-600">
                  {isFreeMode
                    ? isEn
                      ? "AI Speaking Partner"
                      : "AI 自由英语伙伴"
                    : isEn
                    ? currentTopic.roleEn
                    : currentTopic.role}
                </div>
                <h1 className="text-sm font-semibold text-gray-900 sm:text-base">
                  {isFreeMode
                    ? activeFreeTopic || (isEn ? "Free Conversation" : "自由英文对话")
                    : isEn
                    ? currentTopic.titleEn
                    : currentTopic.title}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden rounded-md bg-gray-100 px-2 py-1 text-[11px] text-gray-500 lg:inline">
                  {isEn ? "Tip: Press Space to record" : "桌面快捷键：空格键开始/停止录音"}
                </span>
                {activeModel && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    {activeModel === "__demo__" ? (isEn ? "Demo" : "演示模式") : activeModel}
                  </span>
                )}
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
              {messages.map((m, i) => (
                <div key={i} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                  <div
                    className={`max-w-xl rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-gray-900 text-white"
                        : "border border-gray-200 bg-[#f7f7f8] font-serif text-gray-900"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span>{m.text}</span>
                      {m.role === "ai" && (
                        <button
                          onClick={() => speak(m.text)}
                          className="shrink-0 rounded-full border border-gray-200 bg-white p-1.5 text-gray-600 hover:text-indigo-600"
                          title={isEn ? "Listen" : "朗读"}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {m.role === "user" && (m.audioUrl || m.fluency) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/15 pt-2 text-[11px] text-gray-300">
                        {m.fluency && (
                          <>
                            <span>{m.fluency.wordCount} words</span>
                            <span>·</span>
                            <span>{m.fluency.wpm} WPM</span>
                            {m.fluency.fillerCount > 0 && (
                              <span className="text-amber-300">· {m.fluency.fillerCount} fillers</span>
                            )}
                          </>
                        )}
                        {m.audioUrl && (
                          <audio controls src={m.audioUrl} className="mt-1 h-8 w-full max-w-[240px]" />
                        )}
                      </div>
                    )}
                  </div>

                  {m.feedback && (
                    <div className="mt-2 w-full max-w-xl rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs text-gray-700">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                          <Sparkles className="h-3.5 w-3.5" />
                          {isEn ? `AI Coach · ${m.feedback.clarity}` : `AI 润色评估 · ${m.feedback.clarity}`}
                        </span>
                        {m.feedback.scores && (
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-gray-700">
                              {isEn ? "Flu" : "流利"} {m.feedback.scores.fluency}
                            </span>
                            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-gray-700">
                              {isEn ? "Lex" : "词汇"} {m.feedback.scores.lexical}
                            </span>
                            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-gray-700">
                              {isEn ? "Gra" : "语法"} {m.feedback.scores.grammar}
                            </span>
                          </div>
                        )}
                      </div>
                      <p className="leading-relaxed">{m.feedback.tip}</p>
                      <div className="mt-2 rounded-lg bg-white px-3 py-2 font-serif text-gray-900">
                        <span className="font-sans text-[11px] font-semibold text-gray-400">
                          {isEn ? "Upgraded: " : "地道示范："}
                        </span>
                        {m.feedback.upgradedExpression}
                      </div>
                      {m.feedback.keyPhrase && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-100 bg-white/80 px-3 py-1.5">
                          <div>
                            <span className="font-semibold text-indigo-700">
                              {m.feedback.keyPhrase.phrase}
                            </span>
                            <span className="ml-2 text-gray-500">{m.feedback.keyPhrase.meaning}</span>
                          </div>
                          <button
                            onClick={() =>
                              handleSavePhrase(
                                m.feedback!.keyPhrase!.phrase,
                                m.feedback!.keyPhrase!.meaning
                              )
                            }
                            disabled={isPhraseSaved(m.feedback.keyPhrase.phrase)}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-700"
                          >
                            {isPhraseSaved(m.feedback.keyPhrase.phrase) ? (
                              <>
                                <Check className="h-3 w-3" />
                                {isEn ? "Saved" : "已存生词本"}
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3 w-3" />
                                {isEn ? "Save Phrase" : "存入生词本"}
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {sending && (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-gray-200 bg-[#f7f7f8] px-4 py-3 text-sm text-gray-500">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                  <span>{isEn ? "AI Examiner is responding..." : "AI 考官正在点评并准备追问..."}</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Sticky Bottom Bar: Idea Bank + Recorder + Input */}
            <div className="sticky bottom-0 border-t border-gray-200 bg-[#f7f7f8] px-3.5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-3.5">
              {/* Idea Bank Keywords (No direct auto-send cheating) */}
              {ideaKeywords.length > 0 && (
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <Lightbulb className="h-3.5 w-3.5" />
                    {isEn ? "Idea Bank:" : "灵感词库（点击拼入）："}
                  </span>
                  {ideaKeywords.map((kw, idx) => (
                    <button
                      key={idx}
                      onClick={() =>
                        setInput((prev) => (prev.trim() ? `${prev.trim()} ${kw} ` : `${kw} `))
                      }
                      className="rounded-full border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:border-indigo-400 hover:text-indigo-700"
                    >
                      + {kw}
                    </button>
                  ))}
                </div>
              )}

              {pendingAudioUrl && (
                <div className="mb-2 flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs text-gray-600">
                  <span className="font-medium text-indigo-700">
                    {isEn ? "Your recording:" : "刚录制的语音（可先回放听发音）："}
                  </span>
                  <audio controls src={pendingAudioUrl} className="h-8 flex-1" />
                </div>
              )}

              {micHint && <p className="mb-2 text-xs text-amber-700">{micHint}</p>}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => void startRecording("part1")}
                  className={`inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                    recording && recordingTarget === "part1"
                      ? "animate-pulse border-rose-500 bg-rose-600 text-white"
                      : "border-gray-300 bg-white text-gray-800 hover:border-indigo-400 hover:text-indigo-700"
                  }`}
                >
                  {recording && recordingTarget === "part1" ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>{isEn ? "Stop" : "停止"}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4" />
                      <span className="hidden sm:inline">{isEn ? "Record" : "录音"}</span>
                    </>
                  )}
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && sendPart1Message()}
                  placeholder={
                    recording && recordingTarget === "part1"
                      ? isEn
                        ? "Recording your English..."
                        : "正在录音并识别你的英文..."
                      : isEn
                      ? "Speak with mic or type your own sentence..."
                      : "按左侧麦克风开口说，或用上方灵感词组织英文句子..."
                  }
                  className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 text-sm outline-none focus:border-indigo-500"
                />

                <button
                  onClick={() => void sendPart1Message()}
                  disabled={!input.trim() || sending}
                  className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  <span className="hidden sm:inline">{isEn ? "Send" : "发送"}</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================= TAB 2: PART 2 & 3 CUE CARDS ================= */}
      {activeTab === "part2" && (
        <div className="grid gap-4 lg:grid-cols-[290px_1fr]">
          {/* Cue Card Selector */}
          <aside className="rounded-2xl border border-gray-200 bg-[#f7f7f8] p-3.5 sm:p-4">
            <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-gray-500">
              {track === "pep9"
                ? isEn
                  ? "PEP Grade 9 Mini-Speech Cards"
                  : "人教九年级 · 短文陈述题卡"
                : isEn
                ? "IELTS Part 2 Cue Cards"
                : "雅思 Part 2 话题卡"}
            </h2>
            <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-2 lg:overflow-visible lg:pb-0">
              {trackCueCards.map((card) => (
                <button
                  key={card.id}
                  onClick={() => selectCueCard(card.id)}
                  className={`w-60 shrink-0 rounded-xl border p-3 text-left transition lg:w-full ${
                    card.id === currentCue.id
                      ? "border-indigo-500 bg-white shadow-sm"
                      : "border-gray-200 bg-white/75 hover:bg-white"
                  }`}
                >
                  <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                    {card.unitBadge}
                  </span>
                  <div className="mt-1.5 text-xs font-semibold text-gray-900">
                    {isEn ? card.titleEn : card.title}
                  </div>
                  <div className="mt-1 text-[11px] text-gray-500">
                    {isEn
                      ? `Prep ${card.prepSeconds}s · Speak ${card.speakTargetSeconds}s`
                      : `构思 ${card.prepSeconds}秒 · 陈述 ${card.speakTargetSeconds}秒`}
                  </div>
                </button>
              ))}
            </div>
          </aside>

          {/* Active Cue Card Studio */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  {currentCue.unitBadge}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => speak(currentCue.prompt)}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {isEn ? "Read Prompt" : "朗读题干"}
                  </button>
                  {cuePhase === "idle" && (
                    <button
                      onClick={() => {
                        setPrepLeft(currentCue.prepSeconds);
                        setCuePhase("prep");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {isEn ? "Start 60s Prep" : "开始 60 秒构思倒计时"}
                    </button>
                  )}
                  {cuePhase === "prep" && (
                    <button
                      onClick={() => {
                        setCuePhase("speaking");
                        setSpeakElapsed(0);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {isEn ? `Prep ${formatTimer(prepLeft)} · Speak Now →` : `构思中 ${formatTimer(prepLeft)} · 直接开讲 →`}
                    </button>
                  )}
                  {cuePhase === "speaking" && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 font-mono text-xs font-semibold text-rose-700">
                      <Clock className="h-3.5 w-3.5" />
                      {formatTimer(speakElapsed)} / {formatTimer(currentCue.speakTargetSeconds)}
                    </span>
                  )}
                </div>
              </div>

              <h2 className="font-serif text-lg font-bold text-gray-900">{currentCue.prompt}</h2>
              <p className="mt-1 text-xs text-gray-500">
                {isEn ? "You should say:" : "你的陈述应涵盖以下要点："}
              </p>
              <ul className="mt-2.5 space-y-1.5 pl-4 text-sm text-gray-700">
                {currentCue.bullets.map((b, i) => (
                  <li key={i} className="list-disc">
                    {b}
                  </li>
                ))}
              </ul>

              {/* Idea Bank Keywords */}
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-3">
                <span className="text-[11px] font-semibold text-amber-700">
                  {isEn ? "Key Phrases:" : "可用加分短语："}
                </span>
                {currentCue.ideaKeywords.map((kw, i) => (
                  <button
                    key={i}
                    onClick={() =>
                      setScratchpad((prev) => (prev.trim() ? `${prev.trim()} · ${kw}` : kw))
                    }
                    className="rounded-full border border-amber-200 bg-amber-50/50 px-2.5 py-0.5 text-[11px] text-amber-900 hover:bg-amber-100"
                  >
                    + {kw}
                  </button>
                ))}
              </div>
            </div>

            {/* Scratchpad + Recording Area */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <label className="mb-1.5 block text-xs font-semibold text-gray-700">
                  {isEn ? "Prep Scratchpad (Keywords Only)" : "60 秒构思草稿纸（只写关键词）"}
                </label>
                <textarea
                  rows={5}
                  value={scratchpad}
                  onChange={(e) => setScratchpad(e.target.value)}
                  placeholder={
                    isEn
                      ? "Jot 3–5 bullet keywords to structure your story..."
                      : "快速写下 3-5 个英文关键词：When / Where / Feeling / Result..."
                  }
                  className="w-full rounded-xl border border-gray-200 bg-[#f7f7f8] p-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-700">
                    {isEn ? "Your Speech Recording & Transcript" : "你的陈述录音与文本"}
                  </label>
                  <button
                    onClick={() => {
                      if (cuePhase === "idle" || cuePhase === "prep") {
                        setCuePhase("speaking");
                        setSpeakElapsed(0);
                      }
                      void startRecording("part2");
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      recording && recordingTarget === "part2"
                        ? "animate-pulse bg-rose-600 text-white"
                        : "bg-gray-900 text-white hover:bg-gray-800"
                    }`}
                  >
                    {recording && recordingTarget === "part2" ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        {isEn ? "Stop Recording" : "结束录音"}
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        {isEn ? "Record Speech" : "开始录音陈述"}
                      </>
                    )}
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={part2Transcript}
                  onChange={(e) => setPart2Transcript(e.target.value)}
                  placeholder={
                    isEn
                      ? "Your spoken English will appear here (or type/edit manually)..."
                      : "录音转写文本会显示在这里（若网络未转写，可直接输入你的陈述内容）..."
                  }
                  className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-indigo-500"
                />

                {part2AudioUrl && (
                  <audio controls src={part2AudioUrl} className="mt-2 h-9 w-full" />
                )}

                <button
                  onClick={() => void submitPart2Speech()}
                  disabled={!part2Transcript.trim() || part2Submitting}
                  className="mt-2.5 w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  {part2Submitting
                    ? isEn
                      ? "Scoring your speech..."
                      : "AI 考官评分中..."
                    : isEn
                    ? "Submit Speech for Band Score & Feedback"
                    : "提交陈述 · 获取三维评分与 Part 3 追问"}
                </button>
              </div>
            </div>

            {/* Part 2 Score Report + Part 3 Follow-up */}
            {part2Feedback && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-indigo-900">
                      {isEn ? "AI Examiner Evaluation" : "AI 考官三维评估报告"}
                    </h3>
                    {part2Fluency && (
                      <span className="rounded-full bg-white px-3 py-1 font-mono text-xs text-gray-700">
                        {part2Fluency.wordCount} words · {part2Fluency.wpm} WPM · {part2Fluency.fillerCount} fillers
                      </span>
                    )}
                  </div>

                  {part2Feedback.scores && (
                    <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[
                        { label: isEn ? "Overall" : "综合参考", val: part2Feedback.scores.overall },
                        { label: isEn ? "Fluency" : "流利度", val: part2Feedback.scores.fluency },
                        { label: isEn ? "Lexical" : "词汇丰富度", val: part2Feedback.scores.lexical },
                        { label: isEn ? "Grammar" : "语法准确度", val: part2Feedback.scores.grammar },
                      ].map((s) => (
                        <div key={s.label} className="rounded-xl border border-indigo-100 bg-white p-3 text-center">
                          <div className="text-[11px] text-gray-500">{s.label}</div>
                          <div className="mt-0.5 font-mono text-lg font-bold text-indigo-700">{s.val.toFixed(1)}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-sm leading-relaxed text-gray-800">{part2Feedback.tip}</p>
                  <div className="mt-3 rounded-xl bg-white p-3 font-serif text-sm text-gray-900">
                    <span className="font-sans text-xs font-semibold text-gray-400">
                      {isEn ? "High-Score Model Sentence: " : "高分示范句："}
                    </span>
                    {part2Feedback.upgradedExpression}
                  </div>
                </div>

                {/* Part 3 Deep Discussion */}
                <div className="rounded-2xl border border-violet-200 bg-white p-5 shadow-sm">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-700">
                      {isEn ? `Part 3 Deep Follow-up (${part3Idx + 1}/${currentCue.part3Questions.length})` : `Part 3 深度追问（${part3Idx + 1}/${currentCue.part3Questions.length}）`}
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => speak(currentCue.part3Questions[part3Idx])}
                        className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setPart3Idx((i) => (i + 1) % currentCue.part3Questions.length);
                          setPart3Input("");
                          setPart3Reply(null);
                        }}
                        className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        {isEn ? "Next Q" : "换一题"}
                      </button>
                    </div>
                  </div>
                  <p className="mb-3 font-serif text-base font-semibold text-gray-900">
                    {currentCue.part3Questions[part3Idx]}
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => void startRecording("part3")}
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                        recording && recordingTarget === "part3"
                          ? "border-rose-500 bg-rose-600 text-white"
                          : "border-gray-200 bg-white text-gray-700"
                      }`}
                    >
                      <Mic className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={part3Input}
                      onChange={(e) => setPart3Input(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && void submitPart3Answer()}
                      placeholder={isEn ? "Answer the Part 3 question..." : "尝试用正反对比或因果论证回答追问..."}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-violet-500"
                    />
                    <button
                      onClick={() => void submitPart3Answer()}
                      disabled={!part3Input.trim() || part3Sending}
                      className="h-10 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-40"
                    >
                      {part3Sending ? "..." : isEn ? "Reply" : "提交"}
                    </button>
                  </div>
                  {part3Reply && (
                    <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50/50 p-3 text-xs text-gray-800">
                      <p className="font-serif text-sm text-gray-900">{part3Reply.reply}</p>
                      {part3Reply.feedback && (
                        <p className="mt-1.5 text-violet-800">{part3Reply.feedback.tip}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 3: SHADOWING STUDIO ================= */}
      {activeTab === "shadowing" && currentShadow && (
        <div className="space-y-4">
          {handoff && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
              <span>
                {isEn
                  ? `Imported from Listening: "${handoff.title}" (${handoff.lines.length} lines)`
                  : `已从听力精听导入对话：「${handoff.title}」（共 ${handoff.lines.length} 句），可直接逐句跟读！`}
              </span>
              <button
                onClick={() => {
                  setHandoff(null);
                  setShadowIdx(0);
                  setShadowResult(null);
                  setShadowSpoken("");
                  setShadowAudioUrl(null);
                }}
                className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-medium text-sky-800 hover:bg-sky-100"
              >
                {isEn ? "Back to Built-in Pack" : "切回内置跟读句库"}
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                  {currentShadow.unitBadge}
                </span>
                <span className="text-xs font-medium text-gray-500">
                  {shadowIdx + 1} / {shadowingList.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="inline-flex overflow-hidden rounded-lg border border-gray-200 bg-[#f7f7f8] text-xs">
                  {[0.8, 0.92, 1.05].map((r) => (
                    <button
                      key={r}
                      onClick={() => setShadowRate(r)}
                      className={`px-2.5 py-1 font-mono ${shadowRate === r ? "bg-white font-semibold text-gray-900" : "text-gray-500"}`}
                    >
                      {r === 0.8 ? "0.8x" : r === 0.92 ? "1.0x" : "1.1x"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="font-serif text-xl leading-relaxed font-semibold text-gray-900 sm:text-2xl">
              {currentShadow.sentence}
            </p>
            {currentShadow.zh && (
              <p className="mt-2 text-sm text-gray-600">{currentShadow.zh}</p>
            )}
            <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-900">
              <strong>{isEn ? "Pronunciation Tip: " : "连读与语调提示："}</strong>
              {isEn ? currentShadow.tipEn : currentShadow.tip}
            </div>

            {/* Controls: Listen Native -> Record Yourself -> Score */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => speak(currentShadow.sentence, shadowRate)}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800 hover:border-indigo-400 hover:text-indigo-700"
              >
                <Play className="h-4 w-4" />
                {isEn ? "1. Play Native" : "1. 听原声示范"}
              </button>

              <button
                onClick={() => void startRecording("shadow")}
                className={`inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold transition ${
                  recording && recordingTarget === "shadow"
                    ? "animate-pulse bg-rose-600 text-white"
                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                }`}
              >
                {recording && recordingTarget === "shadow" ? (
                  <>
                    <Square className="h-4 w-4 fill-current" />
                    {isEn ? "Stop Recording" : "停止录音"}
                  </>
                ) : (
                  <>
                    <Waves className="h-4 w-4" />
                    {isEn ? "2. Record Shadowing" : "2. 录音跟读"}
                  </>
                )}
              </button>

              <button
                onClick={evaluateShadowing}
                disabled={!shadowSpoken.trim() && !shadowAudioUrl}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-gray-900 px-5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isEn ? "3. Check Match" : "3. 检测匹配度"}
              </button>
            </div>

            {micHint && <p className="mt-2.5 text-xs text-amber-700">{micHint}</p>}

            {/* Playback & Transcript Box */}
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-gray-200 bg-[#f7f7f8] p-3.5">
                <div className="mb-1.5 text-xs font-semibold text-gray-700">
                  {isEn ? "Your Voice Playback (Compare with Native)" : "回放自己的录音（与原声对比语调）"}
                </div>
                {shadowAudioUrl ? (
                  <audio controls src={shadowAudioUrl} className="h-9 w-full" />
                ) : (
                  <p className="text-xs text-gray-400">
                    {isEn ? "Record yourself above to hear your own voice." : "点击「录音跟读」后，这里会出现你的录音播放器。"}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-gray-200 bg-[#f7f7f8] p-3.5">
                <div className="mb-1.5 text-xs font-semibold text-gray-700">
                  {isEn ? "Recognized / Typed Text" : "识别到的跟读文本（可手动微调）"}
                </div>
                <input
                  type="text"
                  value={shadowSpoken}
                  onChange={(e) => setShadowSpoken(e.target.value)}
                  placeholder={isEn ? "Spoken words appear here..." : "跟读语音转写将显示在这里..."}
                  className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {shadowResult && (
              <div
                className={`mt-4 rounded-xl border p-4 text-xs ${
                  shadowResult.score >= 70
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                  <span>
                    {isEn
                      ? `Match Score: ${shadowResult.score}% · ${shadowResult.wpm} WPM`
                      : `跟读匹配度：${shadowResult.score}% · 语速 ${shadowResult.wpm} WPM`}
                  </span>
                  <span>
                    {shadowResult.score >= 70
                      ? isEn
                        ? "✓ Passed!"
                        : "✓ 本句达标！"
                      : isEn
                      ? "Aim for 70%+ — try once more!"
                      : "达到 70% 即算过关，再跟读一遍试试！"}
                  </span>
                </div>
                {shadowResult.missedWords.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span>{isEn ? "Missed / unclear words:" : "疑似漏读或模糊词："}</span>
                    {shadowResult.missedWords.slice(0, 8).map((w) => (
                      <span
                        key={w}
                        className="rounded-md bg-white px-2 py-0.5 font-mono text-rose-700 ring-1 ring-rose-200"
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Sentence Navigation */}
            <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4">
              <button
                onClick={() => {
                  setShadowIdx((i) => Math.max(0, i - 1));
                  setShadowSpoken("");
                  setShadowAudioUrl(null);
                  setShadowResult(null);
                }}
                disabled={shadowIdx === 0}
                className="rounded-lg border border-gray-200 px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >
                {isEn ? "← Previous" : "← 上一句"}
              </button>

              <button
                onClick={() => {
                  setShadowSpoken("");
                  setShadowAudioUrl(null);
                  setShadowResult(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isEn ? "Retry" : "重录本句"}
              </button>

              <button
                onClick={() => {
                  setShadowIdx((i) => Math.min(shadowingList.length - 1, i + 1));
                  setShadowSpoken("");
                  setShadowAudioUrl(null);
                  setShadowResult(null);
                }}
                disabled={shadowIdx >= shadowingList.length - 1}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                {isEn ? "Next Sentence →" : "下一句 →"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
