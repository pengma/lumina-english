import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { ADMIN_USERNAME, isAdminUser, usernameToInternalEmail } from "@/lib/username-auth";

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

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ error: "服务端 Supabase 配置不完整" }, { status: 500 });
  }

  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) {
    return NextResponse.json({ error: "未登录，请先登录管理员账号" }, { status: 401 });
  }

  const isAllowed =
    isAdminUser(currentUser.user_metadata?.username) ||
    currentUser.email === usernameToInternalEmail(ADMIN_USERNAME);

  if (!isAllowed) {
    return NextResponse.json({ error: "无权执行管理员操作" }, { status: 403 });
  }

  const { userId } = (await req.json()) as { userId?: string };
  const cleanUserId = String(userId || "").trim();
  if (!cleanUserId) {
    return NextResponse.json({ error: "缺少目标用户 ID" }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: targetData, error: fetchErr } = await admin.auth.admin.getUserById(cleanUserId);
  if (fetchErr || !targetData.user) {
    return NextResponse.json({ error: fetchErr?.message || "未找到目标用户" }, { status: 404 });
  }

  const { error } = await admin.auth.admin.updateUserById(cleanUserId, {
    password: "888888",
    user_metadata: {
      ...(targetData.user.user_metadata ?? {}),
      must_change_password: true,
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
