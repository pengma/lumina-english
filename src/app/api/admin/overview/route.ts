import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { ADMIN_USERNAME, isAdminUser, usernameToInternalEmail } from "@/lib/username-auth";

function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export async function GET(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ error: "服务端 Supabase 配置不完整" }, { status: 500 });
  }

  let currentUser: { id: string; email?: string; user_metadata?: { username?: string } } | null = null;

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const tokenClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await tokenClient.auth.getUser(token);
    currentUser = data.user ?? null;
  }

  if (!currentUser) {
    const cookieStore = await cookies();
    const ssrClient = createServerClient(supabaseUrl, anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // read-only in GET handler
        },
      },
    });
    const { data } = await ssrClient.auth.getUser();
    currentUser = data.user ?? null;
  }

  if (!currentUser) {
    return NextResponse.json({ error: "未登录，请先登录管理员账号" }, { status: 401 });
  }

  const isAllowed =
    isAdminUser(currentUser.user_metadata?.username) ||
    currentUser.email === usernameToInternalEmail(ADMIN_USERNAME);

  if (!isAllowed) {
    return NextResponse.json({ error: "无权访问管理后台" }, { status: 403 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. 拉取全部注册用户（分页）
  const allAuthUsers: {
    id: string;
    email?: string;
    created_at: string;
    last_sign_in_at?: string | null;
    user_metadata?: { username?: string };
  }[] = [];

  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const batch = data?.users ?? [];
    allAuthUsers.push(...batch);
    if (batch.length < 1000) break;
    page += 1;
  }

  // 2. 拉取 profiles 补充显示名称
  const { data: profilesData } = await admin
    .from("profiles")
    .select("id, display_name, created_at");

  const profileMap = new Map<string, { display_name?: string | null; created_at?: string }>();
  for (const p of profilesData ?? []) {
    profileMap.set(p.id, p);
  }

  const users = allAuthUsers
    .map((u) => {
      const p = profileMap.get(u.id);
      const username =
        u.user_metadata?.username ||
        p?.display_name ||
        (u.email ? u.email.split("@")[0] : "未命名用户");
      return {
        id: u.id,
        username,
        createdAt: u.created_at || p?.created_at || "",
        lastSignInAt: u.last_sign_in_at ?? null,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // 3. 拉取每日打卡数据并按日期聚合去重用户数
  const { data: logsData, error: logsErr } = await admin
    .from("daily_study_logs")
    .select("study_date, user_id, vocab_done, grammar_done, reading_done, listening_done, speaking_done");

  if (logsErr) {
    return NextResponse.json({ error: logsErr.message }, { status: 500 });
  }

  const dailyUserSets = new Map<string, Set<string>>();
  for (const row of logsData ?? []) {
    const hasCheckIn = Boolean(
      row.vocab_done ||
        row.grammar_done ||
        row.reading_done ||
        row.listening_done ||
        row.speaking_done
    );
    if (!hasCheckIn || !row.study_date || !row.user_id) continue;
    const set = dailyUserSets.get(row.study_date) ?? new Set<string>();
    set.add(row.user_id);
    dailyUserSets.set(row.study_date, set);
  }

  const dailyCheckIns = Array.from(dailyUserSets.entries())
    .map(([date, set]) => ({ date, count: set.size }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const today = getTodayDateString();
  const todayCheckInCount = dailyUserSets.get(today)?.size ?? 0;

  return NextResponse.json({
    totalUsers: users.length,
    todayCheckInCount,
    users,
    dailyCheckIns,
  });
}
