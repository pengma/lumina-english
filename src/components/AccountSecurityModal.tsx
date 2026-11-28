"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Lock, ShieldAlert, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const PRESET_QUESTIONS = [
  "你的出生城市是哪里？",
  "你印象最深的老师姓什么？",
  "你最喜欢的一本书或电影名称？",
  "你的幸运数字或纪念日是什么？",
  "自定义密保问题...",
];

interface AccountSecurityModalProps {
  open: boolean;
  forcedReset?: boolean;
  onClose: () => void;
  onPasswordChanged?: () => void;
}

export function AccountSecurityModal({
  open,
  forcedReset = false,
  onClose,
  onPasswordChanged,
}: AccountSecurityModalProps) {
  const [tab, setTab] = useState<"password" | "security">("password");

  // 修改密码
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState("");
  const [pwdSuccess, setPwdSuccess] = useState("");

  // 密保设置
  const [hasSecurity, setHasSecurity] = useState<boolean | null>(null);
  const [questionPreset, setQuestionPreset] = useState(PRESET_QUESTIONS[0]);
  const [customQuestion, setCustomQuestion] = useState("");
  const [secAnswer, setSecAnswer] = useState("");
  const [secSaving, setSecSaving] = useState(false);
  const [secError, setSecError] = useState("");
  const [secSuccess, setSecSuccess] = useState("");

  useEffect(() => {
    if (!open) return;
    setPwdError("");
    setPwdSuccess("");
    setSecError("");
    setSecSuccess("");
    if (forcedReset) {
      setTab("password");
      return;
    }

    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const sessionRes = supabase ? await supabase.auth.getSession() : null;
        const token = sessionRes?.data.session?.access_token;
        const res = await fetch("/api/auth/security-question", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok || !active) return;
        const json = await res.json();
        setHasSecurity(Boolean(json.hasSecurityQuestion));
        if (json.securityQuestion) {
          if (PRESET_QUESTIONS.includes(json.securityQuestion)) {
            setQuestionPreset(json.securityQuestion);
          } else {
            setQuestionPreset("自定义密保问题...");
            setCustomQuestion(json.securityQuestion);
          }
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [open, forcedReset]);

  if (!open) return null;

  const activeSecurityQuestion =
    questionPreset === "自定义密保问题..." ? customQuestion.trim() : questionPreset;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError("");
    setPwdSuccess("");

    if (!forcedReset && !currentPassword) {
      setPwdError("请输入当前密码");
      return;
    }
    if (!/^[A-Za-z0-9]{6,}$/.test(newPassword)) {
      setPwdError("新密码仅允许纯数字或字母与数字组合，且至少 6 位");
      return;
    }
    if (forcedReset && newPassword === "888888") {
      setPwdError("新密码不能仍为初始重置密码 888888");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdError("两次输入的新密码不一致");
      return;
    }

    setPwdSaving(true);
    try {
      const supabase = createClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const token = sessionRes?.data.session?.access_token;

      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          currentPassword: forcedReset ? undefined : currentPassword,
          newPassword,
          confirmNewPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "修改密码失败");

      if (supabase) {
        await supabase.auth.refreshSession();
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPwdSuccess("密码修改成功！");
      onPasswordChanged?.();
      if (forcedReset) {
        onClose();
      }
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : "修改密码失败");
    } finally {
      setPwdSaving(false);
    }
  };

  const handleSecuritySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError("");
    setSecSuccess("");

    if (activeSecurityQuestion.length < 2) {
      setSecError("请设置至少 2 个字的密保问题");
      return;
    }
    if (!secAnswer.trim()) {
      setSecError("请输入新的密保答案");
      return;
    }

    setSecSaving(true);
    try {
      const supabase = createClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const token = sessionRes?.data.session?.access_token;

      const res = await fetch("/api/auth/security-question", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          securityQuestion: activeSecurityQuestion,
          securityAnswer: secAnswer.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "保存密保失败");

      setHasSecurity(true);
      setSecAnswer("");
      setSecSuccess("密保问题与答案已更新，后续可通过「忘记密码」自助找回。");
    } catch (err) {
      setSecError(err instanceof Error ? err.message : "保存密保失败");
    } finally {
      setSecSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/40 px-4 backdrop-blur-[1px]"
      onClick={() => {
        if (!forcedReset) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                forcedReset ? "bg-amber-50 text-amber-600" : "bg-indigo-50 text-indigo-600"
              }`}
            >
              {forcedReset ? <ShieldAlert className="h-5 w-5" /> : <KeyRound className="h-4 w-4" />}
            </div>
            <div>
              <h3 className="text-base font-semibold text-gray-900">
                {forcedReset ? "首次登录请重设密码" : "账号安全设置"}
              </h3>
              <p className="text-xs text-gray-500">
                {forcedReset
                  ? "你的密码已被管理员重置为 888888，请立即设置新密码后再继续使用。"
                  : "可随时修改登录密码或更新密保问题与答案。"}
              </p>
            </div>
          </div>

          {!forcedReset && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {!forcedReset && (
          <div className="mb-4 grid grid-cols-2 rounded-lg border border-gray-200 bg-[#f7f7f8] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab("password")}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${
                tab === "password" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              修改密码
            </button>
            <button
              type="button"
              onClick={() => setTab("security")}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 transition ${
                tab === "security" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              密保设置
            </button>
          </div>
        )}

        {tab === "password" || forcedReset ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            {!forcedReset && (
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-700">当前密码</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="请输入当前正在使用的密码"
                  className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">
                新密码（纯数字或字母数字组合，至少 6 位）
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={forcedReset ? "请设置不同于 888888 的新密码" : "请输入新密码"}
                className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-indigo-500"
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
                className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            {pwdError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {pwdError}
              </div>
            )}
            {pwdSuccess && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {pwdSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={pwdSaving}
              className="h-9 w-full rounded-lg bg-gray-900 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {pwdSaving ? "提交中..." : forcedReset ? "确认设置新密码并继续" : "保存新密码"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSecuritySubmit} className="space-y-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-gray-700">当前密保状态</span>
              {hasSecurity !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    hasSecurity ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {hasSecurity ? "已设置密保" : "尚未设置"}
                </span>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">密保问题</label>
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
                placeholder="请输入自定义密保问题"
                className="h-9 w-full rounded-lg border border-gray-200 px-3 text-xs outline-none focus:border-indigo-500"
              />
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-gray-700">新的密保答案</label>
              <input
                type="text"
                required
                maxLength={50}
                value={secAnswer}
                onChange={(e) => setSecAnswer(e.target.value)}
                placeholder="请输入新的密保答案（不区分大小写）"
                className="h-9 w-full rounded-lg border border-gray-200 px-3 text-xs outline-none focus:border-indigo-500"
              />
            </div>

            {secError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {secError}
              </div>
            )}
            {secSuccess && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                {secSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={secSaving}
              className="h-9 w-full rounded-lg bg-gray-900 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
            >
              {secSaving ? "保存中..." : hasSecurity ? "更新密保问题与答案" : "立即设置密保"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
