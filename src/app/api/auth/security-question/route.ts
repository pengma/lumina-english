import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { hashSecurityAnswer } from "@/lib/server-security";

async function getAuthenticatedUser(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return null;

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const tokenClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await tokenClient.auth.getUser(token);
    if (data.user) return data.user;
  }

  const cookieStore = await cookies();
  const ssrClient = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {
        // read-only
      },
    },
  });
  const { data } = await ssrClient.auth.getUser();
  return data.user ?? null;
}

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const meta = (user.user_metadata ?? {}) as {
    security_question?: string;
    security_answer_hash?: string;
  };
  return NextResponse.json({
    hasSecurityQuestion: Boolean(meta.security_question && meta.security_answer_hash),
    securityQuestion: meta.security_question ?? null,
  });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const { securityQuestion, securityAnswer } = (await req.json()) as {
    securityQuestion?: string;
    securityAnswer?: string;
  };

  const cleanQuestion = String(securityQuestion || "").trim();
  const cleanAnswer = String(securityAnswer || "").trim();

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
  const { error } = await admin.auth.admin.updateUserById(user.id, {
    user_metadata: {
      ...(user.user_metadata ?? {}),
      security_question: cleanQuestion,
      security_answer_hash: answerHash,
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, securityQuestion: cleanQuestion });
}
