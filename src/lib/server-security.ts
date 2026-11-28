import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

export function hashSecurityAnswer(answer: string): string {
  const normalized = answer.trim().toLowerCase();
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(normalized, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecurityAnswer(answer: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const normalized = answer.trim().toLowerCase();
  const derived = scryptSync(normalized, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;

  return timingSafeEqual(derived, expected);
}
