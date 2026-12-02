import type { AttendanceReopen, AttendanceSubmission } from "./types";

// The pure part of "Submit attendance" (no database, no Next.js): which submissions are still in force.
// A submission counts until a re-open row points at it; submitting again after a re-open adds a new submission.

/** The submissions that are still in force: those with no re-open pointing at them. Newest wins if (oddly) there are two for a cell. For one service. */
export function activeSubmissions(subs: AttendanceSubmission[], reopens: Pick<AttendanceReopen, "submission_id">[]): Map<string, AttendanceSubmission> {
  const reopened = new Set(reopens.map((r) => r.submission_id));
  const out = new Map<string, AttendanceSubmission>();
  for (const s of [...subs].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))) if (!reopened.has(s.id)) out.set(s.cell_id, s);
  return out;
}

/** The same rule across every service: "serviceId:cellId" -> the submission in force. */
export function activeSubmissionsByService(subs: AttendanceSubmission[], reopens: Pick<AttendanceReopen, "submission_id">[]): Map<string, AttendanceSubmission> {
  const reopened = new Set(reopens.map((r) => r.submission_id));
  const out = new Map<string, AttendanceSubmission>();
  for (const s of [...subs].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))) if (!reopened.has(s.id)) out.set(`${s.service_id}:${s.cell_id}`, s);
  return out;
}
