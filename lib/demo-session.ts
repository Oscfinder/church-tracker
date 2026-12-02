import { createHmac, timingSafeEqual } from "node:crypto";

// Demo mode only: a signed cookie that says "this browser is logged in as demo user X".
// The proxy checks the signature (cheap, optimistic); the server checks the user still exists and is active.

export const DEMO_COOKIE = "demo_session";
export const DEMO_SESSION_HOURS = 8;

const secret = () => process.env.DEMO_AUTH_SECRET ?? "church-tracker-demo-secret";
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function signDemoSession(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, exp: Date.now() + DEMO_SESSION_HOURS * 3600_000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The user id inside a valid, unexpired token, otherwise null. */
export function verifyDemoSession(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(payload, "base64url").toString()) as { u?: string; exp?: number };
    return u && exp && exp > Date.now() ? u : null;
  } catch {
    return null;
  }
}
