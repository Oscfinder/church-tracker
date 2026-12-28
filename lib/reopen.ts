// Who may reopen a closed follow-up. Pure (no server-only imports), so the screens and the server action use the same rule.

export const REOPEN_MIN_WORDS = 2;
export const REOPEN_MIN_CHARS = 8;
export const REOPEN_MAX_CHARS = 500;

/** The reason must be a few words, and not longer than the limit. Returns an error message, or null when it is fine. */
export function reopenReasonError(reason: string): string | null {
  const r = reason.trim();
  if (r.split(/\s+/).filter(Boolean).length < REOPEN_MIN_WORDS || r.length < REOPEN_MIN_CHARS) return "Write a few words to say why it is being reopened.";
  if (r.length > REOPEN_MAX_CHARS) return `Keep the reason under ${REOPEN_MAX_CHARS} characters.`;
  return null;
}

/**
 * Admin, Pastor and Minister may reopen any closed follow-up; the Pastoral Care Coordinator only a Pastoral Care one; anyone else only one they closed themselves.
 * A virtual cell follow-up past its 6 months cannot be reopened by anyone (it would close again straight away).
 */
export function reopenRule(user: { id: string; role: string }, f: { touchpoint: string; status: string; autoClosed: boolean; pastWindow: boolean; closed_by: string | null }): { can: boolean; note: string | null } {
  if (f.status !== "closed") return { can: false, note: null };
  if (f.autoClosed) return { can: false, note: "Closed automatically after 6 months" };
  if (f.pastWindow) return { can: false, note: "Past its 6 months, so it cannot be reopened" };
  const full = user.role === "admin" || user.role === "pastor" || user.role === "minister";
  const coordinator = user.role === "pastoral_coordinator" && f.touchpoint === "pastoral_care";
  const closer = !!f.closed_by && f.closed_by === user.id;
  return { can: full || coordinator || closer, note: null };
}
