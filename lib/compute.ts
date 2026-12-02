import type {
  ContactLog, Department, FollowUp, Group, Person, Role, RoleHistory, Service, Snapshot, Touchpoint,
} from "./types";
import { addDays, diffDays, fmtShort } from "./dates";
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
  pastoral_care: "Pastoral Care", cell: "Virtual Cell", homogeneous: "Homogeneous Group", fellowship: "Fellowship",
};
export const FELLOWSHIP = {
  single: "Singles Fellowship", married: "Married Fellowship", male: "Men's Fellowship", female: "Women's Fellowship",
};
export const CELL_SIZE = 5;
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
  cell: Group | null; group: Group | null; homeCell: Group | null;
};
export type FollowUpView = FollowUp & {
  person: PersonView; group: Group | null; label: string; ageDays: number;
  overdue: boolean; unassigned: boolean; logs: ContactLog[]; sinceContact: number | null; // days since the newest contact
};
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
    };
  }).sort((a, b) => a.surname.localeCompare(b.surname) || a.first_name.localeCompare(b.first_name) || a.full_name.localeCompare(b.full_name)); // sorted by surname
  const personById = new Map(people.map((p) => [p.id, p]));

  const logsByFu = new Map<string, ContactLog[]>();
  for (const l of s.contact_logs) (logsByFu.get(l.follow_up_id) ?? logsByFu.set(l.follow_up_id, []).get(l.follow_up_id)!).push(l);

  const followUps: FollowUpView[] = s.follow_ups.flatMap((f) => {
    const person = personById.get(f.person_id);
    if (!person) return [];
    const group = f.group_id ? groupById.get(f.group_id) ?? null : null;
    const ageDays = diffDays(today, f.created_at);
    const unassigned = !group && (f.touchpoint === "cell" || f.touchpoint === "homogeneous");
    const label = f.touchpoint === "pastoral_care" ? "Pastoral Care"
      : group ? group.name : f.touchpoint === "cell" ? "Virtual Cell (not assigned)" : f.touchpoint === "homogeneous" ? "Group (not assigned)" : "Fellowship";
    const logs = (logsByFu.get(f.id) ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return [{
      ...f, person, group, label, ageDays, unassigned, logs,
      sinceContact: logs[0] ? Math.max(0, diffDays(today, logs[0].created_at)) : null,
      overdue: isOverdueAt({ status: f.status, created_at: f.created_at, integrated_at: f.integrated_at, unassigned, logs }, today),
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

  const funnel = STAGES.map((st) => ({ ...st, count: people.filter((p) => p.stage === st.key).length }));

  // ---- KPIs ----
  const latest = series[series.length - 1] ?? null;
  const prev = series[series.length - 2] ?? null;
  const windowStart = series[0]?.date ?? today;
  const cohort = people.filter((p) => p.role !== "member" && p.first_visit_date >= windowStart && diffDays(today, p.first_visit_date) >= 14);
  const returned = cohort.filter((p) => p.visits >= 2).length;
  const open = followUps.filter((f) => f.status !== "integrated");

  const cohorts = series.slice(-8).map((sv) => {
    const grp = people.filter((p) => p.role !== "member" && p.first_visit_date === sv.date);
    return {
      date: sv.date, label: sv.label, total: grp.length,
      returned: grp.filter((p) => p.visits >= 2).length,
      members: grp.filter((p) => ["member", "worker", "minister", "pastor"].includes(p.stage)).length,
    };
  });

  const deptServing = new Map<string, number>();
  const deptInterest = new Map<string, number>();
  for (const p of people) {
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
    today, people, personById, services, groups: s.groups, departments: s.departments, deptById, groupById,
    followUps, followUpsByPerson, series, funnel, cohorts, deptRows, visitsBy, roleHistoryBy,
    cells: s.groups.filter((g) => g.kind === "cell"),
    homeCells: s.groups.filter((g) => g.kind === "home_cell"),
    homogeneous: s.groups.filter((g) => g.kind === "homogeneous"),
    fellowships: s.groups.filter((g) => g.kind === "fellowship"),
    latestService: services[services.length - 1] ?? null,
    kpis: {
      total: people.length,
      noHomeCell: people.filter((p) => isMemberStage(p.stage) && !p.home_cell_id).length,
      latest, prev,
      retention: cohort.length ? Math.round((returned / cohort.length) * 100) : null,
      cohortSize: cohort.length,
      openFollowUps: open.length,
      overdue: followUps.filter((f) => f.overdue).length,
      unassigned: followUps.filter((f) => f.unassigned && f.status === "pending").length,
      newThisWeek: people.filter((p) => latest && p.first_visit_date >= addDays(latest.date, -3) && p.role === "attendee" && p.visits <= 1).length,
    },
  };
}

/** Fellowship membership is not stored: it follows gender and marital status (Singles / Married, Men's / Women's). */
export function isInFellowship(name: string, p: { gender: string; marital_status: string }): boolean {
  return name === FELLOWSHIP.single ? p.marital_status === "single"
    : name === FELLOWSHIP.married ? p.marital_status === "married"
    : name === FELLOWSHIP.male ? p.gender === "male"
    : name === FELLOWSHIP.female ? p.gender === "female" : false;
}

/** The people in a cell or group: by cell, home cell or group id; fellowships by gender / marital status. */
export function membersOfGroup(m: Model, g: Group): PersonView[] {
  if (g.kind === "cell") return m.people.filter((p) => p.cell_id === g.id);
  if (g.kind === "home_cell") return m.people.filter((p) => p.home_cell_id === g.id);
  if (g.kind === "homogeneous") return m.people.filter((p) => p.group_id === g.id);
  return m.people.filter((p) => isInFellowship(g.name, p));
}
