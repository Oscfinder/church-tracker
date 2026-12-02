import { diffDays } from "./dates";
import type { FollowUpView } from "./compute";
import type { FollowUpStatus } from "./types";

// THE overdue rule. Every screen that says "overdue" (Dashboard, Follow-ups, Cells & Groups, My people, Reports, Oversight)
// goes through isOverdueAt, so the numbers match across the app.

/** A pending follow-up (no contact logged yet) is overdue once it has waited MORE than this many days. */
export const OVERDUE_DAYS = 3;
/** A contacted follow-up is overdue when nothing new has been logged for this many days or more. */
export const STALE_DAYS = 14;

/** What the rule needs from a follow-up. A FollowUpView has all of it. */
export type OverdueInput = {
  status: FollowUpStatus;
  created_at: string;
  integrated_at: string | null;
  unassigned: boolean;
  logs: { created_at: string }[];
};

/**
 * Was this follow-up overdue on date `asOf` (YYYY-MM-DD)? Works for today and for any past date (Reports, Oversight),
 * reconstructing its state that day from its contact logs and integrated date:
 * - not created yet, or already integrated: never overdue;
 * - no contact logged yet (pending): overdue when assigned and waiting more than OVERDUE_DAYS days;
 * - contacted: overdue when the newest contact is STALE_DAYS days old or more.
 */
export function isOverdueAt(f: OverdueInput, asOf: string): boolean {
  const created = f.created_at.slice(0, 10);
  if (created > asOf) return false;
  if (f.status === "integrated" && (!f.integrated_at || f.integrated_at.slice(0, 10) <= asOf)) return false;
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
