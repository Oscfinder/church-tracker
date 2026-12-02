import "server-only";
import { randomUUID } from "node:crypto";
import { isDemoMode } from "./env";
import { getAdminDb } from "./supabase-server";
import { deliver, type EmailReason, type EmailStatus, type EmailType, type Message } from "./email-core";

// Sending an email and writing it to email_log. email_log holds addresses, so it is read and written only through the
// server's admin client (like app_users). Nothing here is allowed to break a save: a failure is logged and reported, not thrown.

export function emailConfig() {
  return {
    apiKey: process.env.RESEND_API_KEY || undefined,
    from: process.env.EMAIL_FROM || undefined,
    pastoralCare: (process.env.PASTORAL_CARE_EMAIL || "").trim() || undefined,
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    demo: isDemoMode,
  };
}

/** One id per save, so the screen can show exactly what happened for that save. */
export const newBatch = () => randomUUID();

export type LogEntry = {
  batch: string; type: EmailType; status: EmailStatus; reason?: EmailReason; error?: string;
  to?: string | null; recipientName?: string | null; subject: string; personId?: string | null; groupId?: string | null;
};

/** Write one row to email_log. Never throws. */
export async function recordEmail(e: LogEntry): Promise<void> {
  try {
    await getAdminDb().from("email_log").insert({
      to_email: e.to ?? null, recipient_name: e.recipientName ?? null, subject: e.subject, type: e.type, status: e.status,
      reason: e.reason ?? null, error: e.error ?? null, person_id: e.personId ?? null, group_id: e.groupId ?? null,
      batch: e.batch, created_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("Could not write email_log:", err instanceof Error ? err.message : err);
  }
}

/**
 * Send a message to one person and log what happened. No address: logged as skipped (no_email). Demo mode or no RESEND_API_KEY:
 * not sent, logged as a preview. Otherwise it goes through Resend, and a failure is logged as failed.
 */
export async function sendEmail(a: {
  batch: string; type: EmailType; to: string | null; recipientName: string | null; message: Message; personId?: string | null; groupId?: string | null;
}): Promise<EmailStatus> {
  const base = { batch: a.batch, type: a.type, to: a.to, recipientName: a.recipientName, subject: a.message.subject, personId: a.personId, groupId: a.groupId };
  if (!a.to) {
    await recordEmail({ ...base, status: "skipped", reason: "no_email" });
    return "skipped";
  }
  const cfg = emailConfig();
  const result = await deliver({ to: a.to, ...a.message }, { apiKey: cfg.apiKey, from: cfg.from, demo: cfg.demo });
  await recordEmail({ ...base, status: result.status, reason: result.reason, error: result.error });
  return result.status;
}
