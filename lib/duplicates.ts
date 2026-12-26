// Finding people who may be the same person. Pure functions, so registration, login creation and the Admin's Possible duplicates screen agree.

export type DupPerson = { id: string; full_name: string; phone: string | null; email: string | null };

/** Digits only; the last 10 are compared, so 0801 234 5678, +234 801 234 5678 and 2348012345678 match. Fewer than 7 digits is not a phone number. */
export function normPhone(s: string | null | undefined): string {
  const d = (s ?? "").replace(/\D/g, "");
  return d.length < 7 ? "" : d.slice(-10);
}
export const normEmail = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase();
/** Lower case, single spaces, words in alphabetical order, so "Ada Obi" and "OBI  ada" match. */
export const normName = (s: string | null | undefined): string => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).sort().join(" ");

/** Existing people with the same phone number or the same email address as someone about to be added. (A name alone is not enough to warn at registration.) */
export function findMatches<T extends DupPerson>(people: T[], probe: { phone?: string | null; email?: string | null }): T[] {
  const phone = normPhone(probe.phone), email = normEmail(probe.email);
  if (!phone && !email) return [];
  return people.filter((p) => (!!phone && normPhone(p.phone) === phone) || (!!email && normEmail(p.email) === email));
}

export type DupReason = "phone" | "email" | "name";
export type DupGroup<T extends DupPerson> = { people: T[]; reasons: DupReason[] };

/** Groups of records that share a phone number, an email address or a full name. A record that matches different people on different things joins one group. */
export function duplicateGroups<T extends DupPerson>(people: T[]): DupGroup<T>[] {
  const parent = new Map<string, string>(people.map((p) => [p.id, p.id]));
  const find = (x: string): string => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x)!)!); x = parent.get(x)!; } return x; };
  const union = (a: string, b: string) => { const [ra, rb] = [find(a), find(b)]; if (ra !== rb) parent.set(ra, rb); };
  const reasonsBy = new Map<string, Set<DupReason>>(); // root -> reasons, filled below
  const seen: { reason: DupReason; key: string; ids: string[] }[] = [];
  const index = (reason: DupReason, keyOf: (p: T) => string) => {
    const by = new Map<string, string[]>();
    for (const p of people) { const k = keyOf(p); if (k) (by.get(k) ?? by.set(k, []).get(k)!).push(p.id); }
    for (const [key, ids] of by) if (ids.length > 1) { seen.push({ reason, key, ids }); for (const id of ids.slice(1)) union(ids[0], id); }
  };
  index("phone", (p) => normPhone(p.phone));
  index("email", (p) => normEmail(p.email));
  index("name", (p) => normName(p.full_name));
  for (const s of seen) { const r = find(s.ids[0]); (reasonsBy.get(r) ?? reasonsBy.set(r, new Set()).get(r)!).add(s.reason); }
  const members = new Map<string, T[]>();
  for (const p of people) (members.get(find(p.id)) ?? members.set(find(p.id), []).get(find(p.id))!).push(p);
  return [...members].filter(([, v]) => v.length > 1).map(([root, v]) => ({ people: v, reasons: [...(reasonsBy.get(root) ?? [])] }))
    .sort((a, b) => a.people[0].full_name.localeCompare(b.people[0].full_name));
}
