import type { PastoralPerson } from "./users";

// The "Pastoral Care member" dropdowns: every Pastoral Care member and Coordinator, with how many people each one has assigned,
// so the work is shared fairly. Pure, so the profile, the Unassigned screen and Oversight use the same wording.

export type PastoralOption = { id: string; name: string; isCoordinator: boolean; assigned: number; label: string };

/** `people` only needs pastoral_care_id. */
export function pastoralOptions(team: PastoralPerson[], people: { pastoral_care_id: string | null }[]): PastoralOption[] {
  const counts = new Map<string, number>();
  for (const p of people) if (p.pastoral_care_id) counts.set(p.pastoral_care_id, (counts.get(p.pastoral_care_id) ?? 0) + 1);
  return team.map((t) => {
    const assigned = counts.get(t.personId) ?? 0;
    const isCoordinator = t.role === "pastoral_coordinator";
    return { id: t.personId, name: t.name, isCoordinator, assigned, label: `${t.name}${isCoordinator ? " (Coordinator)" : ""} · ${assigned} assigned` };
  });
}
