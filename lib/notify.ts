import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Group } from "./types";
import { assignmentMessage, cellJoinedMessage, pastoralAssignedMessage, pastoralCareMessage, welcomeMessage, type AssignedPerson } from "./email-core";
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
 * A first timer was registered: email the Pastoral Care address if PASTORAL_CARE_EMAIL is set, and a short welcome to the newcomer if they gave an email.
 * Nobody else is told yet: leaders hear about the person when they are assigned to a virtual cell or group (see notifyAssignment).
 * An address is never emailed twice in the same save.
 */
export async function notifyRegistration(batch: string, db: SupabaseClient, person: PersonLite): Promise<void> {
  void db;
  const cfg = emailConfig();
  const sentTo = new Set<string>();
  const first = (to: string | null) => { if (!to) return true; const k = to.toLowerCase(); if (sentTo.has(k)) return false; sentTo.add(k); return true; };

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

// ---------------------------------------------------------------------------
// Assignment emails. Only the NEW Pastoral Care person / cell leader is emailed (nobody else is copied), only when something actually changed, and
// one summary email per recipient when several people were assigned in one action. A missing address or a failed send is logged and never blocks the save.
// ---------------------------------------------------------------------------

/** How many emails went out, were only previewed, were skipped (no address, no leader) or failed. */
export type Tally = { sent: number; preview: number; skipped: number; failed: number };
const newTally = (): Tally => ({ sent: 0, preview: 0, skipped: 0, failed: 0 });

export type PastoralAssignment = { person: PersonLite & { first_visit_date: string }; recipientId: string };
export type CellAssignment = { person: PersonLite & { first_visit_date: string }; cellId: string; pastoralName: string | null };

const lite = (p: PersonLite & { first_visit_date: string }, extra: Partial<AssignedPerson> = {}): AssignedPerson => ({ id: p.id, name: p.full_name, phone: p.phone, visitDate: p.first_visit_date, ...extra });

/** "[Name] has been assigned to you": to the Pastoral Care person (or Coordinator) just given these people. */
export async function notifyPastoralAssigned(batch: string, db: SupabaseClient, items: PastoralAssignment[]): Promise<Tally> {
  const tally = newTally();
  const by = new Map<string, PastoralAssignment[]>();
  for (const it of items) by.set(it.recipientId, [...(by.get(it.recipientId) ?? []), it]);
  const cfg = emailConfig();
  for (const [recipientId, list] of by) {
    try {
      const r = (await db.from("people").select("*").eq("id", recipientId).maybeSingle()).data as LeaderRow | null;
      if (!r) continue;
      const message = pastoralAssignedMessage({ recipientName: r.full_name, people: list.map((l) => lite(l.person)), appUrl: cfg.appUrl });
      tally[await sendEmail({ batch, type: "pastoral_assignment", to: r.email, recipientName: r.full_name, message, personId: list[0].person.id })]++;
    } catch (e) {
      console.error("Pastoral Care assignment email failed:", e instanceof Error ? e.message : e);
    }
  }
  return tally;
}

/** "[Name] has joined your virtual cell": to the leader of the cell. A cell with no leader is logged as skipped. */
export async function notifyCellJoined(batch: string, db: SupabaseClient, items: CellAssignment[]): Promise<Tally> {
  const tally = newTally();
  const cfg = emailConfig();
  const cells = new Map<string, Group | null>();
  const byLeader = new Map<string, CellAssignment[]>();
  for (const it of items) {
    try {
      if (!cells.has(it.cellId)) cells.set(it.cellId, (await db.from("groups").select("*").eq("id", it.cellId).maybeSingle()).data as Group | null);
      const cell = cells.get(it.cellId);
      if (!cell) continue;
      if (!cell.leader_id) {
        await recordEmail({ batch, type: "leader_assignment", status: "skipped", reason: "no_leader", subject: `${it.person.full_name} has joined your virtual cell`, personId: it.person.id, groupId: cell.id });
        tally.skipped++;
        continue;
      }
      byLeader.set(cell.leader_id, [...(byLeader.get(cell.leader_id) ?? []), it]);
    } catch (e) {
      console.error("Virtual cell email failed:", e instanceof Error ? e.message : e);
    }
  }
  for (const [leaderId, list] of byLeader) {
    try {
      const leader = (await db.from("people").select("*").eq("id", leaderId).maybeSingle()).data as LeaderRow | null;
      if (!leader) continue;
      const message = cellJoinedMessage({ leaderName: leader.full_name, people: list.map((l) => lite(l.person, { pastoralName: l.pastoralName })), appUrl: cfg.appUrl });
      tally[await sendEmail({ batch, type: "leader_assignment", to: leader.email, recipientName: leader.full_name, message, personId: list[0].person.id, groupId: list[0].cellId })]++;
    } catch (e) {
      console.error("Virtual cell email failed:", e instanceof Error ? e.message : e);
    }
  }
  return tally;
}
