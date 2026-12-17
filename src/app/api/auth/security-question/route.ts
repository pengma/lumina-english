import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { hashSecurityAnswer } from "@/lib/server-security";
import { getAuthenticatedUser, safeParseJson } from "@/lib/server-auth";

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const meta = (user.user_metadata ?? {}) as {
    security_question?: string;
    security_answer_hash?: string;
  };
  const appMeta = (user.app_metadata ?? {}) as {
    security_answer_hash?: string;
  };
  return NextResponse.json({
    hasSecurityQuestion: Boolean(
      meta.security_question && (appMeta.security_answer_hash || meta.security_answer_hash)
    ),
    securityQuestion: meta.security_question ?? null,
  });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = await safeParseJson<{
    securityQuestion?: string;
    securityAnswer?: string;
  }>(req);
  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const cleanQuestion = String(body.securityQuestion || "").trim();
  const cleanAnswer = String(body.securityAnswer || "").trim();

  if (cleanQuestion.length < 2 || cleanQuestion.length > 60) {
    return NextResponse.json({ error: "密保问题长度需在 2 到 60 个字之间" }, { status: 400 });
  }

  if (cleanAnswer.length < 1 || cleanAnswer.length > 50) {
    return NextResponse.json({ error: "密保答案长度需在 1 到 50 个字之间" }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ error: "服务端 Supabase 配置不完整" }, { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const answerHash = hashSecurityAnswer(cleanAnswer);
  const nextUserMeta = { ...(user.user_metadata ?? {}) } as Record<string, unknown>;
  nextUserMeta.security_question = cleanQuestion;
  delete nextUserMeta.security_answer_hash;

  const { error } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: {
      ...(user.app_metadata ?? {}),
      security_answer_hash: answerHash,
    },
    user_metadata: nextUserMeta,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, securityQuestion: cleanQuestion });
}
