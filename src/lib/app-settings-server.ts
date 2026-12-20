import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { isAdminServerUser } from "@/lib/server-auth";

export interface GlobalAppSettings {
  showSpeechProviderBadge: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_GLOBAL_APP_SETTINGS: GlobalAppSettings = {
  showSpeechProviderBadge: false,
};

const LOCAL_SETTINGS_PATH = path.join(process.cwd(), ".lumina-app-settings.json");
const CACHE_TTL_MS = 10_000;

let cachedSettings: GlobalAppSettings | null = null;
let cachedAt = 0;

function sanitizeSettings(raw: unknown): GlobalAppSettings {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_GLOBAL_APP_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    showSpeechProviderBadge: Boolean(obj.showSpeechProviderBadge),
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === "string" ? obj.updatedBy : undefined,
  };
}

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey || serviceKey.includes("your-service")) {
    return null;
  }
  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function readLocalSettings(): Promise<GlobalAppSettings | null> {
  try {
    const raw = await fs.readFile(LOCAL_SETTINGS_PATH, "utf8");
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function writeLocalSettings(settings: GlobalAppSettings): Promise<void> {
  try {
    await fs.writeFile(LOCAL_SETTINGS_PATH, JSON.stringify(settings, null, 2), "utf8");
  } catch {
    // Ignore read-only filesystem errors (e.g. serverless environments)
  }
}

export async function getGlobalAppSettings(bypassCache = false): Promise<GlobalAppSettings> {
  if (!bypassCache && cachedSettings && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedSettings;
  }

  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (!error && Array.isArray(data?.users)) {
        let best: GlobalAppSettings | null = null;
        let bestTime = -1;
        for (const u of data.users) {
          if (!isAdminServerUser(u)) continue;
          const meta = (u.app_metadata ?? {}) as Record<string, unknown>;
          if (meta.lumina_global_settings && typeof meta.lumina_global_settings === "object") {
            const parsed = sanitizeSettings(meta.lumina_global_settings);
            const ts = parsed.updatedAt ? Date.parse(parsed.updatedAt) : 0;
            if (!best || ts > bestTime) {
              best = parsed;
              bestTime = Number.isNaN(ts) ? 0 : ts;
            }
          }
        }
        if (best) {
          cachedSettings = best;
          cachedAt = Date.now();
          return best;
        }
      }
    } catch {
      // Fallback to local file / defaults
    }
  }

  const local = await readLocalSettings();
  const resolved = local ?? { ...DEFAULT_GLOBAL_APP_SETTINGS };
  cachedSettings = resolved;
  cachedAt = Date.now();
  return resolved;
}

export async function saveGlobalAppSettings(
  patch: Partial<Pick<GlobalAppSettings, "showSpeechProviderBadge">>,
  updatedBy: string
): Promise<GlobalAppSettings> {
  const current = await getGlobalAppSettings(true);
  const next: GlobalAppSettings = {
    showSpeechProviderBadge:
      typeof patch.showSpeechProviderBadge === "boolean"
        ? patch.showSpeechProviderBadge
        : current.showSpeechProviderBadge,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };

  let persistedCloud = false;
  const admin = getSupabaseAdmin();
  if (admin) {
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (!error && Array.isArray(data?.users)) {
      const adminUsers = data.users.filter((u) => isAdminServerUser(u));
      for (const adminUser of adminUsers) {
        const existingAppMeta = (adminUser.app_metadata ?? {}) as Record<string, unknown>;
        const { error: updateErr } = await admin.auth.admin.updateUserById(adminUser.id, {
          app_metadata: {
            ...existingAppMeta,
            lumina_global_settings: next,
          },
        });
        if (!updateErr) {
          persistedCloud = true;
        }
      }
    }
  }

  await writeLocalSettings(next);

  if (!persistedCloud && admin) {
    throw new Error("云端全局设置保存失败，请检查 Supabase 管理员配置");
  }

  cachedSettings = next;
  cachedAt = Date.now();
  return next;
}
