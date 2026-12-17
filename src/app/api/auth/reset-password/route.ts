import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifySecurityAnswer } from "@/lib/server-security";
import { checkRateLimit, getClientIp, safeParseJson } from "@/lib/server-auth";

export async function POST(req: Request) {
  const body = await safeParseJson<{
    step?: "question" | "reset";
    username?: string;
    securityAnswer?: string;
    newPassword?: string;
    confirmNewPassword?: string;
  }>(req);

  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const step = body.step ?? "question";
  const cleanName = String(body.username || "").trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 30) {
    return NextResponse.json({ error: "请输入 2 到 30 个字符的用户名" }, { status: 400 });
  }

  const ip = getClientIp(req);
  if (step === "question") {
    const rl = checkRateLimit(`reset-q:${ip}`, 20, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
        { status: 429 }
      );
    }
  } else {
    const rl = checkRateLimit(`reset-a:${ip}:${cleanName.toLowerCase()}`, 5, 15 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `密保验证尝试过多，请 ${Math.ceil(rl.retryAfterSec / 60)} 分钟后再试` },
        { status: 429 }
      );
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ error: "服务端 Supabase 配置不完整" }, { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 通过 profiles 精确查找用户（不区分大小写，转义 LIKE 通配符防止 _ / % 匹配他人账号）
  const escapedName = cleanName.replace(/[\\%_]/g, "\\$&");
  const { data: profileRows, error: profileErr } = await admin
    .from("profiles")
    .select("id, display_name")
    .ilike("display_name", escapedName)
    .limit(5);

  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 500 });
  }

  const profile = (profileRows ?? []).find(
    (p) => (p.display_name || "").trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (!profile) {
    return NextResponse.json({ error: `未找到用户名为「${cleanName}」的账号` }, { status: 404 });
  }

  const { data: authData, error: authErr } = await admin.auth.admin.getUserById(profile.id);
  if (authErr || !authData.user) {
    return NextResponse.json({ error: "获取账号信息失败，请稍后重试" }, { status: 500 });
  }

  const userMeta = (authData.user.user_metadata ?? {}) as {
    security_question?: string;
    security_answer_hash?: string;
  };
  const appMeta = (authData.user.app_metadata ?? {}) as {
    security_answer_hash?: string;
  };
  const storedHash = appMeta.security_answer_hash || userMeta.security_answer_hash;

  if (!userMeta.security_question || !storedHash) {
    return NextResponse.json(
      { error: "该账号注册时尚未设置密保问题，无法通过密保自助找回" },
      { status: 400 }
    );
  }

  if (step === "question") {
    return NextResponse.json({
      ok: true,
      username: profile.display_name || cleanName,
      securityQuestion: userMeta.security_question,
    });
  }

  // step === "reset"
  const cleanAnswer = String(body.securityAnswer || "").trim();
  const newPwd = String(body.newPassword || "");
  const confirmPwd = String(body.confirmNewPassword || "");

  if (!cleanAnswer) {
    return NextResponse.json({ error: "请输入密保答案" }, { status: 400 });
  }

  if (newPwd !== confirmPwd) {
    return NextResponse.json({ error: "两次输入的新密码不一致" }, { status: 400 });
  }

  if (!/^[A-Za-z0-9]{6,}$/.test(newPwd)) {
    return NextResponse.json(
      { error: "新密码仅允许纯数字或字母与数字组合，且至少 6 位" },
      { status: 400 }
    );
  }

  const valid = verifySecurityAnswer(cleanAnswer, storedHash);
  if (!valid) {
    return NextResponse.json({ error: "密保答案不正确，请重新输入" }, { status: 400 });
  }

  const { error: updateErr } = await admin.auth.admin.updateUserById(profile.id, {
    password: newPwd,
    app_metadata: {
      ...(authData.user.app_metadata ?? {}),
      must_change_password: false,
    },
    user_metadata: {
      ...(authData.user.user_metadata ?? {}),
      must_change_password: false,
    },
  });

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
