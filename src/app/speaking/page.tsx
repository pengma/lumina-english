"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Mic, Send, Volume2, Sparkles } from "lucide-react";
import { SPEAKING_SCENARIOS } from "@/data/modules";
import { speakEnglish, stopSpeaking } from "@/lib/speech";
import { useLearning } from "@/context/LearningContext";

interface ChatMessage {
  role: "ai" | "user";
  text: string;
  feedback?: {
    clarity: string;
    tip: string;
    upgradedExpression: string;
  };
}

export default function SpeakingPage() {
  const { stage, uiLang, activeXiaoxueGrade, setSpeakingDone, setSpeakingStarted } = useLearning();
  const isEn = uiLang === "en";
  const [scenarioId, setScenarioId] = useState<string>(SPEAKING_SCENARIOS[0].id);
  const [customTopic, setCustomTopic] = useState("");
  const [activeFreeTopic, setActiveFreeTopic] = useState("");
  const isFreeMode = scenarioId === "free-custom";
  const scenario = SPEAKING_SCENARIOS.find((s) => s.id === scenarioId) ?? SPEAKING_SCENARIOS[0];

  const [messages, setMessages] = useState<ChatMessage[]>([{ role: "ai", text: scenario.opening }]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [listeningMic, setListeningMic] = useState(false);
  const [micHint, setMicHint] = useState("");
  const [activeModel, setActiveModel] = useState<string | null>(null);
  const speakActiveRef = useRef(false);
  const speakTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopReplySpeech = useCallback(() => {
    if (speakTimerRef.current) {
      clearTimeout(speakTimerRef.current);
      speakTimerRef.current = null;
    }
    speakActiveRef.current = false;
    stopSpeaking();
  }, []);

  useEffect(() => {
    return () => {
      stopReplySpeech();
    };
  }, [stopReplySpeech]);

  const speak = (text: string) => {
    stopReplySpeech();
    const trimmed = text.trim();
    if (!trimmed) return;

    const chunks: string[] = [];
    if (trimmed.length <= 260) {
      chunks.push(trimmed);
    } else {
      const sentences = trimmed
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const s of sentences) {
        if (s.length <= 260) {
          chunks.push(s);
        } else {
          const parts = s.match(/[^,;]+[,;]?/g) || [s];
          for (const pt of parts) {
            const clean = pt.trim();
            if (clean) chunks.push(clean);
          }
        }
      }
    }
    if (chunks.length === 0) return;

    const accent = stage === "ielts" ? "en-GB" : "en-US";
    speakActiveRef.current = true;

    const playChunk = (idx: number) => {
      if (!speakActiveRef.current || idx >= chunks.length) {
        speakActiveRef.current = false;
        return;
      }
      speakEnglish(chunks[idx], accent, {
        rate: 0.98,
        onEnd: () => {
          if (!speakActiveRef.current) return;
          speakTimerRef.current = setTimeout(() => {
            playChunk(idx + 1);
          }, 220);
        },
      });
    };
    playChunk(0);
  };

  const startFreeChat = (topicInput?: string) => {
    stopReplySpeech();
    const topic = (topicInput ?? customTopic).trim();
    setActiveFreeTopic(topic);
    setScenarioId("free-custom");
    const opening = !topic
      ? "Hi! Let's have a free English conversation. What would you like to talk about today?"
      : `Sure! Let's practice "${topic}". Go ahead and say your first sentence in English!`;
    setMessages([{ role: "ai", text: opening }]);
    setInput("");
  };

  const switchScenario = (id: string) => {
    stopReplySpeech();
    const next = SPEAKING_SCENARIOS.find((s) => s.id === id) ?? SPEAKING_SCENARIOS[0];
    setScenarioId(next.id);
    setMessages([{ role: "ai", text: next.opening }]);
    setInput("");
  };

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;

    const nextHistory = messages.map((m) => ({
      role: m.role === "ai" ? ("assistant" as const) : ("user" as const),
      content: m.text,
    }));

    setSpeakingStarted();
    setInput("");
    setSending(true);
    setMessages((prev) => [...prev, { role: "user", text: content }]);

    try {
      const res = await fetch("/api/ai/speaking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: content,
          history: nextHistory,
          stage,
          scenarioTitle: isFreeMode ? activeFreeTopic || "自由英文对话" : scenario.title,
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
              ? `AI connection failed: ${data.error || "Please check your API key in .env.local"}`
              : `连接 AI 失败：${data.error || "请检查 .env.local 中的密钥配置"}`,
          },
        ]);
        return;
      }
      if (data.mode === "live" && data.model) {
        setActiveModel(data.model);
      } else if (data.mode === "demo") {
        setActiveModel("__demo__");
      }
      setMessages((prev) => [
        ...prev,
        { role: "ai", text: data.reply, feedback: data.feedback },
      ]);
      setSpeakingDone(true);
      speak(data.reply);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          text: isEn
            ? "Network error: unable to reach the AI speaking partner. Please try again."
            : "网络异常：暂时无法连接 AI 口语伙伴，请稍后重试。",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const startVoiceInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRec) {
      alert(
        isEn
          ? "Voice recognition is not supported in this browser. Please type or use Chrome/Safari."
          : "当前浏览器暂不支持麦克风语音识别，请直接打字或使用 Chrome/Safari。"
      );
      return;
    }

    setMicHint("");
    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    setListeningMic(true);
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) setInput(transcript);
      setListeningMic(false);
    };
    rec.onerror = (e: any) => {
      setListeningMic(false);
      if (e?.error === "network") {
        setMicHint(
          isEn
            ? "Cannot reach online speech recognition. Try Safari dictation or type your reply."
            : "当前网络无法连接浏览器在线语音识别，建议改用 Safari 听写或直接打字输入。"
        );
      } else if (e?.error === "not-allowed") {
        setMicHint(
          isEn
            ? "Please allow microphone access in your browser settings."
            : "请先在浏览器中允许使用麦克风权限。"
        );
      }
    };
    rec.onend = () => setListeningMic(false);
    rec.start();
  };

  const freeTopicDisplay = activeFreeTopic || (isEn ? "Free English Conversation" : "自由英文对话");

  return (
    <div className="flex min-h-full flex-col lg:grid lg:h-full lg:grid-cols-[280px_1fr]">
      {/* Left: Scenario Picker */}
      <aside className="shrink-0 border-b border-gray-200 bg-[#f7f7f8] p-4 sm:p-5 lg:overflow-y-auto lg:border-r lg:border-b-0">
        <Link
          href="/"
          className="mb-3 inline-block rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 lg:mb-4"
        >
          {isEn ? "← Dashboard" : "← 返回首页"}
        </Link>
        <h2 className="mb-1 text-sm font-semibold text-gray-900">{isEn ? "Scenarios" : "选择情景对话"}</h2>
        <p className="mb-3 text-xs text-gray-500 lg:mb-4">
          {isEn ? "Preset scenes, free chat, or custom topics" : "支持固定情景、自由话题与自定义场景"}
        </p>

        <div className="mb-3 rounded-xl border border-indigo-200 bg-white p-3 shadow-sm">
          <button
            onClick={() => startFreeChat(customTopic)}
            className={`w-full text-left ${isFreeMode ? "text-indigo-700" : "text-gray-900"}`}
          >
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
              {isEn ? "✨ Free Chat" : "✨ 自由对话"}
            </span>
            <div className="mt-1.5 text-xs font-semibold">
              {isEn ? "Free / Custom Topic" : "自由 / 自定义情景对话"}
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-gray-500">
              {isEn
                ? "Leave blank for open chat, or enter any topic you want to practice."
                : "可留空直接自由聊天，或输入任意想练习的场景。"}
            </p>
          </button>
          <div className="mt-2.5 flex gap-1.5">
            <input
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && startFreeChat()}
              placeholder={isEn ? "e.g. Ordering food / Movies" : "如：餐厅点餐 / 聊电影"}
              className="h-8 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-xs outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => startFreeChat()}
              className="h-8 shrink-0 rounded-lg bg-indigo-600 px-2.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              {isEn ? "Start" : "开始"}
            </button>
          </div>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1 lg:block lg:space-y-2.5 lg:overflow-visible lg:pb-0">
          {SPEAKING_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              onClick={() => switchScenario(sc.id)}
              className={`w-56 shrink-0 rounded-xl border p-3 text-left transition sm:w-64 lg:w-full lg:p-3.5 ${
                sc.id === scenario.id
                  ? "border-indigo-500 bg-white shadow-sm"
                  : "border-gray-200 bg-white/70 hover:bg-white"
              }`}
            >
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600">
                {sc.stage === "xiaoxue"
                  ? isEn
                    ? "Primary"
                    : "小学口语"
                  : sc.stage === "ielts"
                  ? isEn
                    ? "IELTS Speaking"
                    : "雅思口语"
                  : isEn
                  ? "Middle School"
                  : "初中听说"}
              </span>
              <div className="mt-1.5 text-xs font-semibold text-gray-900">{isEn ? sc.titleEn || sc.title : sc.title}</div>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-gray-500 lg:line-clamp-none">{isEn ? sc.descriptionEn || sc.description : sc.description}</p>
            </button>
          ))}
        </div>
      </aside>

      {/* Right: Chat Area */}
      <section className="flex min-h-[60dvh] flex-1 flex-col bg-white lg:h-full lg:min-h-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-4 py-3 sm:px-6 sm:py-4">
          <div>
            <div className="text-xs font-medium text-indigo-600">
              {isFreeMode ? (isEn ? "AI Free Conversation Partner" : "AI 自由英语对话伙伴") : isEn ? scenario.roleEn || scenario.role : scenario.role}
            </div>
            <h1 className="text-base font-semibold text-gray-900">
              {isFreeMode ? freeTopicDisplay : isEn ? scenario.titleEn || scenario.title : scenario.title}
            </h1>
          </div>
          {activeModel && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              {activeModel === "__demo__"
                ? isEn
                  ? "Local Demo Mode"
                  : "本地演示模式"
                : isEn
                ? `Connected: ${activeModel}`
                : `已连接：${activeModel}`}
            </span>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-6">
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
                      className="shrink-0 rounded-full border border-gray-200 bg-white p-1 text-gray-600 hover:text-indigo-600"
                      title={isEn ? "Read aloud" : "朗读回复"}
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {m.feedback && (
                <div className="mt-2 max-w-xl rounded-xl border border-indigo-100 bg-indigo-50/50 p-3.5 text-xs text-gray-700">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-indigo-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    {isEn ? `AI Polish (${m.feedback.clarity})` : `AI 表达润色建议（${m.feedback.clarity}）`}
                  </div>
                  <p className="leading-relaxed">{m.feedback.tip}</p>
                  <div className="mt-2 rounded-lg bg-white px-3 py-2 font-serif text-gray-800">
                    <span className="font-sans text-[11px] font-semibold text-gray-400">
                      {isEn ? "Natural Expression: " : "地道表达参考："}
                    </span>
                    {m.feedback.upgradedExpression}
                  </div>
                </div>
              )}
            </div>
          ))}

          {sending && (
            <div className="flex items-start">
              <div className="inline-flex items-center gap-2 rounded-2xl border border-gray-200 bg-[#f7f7f8] px-4 py-3 text-sm text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                <span>{isEn ? "AI is thinking..." : "AI 正在思考中..."}</span>
              </div>
            </div>
          )}
        </div>

        {/* Quick Hints & Input */}
        <div className="border-t border-gray-200 bg-[#f7f7f8] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
          {!isFreeMode && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {scenario.hints.map((h, idx) => (
                <button
                  key={idx}
                  onClick={() => sendMessage(h)}
                  className="rounded-full border border-gray-200 bg-white px-3 py-1 text-xs text-gray-600 hover:border-indigo-400 hover:text-indigo-600"
                >
                  {isEn ? `Hint ${idx + 1}` : `参考句 ${idx + 1}`}
                </button>
              ))}
            </div>
          )}

          {micHint && (
            <p className="mb-2 text-xs text-amber-700">{micHint}</p>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={startVoiceInput}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition ${
                listeningMic
                  ? "border-rose-500 bg-rose-50 text-rose-600"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
              title={isEn ? "Voice input" : "点击语音输入"}
            >
              <Mic className="h-4 w-4" />
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              placeholder={
                listeningMic
                  ? isEn
                    ? "Listening to your English..."
                    : "正在聆听你的英文发言..."
                  : isEn
                  ? "Reply in English (Enter to send or tap mic)"
                  : "用英文回答（支持回车发送或点击左侧麦克风）"
              }
              className="h-10 flex-1 rounded-xl border border-gray-200 bg-white px-3.5 text-sm outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => sendMessage()}
              disabled={!input.trim() || sending}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40"
            >
              {sending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {isEn ? "Sending..." : "思考中..."}
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  {isEn ? "Send" : "发送"}
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
