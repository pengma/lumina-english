import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getAuthenticatedUser, isAdminServerUser, safeParseJson } from "@/lib/server-auth";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  if (!isAdminServerUser(currentUser)) {
    return NextResponse.json({ error: "无权执行管理员操作" }, { status: 403 });
  }

  const body = await safeParseJson<{ userId?: string }>(req);
  if (!body) {
    return NextResponse.json({ error: "请求参数格式错误" }, { status: 400 });
  }

  const cleanUserId = String(body.userId || "").trim();
  if (!cleanUserId || !UUID_REGEX.test(cleanUserId)) {
    return NextResponse.json({ error: "无效的目标用户 ID" }, { status: 400 });
  }

  if (cleanUserId === currentUser.id) {
    return NextResponse.json({ error: "不能重置当前管理员自身的密码，请通过账号安全设置修改" }, { status: 400 });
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
    app_metadata: {
      ...(targetData.user.app_metadata ?? {}),
      must_change_password: true,
    },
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
