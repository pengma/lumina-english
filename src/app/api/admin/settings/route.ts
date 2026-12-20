import { NextResponse } from "next/server";
import { getAuthenticatedUser, isAdminServerUser, safeParseJson } from "@/lib/server-auth";
import { getGlobalAppSettings, saveGlobalAppSettings } from "@/lib/app-settings-server";

export const runtime = "nodejs";

interface AdminSettingsPayload {
  showSpeechProviderBadge?: boolean;
}

export async function GET(req: Request) {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) {
    return NextResponse.json({ error: "未登录，请先登录管理员账号" }, { status: 401 });
  }
  if (!isAdminServerUser(currentUser)) {
    return NextResponse.json({ error: "无权访问管理员设置" }, { status: 403 });
  }

  const settings = await getGlobalAppSettings(true);
  return NextResponse.json(settings, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function POST(req: Request) {
  const currentUser = await getAuthenticatedUser(req);
  if (!currentUser) {
    return NextResponse.json({ error: "未登录，请先登录管理员账号" }, { status: 401 });
  }
  if (!isAdminServerUser(currentUser)) {
    return NextResponse.json({ error: "无权修改管理员全局设置" }, { status: 403 });
  }

  const body = await safeParseJson<AdminSettingsPayload>(req);
  if (!body || typeof body.showSpeechProviderBadge !== "boolean") {
    return NextResponse.json({ error: "参数无效：缺少有效的开关值" }, { status: 400 });
  }

  const actor =
    (typeof currentUser.user_metadata?.username === "string" && currentUser.user_metadata.username.trim()) ||
    currentUser.email ||
    "admin";

  try {
    const settings = await saveGlobalAppSettings(
      { showSpeechProviderBadge: body.showSpeechProviderBadge },
      actor
    );
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存全局设置失败" },
      { status: 500 }
    );
  }
}
