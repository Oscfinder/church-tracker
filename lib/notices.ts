import "server-only";
import type { Group } from "./types";
import { getDb } from "./db";
import { getAdminDb } from "./supabase-server";
import type { EmailReason, EmailStatus, EmailType } from "./email-core";

// The on-screen message after a save: what happened with each email. Read back from email_log by the save's batch id.

export type EmailLogRow = {
  id: string; to_email: string | null; recipient_name: string | null; subject: string; type: EmailType; status: EmailStatus;
  reason: EmailReason | null; error: string | null; person_id: string | null; group_id: string | null; batch: string | null; created_at: string;
};
export type Notice = { tone: "ok" | "info" | "warn" | "muted"; text: string };

export async function emailNotices(batch: string | undefined): Promise<Notice[]> {
  if (!batch) return [];
  let rows: EmailLogRow[] = [];
  try {
    rows = ((await getAdminDb().from("email_log").select("*").eq("batch", batch).order("created_at")).data ?? []) as EmailLogRow[];
  } catch {
    return [];
  }
  if (!rows.length) return [];
  const groups = ((await getDb().from("groups").select("*")).data ?? []) as Group[];
  const groupName = (id: string | null) => groups.find((g) => g.id === id)?.name ?? null;

  const out: Notice[] = [];
  for (const r of rows) {
    const who = r.recipient_name ? ` (${r.recipient_name})` : "";
    const g = groupName(r.group_id);
    if (r.status === "preview") {
      out.push({ tone: "info", text: `Email would be sent to ${r.to_email}${who}: “${r.subject}”${r.reason === "no_key" ? ". RESEND_API_KEY is not set, so nothing was sent." : ". Demo mode: nothing is sent."}` });
    } else if (r.status === "sent") {
      out.push({ tone: "ok", text: `Email sent to ${r.to_email}${who}.` });
    } else if (r.status === "failed") {
      out.push({ tone: "warn", text: `Saved, but the email failed (${r.to_email}${who}). ${r.error ?? ""}`.trim() });
    } else if (r.reason === "no_email") {
      out.push({ tone: "muted", text: `${r.recipient_name ?? "The recipient"} has no email address, so no email was sent${g ? ` (${g})` : ""}. Add it on their profile.` });
    } else if (r.reason === "no_leader") {
      out.push({ tone: "warn", text: `${g ?? "This group"} has no leader set, so no leader was emailed.` });
    } else if (r.reason === "unchanged") {
      out.push({ tone: "muted", text: `Already in ${g ?? "this group"}: the leader was not emailed again.` });
    } else if (r.reason === "invalid_email") {
      out.push({ tone: "warn", text: "The email address was not valid, so it was not saved." });
    }
    // not_configured (no Pastoral Care address) and duplicate (same address twice) are logged but not worth a message.
  }
  return out;
}

/** The most recent emails, for the Users screen. */
export async function recentEmails(limit = 20): Promise<EmailLogRow[]> {
  const rows = ((await getAdminDb().from("email_log").select("*").order("created_at", { ascending: false }).range(0, limit - 1)).data ?? []) as EmailLogRow[];
  return rows;
}
