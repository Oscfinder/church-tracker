import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Group } from "./types";
import { assignmentMessage, fellowshipMessage, pastoralCareMessage, welcomeMessage } from "./email-core";
import { emailConfig, recordEmail, sendEmail } from "./email";

// Who gets told what, and when. These run AFTER a save has succeeded and never throw into it (the actions wrap them too):
// a leader with no email, a missing leader, or a send that fails is logged and reported on screen, and the save stands.

type PersonLite = { id: string; full_name: string; phone: string | null; email: string | null };
type LeaderRow = { id: string; full_name: string; email: string | null };

const KIND: Record<Group["kind"], string> = { cell: "Virtual cell", home_cell: "Home cell", homogeneous: "Homogeneous group", fellowship: "Fellowship" };
const info = (p: PersonLite) => ({ name: p.full_name, phone: p.phone, email: p.email });

async function leaderOf(db: SupabaseClient, group: Group): Promise<LeaderRow | null> {
  if (!group.leader_id) return null;
  return ((await db.from("people").select("*").eq("id", group.leader_id).maybeSingle()).data as LeaderRow | null) ?? null;
}

/**
 * Someone was assigned to a virtual cell, home cell or homogeneous group: email that group's leader.
 * `unchanged` = the person was already in this group (the form was saved again), so nobody is emailed again; that is logged.
 */
export async function notifyAssignment(batch: string, db: SupabaseClient, person: PersonLite, groupId: string, unchanged = false): Promise<void> {
  const group = (await db.from("groups").select("*").eq("id", groupId).maybeSingle()).data as Group | null;
  if (!group) return;
  const subject = `New person in ${group.name}: ${person.full_name}`;
  const base = { batch, type: "leader_assignment" as const, subject, personId: person.id, groupId: group.id };

  if (unchanged) return recordEmail({ ...base, status: "skipped", reason: "unchanged" });
  const leader = await leaderOf(db, group);
  if (!leader) return recordEmail({ ...base, status: "skipped", reason: "no_leader" });

  const cfg = emailConfig();
  const message = assignmentMessage({ leaderName: leader.full_name, person: info(person), groupName: group.name, groupLabel: KIND[group.kind], appUrl: cfg.appUrl, groupId: group.id });
  await sendEmail({ batch, type: "leader_assignment", to: leader.email, recipientName: leader.full_name, message, personId: person.id, groupId: group.id });
}

/**
 * A first timer was registered: email the leaders of the two fellowships they belong to (one email each, even if one person leads both),
 * the Pastoral Care address if PASTORAL_CARE_EMAIL is set, and a short welcome to the newcomer if they gave an email.
 * An address is never emailed twice in the same save.
 */
export async function notifyRegistration(batch: string, db: SupabaseClient, person: PersonLite, fellowships: Group[]): Promise<void> {
  const cfg = emailConfig();
  const sentTo = new Set<string>();
  const first = (to: string | null) => { if (!to) return true; const k = to.toLowerCase(); if (sentTo.has(k)) return false; sentTo.add(k); return true; };

  // Fellowship leaders
  const byLeader = new Map<string, Group[]>();
  for (const g of fellowships) {
    if (!g.leader_id) await recordEmail({ batch, type: "leader_assignment", status: "skipped", reason: "no_leader", subject: `New first timer for ${g.name}: ${person.full_name}`, personId: person.id, groupId: g.id });
    else byLeader.set(g.leader_id, [...(byLeader.get(g.leader_id) ?? []), g]);
  }
  for (const [leaderId, groups] of byLeader) {
    const leader = (await db.from("people").select("*").eq("id", leaderId).maybeSingle()).data as LeaderRow | null;
    const message = fellowshipMessage({ leaderName: leader?.full_name ?? "there", person: info(person), groupNames: groups.map((g) => g.name), appUrl: cfg.appUrl, groupId: groups.length === 1 ? groups[0].id : null });
    if (!first(leader?.email ?? null)) {
      await recordEmail({ batch, type: "leader_assignment", status: "skipped", reason: "duplicate", to: leader?.email, recipientName: leader?.full_name, subject: message.subject, personId: person.id, groupId: groups[0].id });
      continue;
    }
    await sendEmail({ batch, type: "leader_assignment", to: leader?.email ?? null, recipientName: leader?.full_name ?? null, message, personId: person.id, groupId: groups[0].id });
  }

  // Pastoral Care
  const pastoral = pastoralCareMessage({ person: info(person), appUrl: cfg.appUrl });
  if (!cfg.pastoralCare) {
    await recordEmail({ batch, type: "pastoral_care", status: "skipped", reason: "not_configured", subject: pastoral.subject, personId: person.id });
  } else if (!first(cfg.pastoralCare)) {
    await recordEmail({ batch, type: "pastoral_care", status: "skipped", reason: "duplicate", to: cfg.pastoralCare, recipientName: "Pastoral Care", subject: pastoral.subject, personId: person.id });
  } else {
    await sendEmail({ batch, type: "pastoral_care", to: cfg.pastoralCare, recipientName: "Pastoral Care", message: pastoral, personId: person.id });
  }

  // Welcome, only if they gave an email
  if (person.email) await sendEmail({ batch, type: "welcome", to: person.email, recipientName: person.full_name, message: welcomeMessage(person.full_name, cfg.appUrl), personId: person.id });
}

/** The email typed in a form was not a valid address, so it was not saved. Logged so the screen can say so. */
export async function noteInvalidEmail(batch: string, personName: string, personId: string): Promise<void> {
  await recordEmail({ batch, type: "other", status: "skipped", reason: "invalid_email", subject: `Email address not saved: ${personName}`, personId });
}
