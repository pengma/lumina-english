import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: Request) {
  const { username } = (await req.json()) as { username?: string };
  const cleanName = String(username || "").trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 30 || /[\s@]/.test(cleanName)) {
    return NextResponse.json({ exists: false }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.includes("your-service")) {
    return NextResponse.json({ exists: null }, { status: 500 });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const escapedName = cleanName.replace(/[\\%_]/g, "\\$&");
  const { data: profileRows, error } = await admin
    .from("profiles")
    .select("id, display_name")
    .ilike("display_name", escapedName)
    .limit(5);

  if (error) {
    return NextResponse.json({ exists: null, error: error.message }, { status: 500 });
  }

  const exactExists = (profileRows ?? []).some(
    (p) => (p.display_name || "").trim().toLowerCase() === cleanName.toLowerCase()
  );

  return NextResponse.json({ exists: exactExists });
}
