import { diffDays } from "./dates";
import { isOverdueAt } from "./followup-rules";
import { HOME_CELL_ATTENDANCE_ENABLED } from "./features";
import { STAGE_LABEL, membersOfGroup, type FollowUpView, type Model } from "./compute";
import type { Period } from "./reports";
import type { AttendanceSubmission, ContactLog, Group } from "./types";
import type { PastoralPerson } from "./users";
import { missedStatusAt } from "./missed-service";

// Pastoral oversight: how each group leader is following up their people. Everything here is read-only and computed from the
// same data as the rest of the app. A contact is credited to the person who logged it (contact_logs.logged_by). Older contacts with
// no recorded author fall back to the leader of the group they were logged on. "Overdue" is the shared rule in lib/followup-rules.ts.

/** A leader with open follow-ups and no contact logged in this many days gets the "No activity" flag. */
export const NO_ACTIVITY_DAYS = 7;

export const KIND_LABEL: Record<Group["kind"], string> = { cell: "Virtual cell", home_cell: "Home cell", homogeneous: "Homogeneous group", fellowship: "Fellowship" };
export const KIND_ORDER: Group["kind"][] = ["cell", "home_cell", "homogeneous", "fellowship"];
const byKind = (a: Group, b: Group) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name);

const day = (iso: string) => iso.slice(0, 10);
const inP = (iso: string, p: Period) => day(iso) >= p.start && day(iso) <= p.end;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const mean1 = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

/** app_users.id -> person id. */
export type Authors = Map<string, string>;

/** The person a contact is credited to: whoever logged it, or (older rows, or an author we cannot find) the leader of the group. */
export function creditedTo(log: ContactLog, f: FollowUpView, authors: Authors): string | null {
  const author = log.logged_by ? authors.get(log.logged_by) : undefined;
  return author ?? f.group?.leader_id ?? (f.touchpoint === "pastoral_care" ? f.person.pastoral_care_id : null) ?? null;
}

export type LeaderMetrics = {
  /** The groups counted (the groups they lead, narrowed by the type filter). */
  groups: Group[];
  /** Distinct people in those groups (now). */
  people: number;
  /** False when they only lead home cells: those are for attendance, not follow-ups. */
  tracksFollowUps: boolean;
  /** Follow-ups of their groups created by the end of the period. */
  followUps: number;
  /** Not yet closed at the end of the period. */
  open: number;
  /** Follow-ups this person logged a contact on during the period (any group; credited by who logged it). */
  contacted: number;
  /** Follow-ups closed during the period. */
  closed: number;
  /** Overdue at the end of the period. */
  overdue: number;
  /** Follow-ups closed by the end of the period, and the share of all their follow-ups that is. */
  closedByEnd: number;
  rate: number | null;
  /** Date of the newest contact credited to them (up to the end of the period). */
  lastActivity: string | null;
  daysSinceActivity: number | null;
  /** Open follow-ups but no contact logged for NO_ACTIVITY_DAYS days or more. */
  noActivity: boolean;
  /** Average days from creation to first contact, for follow-ups started in the period that have been contacted. */
  avgFirst: number | null;
  /**
   * Missed service, for the virtual cells they lead: items (a newcomer who missed a submitted service) whose first missed service is in the period;
   * how many are Contacted at the end of the period (a contact logged and no later service missed since); how many are overdue then (Needs contact more than
   * 3 days after the clock start: the first missed service, or the newest one once there has been a contact), not yet cleared;
   * and how many came back to a later service after being contacted.
   */
  missed: number;
  missedContacted: number;
  missedOverdue: number;
  missedReturned: number;
};

/** The numbers for one leader over one period. `groups` are the groups to count; contacts are credited by who logged them. */
export function leaderMetrics(m: Model, groups: Group[], period: Period, personId: string, authors: Authors): LeaderMetrics {
  const followUpGroups = groups.filter((g) => g.kind !== "home_cell");
  const ids = new Set(followUpGroups.map((g) => g.id));
  const fus = m.followUps.filter((f) => f.group_id && ids.has(f.group_id));

  const people = new Set<string>();
  for (const g of groups) for (const p of membersOfGroup(m, g)) people.add(p.id);

  const created = fus.filter((f) => day(f.created_at) <= period.end);
  const closedBy = (f: FollowUpView) => f.status === "closed" && (!f.closedAt || day(f.closedAt) <= period.end);
  const open = created.filter((f) => !closedBy(f));
  const closedByEnd = created.filter(closedBy);

  // Activity is about the person: every contact credited to them, whichever group it was on.
  const credited = m.followUps.flatMap((f) => f.logs.filter((l) => creditedTo(l, f, authors) === personId).map((l) => ({ f, l })));
  const logDates = credited.map(({ l }) => day(l.created_at)).filter((d) => d <= period.end).sort();
  const lastActivity = logDates[logDates.length - 1] ?? null;
  const daysSinceActivity = lastActivity ? diffDays(period.end, lastActivity) : null;

  const firstDays = fus
    .filter((f) => inP(f.created_at, period) && f.logs.length)
    .map((f) => Math.max(0, diffDays(f.logs.map((l) => day(l.created_at)).sort()[0], day(f.clockStart ?? f.created_at))));

  // Missed service (virtual cells only): see lib/missed-service.ts for what an item is.
  const cellIds = new Set(groups.filter((g) => g.kind === "cell").map((g) => g.id));
  const missedItems = m.missed.filter((i) => cellIds.has(i.cellId) && i.startDate >= period.start && i.startDate <= period.end);
  const statusAtEnd = (i: (typeof missedItems)[number]) => missedStatusAt(i, period.end);

  return {
    groups,
    people: people.size,
    tracksFollowUps: followUpGroups.length > 0,
    followUps: created.length,
    open: open.length,
    contacted: new Set(credited.filter(({ l }) => inP(l.created_at, period)).map(({ f }) => f.id)).size,
    closed: fus.filter((f) => f.status === "closed" && f.closedAt && inP(f.closedAt, period)).length,
    overdue: fus.filter((f) => isOverdueAt(f, period.end)).length,
    closedByEnd: closedByEnd.length,
    rate: pct(closedByEnd.length, created.length),
    lastActivity,
    daysSinceActivity,
    noActivity: open.length > 0 && (daysSinceActivity === null || daysSinceActivity >= NO_ACTIVITY_DAYS),
    avgFirst: mean1(firstDays),
    missed: missedItems.length,
    missedContacted: missedItems.filter((i) => statusAtEnd(i).contacted).length,
    missedOverdue: missedItems.filter((i) => statusAtEnd(i).overdue && (i.state === "open" || (i.state === "returned" && !!i.returnedDate && i.returnedDate > period.end))).length,
    missedReturned: missedItems.filter((i) => statusAtEnd(i).hasContact && i.state === "returned" && !!i.returnedDate && i.returnedDate <= period.end).length,
  };
}

/** Person id -> the groups they lead (groups.leader_id). */
export function groupsByLeader(m: Model): Map<string, Group[]> {
  const out = new Map<string, Group[]>();
  for (const g of m.groups) if (g.leader_id) out.set(g.leader_id, [...(out.get(g.leader_id) ?? []), g]);
  for (const list of out.values()) list.sort(byKind);
  return out;
}

export type LeaderRow = LeaderMetrics & { id: string; name: string; stageLabel: string };

export type Reconcile = { total: number; leaders: number; pastoral: number; noLeader: number };

/** One leader's cells and home cells for the latest Sunday, and whether each was submitted (the Submit attendance records). */
export type AttendanceRow = {
  id: string; name: string; groups: Group[]; people: number; present: number;
  status: "submitted" | "partial" | "not_submitted" | "no_people";
  submissions: { group: Group; sub: AttendanceSubmission | null }[];
};
export type AttendanceCheck = { service: { id: string; date: string; type: string } | null; rows: AttendanceRow[]; notSubmitted: number };

/** One Pastoral Care member or Coordinator: how many people they have, and how their follow-ups stand. */
export type PastoralRow = { id: string | null; name: string; isCoordinator: boolean; assigned: number; open: number; needsContact: number; overdue: number };
/** A virtual cell with people the leader has not yet ticked as added to the group chat. */
export type GroupChatRow = { id: string; name: string; leader: string | null; missing: number; total: number };

export type OversightData = {
  period: Period;
  /** Pastoral Care workload (today): people assigned to each Pastoral Care member and Coordinator, and newcomers nobody looks after yet. */
  pastoral: PastoralRow[];
  /** Virtual cells with people not yet added to the group chat (today). */
  groupChat: GroupChatRow[];
  /** People whose follow-ups are all closed and who are not Integrated (today). */
  closedNotIntegrated: number;
  filters: { type: string; q: string };
  rows: LeaderRow[];
  summary: { leaders: number; leadersWithOpen: number; open: number; overdue: number; rate: number | null; noActivity: number };
  /** Where today's overdue count comes from: leaders' groups, Pastoral Care, and groups that have no leader set. */
  reconcile: Reconcile;
  /** Groups with follow-ups that nobody is set as the leader of. */
  groupsWithoutLeader: number;
  attendance: AttendanceCheck;
};

/**
 * The latest Sunday service, and which cell / home cell leaders have submitted attendance for it. This reads the Submit attendance
 * records (it no longer guesses from who happens to be marked present): a leader is "Submitted" when every cell and home cell they lead is
 * submitted, "Partly submitted" when only some are, and "Not submitted" when none is.
 */
export function attendanceCheck(m: Model): AttendanceCheck {
  const sundays = m.services.filter((s) => s.type === "Sunday Service" && s.service_date <= m.today);
  const latest = sundays[sundays.length - 1] ?? null;
  if (!latest) return { service: null, rows: [], notSubmitted: 0 };

  const rows: AttendanceRow[] = [];
  for (const [id, groups] of groupsByLeader(m)) {
    const mine = groups.filter((g) => g.kind === "cell" || (HOME_CELL_ATTENDANCE_ENABLED && g.kind === "home_cell")); // home cells do not take attendance for now
    const person = m.personById.get(id);
    if (!mine.length || !person) continue;
    const ids = new Set<string>();
    for (const g of mine) for (const p of membersOfGroup(m, g)) ids.add(p.id);
    const present = [...ids].filter((pid) => (m.visitsBy.get(pid) ?? []).includes(latest.service_date)).length;
    const submissions = mine.map((g) => ({ group: g, sub: m.submissions.get(`${latest.id}:${g.id}`) ?? null }));
    const done = submissions.filter((x) => x.sub).length;
    rows.push({
      id, name: person.full_name, groups: mine, people: ids.size, present, submissions,
      status: ids.size === 0 ? "no_people" : done === mine.length ? "submitted" : done > 0 ? "partial" : "not_submitted",
    });
  }
  const rank = { not_submitted: 0, partial: 1, submitted: 2, no_people: 3 };
  rows.sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name));
  return { service: { id: latest.id, date: latest.service_date, type: latest.type }, rows, notSubmitted: rows.filter((r) => r.status === "not_submitted" || r.status === "partial").length };
}

export function buildOversight(m: Model, period: Period, filters: { type: string; q: string }, authors: Authors = new Map(), team: PastoralPerson[] = []): OversightData {
  const q = filters.q.trim().toLowerCase();
  const rows: LeaderRow[] = [];
  for (const [id, groups] of groupsByLeader(m)) {
    const person = m.personById.get(id);
    if (!person) continue;
    const counted = filters.type ? groups.filter((g) => g.kind === filters.type) : groups;
    if (!counted.length) continue;
    if (q && !person.full_name.toLowerCase().includes(q)) continue;
    rows.push({ id, name: person.full_name, stageLabel: STAGE_LABEL[person.stage], ...leaderMetrics(m, counted, period, id, authors) });
  }
  // Overdue first, then the leaders flagged with no activity, then by name.
  rows.sort((a, b) => b.overdue - a.overdue || Number(b.noActivity) - Number(a.noActivity) || a.name.localeCompare(b.name));

  const sum = (f: (r: LeaderRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const created = sum((r) => r.followUps);

  // Reconcile with the Dashboard: all overdue follow-ups as of the end of the period, split by who is responsible.
  const overdueAll = m.followUps.filter((f) => isOverdueAt(f, period.end));
  const reconcile: Reconcile = {
    total: overdueAll.length,
    pastoral: overdueAll.filter((f) => f.touchpoint === "pastoral_care").length,
    noLeader: overdueAll.filter((f) => f.group && !f.group.leader_id).length,
    leaders: overdueAll.filter((f) => f.group?.leader_id).length,
  };
  const groupsWithoutLeader = m.groups.filter((g) => g.kind !== "home_cell" && !g.leader_id && m.followUps.some((f) => f.group_id === g.id)).length;

  // Pastoral Care workload, so the work is shared fairly: today's numbers, not affected by the period.
  const pcFus = m.followUps.filter((f) => f.touchpoint === "pastoral_care");
  const pastoral: PastoralRow[] = team.map((t) => {
    const mine = pcFus.filter((f) => f.person.pastoral_care_id === t.personId && f.status !== "closed");
    return {
      id: t.personId, name: t.name, isCoordinator: t.role === "pastoral_coordinator",
      assigned: m.people.filter((p) => p.pastoral_care_id === t.personId).length,
      open: mine.length, needsContact: mine.filter((f) => f.status === "pending").length, overdue: mine.filter((f) => f.overdue).length,
    };
  }).sort((a, b) => b.assigned - a.assigned || a.name.localeCompare(b.name));
  const nobody = m.unassignedPeople.filter((p) => !p.pastoral_care_id).length;
  if (nobody > 0) pastoral.push({ id: null, name: "Not assigned to anyone yet", isCoordinator: false, assigned: nobody, open: 0, needsContact: 0, overdue: 0 });

  const groupChat: GroupChatRow[] = m.cells.map((c) => {
    const inCell = m.people.filter((p) => p.cell_id === c.id);
    return { id: c.id, name: c.name, leader: c.leader_name, missing: inCell.filter((p) => !p.group_chat_added_at).length, total: inCell.length };
  }).filter((r) => r.missing > 0).sort((a, b) => b.missing - a.missing || a.name.localeCompare(b.name));

  return {
    period,
    pastoral,
    groupChat,
    closedNotIntegrated: m.kpis.closedNotIntegrated,
    filters,
    rows,
    summary: {
      leaders: rows.length,
      leadersWithOpen: rows.filter((r) => r.open > 0).length,
      open: sum((r) => r.open),
      overdue: sum((r) => r.overdue),
      rate: pct(sum((r) => r.closedByEnd), created),
      noActivity: rows.filter((r) => r.noActivity).length,
    },
    reconcile,
    groupsWithoutLeader,
    attendance: attendanceCheck(m),
  };
}

// ---------------------------------------------------------------------------
// One leader
// ---------------------------------------------------------------------------

export type PersonRow = {
  id: string; name: string; phone: string | null; stageLabel: string; group: Group;
  followUp: FollowUpView | null; // this person's follow-up in this group, if any
  lastContact: ContactLog | null; sinceContact: number | null; overdue: boolean; lastSeen: string | null;
};
/** `credit`: "author" = the person logged it; "fallback" = an older contact with no author, credited to the group's leader. */
export type LogRow = { id: string; date: string; method: string; note: string | null; personId: string; personName: string; groupName: string; credit: "author" | "fallback" };

export type LeaderDetail = {
  id: string; name: string; stageLabel: string; phone: string | null;
  groups: Group[];
  metrics: LeaderMetrics;
  people: PersonRow[];
  logs: LogRow[];
  /** Contacts on their groups' follow-ups that someone else logged (for example a pastor): not credited to this leader. */
  loggedByOthers: number;
  attendance: AttendanceRow | null; // for a cell or home cell leader: the latest Sunday
  service: AttendanceCheck["service"];
};

export function buildLeaderDetail(m: Model, leaderId: string, period: Period, authors: Authors = new Map()): LeaderDetail | null {
  const groups = groupsByLeader(m).get(leaderId);
  const person = m.personById.get(leaderId);
  if (!groups || !person) return null;

  const people: PersonRow[] = [];
  for (const g of groups) {
    for (const p of membersOfGroup(m, g)) {
      const f = g.kind === "home_cell" ? null : m.followUps.find((x) => x.group_id === g.id && x.person_id === p.id) ?? null;
      people.push({
        id: p.id, name: p.full_name, phone: p.phone, stageLabel: STAGE_LABEL[p.stage], group: g, followUp: f,
        lastContact: f?.logs[0] ?? null, sinceContact: f?.sinceContact ?? null,
        overdue: f ? isOverdueAt(f, m.today) : false, lastSeen: p.lastSeen,
      });
    }
  }

  const fuGroupIds = new Set(groups.filter((g) => g.kind !== "home_cell").map((g) => g.id));
  // The contacts credited to this person (whoever's group they were on), newest first.
  const logs: LogRow[] = m.followUps
    .flatMap((f) => f.logs.filter((l) => creditedTo(l, f, authors) === leaderId).map((l) => ({
      id: l.id, date: l.created_at, method: l.method, note: l.note, personId: f.person_id, personName: f.person.full_name, groupName: f.group?.name ?? "Pastoral Care",
      credit: (l.logged_by && authors.has(l.logged_by) ? "author" : "fallback") as "author" | "fallback",
    })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 15);
  const loggedByOthers = m.followUps
    .filter((f) => f.group_id && fuGroupIds.has(f.group_id))
    .reduce((n, f) => n + f.logs.filter((l) => creditedTo(l, f, authors) !== leaderId).length, 0);

  const check = attendanceCheck(m);
  return {
    id: leaderId, name: person.full_name, stageLabel: STAGE_LABEL[person.stage], phone: person.phone,
    groups, metrics: leaderMetrics(m, groups, period, leaderId, authors), people, logs, loggedByOthers,
    attendance: check.rows.find((r) => r.id === leaderId) ?? null,
    service: check.service,
  };
}
