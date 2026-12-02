import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { getAdminDb } from "./supabase-server";

// "Forgot password" links. A link carries a random token. Only the SHA-256 hash of the token is stored, so a copy of the database
// cannot be used to reset anyone's password. A link works once, expires, and asking for a new one cancels the old one.

export const RESET_MINUTES = 60;
/** How many reset emails one login can be sent per hour. More are silently ignored, so nobody can use the form to spam someone. */
export const MAX_REQUESTS_PER_HOUR = 3;

type Row = { id: string; user_id: string; token_hash: string; expires_at: string; used_at: string | null; created_at: string };
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** A fresh token for this login, or null if they have asked too often in the last hour. */
export async function createResetToken(userId: string): Promise<string | null> {
  const db = getAdminDb();
  const rows = ((await db.from("password_resets").select("*").eq("user_id", userId)).data ?? []) as Row[];
  if (rows.filter((r) => Date.now() - Date.parse(r.created_at) < 3600_000).length >= MAX_REQUESTS_PER_HOUR) return null;

  await db.from("password_resets").update({ used_at: new Date().toISOString() }).eq("user_id", userId).is("used_at", null); // only the newest link works
  const token = randomBytes(32).toString("base64url");
  await db.from("password_resets").insert({
    user_id: userId, token_hash: hashToken(token), created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + RESET_MINUTES * 60_000).toISOString(),
  });
  return token;
}

/** Who this token is for, if it exists, has not been used and has not expired. Does not use it up. */
export async function checkResetToken(token: string): Promise<{ userId: string } | null> {
  if (!token || token.length > 200) return null;
  const row = (await getAdminDb().from("password_resets").select("*").eq("token_hash", hashToken(token)).maybeSingle()).data as Row | null;
  if (!row || row.used_at || Date.parse(row.expires_at) <= Date.now()) return null;
  return { userId: row.user_id };
}

/** Use the token up. Returns the login it was for, or null if it is invalid, expired, or someone just used it. */
export async function consumeResetToken(token: string): Promise<string | null> {
  const valid = await checkResetToken(token);
  if (!valid) return null;
  const claimed = (await getAdminDb().from("password_resets").update({ used_at: new Date().toISOString() }).eq("token_hash", hashToken(token)).is("used_at", null).select()).data as Row[] | null;
  return claimed && claimed.length ? valid.userId : null; // only one request can claim it
}
