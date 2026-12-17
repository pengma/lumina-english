import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { ADMIN_USERNAME, isAdminUser, usernameToInternalEmail } from "@/lib/username-auth";
import { sanitizeMotivationMetadata } from "@/lib/motivation";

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
    user_metadata?: { username?: string; lumina_motivation?: unknown };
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
    .select("id, display_name, created_at")
    .limit(10000);

  const profileMap = new Map<string, { display_name?: string | null; created_at?: string }>();
  for (const p of profilesData ?? []) {
    profileMap.set(p.id, p);
  }

  const usersBase = allAuthUsers
    .map((u) => {
      const p = profileMap.get(u.id);
      const username =
        u.user_metadata?.username ||
        p?.display_name ||
        (u.email ? u.email.split("@")[0] : "未命名用户");
      const motivation = sanitizeMotivationMetadata(u.user_metadata?.lumina_motivation);
      return {
        id: u.id,
        username,
        createdAt: u.created_at || p?.created_at || "",
        lastSignInAt: u.last_sign_in_at ?? null,
        rewardGoal: motivation.rewardGoal ?? null,
        latestCheer: motivation.latestCheer ?? null,
        frozenDatesCount: motivation.frozenDates?.length ?? 0,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const userMap = new Map<string, string>();
  for (const u of usersBase) {
    userMap.set(u.id, u.username);
  }

  // 3. 拉取每日打卡数据并按日期聚合用户完成明细
  const { data: logsData, error: logsErr } = await admin
    .from("daily_study_logs")
    .select("study_date, user_id, vocab_done, grammar_done, reading_done, listening_done, speaking_done")
    .order("study_date", { ascending: false })
    .limit(10000);

  if (logsErr) {
    return NextResponse.json({ error: logsErr.message }, { status: 500 });
  }

  type DayUserStatus = {
    vocab: boolean;
    grammar: boolean;
    reading: boolean;
    listening: boolean;
    speaking: boolean;
  };

  const dailyUserDetails = new Map<string, Map<string, DayUserStatus>>();
  for (const row of logsData ?? []) {
    if (!row.study_date || !row.user_id) continue;
    const vocab = Boolean(row.vocab_done);
    const grammar = Boolean(row.grammar_done);
    const reading = Boolean(row.reading_done);
    const listening = Boolean(row.listening_done);
    const speaking = Boolean(row.speaking_done);
    if (!vocab && !grammar && !reading && !listening && !speaking) continue;

    const dayMap = dailyUserDetails.get(row.study_date) ?? new Map<string, DayUserStatus>();
    const prev = dayMap.get(row.user_id);
    dayMap.set(row.user_id, {
      vocab: Boolean(prev?.vocab || vocab),
      grammar: Boolean(prev?.grammar || grammar),
      reading: Boolean(prev?.reading || reading),
      listening: Boolean(prev?.listening || listening),
      speaking: Boolean(prev?.speaking || speaking),
    });
    dailyUserDetails.set(row.study_date, dayMap);
  }

  const dailyCheckIns = Array.from(dailyUserDetails.entries())
    .map(([date, dayMap]) => {
      const checkInUsers = Array.from(dayMap.entries())
        .map(([userId, st]) => {
          const modules: string[] = [];
          if (st.vocab) modules.push("单词");
          if (st.grammar) modules.push("语法");
          if (st.reading) modules.push("阅读");
          if (st.listening) modules.push("听力");
          if (st.speaking) modules.push("口语");
          const completedCount = modules.length;
          return {
            userId,
            username: userMap.get(userId) || `用户_${userId.slice(0, 6)}`,
            completedCount,
            isFull: completedCount === 5,
            modules,
          };
        })
        .sort((a, b) => {
          if (a.isFull !== b.isFull) return a.isFull ? -1 : 1;
          if (b.completedCount !== a.completedCount) return b.completedCount - a.completedCount;
          return a.username.localeCompare(b.username, "zh-CN");
        });

      const fullCount = checkInUsers.filter((u) => u.isFull).length;
      return {
        date,
        count: checkInUsers.length,
        fullCount,
        users: checkInUsers,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const fullDaysByUser = new Map<string, number>();
  for (const day of dailyCheckIns) {
    for (const u of day.users) {
      if (u.isFull) {
        fullDaysByUser.set(u.userId, (fullDaysByUser.get(u.userId) ?? 0) + 1);
      }
    }
  }

  const users = usersBase.map((u) => ({
    ...u,
    totalFullDays: fullDaysByUser.get(u.id) ?? 0,
  }));

  const today = getTodayDateString();
  const todaySummary = dailyCheckIns.find((d) => d.date === today);
  const todayCheckInCount = todaySummary?.count ?? 0;
  const todayFullCount = todaySummary?.fullCount ?? 0;

  return NextResponse.json({
    totalUsers: users.length,
    todayCheckInCount,
    todayFullCount,
    users,
    dailyCheckIns,
  });
}
