import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "bgti_admin_session";

function getSecret(): string {
  return process.env.ADMIN_PASSWORD || "BGTI@2026";
}

function signToken(payload: string): string {
  const hmac = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${hmac}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = signToken(payload).split(".")[1];
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function createAdminCookieValue(): string {
  return signToken(`admin:${Date.now()}`);
}

export const ADMIN_COOKIE_NAME = COOKIE_NAME;
