import type { Group } from "./types";
import { isInFellowship } from "./compute";

// What a leader may see and do, worked out once from the groups they lead (groups.leader_id = their person id).
// Pastor, minister and pastoral team are "full": no limits. Pure functions, so pages and server actions share exactly the same rules.

/** The fields of a person that decide whether a leader's groups include them. */
export type PersonScopeFields = { cell_id: string | null; home_cell_id: string | null; group_id: string | null; gender: string; marital_status: string };

export type Scope = {
  full: boolean;
  /** The groups this person leads (empty for full access). */
  groups: Group[];
  /** Mark attendance: full access, or leading a virtual cell or a home cell. */
  canTakeAttendance: boolean;
  /** Follow-ups: full access, or leading a virtual cell, homogeneous group or fellowship. */
  canFollowUp: boolean;
  /** Open this person's profile (read-only) and see them in lists: they belong to any group the leader leads. */
  canSeePerson: (p: PersonScopeFields) => boolean;
  /** Mark this person present: they are in one of the leader's virtual cells or home cells. */
  canMarkAttendance: (p: PersonScopeFields) => boolean;
  /** Place this person in a department: full access, or the leader of the virtual cell they are in, when they are a Member (4+ visits, not serving yet). */
  canPlace: (p: { cell_id: string | null; stage: string }) => boolean;
  /** Open this group's page. */
  canSeeGroup: (groupId: string) => boolean;
  /** Log a contact on, or integrate, a follow-up: it belongs to a group the leader leads. */
  canActOnFollowUp: (f: { group_id: string | null }) => boolean;
};

export function buildScope(groups: Group[], full: boolean): Scope {
  const of = (kind: Group["kind"]) => groups.filter((g) => g.kind === kind);
  const cells = of("cell"), homeCells = of("home_cell"), homogeneous = of("homogeneous"), fellowships = of("fellowship");
  const ids = (list: Group[]) => new Set(list.map((g) => g.id));
  const cellIds = ids(cells), homeIds = ids(homeCells), homoIds = ids(homogeneous);
  const followUpGroupIds = new Set([...cellIds, ...homoIds, ...ids(fellowships)]);
  const ledIds = ids(groups);

  return {
    full,
    groups: full ? [] : groups,
    canTakeAttendance: full || cells.length > 0 || homeCells.length > 0,
    canFollowUp: full || followUpGroupIds.size > 0,
    canSeePerson: (p) => full
      || (!!p.cell_id && cellIds.has(p.cell_id))
      || (!!p.home_cell_id && homeIds.has(p.home_cell_id))
      || (!!p.group_id && homoIds.has(p.group_id))
      || fellowships.some((g) => isInFellowship(g.name, p)),
    canMarkAttendance: (p) => full || (!!p.cell_id && cellIds.has(p.cell_id)) || (!!p.home_cell_id && homeIds.has(p.home_cell_id)),
    canPlace: (p) => full || (p.stage === "member" && !!p.cell_id && cellIds.has(p.cell_id)),
    canSeeGroup: (id) => full || ledIds.has(id),
    canActOnFollowUp: (f) => full || (!!f.group_id && followUpGroupIds.has(f.group_id)),
  };
}
