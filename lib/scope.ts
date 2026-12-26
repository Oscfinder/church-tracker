import type { Group } from "./types";
import { inCellWindow, isMemberStage, type Stage } from "./compute";
import { todayISO } from "./dates";
import { HOME_CELL_ATTENDANCE_ENABLED } from "./features";

// What a person may see and do, worked out once from their login and the groups they lead (groups.leader_id = their person id).
// Admin, pastor and minister are "full": no limits. A Pastoral Care member sees only the people assigned to them; the Coordinator also sees
// every newcomer and every Pastoral Care follow-up. Pure functions, so pages and server actions share exactly the same rules.

/** The fields of a person that decide whether someone's scope includes them. */
export type PersonScopeFields = {
  cell_id: string | null; home_cell_id: string | null; group_id: string | null; fellowship_id: string | null;
  pastoral_care_id: string | null; role: string;
  /** When the person was first put in a virtual cell (starts the 6 month check-in window). Optional: a missing date counts as inside the window. */
  virtual_cell_assigned_at?: string | null;
};

/** The fields of a follow-up that decide whether someone may act on it. `pastoral_care_id` is the one on the follow-up's person. */
export type FollowUpScopeFields = { group_id: string | null; touchpoint: string; pastoral_care_id: string | null };

export type PastoralScope = { kind: "member" | "coordinator"; personId: string };

export type Scope = {
  full: boolean;
  /** Set for a Pastoral Care member or Coordinator, null for everyone else. */
  pastoral: PastoralScope | null;
  /** The groups this person leads (empty for full access and for Pastoral Care logins). Home cells are left out while HOME_CELL_ATTENDANCE_ENABLED is false. */
  groups: Group[];
  /** A leader whose only groups are home cells, while home cells are switched off: they have nothing to do yet. */
  homeCellOnly: boolean;
  /** Mark attendance: full access, or leading a virtual cell or a home cell. */
  canTakeAttendance: boolean;
  /** The Follow-ups page: full access, a Pastoral Care login, or leading a virtual cell, homogeneous group or fellowship. */
  canFollowUp: boolean;
  /** Assign a Pastoral Care member and a virtual cell, see Unassigned and First timers: full access and the Coordinator. */
  canAssign: boolean;
  /** Open this person's profile and see them in lists. */
  canSeePerson: (p: PersonScopeFields) => boolean;
  /** Mark this person present: they are in one of the leader's home cells, or in one of the leader's virtual cells and still inside its 6 month window. */
  canMarkAttendance: (p: PersonScopeFields) => boolean;
  /** Place this person in a department: full access, or the leader of the virtual cell they are in, when they are a Member (4+ visits, not serving yet). */
  canPlace: (p: { cell_id: string | null; stage: string }) => boolean;
  /** Set this person's home cell: full access, or the leader of their virtual cell once they are a Member (home cells are for members). */
  canSetHomeCell: (p: { cell_id: string | null; stage: string }) => boolean;
  /** Set this person's Fellowship, or tick "added to the group chat": full access, or the leader of their virtual cell. */
  canManageOwnCellPerson: (p: { cell_id: string | null }) => boolean;
  /** Open this group's page. */
  canSeeGroup: (groupId: string) => boolean;
  /** Log a contact on, or close, a follow-up. (Closing has more rules: see lib/actions.ts closeFollowUp.) */
  canActOnFollowUp: (f: FollowUpScopeFields) => boolean;
  /** See this follow-up in a list: everything the person can act on, plus (for the Coordinator) every Pastoral Care follow-up. */
  canSeeFollowUp: (f: FollowUpScopeFields) => boolean;
};

export function buildScope(allGroups: Group[], full: boolean, pastoral: PastoralScope | null = null, today: string = todayISO()): Scope {
  // Home cells do not take attendance for now (lib/features.ts): they are left out of what a leader leads.
  const groups = HOME_CELL_ATTENDANCE_ENABLED ? allGroups : allGroups.filter((g) => g.kind !== "home_cell");
  const homeCellOnly = !full && !pastoral && allGroups.length > 0 && groups.length === 0;
  const of = (kind: Group["kind"]) => groups.filter((g) => g.kind === kind);
  const cells = of("cell"), homeCells = of("home_cell"), homogeneous = of("homogeneous"), fellowships = of("fellowship");
  const ids = (list: Group[]) => new Set(list.map((g) => g.id));
  const cellIds = ids(cells), homeIds = ids(homeCells), homoIds = ids(homogeneous), fellowshipIds = ids(fellowships);
  const followUpGroupIds = new Set([...cellIds, ...homoIds, ...fellowshipIds]);
  const ledIds = ids(groups);
  const mine = (p: { pastoral_care_id: string | null }) => !!pastoral && p.pastoral_care_id === pastoral.personId;
  const coordinator = pastoral?.kind === "coordinator";

  const inOwnCell = (p: { cell_id: string | null }) => !!p.cell_id && cellIds.has(p.cell_id);
  const actOn = (f: FollowUpScopeFields) =>
    full || (f.touchpoint === "pastoral_care" ? mine(f) : !!f.group_id && followUpGroupIds.has(f.group_id));

  return {
    full,
    pastoral,
    groups: full ? [] : groups,
    homeCellOnly,
    canTakeAttendance: full || cells.length > 0 || homeCells.length > 0,
    canFollowUp: full || !!pastoral || followUpGroupIds.size > 0,
    canAssign: full || coordinator,
    canSeePerson: (p) => full
      || inOwnCell(p)
      || (!!p.home_cell_id && homeIds.has(p.home_cell_id))
      || (!!p.group_id && homoIds.has(p.group_id))
      || (!!p.fellowship_id && fellowshipIds.has(p.fellowship_id))
      || mine(p)
      || (coordinator && p.role === "attendee"),
    // A virtual cell leader checks in everyone in the cell (Members too) for 6 months from the day the person was put in it; a home cell has no such limit.
    canMarkAttendance: (p) => full || (inOwnCell(p) && inCellWindow(p.virtual_cell_assigned_at, today)) || (!!p.home_cell_id && homeIds.has(p.home_cell_id)),
    canPlace: (p) => full || (p.stage === "member" && inOwnCell(p)),
    canSetHomeCell: (p) => full || (isMemberStage(p.stage as Stage) && inOwnCell(p)),
    canManageOwnCellPerson: (p) => full || inOwnCell(p),
    canSeeGroup: (id) => full || ledIds.has(id),
    canActOnFollowUp: actOn,
    canSeeFollowUp: (f) => actOn(f) || (coordinator && f.touchpoint === "pastoral_care"),
  };
}
