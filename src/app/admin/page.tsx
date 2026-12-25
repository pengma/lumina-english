"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  CalendarCheck2,
  CalendarDays,
  RefreshCw,
  Search,
  ShieldCheck,
  KeyRound,
  AlertTriangle,
  Gift,
  Heart,
  Volume2,
  X,
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { formatAdminModuleName, localizeApiError } from "@/lib/i18n";
import { getRewardProgress, type ParentCheer, type ParentRewardGoal } from "@/lib/motivation";
import { createClient } from "@/lib/supabase/client";
import { isAdminUser } from "@/lib/username-auth";

interface AdminUserRow {
  id: string;
  username: string;
  createdAt: string;
  lastSignInAt: string | null;
  totalFullDays?: number;
  rewardGoal?: ParentRewardGoal | null;
  latestCheer?: ParentCheer | null;
  frozenDatesCount?: number;
}

interface DailyCheckInUser {
  userId: string;
  username: string;
  completedCount: number;
  isFull: boolean;
  modules: string[];
}

interface DailyCheckInRow {
  date: string;
  count: number;
  fullCount: number;
  users: DailyCheckInUser[];
}

interface AdminOverviewData {
  totalUsers: number;
  todayCheckInCount: number;
  todayFullCount?: number;
  users: AdminUserRow[];
  dailyCheckIns: DailyCheckInRow[];
}

function formatDateParts(iso: string | null, isEn: boolean): { date: string; time?: string } {
  if (!iso) return { date: isEn ? "Never" : "尚未登录" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso };
  const date = d.toLocaleDateString(isEn ? "en-US" : "zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const time = d.toLocaleTimeString(isEn ? "en-US" : "zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return { date, time };
}

function formatDateTime(iso: string | null, isEn: boolean): string {
  if (!iso) return isEn ? "Never" : "尚未登录";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(isEn ? "en-US" : "zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function AdminPage() {
  const router = useRouter();
  const { user, authLoading, uiLang } = useLearning();
  const isEn = uiLang === "en";
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const [hasSecurity, setHasSecurity] = useState<boolean | null>(null);
  const [secQuestion, setSecQuestion] = useState("");
  const [secAnswer, setSecAnswer] = useState("");
  const [secSaving, setSecSaving] = useState(false);
  const [secMsg, setSecMsg] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<AdminUserRow | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState("");
  const [motivationTarget, setMotivationTarget] = useState<AdminUserRow | null>(null);
  const [rewardTitle, setRewardTitle] = useState("");
  const [rewardDays, setRewardDays] = useState(7);
  const [cheerText, setCheerText] = useState("");
  const [motivationSaving, setMotivationSaving] = useState(false);
  const [motivationFeedback, setMotivationFeedback] = useState("");
  const [showSpeechProviderBadge, setShowSpeechProviderBadge] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState("");

  const allowed = Boolean(user?.isAdmin);

  useEffect(() => {
    if (!authLoading && user && !allowed) {
      router.replace("/");
    }
  }, [authLoading, user, allowed, router]);

  const loadOverview = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const supabase = createClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const token = sessionRes?.data.session?.access_token;
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const [res, secRes, settingsRes] = await Promise.all([
        fetch("/api/admin/overview", { headers }),
        fetch("/api/auth/security-question", { headers }),
        fetch("/api/admin/settings", { headers, cache: "no-store" }),
      ]);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(localizeApiError(json.error, uiLang, "Failed to load admin data", "加载管理员数据失败"));
      }
      setData(json as AdminOverviewData);
      if (secRes.ok) {
        const secJson = await secRes.json();
        setHasSecurity(Boolean(secJson.hasSecurityQuestion));
        if (secJson.securityQuestion) setSecQuestion(secJson.securityQuestion);
      }
      if (settingsRes.ok) {
        const settingsJson = await settingsRes.json();
        setShowSpeechProviderBadge(Boolean(settingsJson.showSpeechProviderBadge));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? "Failed to load admin data" : "加载管理员数据失败");
    } finally {
      setLoading(false);
    }
  }, [allowed, isEn, uiLang]);

  useEffect(() => {
    if (!authLoading) {
      void loadOverview();
    }
  }, [authLoading, loadOverview]);

  const handleSaveSecurity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg("");
    if (!secQuestion.trim() || !secAnswer.trim()) return;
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
          securityQuestion: secQuestion.trim(),
          securityAnswer: secAnswer.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(localizeApiError(json.error, uiLang, "Save failed", "保存失败"));
      setHasSecurity(true);
      setSecAnswer("");
      setSecMsg(
        isEn
          ? "Security question saved. You can now use it to recover your password."
          : "密保已保存成功，后续可通过「忘记密码」自助找回。"
      );
    } catch (err) {
      setSecMsg(err instanceof Error ? err.message : isEn ? "Save failed" : "保存失败");
    } finally {
      setSecSaving(false);
    }
  };

  const handleToggleSpeechProviderBadge = async () => {
    if (settingsSaving) return;
    const nextVal = !showSpeechProviderBadge;
    setSettingsSaving(true);
    setSettingsMsg("");
    try {
      const supabase = createClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const token = sessionRes?.data.session?.access_token;
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ showSpeechProviderBadge: nextVal }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(localizeApiError(json.error, uiLang, "Failed to save setting", "保存全局设置失败"));
      }
      const saved = Boolean(json.settings?.showSpeechProviderBadge);
      setShowSpeechProviderBadge(saved);
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("lumina:app-settings-changed", {
            detail: { showSpeechProviderBadge: saved },
          })
        );
      }
      setSettingsMsg(
        saved
          ? isEn
            ? "Enabled for all users. Other accounts will see the badge after refreshing."
            : "已对全员开启，其他账号刷新网页后即可看到当前发音供应商浮标。"
          : isEn
          ? "Disabled for all users. Other accounts will hide the badge after refreshing."
          : "已对全员关闭，其他账号刷新网页后将隐藏该浮标。"
      );
    } catch (err) {
      setSettingsMsg(err instanceof Error ? err.message : isEn ? "Failed to save setting" : "保存全局设置失败");
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleConfirmResetPassword = async () => {
    if (!confirmTarget) return;
    const targetUser = confirmTarget;
    setResettingId(targetUser.id);
    setResetNotice("");
    setError("");
    try {
      const supabase = createClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const token = sessionRes?.data.session?.access_token;
      const res = await fetch("/api/admin/reset-user-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId: targetUser.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(localizeApiError(json.error, uiLang, "Password reset failed", "重置密码失败"));
      setResetNotice(
        isEn
          ? `Password for "${targetUser.username}" has been reset to 888888`
          : `已将用户「${targetUser.username}」的密码重置为 888888`
      );
      setConfirmTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? "Password reset failed" : "重置密码失败");
      setConfirmTarget(null);
    } finally {
      setResettingId(null);
    }
  };

  const openMotivationModal = (u: AdminUserRow) => {
    setMotivationTarget(u);
    setRewardTitle(u.rewardGoal?.title || "");
    setRewardDays(u.rewardGoal?.targetDays || 7);
    setCheerText("");
    setMotivationFeedback("");
  };

  const runMotivationAction = async (
    action: "set_reward" | "clear_reward" | "claim_reward" | "send_cheer"
  ) => {
    if (!motivationTarget) return;
    setMotivationSaving(true);
    setMotivationFeedback("");
    try {
      const supabase = createClient();
      const sessionRes = supabase ? await supabase.auth.getSession() : null;
      const token = sessionRes?.data.session?.access_token;
      const res = await fetch("/api/admin/motivation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          userId: motivationTarget.id,
          action,
          title: rewardTitle.trim(),
          targetDays: rewardDays,
          message: cheerText.trim(),
          from: user?.username || (isEn ? "Parent" : "家长"),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(localizeApiError(json.error, uiLang, "Action failed, please retry", "操作失败，请重试"));
      }
      if (action === "send_cheer") {
        setCheerText("");
        setMotivationFeedback(
          isEn
            ? `Encouragement sent to ${motivationTarget.username}! They will see it on their dashboard.`
            : `已向「${motivationTarget.username}」发送鼓励，孩子打开首页即可看到！`
        );
      } else if (action === "set_reward") {
        setMotivationFeedback(
          isEn
            ? `Reward milestone saved for ${motivationTarget.username}!`
            : `已为「${motivationTarget.username}」更新亲子奖励约定！`
        );
      } else if (action === "claim_reward") {
        setMotivationFeedback(isEn ? "Reward marked as claimed!" : "已标记奖励已兑现！");
      } else {
        setRewardTitle("");
        setMotivationFeedback(isEn ? "Reward milestone cleared." : "已清除当前奖励约定。");
      }
      await loadOverview();
      setMotivationTarget((prev) =>
        prev
          ? {
              ...prev,
              rewardGoal: json.motivation?.rewardGoal ?? null,
              latestCheer: json.motivation?.latestCheer ?? null,
            }
          : null
      );
    } catch (err) {
      setMotivationFeedback(
        err instanceof Error ? err.message : isEn ? "Action failed" : "操作失败"
      );
    } finally {
      setMotivationSaving(false);
    }
  };

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter((u) => u.username.toLowerCase().includes(q));
  }, [data, search]);

  const maxDailyCount = useMemo(() => {
    if (!data || data.dailyCheckIns.length === 0) return 1;
    return Math.max(1, ...data.dailyCheckIns.map((d) => d.count));
  }, [data]);

  if (!authLoading && !allowed) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center justify-center px-6 py-20 text-center">
        <p className="text-sm text-gray-500">
          {isEn ? "Redirecting to Dashboard..." : "正在返回今日任务..."}
        </p>
        <Link
          href="/"
          className="mt-4 rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800"
        >
          {isEn ? "Back to Dashboard" : "返回今日任务"}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl px-3.5 py-5 sm:px-6 sm:py-7">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            {isEn ? `Admin Console · ${user?.username}` : `管理员控制台 · ${user?.username}`}
          </div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-gray-900">
            {isEn ? "Users & Daily Check-in Analytics" : "用户注册与每日打卡统计"}
          </h1>
        </div>

        <button
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          {isEn ? "Refresh" : "刷新数据"}
        </button>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>{isEn ? "Total Registered Users" : "累计注册用户数"}</span>
            <Users className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-gray-900">
            {loading ? "—" : data?.totalUsers ?? 0}
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            {isEn ? "All registered cloud learning accounts" : "包含所有已注册云端学习账号"}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>{isEn ? "Today's Active Users" : "今日打卡用户数"}</span>
            <CalendarCheck2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-emerald-600">
              {loading ? "—" : data?.todayCheckInCount ?? 0}
            </span>
            {!loading && (data?.todayFullCount ?? 0) > 0 && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                {isEn ? `Full: ${data?.todayFullCount}` : `完整打卡 ${data?.todayFullCount} 人`}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            {isEn
              ? "Users completing ≥1 module today (Full = 5/5)"
              : "今日至少完成 1 项模块练习的用户（完整打卡需 5/5）"}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>{isEn ? "Active Check-in Days" : "累计活跃打卡天数"}</span>
            <CalendarDays className="h-4 w-4 text-gray-500" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold text-gray-900">
            {loading ? "—" : data?.dailyCheckIns.length ?? 0}
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            {isEn ? "Unique calendar days with activity" : "按自然日去重统计"}
          </p>
        </div>
      </div>

      {/* 全局系统设置（对全员账号生效） */}
      <section className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-gray-900">
              {isEn ? "Global System Settings" : "全局系统设置"}
            </h2>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            {isEn ? "Applies to all accounts" : "对全员账号生效"}
          </span>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-gray-900">
                {isEn ? "Show Active Voice Provider Badge" : "显示「当前发音供应商」提示浮标"}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  showSpeechProviderBadge
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-gray-200 text-gray-600"
                }`}
              >
                {showSpeechProviderBadge
                  ? isEn
                    ? "ON"
                    : "已开启"
                  : isEn
                  ? "OFF (Default)"
                  : "已关闭（默认）"}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
              {isEn
                ? "When enabled, all accounts see a floating badge showing the active TTS voice engine after refreshing the page."
                : "开启后，全员账号刷新网页并在朗读时，会在页面上方显示当前发音所使用的语音引擎。"}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={showSpeechProviderBadge}
            disabled={settingsSaving || loading}
            onClick={() => void handleToggleSpeechProviderBadge()}
            className={`relative inline-flex h-7 w-12 shrink-0 touch-manipulation items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 ${
              showSpeechProviderBadge ? "bg-indigo-600" : "bg-gray-300"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                showSpeechProviderBadge ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
        {settingsMsg && <p className="mt-2 text-xs text-indigo-600">{settingsMsg}</p>}
      </section>

      {/* 管理员账号密保补绑/修改 */}
      <section className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-gray-900">
              {isEn ? "Admin Security Question" : "管理员账号密保设置"}
            </h2>
          </div>
          {hasSecurity !== null && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                hasSecurity ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              {hasSecurity
                ? isEn
                  ? "Security question set"
                  : "已设置密保问题"
                : isEn
                ? "Not set yet — recommended"
                : "尚未设置密保，建议立即补充"}
            </span>
          )}
        </div>
        <form onSubmit={handleSaveSecurity} className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
          <input
            type="text"
            required
            minLength={2}
            maxLength={60}
            value={secQuestion}
            onChange={(e) => setSecQuestion(e.target.value)}
            placeholder={isEn ? "Security question, e.g. Birth city?" : "输入密保问题，例如：你的出生城市是哪里？"}
            className="h-9 rounded-lg border border-gray-200 px-3 text-xs outline-none focus:border-indigo-500"
          />
          <input
            type="text"
            required
            maxLength={50}
            value={secAnswer}
            onChange={(e) => setSecAnswer(e.target.value)}
            placeholder={isEn ? "New security answer" : "输入新的密保答案"}
            className="h-9 rounded-lg border border-gray-200 px-3 text-xs outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={secSaving}
            className="h-9 rounded-lg bg-gray-900 px-4 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {secSaving
              ? isEn
                ? "Saving..."
                : "保存中..."
              : hasSecurity
              ? isEn
                ? "Update"
                : "更新密保"
              : isEn
              ? "Set Now"
              : "立即设置密保"}
          </button>
        </form>
        {secMsg && <p className="mt-2 text-xs text-indigo-600">{secMsg}</p>}
      </section>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        {/* Daily Check-ins */}
        <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">
              {isEn ? "Daily Check-in Breakdown" : "每日打卡用户明细"}
            </h2>
            <div className="flex items-center gap-2 text-[10px] text-gray-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {isEn ? "Full (5/5)" : "完整打卡(5/5)"}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-indigo-400" />
                {isEn ? "Partial" : "部分打卡"}
              </span>
            </div>
          </div>

          {loading ? (
            <p className="py-10 text-center text-xs text-gray-400">
              {isEn ? "Loading check-in stats..." : "正在加载打卡统计..."}
            </p>
          ) : !data || data.dailyCheckIns.length === 0 ? (
            <p className="py-10 text-center text-xs text-gray-400">
              {isEn ? "No check-in records yet" : "暂无打卡记录"}
            </p>
          ) : (
            <div className="max-h-[440px] space-y-3 overflow-y-auto pr-1">
              {data.dailyCheckIns.map((row) => {
                const pct = Math.round((row.count / maxDailyCount) * 100);
                return (
                  <div
                    key={row.date}
                    className="rounded-xl border border-gray-100 bg-[#f7f7f8] px-3.5 py-3"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-gray-800">{row.date}</span>
                      <div className="flex items-center gap-2">
                        {row.fullCount > 0 && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            {isEn ? `Full ${row.fullCount}` : `完整打卡 ${row.fullCount} 人`}
                          </span>
                        )}
                        <span className="font-semibold text-gray-600">
                          {isEn ? `${row.count} users` : `共 ${row.count} 人打卡`}
                        </span>
                      </div>
                    </div>
                    <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-gray-200">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {row.users && row.users.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {row.users.map((u) => (
                          <span
                            key={u.userId}
                            title={`${isEn ? "Completed" : "已完成"} (${u.completedCount}/5): ${u.modules
                              .map((m) => formatAdminModuleName(m, uiLang))
                              .join(isEn ? ", " : "、")}`}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              u.isFull
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-indigo-200/80 bg-white text-slate-700"
                            }`}
                          >
                            {u.isFull ? (
                              <span className="font-bold text-emerald-600">✓</span>
                            ) : (
                              <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                            )}
                            <span>{u.username}</span>
                            <span className="font-mono text-[10px] opacity-75">
                              {u.completedCount}/5
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Registered Users Table */}
        <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">
              {isEn ? `Registered Users (${filteredUsers.length})` : `注册用户列表（${filteredUsers.length}）`}
            </h2>
            <div className="relative w-full sm:w-auto">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isEn ? "Search username..." : "搜索用户名..."}
                className="h-9 w-full rounded-lg border border-gray-200 bg-[#f7f7f8] pr-3 pl-8 text-xs outline-none focus:border-indigo-500 focus:bg-white sm:h-8 sm:w-44"
              />
            </div>
          </div>

          {resetNotice && (
            <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {resetNotice}
            </div>
          )}

          {loading ? (
            <p className="py-10 text-center text-xs text-gray-400">
              {isEn ? "Loading users..." : "正在加载用户列表..."}
            </p>
          ) : filteredUsers.length === 0 ? (
            <p className="py-10 text-center text-xs text-gray-400">
              {isEn ? "No matching users" : "没有匹配的注册用户"}
            </p>
          ) : (
            <>
              {/* Mobile Card View for iPhone / Android */}
              <div className="max-h-[460px] space-y-2.5 overflow-y-auto md:hidden">
                {filteredUsers.map((u, idx) => {
                  const rp = getRewardProgress(u.rewardGoal, u.totalFullDays ?? 0);
                  return (
                    <div key={u.id} className="rounded-xl border border-gray-200 bg-gray-50/50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-mono text-[11px] text-gray-400">#{idx + 1}</span>
                          <span className="truncate text-sm font-semibold text-gray-900">{u.username}</span>
                          {isAdminUser(u.username) && (
                            <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {isEn ? "Admin" : "管理员"}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-gray-400">
                          {formatDateTime(u.lastSignInAt, isEn)}
                        </span>
                      </div>
                      {u.rewardGoal && rp && (
                        <div className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] text-rose-700">
                          <Gift className="h-3 w-3 shrink-0" />
                          <span className="truncate">{u.rewardGoal.title}</span>
                          <span className="shrink-0 font-mono font-semibold">({rp.completed}/{rp.targetDays})</span>
                        </div>
                      )}
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => openMotivationModal(u)}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 active:scale-[0.98]"
                        >
                          <Gift className="h-3.5 w-3.5 shrink-0" />
                          <span>{isEn ? "Reward & Cheer" : "奖励与鼓励"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={resettingId === u.id || u.id === user?.id}
                          onClick={() => setConfirmTarget(u)}
                          className="min-h-[38px] whitespace-nowrap rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 active:scale-[0.98] disabled:opacity-50"
                        >
                          {resettingId === u.id
                            ? isEn
                              ? "Resetting..."
                              : "重置中..."
                            : isEn
                            ? "Reset Password"
                            : "重置为888888"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop / iPad Table View */}
              <div className="hidden max-h-[440px] overflow-x-auto overflow-y-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-gray-200 bg-white text-[11px] text-gray-500">
                    <tr>
                      <th className="w-8 py-2 pr-2 whitespace-nowrap font-medium">#</th>
                      <th className="py-2 pr-3 whitespace-nowrap font-medium">{isEn ? "Username" : "用户名"}</th>
                      <th className="py-2 pr-3 whitespace-nowrap font-medium">{isEn ? "Created" : "注册时间"}</th>
                      <th className="py-2 pr-3 whitespace-nowrap font-medium">{isEn ? "Last Sign-in" : "最近登录"}</th>
                      <th className="py-2 text-right whitespace-nowrap font-medium">{isEn ? "Actions" : "操作"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredUsers.map((u, idx) => {
                      const createdParts = formatDateParts(u.createdAt, isEn);
                      const lastSignInParts = formatDateParts(u.lastSignInAt, isEn);
                      const rp = getRewardProgress(u.rewardGoal, u.totalFullDays ?? 0);
                      return (
                        <tr key={u.id} className="hover:bg-gray-50/70">
                          <td className="py-3 pr-2 align-middle font-mono text-gray-400">{idx + 1}</td>
                          <td className="py-3 pr-3 align-middle font-medium text-gray-900">
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                {u.username}
                                {isAdminUser(u.username) && (
                                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                    {isEn ? "Admin" : "管理员"}
                                  </span>
                                )}
                              </span>
                              {u.rewardGoal && rp && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-normal text-rose-600">
                                  <Gift className="h-3 w-3 shrink-0" />
                                  <span className="max-w-[140px] truncate">{u.rewardGoal.title}</span>
                                  <span className="shrink-0 font-mono">({rp.completed}/{rp.targetDays})</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 pr-3 align-middle whitespace-nowrap font-mono text-[11px] leading-tight text-gray-600">
                            <div>{createdParts.date}</div>
                            {createdParts.time && (
                              <div className="text-[10px] text-gray-400">{createdParts.time}</div>
                            )}
                          </td>
                          <td className="py-3 pr-3 align-middle whitespace-nowrap font-mono text-[11px] leading-tight text-gray-500">
                            <div>{lastSignInParts.date}</div>
                            {lastSignInParts.time && (
                              <div className="text-[10px] text-gray-400">{lastSignInParts.time}</div>
                            )}
                          </td>
                          <td className="py-3 text-right align-middle whitespace-nowrap">
                            <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openMotivationModal(u)}
                                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 transition hover:bg-rose-100"
                              >
                                <Gift className="h-3.5 w-3.5 shrink-0" />
                                <span>{isEn ? "Reward & Cheer" : "奖励与鼓励"}</span>
                              </button>
                              <button
                                type="button"
                                disabled={resettingId === u.id || u.id === user?.id}
                                onClick={() => setConfirmTarget(u)}
                                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-gray-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                              >
                                {resettingId === u.id
                                  ? isEn
                                    ? "Resetting..."
                                    : "重置中..."
                                  : isEn
                                  ? "Reset to 888888"
                                  : "重置密码为888888"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {/* 二次确认弹框 */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-gray-900/35 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-[1px]"
          onClick={() => !resettingId && setConfirmTarget(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center gap-2.5">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-gray-900">
                  {isEn ? "Confirm Password Reset" : "确认重置密码"}
                </h3>
                <p className="text-[11px] text-gray-400">
                  {isEn ? "This will immediately overwrite the user's password" : "此操作将立即覆盖该用户当前密码"}
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-gray-600">
              {isEn ? (
                <>
                  Reset password for <strong className="text-gray-900">{confirmTarget.username}</strong> to{" "}
                  <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono font-semibold text-gray-900">
                    888888
                  </code>
                  ?
                </>
              ) : (
                <>
                  确定要将用户「<strong className="text-gray-900">{confirmTarget.username}</strong>」的密码重置为{" "}
                  <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono font-semibold text-gray-900">
                    888888
                  </code>{" "}
                  吗？
                </>
              )}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={Boolean(resettingId)}
                onClick={() => setConfirmTarget(null)}
                className="rounded-lg border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {isEn ? "Cancel" : "取消"}
              </button>
              <button
                type="button"
                disabled={Boolean(resettingId)}
                onClick={() => void handleConfirmResetPassword()}
                className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {resettingId
                  ? isEn
                    ? "Resetting..."
                    : "正在重置..."
                  : isEn
                  ? "Confirm Reset"
                  : "确认重置"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 亲子奖励约定与一键鼓励弹框 */}
      {motivationTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-gray-900/40 px-3.5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[1px] sm:px-4"
          onClick={() => !motivationSaving && setMotivationTarget(null)}
        >
          <div
            className="max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-gray-200 bg-white p-4 shadow-xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-rose-50 text-rose-600">
                  <Gift className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">
                    {isEn
                      ? `Reward & Cheer · ${motivationTarget.username}`
                      : `亲子奖励与鼓励 · ${motivationTarget.username}`}
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    {isEn
                      ? `Total full check-in days: ${motivationTarget.totalFullDays ?? 0}`
                      : `累计全勤打卡：${motivationTarget.totalFullDays ?? 0} 天`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={motivationSaving}
                onClick={() => setMotivationTarget(null)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {motivationFeedback && (
              <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {motivationFeedback}
              </div>
            )}

            {/* Section 1: Parent-Child Reward Agreement */}
            <div className="mb-5 space-y-2.5 rounded-xl border border-gray-200 bg-gray-50/60 p-3.5">
              <div className="text-xs font-semibold text-gray-900">
                {isEn ? "1. Parent-Child Reward Milestone" : "① 设定亲子奖励约定"}
              </div>
              <input
                type="text"
                value={rewardTitle}
                onChange={(e) => setRewardTitle(e.target.value)}
                maxLength={80}
                placeholder={
                  isEn
                    ? "e.g. Weekend movie night / pick a new book"
                    : "例如：满 7 天周末看场电影 / 挑一本喜欢的书"
                }
                className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-gray-500">
                  {isEn ? "Target full days:" : "目标全勤天数："}
                </span>
                {[3, 5, 7, 14, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRewardDays(d)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      rewardDays === d
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-gray-200 bg-white text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {isEn ? `${d}d` : `${d}天`}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={motivationSaving || !rewardTitle.trim()}
                  onClick={() => void runMotivationAction("set_reward")}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  {isEn ? "Save Reward Goal" : "保存奖励约定"}
                </button>
                {motivationTarget.rewardGoal && !motivationTarget.rewardGoal.claimedAt && (
                  <button
                    type="button"
                    disabled={motivationSaving}
                    onClick={() => void runMotivationAction("claim_reward")}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                  >
                    {isEn ? "Mark Claimed" : "标记已兑现"}
                  </button>
                )}
                {motivationTarget.rewardGoal && (
                  <button
                    type="button"
                    disabled={motivationSaving}
                    onClick={() => void runMotivationAction("clear_reward")}
                    className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-40"
                  >
                    {isEn ? "Clear" : "清除"}
                  </button>
                )}
              </div>
            </div>

            {/* Section 2: One-Click Parent Cheer */}
            <div className="space-y-2.5 rounded-xl border border-rose-200/80 bg-rose-50/40 p-3.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
                {isEn ? "2. Send Instant Encouragement" : "② 一键发送家长点赞鼓励"}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  isEn
                    ? [
                        "Amazing 5/5 check-in today! Keep going!",
                        "So proud of your English progress this week!",
                        "Consistency beats perfection — you're doing great!",
                      ]
                    : [
                        "今天五项全通关太棒了，继续加油！",
                        "英语进步好大，爸妈为你骄傲！",
                        "每天坚持一点点，你已经很厉害了！",
                      ]
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCheerText(preset)}
                    className="rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[11px] text-rose-800 hover:bg-rose-50"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={cheerText}
                onChange={(e) => setCheerText(e.target.value)}
                maxLength={140}
                placeholder={isEn ? "Write a short encouraging note..." : "输入想对孩子说的鼓励话..."}
                className="h-10 w-full rounded-lg border border-rose-200 bg-white px-3 text-sm outline-none focus:border-rose-500"
              />
              <button
                type="button"
                disabled={motivationSaving || !cheerText.trim()}
                onClick={() => void runMotivationAction("send_cheer")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
              >
                <Heart className="h-3.5 w-3.5" />
                {isEn ? "Send Encouragement" : "立即发送鼓励"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
