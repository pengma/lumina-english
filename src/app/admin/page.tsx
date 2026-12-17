"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  CalendarCheck2,
  CalendarDays,
  RefreshCw,
  Search,
  ShieldCheck,
  KeyRound,
  AlertTriangle,
} from "lucide-react";
import { useLearning } from "@/context/LearningContext";
import { formatAdminModuleName, localizeApiError } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/client";
import { isAdminUser } from "@/lib/username-auth";

interface AdminUserRow {
  id: string;
  username: string;
  createdAt: string;
  lastSignInAt: string | null;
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

  const allowed = isAdminUser(user?.username);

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

      const [res, secRes] = await Promise.all([
        fetch("/api/admin/overview", { headers }),
        fetch("/api/auth/security-question", { headers }),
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
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? "Failed to load admin data" : "加载管理员数据失败");
    } finally {
      setLoading(false);
    }
  }, [allowed, isEn]);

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
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-rose-50 text-rose-600">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-gray-900">
          {isEn ? "Admin Access Only" : "仅管理员可访问"}
        </h1>
        <p className="mt-2 text-xs text-gray-500">
          {isEn
            ? "Your account does not have permission to view user statistics and daily check-ins."
            : "当前账号无权查看用户统计与每日打卡数据。"}
        </p>
        <Link
          href="/"
          className="mt-5 rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800"
        >
          {isEn ? "Back to Dashboard" : "返回今日任务"}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-7">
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
        <form onSubmit={handleSaveSecurity} className="grid gap-3 sm:grid-cols-[1.2fr_1fr_auto]">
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

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        {/* Daily Check-ins */}
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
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
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">
              {isEn ? `Registered Users (${filteredUsers.length})` : `注册用户列表（${filteredUsers.length}）`}
            </h2>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isEn ? "Search username..." : "搜索用户名..."}
                className="h-8 w-44 rounded-lg border border-gray-200 bg-[#f7f7f8] pr-3 pl-8 text-xs outline-none focus:border-indigo-500 focus:bg-white"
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
            <div className="max-h-[440px] overflow-x-auto overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-gray-200 bg-white text-[11px] text-gray-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">{isEn ? "Username" : "用户名"}</th>
                    <th className="py-2 pr-3 font-medium">{isEn ? "Created" : "注册时间"}</th>
                    <th className="py-2 pr-3 font-medium">{isEn ? "Last Sign-in" : "最近登录"}</th>
                    <th className="py-2 text-right font-medium">{isEn ? "Actions" : "操作"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredUsers.map((u, idx) => (
                    <tr key={u.id} className="hover:bg-gray-50/70">
                      <td className="py-2.5 pr-3 font-mono text-gray-400">{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-medium text-gray-900">
                        <span className="inline-flex items-center gap-1.5">
                          {u.username}
                          {isAdminUser(u.username) && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {isEn ? "Admin" : "管理员"}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-gray-600">
                        {formatDateTime(u.createdAt, isEn)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-gray-400">
                        {formatDateTime(u.lastSignInAt, isEn)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={resettingId === u.id}
                          onClick={() => setConfirmTarget(u)}
                          className="rounded-md border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 transition hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                        >
                          {resettingId === u.id
                            ? isEn
                              ? "Resetting..."
                              : "重置中..."
                            : isEn
                            ? "Reset to 888888"
                            : "重置密码为888888"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* 二次确认弹框 */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/35 px-4 backdrop-blur-[1px]"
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
    </div>
  );
}
