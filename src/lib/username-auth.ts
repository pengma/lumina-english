/**
 * 将任意用户名（支持中文、英文、数字、下划线）映射为统一的内部虚拟邮箱，
 * 以便使用 Supabase Auth 进行免邮箱、纯用户名+密码登录与注册。
 */
export const ADMIN_USERNAME = "mp8900816";

export function isAdminUser(username?: string | null): boolean {
  return String(username || "").trim().toLowerCase() === ADMIN_USERNAME;
}

function deterministicLongHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    h3 = Math.imul(h3 ^ (c * 31), 0xc2b2ae35);
    h4 = Math.imul(h4 ^ (c ^ (i << 3)), 0x27d4eb2f);
  }
  return [h1, h2, h3, h4]
    .map((n) => (n >>> 0).toString(16).padStart(8, "0"))
    .join("");
}

export function usernameToInternalEmail(username: string): string {
  const normalized = username.trim().toLowerCase();
  const bytes = new TextEncoder().encode(normalized);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  // 保持短用户名（含现有账号及 10 字以内中文）与历史规则 100% 兼容，
  // 超过 60 位 hex 时切换定长哈希，避免超出邮箱本地部分 64 字符限制。
  if (hex.length <= 60) {
    return `u_${hex}@lumina.app`;
  }
  return `uh_${deterministicLongHash(normalized)}@lumina.app`;
}
