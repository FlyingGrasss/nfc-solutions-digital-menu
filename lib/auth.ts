import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { StaffRole } from "./types";

export const sessionCookieName = "nfc_session";

export interface AuthSession {
  id: string;
  name: string;
  role: StaffRole;
  restaurantSlug: string;
  exp: number;
}

function secret() {
  const value = process.env.BETTER_AUTH_SECRET;
  if (!value) throw new Error("BETTER_AUTH_SECRET is required.");
  return value;
}

function base64url(input: string | Buffer) {
  return Buffer.from(input).toString("base64url");
}

function signPayload(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(data: Omit<AuthSession, "exp">) {
  const payload = base64url(
    JSON.stringify({
      ...data,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12
    })
  );
  return `${payload}.${signPayload(payload)}`;
}

export function verifySessionToken(token?: string | null): AuthSession | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = signPayload(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AuthSession;
    if (!parsed.id || !parsed.name || !parsed.role || !parsed.restaurantSlug || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerSession() {
  const jar = await cookies();
  return verifySessionToken(jar.get(sessionCookieName)?.value);
}

export function passwordsMatch(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export const tableCookieName = "nfc_table";

export function createTableToken(table_no: string, restaurantSlug = "", durationMinutes = 60) {
  const payload = base64url(
    JSON.stringify({
      table_no,
      restaurant_slug: restaurantSlug,
      exp: Math.floor(Date.now() / 1000) + Math.max(5, durationMinutes) * 60
    })
  );
  return `${payload}.${signPayload(payload)}`;
}

export function verifyTableToken(token?: string | null, restaurantSlug?: string | null): string | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = signPayload(payload);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { table_no: string; restaurant_slug?: string; exp: number };
    if (!parsed.table_no || !parsed.exp) return null;
    if (restaurantSlug && parsed.restaurant_slug !== restaurantSlug) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed.table_no;
  } catch {
    return null;
  }
}
