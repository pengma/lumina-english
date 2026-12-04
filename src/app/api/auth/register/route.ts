import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { usernameToInternalEmail } from "@/lib/username-auth";
import { hashSecurityAnswer } from "@/lib/server-security";

export async function POST(req: Request) {
  const { username, password, confirmPassword, securityQuestion, securityAnswer } =
    (await req.json()) as {
      username?: string;
      password?: string;
      confirmPassword?: string;
      securityQuestion?: string;
      securityAnswer?: string;
    };

  const cleanName = String(username || "").trim();
  const pwd = String(password || "");
  const confirmPwd = String(confirmPassword || "");
  const cleanQuestion = String(securityQuestion || "").trim();
  const cleanAnswer = String(securityAnswer || "").trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 30) {
    return NextResponse.json({ error: "用户名长度需在 2 到 30 个字符之间" }, { status: 400 });
  }

  if (/[\s@]/.test(cleanName)) {
    return NextResponse.json({ error: "用户名不能包含空格或 @ 符号" }, { status: 400 });
  }

  if (pwd !== confirmPwd) {
    return NextResponse.json({ error: "两次输入的密码不一致，请重新确认" }, { status: 400 });
  }

  if (!/^[A-Za-z0-9]{6,}$/.test(pwd)) {
    return NextResponse.json(
      { error: "密码仅允许纯数字或字母与数字组合，且至少 6 位" },
      { status: 400 }
    );
  }

  if (cleanQuestion.length < 2 || cleanQuestion.length > 60) {
    return NextResponse.json({ error: "请选择或输入 2-60 字的密保问题" }, { status: 400 });
  }

  if (cleanAnswer.length < 1 || cleanAnswer.length > 50) {
    return NextResponse.json({ error: "请输入 1-50 字的密保答案" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json(
      { error: "服务端尚未配置 SUPABASE_SERVICE_ROLE_KEY，无法创建云端账号" },
      { status: 500 }
    );
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 显式检查 profiles 表中是否已有同名（不区分大小写）用户
  const escapedName = cleanName.replace(/[\\%_]/g, "\\$&");
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, display_name")
    .ilike("display_name", escapedName)
    .limit(5);

  const exactMatch = (existingProfile || []).some(
    (p) => (p.display_name || "").trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (exactMatch) {
    return NextResponse.json(
      { error: `用户名「${cleanName}」已被注册，请更换其他用户名` },
      { status: 409 }
    );
  }

  const internalEmail = usernameToInternalEmail(cleanName);
  const answerHash = hashSecurityAnswer(cleanAnswer);

  const { data, error } = await admin.auth.admin.createUser({
    email: internalEmail,
    password: pwd,
    email_confirm: true,
    user_metadata: {
      username: cleanName,
      security_question: cleanQuestion,
      security_answer_hash: answerHash,
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("exists") || msg.includes("registered")) {
      return NextResponse.json(
        { error: `用户名「${cleanName}」已被注册，请更换其他用户名` },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (data.user) {
    await admin.from("profiles").upsert(
      {
        id: data.user.id,
        display_name: cleanName,
      },
      { onConflict: "id" }
    );
  }

  return NextResponse.json({ ok: true, username: cleanName });
}
