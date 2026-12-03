"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { usernameToInternalEmail } from "@/lib/username-auth";
import { useLearning } from "@/context/LearningContext";

const PRESET_QUESTIONS = [
  "你的出生城市是哪里？",
  "你印象最深的老师姓什么？",
  "你最喜欢的一本书或电影名称？",
  "你的幸运数字或纪念日是什么？",
  "自定义密保问题...",
];

export default function LoginPage() {
  const router = useRouter();
  const { user, authLoading } = useLearning();
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // 注册密保字段
  const [questionPreset, setQuestionPreset] = useState(PRESET_QUESTIONS[0]);
  const [customQuestion, setCustomQuestion] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");

  // 找回密码状态
  const [resetQuestion, setResetQuestion] = useState("");
  const [resetAnswer, setResetAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [guidedFromLogin, setGuidedFromLogin] = useState(false);

  const supabase = createClient();

  useEffect(() => {
    if (!authLoading && user) {
      router.replace("/");
    }
  }, [authLoading, user, router]);

  const activeSecurityQuestion =
    questionPreset === "自定义密保问题..." ? customQuestion.trim() : questionPreset;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");

    const cleanName = username.trim();
    if (cleanName.length < 2 || cleanName.length > 30) {
      setError("用户名长度需在 2 到 30 个字符之间");
      return;
    }
    if (/[\s@]/.test(cleanName)) {
      setError("用户名不能包含空格或 @ 符号");
      return;
    }

    if (mode === "reset") {
      setLoading(true);
      try {
        if (!resetQuestion) {
          const res = await fetch("/api/auth/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ step: "question", username: cleanName }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "查询密保问题失败");
          setResetQuestion(data.securityQuestion);
          return;
        }

        if (!resetAnswer.trim()) {
          throw new Error("请输入密保答案");
        }
        if (!/^[A-Za-z0-9]{6,}$/.test(newPassword)) {
          throw new Error("新密码仅允许纯数字或字母与数字组合，至少 6 位");
        }
        if (newPassword !== confirmNewPassword) {
          throw new Error("两次输入的新密码不一致");
        }

        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            step: "reset",
            username: cleanName,
            securityAnswer: resetAnswer.trim(),
            newPassword,
            confirmNewPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "重置密码失败");

        setMode("login");
        setPassword("");
        setResetQuestion("");
        setResetAnswer("");
        setNewPassword("");
        setConfirmNewPassword("");
        setNotice("密码已重置成功，请使用新密码登录。");
      } catch (err) {
        setError(err instanceof Error ? err.message : "重置失败，请重试");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!/^[A-Za-z0-9]{6,}$/.test(password)) {
      setError("密码允许纯数字或字母数字组合，至少 6 位");
      return;
    }

    if (!supabase) {
      setError("尚未在 .env.local 配置真实的 Supabase 连接信息。");
      return;
    }

    setLoading(true);
    try {
      const internalEmail = usernameToInternalEmail(cleanName);

      if (mode === "signup") {
        if (password !== confirmPassword) {
          setError("两次输入的密码不一致，请检查后再试");
          setLoading(false);
          return;
        }
        if (activeSecurityQuestion.length < 2) {
          setError("请设置至少 2 个字的密保问题");
          setLoading(false);
          return;
        }
        if (!securityAnswer.trim()) {
          setError("请填写密保答案，用于忘记密码时自助找回");
          setLoading(false);
          return;
        }

        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: cleanName,
            password,
            confirmPassword,
            securityQuestion: activeSecurityQuestion,
            securityAnswer: securityAnswer.trim(),
          }),
        });
        const result = await res.json();
        if (!res.ok) {
          throw new Error(result.error || "注册失败");
        }
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: internalEmail,
        password,
      });

      if (signInErr) {
        if (signInErr.message.toLowerCase().includes("invalid login")) {
          if (mode === "login") {
            try {
              const checkRes = await fetch("/api/auth/check-username", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username: cleanName }),
              });
              if (checkRes.ok) {
                const checkData = (await checkRes.json()) as { exists?: boolean | null };
                if (checkData.exists === false) {
                  setGuidedFromLogin(true);
                  setMode("signup");
                  setConfirmPassword("");
                  setError("");
                  setNotice("该用户名不存在，请先注册。已保留刚才输入的用户名和密码，只需再输入第二次密码并设置密保即可。");
                  return;
                }
              }
            } catch {
              // 检查接口异常时回退为通用提示
            }
          }
          throw new Error("用户名或密码错误");
        }
        throw signInErr;
      }

      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "操作失败，请重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/45 to-emerald-50/35 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white/95 p-8 shadow-lg shadow-slate-200/60 backdrop-blur">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 font-serif text-lg font-bold text-white shadow-md shadow-indigo-500/25">
            L
          </div>
          <h1 className="text-xl font-semibold text-gray-900">
            {mode === "login"
              ? "登录 Lumina English"
              : mode === "signup"
              ? "注册新账号"
              : "密保找回密码"}
          </h1>
          <p className="mt-1 text-xs text-gray-500">
            {mode === "reset"
              ? "验证注册时设置的密保问题即可自助重设新密码。"
              : "请使用用户名和密码登录后开始学习，所有进度将自动同步至云端账号。"}
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-lg border border-gray-200 bg-[#f7f7f8] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setGuidedFromLogin(false);
              setError("");
              setNotice("");
              setResetQuestion("");
            }}
            className={`rounded-md py-1.5 transition ${
              mode === "login" || mode === "reset"
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-500"
            }`}
          >
            账号登录
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setGuidedFromLogin(false);
              setError("");
              setNotice("");
              setResetQuestion("");
            }}
            className={`rounded-md py-1.5 transition ${
              mode === "signup" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
            }`}
          >
            注册账号
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && guidedFromLogin ? (
            <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-xs">
              <div className="space-y-0.5">
                <div className="font-medium text-gray-900">用户名：{username.trim()}</div>
                <div className="text-gray-500">首次密码已保留，只需输入第二次密码和密保</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGuidedFromLogin(false);
                  setNotice("");
                }}
                className="shrink-0 font-medium text-indigo-600 hover:underline"
              >
                修改
              </button>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-gray-700">
                用户名（支持中文、英文、数字，2-30 位）
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={30}
                disabled={mode === "reset" && Boolean(resetQuestion)}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="例如：小明、xiaoming 或 mark"
                className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-indigo-500 disabled:bg-gray-50 disabled:text-gray-500"
              />
            </div>
          )}

          {mode !== "reset" ? (
            <>
              {!(mode === "signup" && guidedFromLogin) && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="block text-xs font-medium text-gray-700">
                      密码（纯数字或字母数字组合，至少 6 位）
                    </label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode("reset");
                          setGuidedFromLogin(false);
                          setError("");
                          setNotice("");
                          setResetQuestion("");
                          setResetAnswer("");
                          setNewPassword("");
                          setConfirmNewPassword("");
                        }}
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        忘记密码？
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="例如：123456 或 abc123"
                    className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              {mode === "signup" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-gray-700">确认密码</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="请再次输入相同密码"
                      className="h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-gray-200 bg-[#f7f7f8] p-3.5">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">
                        密保问题（用于忘记密码时找回）
                      </label>
                      <select
                        value={questionPreset}
                        onChange={(e) => setQuestionPreset(e.target.value)}
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-800 outline-none focus:border-indigo-500"
                      >
                        {PRESET_QUESTIONS.map((q) => (
                          <option key={q} value={q}>
                            {q}
                          </option>
                        ))}
                      </select>
                    </div>

                    {questionPreset === "自定义密保问题..." && (
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        value={customQuestion}
                        onChange={(e) => setCustomQuestion(e.target.value)}
                        placeholder="请输入你的自定义密保问题"
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs outline-none focus:border-indigo-500"
                      />
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">密保答案</label>
                      <input
                        type="text"
                        required
                        maxLength={50}
                        value={securityAnswer}
                        onChange={(e) => setSecurityAnswer(e.target.value)}
                        placeholder="请牢记你的密保答案（不区分大小写）"
                        className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-xs outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </>
              )}
            </>
          ) : (
            resetQuestion && (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                <div>
                  <div className="text-[11px] font-medium text-indigo-700">你的密保问题</div>
                  <div className="mt-0.5 text-sm font-semibold text-gray-900">{resetQuestion}</div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">密保答案</label>
                  <input
                    type="text"
                    required
                    value={resetAnswer}
                    onChange={(e) => setResetAnswer(e.target.value)}
                    placeholder="请输入注册时填写的密保答案"
                    className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">
                    设置新密码（至少 6 位数字或字母组合）
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="请输入新密码"
                    className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700">确认新密码</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="请再次输入新密码"
                    className="h-9 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )
          )}

          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {notice}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-10 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
          >
            {loading
              ? "处理中..."
              : mode === "login"
              ? "登录"
              : mode === "signup"
              ? "注册并直接登录"
              : resetQuestion
              ? "验证密保并重置密码"
              : "下一步：获取密保问题"}
          </button>

          {mode === "reset" && (
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
                setResetQuestion("");
              }}
              className="w-full text-center text-xs text-gray-500 hover:text-gray-800"
            >
              返回账号登录
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
