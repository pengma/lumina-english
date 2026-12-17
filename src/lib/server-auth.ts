import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type User } from "@supabase/supabase-js";
import { ADMIN_USERNAME, usernameToInternalEmail } from "@/lib/username-auth";
import type { LearningStage } from "@/types/learning";

const VALID_STAGES: readonly LearningStage[] = ["xiaoxue", "zhongkao", "gaokao", "ielts"];

export function isValidStage(val: unknown): val is LearningStage {
  return typeof val === "string" && VALID_STAGES.includes(val as LearningStage);
}

export function normalizeStage(val: unknown, fallback: LearningStage = "zhongkao"): LearningStage {
  return isValidStage(val) ? val : fallback;
}

export async function safeParseJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === "object") {
      return parsed as T;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getAuthenticatedUser(req: Request): Promise<User | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const tokenClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data } = await tokenClient.auth.getUser(token);
      if (data.user) return data.user;
    }
  }

  try {
    const cookieStore = await cookies();
    const serverClient = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // Route Handler 仅读取登录态
        },
      },
    });
    const { data } = await serverClient.auth.getUser();
    return data.user ?? null;
  } catch {
    return null;
  }
}

/**
 * 服务端严格管理员校验：仅信任不可由普通用户修改的内部登录邮箱，绝不信任客户端可写的 user_metadata.username。
 */
export function isAdminServerUser(user: User | null | undefined): boolean {
  if (!user?.email) return false;
  return user.email.toLowerCase() === usernameToInternalEmail(ADMIN_USERNAME).toLowerCase();
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const MAX_RATE_BUCKETS = 2000;
const rateBuckets = new Map<string, RateBucket>();

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();

  // 定期清理过期桶，防止内存无限增长
  if (rateBuckets.size >= MAX_RATE_BUCKETS) {
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
  }

  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}
