import { diffDays } from "./dates";
import type { FollowUpView } from "./compute";
import type { FollowUpStatus } from "./types";

// THE overdue rule. Every screen that says "overdue" (Dashboard, Follow-ups, Church structure, My people, Reports, Oversight)
// goes through isOverdueAt, so the numbers match across the app.

/** A follow-up that needs its first contact is overdue once it has waited MORE than this many days. */
export const OVERDUE_DAYS = 3;
/** An in-progress follow-up is overdue when nothing new has been logged for this many days or more. */
export const STALE_DAYS = 14;

/** What the rule needs from a follow-up. A FollowUpView has all of it. */
export type OverdueInput = {
  status: FollowUpStatus;
  created_at: string;
  /** When the waiting started: when the Pastoral Care person (or virtual cell) was assigned. null = not started (unassigned). Left out = created_at. */
  clockStart?: string | null;
  /** When it closed (null while open). Whether the person is Integrated makes no difference: only an open follow-up can be overdue. */
  closedAt: string | null;
  unassigned: boolean;
  logs: { created_at: string }[];
};

/**
 * Was this follow-up overdue on date `asOf` (YYYY-MM-DD)? Works for today and for any past date (Reports, Oversight),
 * reconstructing its state that day from its contact logs and integrated date:
 * - not created yet, or already closed: never overdue;
 * - no contact logged yet (Needs first contact): overdue when waiting more than OVERDUE_DAYS days since it was assigned (Pastoral Care: since the Pastoral Care person was assigned; virtual cell: since the person was put in the cell). Unassigned people are never overdue;
 * - contacted (In progress): overdue when the newest contact is STALE_DAYS days old or more.
 */
export function isOverdueAt(f: OverdueInput, asOf: string): boolean {
  if (f.clockStart === null) return false; // nobody assigned yet: the clock has not started, so it cannot be overdue
  const created = (f.clockStart ?? f.created_at).slice(0, 10);
  if (created > asOf) return false;
  if (f.status === "closed" && (!f.closedAt || f.closedAt.slice(0, 10) <= asOf)) return false;
  const lastContact = f.logs.map((l) => l.created_at.slice(0, 10)).filter((d) => d <= asOf).sort().pop();
  if (!lastContact) return !f.unassigned && diffDays(asOf, created) > OVERDUE_DAYS;
  return diffDays(asOf, lastContact) >= STALE_DAYS;
}

/** Overdue today. */
export const isOverdue = (f: OverdueInput, today: string): boolean => isOverdueAt(f, today);

/** Days since the newest contact was logged, or null if there is none. */
export function daysSinceContact(f: Pick<FollowUpView, "logs">, today: string): number | null {
  const last = f.logs[0]; // newest first
  return last ? Math.max(0, diffDays(today, last.created_at.slice(0, 10))) : null;
}

/**
 * Closing needs at least one logged contact on that follow-up: always for Pastoral Care, and for a virtual cell follow-up unless the person closing is
 * Admin, Pastor or Minister (they may close any follow-up at any time). The 6-month automatic close never needs a contact.
 * Used by the Close button (greyed out, "Log a contact first") and by the server action, so both say the same thing.
 */
export function closeNeedsContact(role: string, touchpoint: string): boolean {
  if (touchpoint === "pastoral_care") return true;
  return touchpoint === "cell" && !(role === "admin" || role === "pastor" || role === "minister");
}
