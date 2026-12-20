import { NextResponse } from "next/server";
import { getGlobalAppSettings } from "@/lib/app-settings-server";

export const runtime = "nodejs";

export async function GET() {
  const settings = await getGlobalAppSettings();
  return NextResponse.json(settings, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
