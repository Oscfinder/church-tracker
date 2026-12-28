import type {
  ContactLog, Department, FollowUp, FollowUpStatus, Group, Person, Role, RoleHistory, Service, Snapshot, Touchpoint,
  FollowUpReopen,
} from "./types";
import { addDays, addMonths, diffDays, fmtShort } from "./dates";
import { isOverdueAt } from "./followup-rules";
import { effectiveAgeGroup, type AgeGroup } from "./person-info";
import { activeSubmissionsByService } from "./attendance-core";
import { buildMissedItems } from "./missed-service";

export type Stage = "first_timer" | "second_timer" | "third_timer" | "member" | "worker" | "minister" | "pastor";

export const STAGES: { key: Stage; label: string }[] = [
  { key: "first_timer", label: "First timers" },
  { key: "second_timer", label: "Second timers" },
  { key: "third_timer", label: "Third timers" },
  { key: "member", label: "Members" },
  { key: "worker", label: "Workers" },
  { key: "minister", label: "Ministers" },
  { key: "pastor", label: "Pastors" },
];
export const STAGE_LABEL: Record<Stage, string> = {
  first_timer: "First timer", second_timer: "Second timer", third_timer: "Third timer",
  member: "Member", worker: "Worker", minister: "Minister", pastor: "Pastor",
};
export const TOUCHPOINT_LABEL: Record<Touchpoint, string> = {
  pastoral_care: "Pastoral Care", cell: "Virtual cell", homogeneous: "Homogeneous group", fellowship: "Fellowship",
};
export const CELL_SIZE = 5;
/** A virtual cell follow-up stays open this many months from the day the person was first put in a virtual cell, then closes by itself. */
export const CELL_FOLLOW_UP_MONTHS = 6;
export { OVERDUE_DAYS } from "./followup-rules"; // the overdue rule lives in lib/followup-rules.ts

/**
 * The stage, in this order: pastor, minister (set by role); else has a serving department = Worker; else 4+ visits (or added
 * directly as a member) = Member; else First, Second or Third timer. A Member is in no department; a Worker is in one.
 */
export function stageFor(role: Role, visits: number, serving: boolean): Stage {
  if (role === "pastor" || role === "minister") return role;
  if (serving) return "worker";
  if (role === "member" || visits > 3) return "member";
  if (visits === 3) return "third_timer";
  if (visits === 2) return "second_timer";
  return "first_timer";
}

/** Member, worker, minister and pastor all belong to a home cell. */
export const isMemberStage = (stage: Stage) => stage === "member" || stage === "worker" || stage === "minister" || stage === "pastor";

/**
 * The date (YYYY-MM-DD) someone became a member: the earlier of their 4th attendance
 * (attendees become members on the 4th visit, with no role change) and the first
 * role_history row into a member-level role (someone added as a member, worker, etc.).
 */
export function memberSinceDate(attendanceDates: string[], history: RoleHistory[]): string | null {
  const fourth = [...attendanceDates].sort()[3] ?? null;
  const direct = history.filter((h) => h.to_role !== "attendee").map((h) => h.changed_at.slice(0, 10)).sort()[0] ?? null;
  return [fourth, direct].filter((d): d is string => !!d).sort()[0] ?? null;
}

export type PersonView = Person & {
  visits: number; stage: Stage; memberSince: string | null; lastSeen: string | null;
  deptName: string | null; // the serving department
  interestDeptName: string | null; // the department they want to join
  ageGroup: AgeGroup | null; // from the birth year when there is one (so it stays right), otherwise the recorded age group
  cell: Group | null; group: Group | null; homeCell: Group | null; fellowship: Group | null;
  pastoralCare: { id: string; name: string } | null; // the Pastoral Care member or Coordinator responsible for them
  integrated: boolean; // joined a serving department, a home cell or a fellowship
  /** Has a login (Pastor, Minister, Coordinator, Pastoral Care member or leader). Managed on the Users screen and left out of congregation counts. */
  systemUser: boolean;
  closedNotIntegrated: boolean; // has follow-ups, every one is closed, and they are not Integrated
};
export type FollowUpView = Omit<FollowUp, "status"> & {
  /** Needs first contact (pending), In progress (contacted) or Closed. A virtual cell follow-up past its 6 months reads Closed. */
  status: FollowUpStatus;
  /** When it closed: the day someone closed it, or the end of the 6 months. null while open. */
  closedAt: string | null;
  autoClosed: boolean; // closed by the 6 months, not by a person
  /** A virtual cell follow-up whose 6 months are over: it cannot be reopened (it would close again straight away). */
  pastWindow: boolean;
  /** Every time it was reopened, newest first. */
  reopens: FollowUpReopen[];
  person: PersonView; group: Group | null; label: string; ageDays: number;
  /** The day the waiting started (see isOverdueAt); null while nobody is assigned. */
  clockStart: string | null;
  /** Who is responsible: the Pastoral Care person for Pastoral Care, the group's leader for the others. */
  responsible: string | null;
  overdue: boolean; unassigned: boolean; logs: ContactLog[]; sinceContact: number | null; // days since the newest contact
};
/** What the scope rules need to know about a follow-up. */
export const followUpScope = (f: { group_id: string | null; touchpoint: string; person: { pastoral_care_id: string | null } }) =>
  ({ group_id: f.group_id, touchpoint: f.touchpoint, pastoral_care_id: f.person.pastoral_care_id });
/** A newcomer (first, second or third timer) is "unassigned" while they have no Pastoral Care person or no virtual cell. */
/**
 * The check-in window of a virtual cell: the leader keeps seeing, and checking in, everyone in the cell for CELL_FOLLOW_UP_MONTHS from the day the person
 * was put in it (virtual_cell_assigned_at), including those who became Members. After that they leave the leader's check-in list; their attendance stays.
 * A person with no date (old data, before the date existed) stays in the window.
 */
export const inCellWindow = (assignedAt: string | null | undefined, today: string): boolean =>
  !assignedAt || addMonths(assignedAt.slice(0, 10), CELL_FOLLOW_UP_MONTHS) > today;
export const isNewcomerPerson = (p: { role: Role; visits: number }) => p.role === "attendee" && p.visits <= 3;
export type Model = ReturnType<typeof buildModel>;

export function buildModel(s: Snapshot, today: string) {
  const deptById = new Map<string, Department>(s.departments.map((d) => [d.id, d]));
  const groupById = new Map<string, Group>(s.groups.map((g) => [g.id, g]));
  const services = [...s.services].sort((a, b) => a.service_date.localeCompare(b.service_date));
  const serviceById = new Map<string, Service>(services.map((x) => [x.id, x]));

  const visitsBy = new Map<string, string[]>(); // person -> service dates
  for (const a of s.attendance) {
    const sv = serviceById.get(a.service_id);
    if (!sv) continue;
    (visitsBy.get(a.person_id) ?? visitsBy.set(a.person_id, []).get(a.person_id)!).push(sv.service_date);
  }

  const roleHistoryBy = new Map<string, RoleHistory[]>();
  for (const h of [...s.role_history].sort((a, b) => b.changed_at.localeCompare(a.changed_at))) {
    (roleHistoryBy.get(h.person_id) ?? roleHistoryBy.set(h.person_id, []).get(h.person_id)!).push(h);
  }

  const personNameById = new Map(s.people.map((p) => [p.id, p.full_name]));
  const systemIds = new Set(s.login_person_ids ?? []);
  const people: PersonView[] = s.people.map((p) => {
    const dates = (visitsBy.get(p.id) ?? []).sort();
    const visits = dates.length;
    const stage = stageFor(p.role, visits, !!p.department_id);
    return {
      ...p, decisions: p.decisions ?? [], visits, stage, memberSince: isMemberStage(stage) ? memberSinceDate(dates, roleHistoryBy.get(p.id) ?? []) : null, lastSeen: dates[dates.length - 1] ?? null,
      deptName: p.department_id ? deptById.get(p.department_id)?.name ?? null : null,
      interestDeptName: p.interest_department_id ? deptById.get(p.interest_department_id)?.name ?? null : null,
      ageGroup: effectiveAgeGroup(p, today),
      cell: p.cell_id ? groupById.get(p.cell_id) ?? null : null,
      group: p.group_id ? groupById.get(p.group_id) ?? null : null,
      homeCell: p.home_cell_id ? groupById.get(p.home_cell_id) ?? null : null,
      fellowship: p.fellowship_id ? groupById.get(p.fellowship_id) ?? null : null,
      pastoralCare: p.pastoral_care_id && personNameById.has(p.pastoral_care_id) ? { id: p.pastoral_care_id, name: personNameById.get(p.pastoral_care_id)! } : null,
      integrated: !!p.integrated_at,
      systemUser: systemIds.has(p.id),
      closedNotIntegrated: false, // set below, once the follow-ups are known
    };
  }).sort((a, b) => a.surname.localeCompare(b.surname) || a.first_name.localeCompare(b.first_name) || a.full_name.localeCompare(b.full_name)); // sorted by surname
  const personById = new Map(people.map((p) => [p.id, p]));
  // The congregation: everyone who is not a system user. Dashboard, Reports and the check-in counts use this, so leaders and pastors with logins are not counted as first timers or members.
  const congregation = people.filter((p) => !p.systemUser);
  const countedVisitsBy = new Map([...visitsBy].filter(([id]) => !systemIds.has(id)));

  const logsByFu = new Map<string, ContactLog[]>();
  for (const l of s.contact_logs) (logsByFu.get(l.follow_up_id) ?? logsByFu.set(l.follow_up_id, []).get(l.follow_up_id)!).push(l);

  const reopensByFu = new Map<string, FollowUpReopen[]>();
  for (const r of s.follow_up_reopens ?? []) (reopensByFu.get(r.follow_up_id) ?? reopensByFu.set(r.follow_up_id, []).get(r.follow_up_id)!).push(r);

  const followUps: FollowUpView[] = s.follow_ups.flatMap((f) => {
    const person = personById.get(f.person_id);
    if (!person) return [];
    const group = f.group_id ? groupById.get(f.group_id) ?? null : null;
    const unassigned = f.touchpoint === "pastoral_care" ? !person.pastoral_care_id : !group && (f.touchpoint === "cell" || f.touchpoint === "homogeneous");
    // The clock: Pastoral Care waits from the day the Pastoral Care person was assigned, a virtual cell from the day the person was put in it.
    // Nobody assigned yet = the clock has not started (null). Older follow-ups (homogeneous group, fellowship) keep their own created date.
    const clockStart: string | null = f.touchpoint === "pastoral_care" ? (person.pastoral_care_id ? person.pastoral_care_assigned_at ?? f.created_at : null)
      : f.touchpoint === "cell" ? (person.cell_id ? person.virtual_cell_assigned_at ?? f.created_at : null)
      : f.created_at;
    const ageDays = diffDays(today, clockStart ?? f.created_at);
    const label = f.touchpoint === "pastoral_care" ? "Pastoral Care"
      : group ? group.name : f.touchpoint === "cell" ? "Virtual cell (not assigned)" : f.touchpoint === "homogeneous" ? "Homogeneous group (not assigned)" : "Fellowship";
    const logs = (logsByFu.get(f.id) ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at));
    // Closed: by hand (old rows say "integrated"), or, for a virtual cell follow-up, once 6 months have passed since the person was first put in a virtual cell.
    const stored: FollowUpStatus = f.status === "integrated" ? "closed" : f.status;
    const autoDate = f.touchpoint === "cell" && person.virtual_cell_assigned_at ? addMonths(person.virtual_cell_assigned_at.slice(0, 10), CELL_FOLLOW_UP_MONTHS) : null;
    const autoClosed = stored !== "closed" && !!autoDate && autoDate <= today;
    const status: FollowUpStatus = autoClosed ? "closed" : stored;
    const closedAt = stored === "closed" ? (f.closed_at ?? f.integrated_at ?? null) : autoClosed ? autoDate : null;
    return [{
      ...f, status, closedAt, autoClosed, person, group, label, ageDays, clockStart, unassigned, logs,
      pastWindow: !!autoDate && autoDate <= today,
      reopens: (reopensByFu.get(f.id) ?? []).sort((a, b) => b.reopened_at.localeCompare(a.reopened_at)),
      responsible: f.touchpoint === "pastoral_care" ? person.pastoralCare?.name ?? null : group?.leader_name ?? null,
      sinceContact: logs[0] ? Math.max(0, diffDays(today, logs[0].created_at)) : null,
      overdue: isOverdueAt({ status, created_at: f.created_at, clockStart, closedAt, unassigned, logs }, today),
    }];
  });
  const order = ["pastoral_care", "cell", "homogeneous", "fellowship"];
  followUps.sort((a, b) => order.indexOf(a.touchpoint) - order.indexOf(b.touchpoint) || (a.group?.name ?? "").localeCompare(b.group?.name ?? ""));
  const followUpsByPerson = new Map<string, FollowUpView[]>();
  for (const f of followUps) (followUpsByPerson.get(f.person_id) ?? followUpsByPerson.set(f.person_id, []).get(f.person_id)!).push(f);

  // ---- attendance series (per service) ----
  const attendByService = new Map<string, number>();
  const newByService = new Map<string, number>();
  for (const a of s.attendance) {
    if (systemIds.has(a.person_id)) continue; // leaders and other logins are not counted in the congregation
    attendByService.set(a.service_id, (attendByService.get(a.service_id) ?? 0) + 1);
    const sv = serviceById.get(a.service_id);
    const p = personById.get(a.person_id);
    if (sv && p && p.first_visit_date === sv.service_date) newByService.set(a.service_id, (newByService.get(a.service_id) ?? 0) + 1);
  }
  const series = services.slice(-12).map((sv) => {
    const total = attendByService.get(sv.id) ?? 0;
    const fresh = newByService.get(sv.id) ?? 0;
    return { id: sv.id, date: sv.service_date, label: fmtShort(sv.service_date), returning: total - fresh, newcomers: fresh, total };
  });

  const funnel = STAGES.map((st) => ({ ...st, count: congregation.filter((p) => p.stage === st.key).length }));

  // ---- KPIs ----
  const latest = series[series.length - 1] ?? null;
  const prev = series[series.length - 2] ?? null;
  const windowStart = series[0]?.date ?? today;
  const cohort = congregation.filter((p) => p.role !== "member" && p.first_visit_date >= windowStart && diffDays(today, p.first_visit_date) >= 14);
  const returned = cohort.filter((p) => p.visits >= 2).length;
  const open = followUps.filter((f) => f.status !== "closed");

  // "Closed, not integrated": has follow-ups, every one is closed, and the person is not Integrated.
  for (const p of people) {
    const mine = followUpsByPerson.get(p.id) ?? [];
    p.closedNotIntegrated = mine.length > 0 && mine.every((f) => f.status === "closed") && !p.integrated;
  }
  const unassignedPeople = congregation.filter((p) => isNewcomerPerson(p) && (!p.pastoral_care_id || !p.cell_id));
  // What a virtual cell leader sees about Pastoral Care: Not assigned / Not yet contacted by X / Contacted by X on a date.
  const pastoralStatusBy = new Map<string, string>();
  for (const p of people) {
    if (!p.pastoralCare) { pastoralStatusBy.set(p.id, "Not assigned"); continue; }
    const last = (followUpsByPerson.get(p.id) ?? []).find((f) => f.touchpoint === "pastoral_care")?.logs[0];
    pastoralStatusBy.set(p.id, last ? `Contacted by ${p.pastoralCare.name} on ${fmtShort(last.created_at)}` : `Not yet contacted by ${p.pastoralCare.name}`);
  }

  const cohorts = series.slice(-8).map((sv) => {
    const grp = congregation.filter((p) => p.role !== "member" && p.first_visit_date === sv.date);
    return {
      date: sv.date, label: sv.label, total: grp.length,
      returned: grp.filter((p) => p.visits >= 2).length,
      members: grp.filter((p) => ["member", "worker", "minister", "pastor"].includes(p.stage)).length,
    };
  });

  const deptServing = new Map<string, number>();
  const deptInterest = new Map<string, number>();
  for (const p of congregation) {
    // serving = the serving department; interested = the department they want to join, while they are not serving anywhere
    const [name, m] = p.deptName ? [p.deptName, deptServing] : [p.interestDeptName, deptInterest];
    if (!name) continue;
    m.set(name, (m.get(name) ?? 0) + 1);
  }
  const deptRows = s.departments.map((d) => ({
    name: d.name, serving: deptServing.get(d.name) ?? 0, interested: deptInterest.get(d.name) ?? 0,
  })).sort((a, b) => b.serving + b.interested - (a.serving + a.interested));

  // Submitted cells per service, and the missed-service items worked out from attendance and those submissions (lib/missed-service.ts).
  const submissions = activeSubmissionsByService(s.attendance_submissions ?? [], s.attendance_reopens ?? []);
  const missed = buildMissedItems({
    today, groups: s.groups, services: s.services, attendance: s.attendance, submissions, contacts: s.missed_service_contacts ?? [],
    people: people.map((p) => ({ id: p.id, role: p.role, cell_id: p.cell_id, first_visit_date: p.first_visit_date, stage: p.stage })),
  });

  return {
    submissions, missed,
    today, people, congregation, countedVisitsBy, personById, services, groups: s.groups, departments: s.departments, deptById, groupById,
    followUps, followUpsByPerson, series, funnel, cohorts, deptRows, visitsBy, roleHistoryBy,
    cells: s.groups.filter((g) => g.kind === "cell"),
    homeCells: s.groups.filter((g) => g.kind === "home_cell"),
    homogeneous: s.groups.filter((g) => g.kind === "homogeneous"),
    fellowships: s.groups.filter((g) => g.kind === "fellowship"),
    unassignedPeople, pastoralStatusBy,
    latestService: services[services.length - 1] ?? null,
    kpis: {
      total: congregation.length,
      noHomeCell: congregation.filter((p) => isMemberStage(p.stage) && !p.home_cell_id).length,
      latest, prev,
      retention: cohort.length ? Math.round((returned / cohort.length) * 100) : null,
      cohortSize: cohort.length,
      openFollowUps: open.length,
      overdue: followUps.filter((f) => f.overdue).length,
      unassigned: unassignedPeople.length,
      closedNotIntegrated: congregation.filter((p) => p.closedNotIntegrated).length,
      newThisWeek: congregation.filter((p) => latest && p.first_visit_date >= addDays(latest.date, -3) && p.role === "attendee" && p.visits <= 1).length,
    },
  };
}

/** The people in a virtual cell, home cell, homogeneous group or fellowship (each is chosen on the person's profile). */
export function membersOfGroup(m: Model, g: Group): PersonView[] {
  if (g.kind === "cell") return m.people.filter((p) => p.cell_id === g.id);
  if (g.kind === "home_cell") return m.people.filter((p) => p.home_cell_id === g.id);
  if (g.kind === "homogeneous") return m.people.filter((p) => p.group_id === g.id);
  return m.people.filter((p) => p.fellowship_id === g.id); // chosen by hand on the profile
}
