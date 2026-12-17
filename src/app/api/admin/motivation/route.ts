import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getAuthenticatedUser, isAdminServerUser, safeParseJson } from "@/lib/server-auth";
import { sanitizeMotivationMetadata, type MotivationMetadata } from "@/lib/motivation";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MotivationActionPayload {
  userId?: string;
  action?: "set_reward" | "clear_reward" | "claim_reward" | "send_cheer";
  title?: string;
  targetDays?: number;
  message?: string;
  from?: string;
}

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ error: "服务端 Supabase 配置不完整" }, { status: 500 });
  }

  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) {
    return NextResponse.json({ error: "未登录，请先登录管理员账号" }, { status: 401 });
  }

  if (!isAdminServerUser(currentUser)) {
    return NextResponse.json({ error: "无权执行管理员操作" }, { status: 403 });
  }

  const body = await safeParseJson<MotivationActionPayload>(req);
  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const action = body.action;
  if (!userId || !UUID_REGEX.test(userId) || !action) {
    return NextResponse.json({ error: "缺少或无效的目标用户 ID / 操作类型" }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userRes, error: fetchErr } = await admin.auth.admin.getUserById(userId);
  if (fetchErr || !userRes?.user) {
    return NextResponse.json({ error: fetchErr?.message || "未找到目标用户" }, { status: 404 });
  }

  const targetUser = userRes.user;
  const existingMeta = (targetUser.user_metadata ?? {}) as Record<string, unknown>;
  const currentMotivation = sanitizeMotivationMetadata(existingMeta.lumina_motivation);
  const nextMotivation: MotivationMetadata = { ...currentMotivation };

  if (action === "set_reward") {
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
    const targetDays =
      typeof body.targetDays === "number" && Number.isFinite(body.targetDays)
        ? Math.max(1, Math.min(365, Math.round(body.targetDays)))
        : 0;
    if (!title || targetDays < 1) {
      return NextResponse.json({ error: "请输入有效的奖励内容和目标天数（1-365天）" }, { status: 400 });
    }

    const { count: fullDaysCount } = await admin
      .from("daily_study_logs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("completed_count", 5);

    nextMotivation.rewardGoal = {
      title,
      targetDays,
      startTotalFullDays: typeof fullDaysCount === "number" ? fullDaysCount : 0,
      createdAt: new Date().toISOString(),
      setBy: "parent",
      claimedAt: null,
    };
  } else if (action === "claim_reward") {
    if (nextMotivation.rewardGoal) {
      nextMotivation.rewardGoal = {
        ...nextMotivation.rewardGoal,
        claimedAt: new Date().toISOString(),
      };
    }
  } else if (action === "clear_reward") {
    nextMotivation.rewardGoal = null;
  } else if (action === "send_cheer") {
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 140) : "";
    if (!message) {
      return NextResponse.json({ error: "请输入鼓励内容" }, { status: 400 });
    }
    const fromLabel =
      typeof body.from === "string" && body.from.trim()
        ? body.from.trim().slice(0, 30)
        : currentUser.user_metadata?.username || "Parent";
    nextMotivation.latestCheer = {
      id: `cheer_${Date.now()}`,
      from: fromLabel,
      message,
      createdAt: new Date().toISOString(),
      seenAt: null,
    };
  } else {
    return NextResponse.json({ error: "不支持的操作类型" }, { status: 400 });
  }

  const { error: updateErr } = await admin.auth.admin.updateUserById(userId, {
    user_metadata: {
      ...existingMeta,
      lumina_motivation: nextMotivation,
    },
  });

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, motivation: nextMotivation });
}
