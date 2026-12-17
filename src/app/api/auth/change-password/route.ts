import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getAuthenticatedUser, safeParseJson } from "@/lib/server-auth";

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ error: "服务端 Supabase 配置不完整" }, { status: 500 });
  }

  const user = await getAuthenticatedUser(req);
  if (!user || !user.email) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = await safeParseJson<{
    currentPassword?: string;
    newPassword?: string;
    confirmNewPassword?: string;
  }>(req);
  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const newPwd = String(body.newPassword || "");
  const confirmPwd = String(body.confirmNewPassword || "");
  // 仅信任服务端专属 app_metadata 中的强制改密标记，防止普通用户篡改 user_metadata 绕过旧密码验证
  const isForced = Boolean(user.app_metadata?.must_change_password);

  if (newPwd !== confirmPwd) {
    return NextResponse.json({ error: "两次输入的新密码不一致" }, { status: 400 });
  }

  if (!/^[A-Za-z0-9]{6,}$/.test(newPwd)) {
    return NextResponse.json(
      { error: "新密码仅允许纯数字或字母与数字组合，且至少 6 位" },
      { status: 400 }
    );
  }

  if (isForced && newPwd === "888888") {
    return NextResponse.json(
      { error: "新密码不能仍为重置后的初始密码 888888" },
      { status: 400 }
    );
  }

  // 非强制改密场景，必须校验当前密码
  if (!isForced) {
    const currPwd = String(body.currentPassword || "");
    if (!currPwd) {
      return NextResponse.json({ error: "请输入当前密码" }, { status: 400 });
    }
    const verifyClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: signInErr } = await verifyClient.auth.signInWithPassword({
      email: user.email,
      password: currPwd,
    });
    if (signInErr) {
      return NextResponse.json({ error: "当前密码不正确" }, { status: 400 });
    }
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: updateErr } = await admin.auth.admin.updateUserById(user.id, {
    password: newPwd,
    app_metadata: {
      ...(user.app_metadata ?? {}),
      must_change_password: false,
    },
    user_metadata: {
      ...(user.user_metadata ?? {}),
      must_change_password: false,
    },
  });

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
