import "server-only";
import { getDb } from "./db";
import { activeSubmissions } from "./attendance-core";
import type { AttendanceReopen, AttendanceSubmission } from "./types";

// "Submit attendance": a virtual cell or home cell leader submits a cell's attendance for a service, and from then on cannot mark or
// unmark anyone in that cell for that service. Only full access can re-open it. Submissions and re-opens are never edited or deleted:
// a submission is "active" until a re-open row points at it, and submitting again after a re-open adds a new submission row.

export { activeSubmissions } from "./attendance-core"; // the pure rule lives in attendance-core.ts

/** cell id -> its active submission, for one service. */
export async function loadActiveSubmissions(serviceId: string): Promise<Map<string, AttendanceSubmission>> {
  const db = getDb();
  const [subs, reopens] = await Promise.all([
    db.from("attendance_submissions").select("*").eq("service_id", serviceId),
    db.from("attendance_reopens").select("*").eq("service_id", serviceId),
  ]);
  if (subs.error) throw new Error(subs.error.message);
  if (reopens.error) throw new Error(reopens.error.message);
  return activeSubmissions((subs.data ?? []) as AttendanceSubmission[], (reopens.data ?? []) as AttendanceReopen[]);
}

/** cell id -> its most recent re-open for one service (who, when, why). Shown to full access only. */
export async function loadLatestReopens(serviceId: string): Promise<Map<string, AttendanceReopen>> {
  const res = await getDb().from("attendance_reopens").select("*").eq("service_id", serviceId);
  if (res.error) throw new Error(res.error.message);
  const out = new Map<string, AttendanceReopen>();
  for (const r of ((res.data ?? []) as AttendanceReopen[]).sort((a, b) => a.reopened_at.localeCompare(b.reopened_at))) out.set(r.cell_id, r);
  return out;
}

/** Is this person in a cell or home cell whose attendance for this service has been submitted? Then a leader may not change their attendance. */
export async function isLockedForLeaders(person: { cell_id: string | null; home_cell_id: string | null }, serviceId: string): Promise<boolean> {
  const ids = [person.cell_id, person.home_cell_id].filter((x): x is string => !!x);
  if (!ids.length) return false;
  const active = await loadActiveSubmissions(serviceId);
  return ids.some((id) => active.has(id));
}
