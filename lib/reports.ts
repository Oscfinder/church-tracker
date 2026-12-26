import { addDays, diffDays, fmtShort } from "./dates";
import { isOverdueAt } from "./followup-rules";
import { CELL_SIZE, STAGE_LABEL, TOUCHPOINT_LABEL, isMemberStage, type FollowUpView, type Model } from "./compute";
import type { HistoryRole, RoleHistory } from "./types";
import { AGE_GROUPS, DECISIONS, HOW_HEARD, MARITAL } from "./person-info";

// ---------------------------------------------------------------------------
// Periods
// ---------------------------------------------------------------------------

export type RangeKey = "week" | "month" | "3m" | "6m" | "1y" | "custom";
export const RANGES: { key: RangeKey; label: string; days?: number }[] = [
  { key: "week", label: "This week", days: 7 },
  { key: "month", label: "This month", days: 30 },
  { key: "3m", label: "3 months", days: 90 },
  { key: "6m", label: "6 months", days: 180 },
  { key: "1y", label: "1 year", days: 365 },
  { key: "custom", label: "Custom" },
];
export const DEFAULT_RANGE: RangeKey = "3m";

/** Inclusive date range (YYYY-MM-DD). */
export type Period = { start: string; end: string; days: number };

const isIso = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const periodOf = (start: string, end: string): Period => ({ start, end, days: diffDays(end, start) + 1 });
const inP = (d: string | null | undefined, p: Period) => !!d && d.slice(0, 10) >= p.start && d.slice(0, 10) <= p.end;

/** Preset ranges are rolling windows ending today (This week = the last 7 days). The previous period has the same length and ends the day before. */
export function resolvePeriod(today: string, rangeParam: string | undefined, from?: string, to?: string) {
  let key = (RANGES.find((r) => r.key === rangeParam)?.key ?? DEFAULT_RANGE) as RangeKey;
  let error: string | null = null;
  let period: Period;
  if (key === "custom") {
    if (isIso(from) && isIso(to) && from <= to) {
      period = periodOf(from, to > today ? today : to);
      if (period.days < 1) { error = "Pick dates that are not in the future."; key = DEFAULT_RANGE; }
    } else {
      error = from || to ? "Choose a From date that is on or before the To date." : "Choose a From and To date.";
      key = DEFAULT_RANGE;
      period = periodOf(addDays(today, -(90 - 1)), today);
    }
  } else {
    const days = RANGES.find((r) => r.key === key)!.days!;
    period = periodOf(addDays(today, -(days - 1)), today);
  }
  const prevEnd = addDays(period.start, -1);
  const prev = periodOf(addDays(prevEnd, -(period.days - 1)), prevEnd);
  return { key, period, prev, error };
}

/** Weekly buckets for periods up to ~3 months, calendar months for longer ones. */
export function bucketsFor(p: Period): { label: string; start: string; end: string }[] {
  const out: { label: string; start: string; end: string }[] = [];
  if (p.days <= 100) {
    for (let s = p.start; s <= p.end; s = addDays(s, 7)) {
      const e = addDays(s, 6);
      out.push({ label: fmtShort(s), start: s, end: e > p.end ? p.end : e });
    }
    return out;
  }
  const [y, mo] = p.start.split("-").map(Number);
  for (let i = 0; ; i++) {
    const ms = new Date(Date.UTC(y, mo - 1 + i, 1));
    const monthStart = ms.toISOString().slice(0, 10);
    if (monthStart > p.end) break;
    const monthEnd = new Date(Date.UTC(y, mo + i, 0)).toISOString().slice(0, 10);
    out.push({
      label: ms.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      start: monthStart < p.start ? p.start : monthStart,
      end: monthEnd > p.end ? p.end : monthEnd,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

export type Metrics = {
  // growth
  newFirstTimers: number; services: number; avgAttendance: number | null;
  // first timer -> member (cohort = first visit in the period)
  converted: number; convRate: number | null; avgDays: number | null;
  // member -> worker, worker -> minister (from role_history)
  workerAll: number; workerFrom: number; workerBase: number; workerRate: number | null;
  ministerAll: number; ministerFrom: number; ministerBase: number; ministerRate: number | null;
  // follow-ups
  overdue: number; started: number; contacts: number; closed: number; avgFirst: number | null;
  // people who joined a serving department, a home cell or a fellowship in the period (Integrated is about the person, not the follow-up)
  integratedPeople: number;
};

export type FuRow = { key: string; name: string; leader: string | null; started: number; contacts: number; closed: number; overdue: number; avgFirst: number | null };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

export function buildReport(m: Model, rangeParam: string | undefined, from?: string, to?: string) {
  const { key, period, prev, error } = resolvePeriod(m.today, rangeParam, from, to);

  // Someone created with a non-attendee role (the pastor, people added directly as members) is not a "first timer".
  const isNewcomer = (id: string) => !(m.roleHistoryBy.get(id) ?? []).some((h) => h.from_role === null);

  // The role today as role_history would name it: anyone with a serving department is a worker (there is no worker role any more).
  const nowRole = (x: { role: HistoryRole; department_id: string | null }): HistoryRole => (x.role === "pastor" || x.role === "minister" ? x.role : x.department_id ? "worker" : x.role);
  // Role on a given day, from role_history (rows are newest first). null = not on record yet.
  const roleAt = (id: string, currentRole: HistoryRole, date: string): HistoryRole | null => {
    const hist = m.roleHistoryBy.get(id);
    if (!hist?.length) return currentRole;
    const asc: RoleHistory[] = [...hist].reverse();
    let role: HistoryRole | null = asc[0].from_role;
    for (const h of asc) { if (h.changed_at.slice(0, 10) <= date) role = h.to_role; else break; }
    return role;
  };

  const presentOn = new Map<string, number>();
  for (const dates of m.countedVisitsBy.values()) for (const d of dates) presentOn.set(d, (presentOn.get(d) ?? 0) + 1);

  // Overdue on date X: the shared rule (needs a first contact for more than 3 days, or in progress with no new contact for 14+ days).
  const overdueAt = (f: FollowUpView, X: string) => isOverdueAt(f, X);

  const firstContactDays = (f: FollowUpView) => {
    if (!f.logs.length) return null;
    const first = f.logs.map((l) => l.created_at.slice(0, 10)).sort()[0];
    return Math.max(0, diffDays(first, (f.clockStart ?? f.created_at).slice(0, 10)));
  };

  const cohortOf = (p: Period) => m.congregation.filter((x) => isNewcomer(x.id) && inP(x.first_visit_date, p));

  const fuStats = (fus: FollowUpView[], p: Period) => {
    const started = fus.filter((f) => inP(f.created_at, p));
    const days = started.map(firstContactDays).filter((d): d is number => d !== null);
    return {
      started: started.length,
      contacts: fus.reduce((n, f) => n + f.logs.filter((l) => inP(l.created_at, p)).length, 0),
      closed: fus.filter((f) => f.status === "closed" && inP(f.closedAt, p)).length,
      overdue: fus.filter((f) => overdueAt(f, p.end)).length,
      avgFirst: r1(mean(days)),
    };
  };

  const metrics = (p: Period): Metrics => {
    const services = m.services.filter((s) => inP(s.service_date, p));
    const counts = services.map((s) => presentOn.get(s.service_date) ?? 0);
    const cohort = cohortOf(p);
    const converted = cohort.filter((x) => x.memberSince); // memberSince comes from memberSinceDate()
    const days = converted.map((x) => Math.max(0, diffDays(x.memberSince!, x.first_visit_date)));

    // Role changes dated in the period vs. the people who held the earlier role the day before it started.
    const dayBefore = addDays(p.start, -1);
    const membersAtStart = new Set(m.congregation.filter((x) => x.memberSince && x.memberSince <= dayBefore && ["attendee", "member"].includes(roleAt(x.id, nowRole(x), dayBefore) ?? "")).map((x) => x.id));
    const workersAtStart = new Set(m.congregation.filter((x) => roleAt(x.id, nowRole(x), dayBefore) === "worker").map((x) => x.id));
    const changes = (to: HistoryRole) => [...new Set([...m.roleHistoryBy.values()].flat().filter((h) => h.to_role === to && inP(h.changed_at, p)).map((h) => h.person_id))];
    const toWorker = changes("worker");
    const toMinister = changes("minister");
    const workerFrom = toWorker.filter((id) => membersAtStart.has(id)).length;
    const ministerFrom = toMinister.filter((id) => workersAtStart.has(id)).length;

    const fu = fuStats(m.followUps, p);
    const integratedPeople = m.congregation.filter((x) => inP(x.integrated_at, p)).length;
    return {
      integratedPeople,
      newFirstTimers: cohort.length, services: services.length, avgAttendance: r1(mean(counts)),
      converted: converted.length, convRate: pct(converted.length, cohort.length), avgDays: r1(mean(days)),
      workerAll: toWorker.length, workerFrom, workerBase: membersAtStart.size, workerRate: pct(workerFrom, membersAtStart.size),
      ministerAll: toMinister.length, ministerFrom, ministerBase: workersAtStart.size, ministerRate: pct(ministerFrom, workersAtStart.size),
      ...fu,
    };
  };

  const cur = metrics(period);
  const before = metrics(prev);

  // ---- growth ----
  const attendedOn = new Map<string, number>(); // new first timers who checked in on that service date
  for (const x of m.congregation) if (isNewcomer(x.id) && (m.visitsBy.get(x.id) ?? []).includes(x.first_visit_date)) attendedOn.set(x.first_visit_date, (attendedOn.get(x.first_visit_date) ?? 0) + 1);
  const trend = m.services.filter((s) => inP(s.service_date, period)).map((s) => {
    const total = presentOn.get(s.service_date) ?? 0;
    const fresh = attendedOn.get(s.service_date) ?? 0;
    return { date: s.service_date, label: fmtShort(s.service_date), returning: total - fresh, newcomers: fresh, total };
  });

  const buckets = bucketsFor(period);
  const cohort = cohortOf(period);
  const newPeople = buckets.map((b) => ({ label: b.label, count: cohort.filter((x) => x.first_visit_date >= b.start && x.first_visit_date <= b.end).length }));
  const cohortRows = buckets.map((b) => {
    const grp = cohort.filter((x) => x.first_visit_date >= b.start && x.first_visit_date <= b.end);
    return { label: b.label, came: grp.length, returned: grp.filter((x) => x.visits >= 2).length, members: grp.filter((x) => x.memberSince).length };
  });

  // ---- journey funnel (first-timer cohort) ----
  const reached = [1, 2, 3, 4].map((n) => cohort.filter((x) => x.visits >= n).length);
  const funnelLabels = ["Came once", "Came a 2nd time", "Came a 3rd time", "Reached a 4th visit (member)"];
  const funnel = reached.map((count, i) => ({ label: funnelLabels[i], count, pct: pct(count, reached[0]) }));

  // ---- follow-up performance ----
  const rowsBy = (keyOf: (f: FollowUpView) => string, nameOf: (f: FollowUpView) => string, leaderOf: (f: FollowUpView) => string | null): FuRow[] => {
    const groups = new Map<string, FollowUpView[]>();
    for (const f of m.followUps) (groups.get(keyOf(f)) ?? groups.set(keyOf(f), []).get(keyOf(f))!).push(f);
    return [...groups.entries()]
      .map(([k, fus]) => ({ key: k, name: nameOf(fus[0]), leader: leaderOf(fus[0]), ...fuStats(fus, period) }))
      .filter((r) => r.started || r.contacts || r.closed || r.overdue)
      .sort((a, b) => b.started - a.started || a.name.localeCompare(b.name));
  };
  const fuByGroup = rowsBy(
    (f) => (f.touchpoint === "pastoral_care" ? `pc:${f.person.pastoral_care_id ?? "none"}` : f.group_id ?? `tp:${f.touchpoint}`),
    (f) => (f.touchpoint === "pastoral_care" ? `Pastoral Care: ${f.responsible ?? "not assigned yet"}` : f.group?.name ?? "Not assigned yet"),
    (f) => f.group?.leader_name ?? null,
  );
  const fuByTouchpoint = rowsBy((f) => f.touchpoint, (f) => TOUCHPOINT_LABEL[f.touchpoint], () => null);

  // =========================================================================
  // Phase 2: drop-off, people breakdown, workforce
  // =========================================================================
  const LAPSE_DAYS = 28; // "lapsed" = no attendance in 4 weeks
  const attendDates = (id: string) => [...(m.visitsBy.get(id) ?? [])].sort();
  const lastOnOrBefore = (id: string, X: string) => attendDates(id).filter((d) => d <= X).pop() ?? null;
  const hasLaterService = (date: string) => m.services.some((sv) => sv.service_date > date);

  // Members (any member-level role) who have not attended for 4 weeks as of date X. A brand new member with no
  // attendance only counts once they have been a member for 4 weeks.
  const lapsedAt = (X: string) => m.congregation.filter((x) => x.memberSince && x.memberSince <= X).filter((x) => {
    const last = lastOnOrBefore(x.id, X);
    return last ? diffDays(X, last) >= LAPSE_DAYS : diffDays(X, x.memberSince!) >= LAPSE_DAYS;
  });

  const dropoffFor = (p: Period) => {
    const c = cohortOf(p);
    // Only first timers who have had a chance to come back (a later service has been held).
    const chance = c.filter((x) => x.visits >= 1 && hasLaterService(x.first_visit_date));
    const never = chance.filter((x) => x.visits === 1);
    // Stopped = attended before but not in the last 4 weeks.
    const stopped = c.filter((x) => x.visits >= 1 && x.lastSeen && diffDays(m.today, x.lastSeen) >= LAPSE_DAYS);
    // Lapsed members are only meaningful once attendance was being recorded: null (no data) before the first service.
    const lapsed = m.services.some((sv) => sv.service_date <= p.end) ? lapsedAt(p.end) : null;
    return { chance, never, stopped, lapsed };
  };
  const dCur = dropoffFor(period);
  const dBefore = dropoffFor(prev);
  const dropMetrics = (d: ReturnType<typeof dropoffFor>) => ({ eligible: d.chance.length, never: d.never.length, neverRate: pct(d.never.length, d.chance.length), stopped: d.stopped.length, lapsed: d.lapsed ? d.lapsed.length : null });

  const stopLabels = ["After the 1st visit", "After the 2nd visit", "After the 3rd visit", "After the 4th visit or later"];
  const stopRows = stopLabels.map((label, i) => {
    const count = dCur.stopped.filter((x) => (i === 3 ? x.visits >= 4 : x.visits === i + 1)).length;
    return { label, count, pct: pct(count, dCur.stopped.length) };
  });
  const topStop = dCur.stopped.length ? stopRows.reduce((a, b) => (b.count > a.count ? b : a)) : null;

  const neverList = dCur.never
    .map((x) => ({
      id: x.id, name: x.full_name, phone: x.phone, firstVisit: x.first_visit_date, daysSince: diffDays(m.today, x.first_visit_date),
      pastoral: m.followUpsByPerson.get(x.id)?.find((f) => f.touchpoint === "pastoral_care")?.status ?? null,
    }))
    .sort((a, b) => a.daysSince - b.daysSince);

  const lapsedList = (dCur.lapsed ?? [])
    .map((x) => {
      const last = lastOnOrBefore(x.id, period.end);
      return { id: x.id, name: x.full_name, phone: x.phone, stage: x.stage, stageLabel: STAGE_LABEL[x.stage], homeCell: x.homeCell?.name ?? null, lastSeen: last, daysAbsent: diffDays(period.end, last ?? x.memberSince!) };
    })
    .sort((a, b) => b.daysAbsent - a.daysAbsent);

  // ---- people breakdown: everyone on record today (not affected by the period) ----
  const everyone = m.congregation;
  const countWhere = (fn: (x: (typeof everyone)[number]) => boolean) => everyone.filter(fn).length;
  const share = (n: number) => pct(n, everyone.length);
  const gender = [{ label: "Male", count: countWhere((x) => x.gender === "male") }, { label: "Female", count: countWhere((x) => x.gender === "female") }];
  const marital = MARITAL.map((s) => ({ label: s.l, count: countWhere((x) => x.marital_status === s.v) }));
  const genderStatus = (["male", "female"] as const).map((g) => {
    const n = (s: string) => countWhere((x) => x.gender === g && x.marital_status === s);
    const [single, married, widowed, divorced] = [n("single"), n("married"), n("widowed"), n("divorced")];
    return { label: g === "male" ? "Male" : "Female", single, married, widowed, divorced, total: single + married + widowed + divorced };
  });
  // Area = the part of the address after the last comma ("12 Allen Avenue, Ikeja" -> "Ikeja").
  const areaOf = (addr: string | null) => {
    const t = (addr ?? "").trim();
    if (!t) return "No address";
    return t.split(",").map((x) => x.trim()).filter(Boolean).pop() ?? "No address";
  };
  const areaCounts = new Map<string, number>();
  for (const x of everyone) areaCounts.set(areaOf(x.address), (areaCounts.get(areaOf(x.address)) ?? 0) + 1);
  const areas = [...areaCounts.entries()].map(([label, count]) => ({ label, count, pct: share(count) }))
    .sort((a, b) => (a.label === "No address" ? 1 : b.label === "No address" ? -1 : b.count - a.count || a.label.localeCompare(b.label)));
  const groupRows = [
    ...m.homogeneous.map((g) => ({ label: g.name, count: countWhere((x) => x.group_id === g.id) })),
    { label: "Not in a homogeneous group", count: countWhere((x) => !x.group_id) },
  ].map((r) => ({ ...r, pct: share(r.count) }));
  const cellRows = [
    ...m.cells.map((c) => ({ name: c.name, type: "Virtual cell", people: countWhere((x) => x.cell_id === c.id), capacity: CELL_SIZE as number | null })),
    ...m.homeCells.map((c) => ({ name: c.name, type: "Home cell", people: countWhere((x) => x.home_cell_id === c.id), capacity: null as number | null })),
    { name: "Newcomers without a virtual cell", type: "Not assigned", people: countWhere((x) => !isMemberStage(x.stage) && !x.cell_id), capacity: null as number | null },
    { name: "Members without a home cell", type: "Not assigned", people: countWhere((x) => isMemberStage(x.stage) && !x.home_cell_id), capacity: null as number | null },
  ];

  // ---- First Timers Form answers: the people who first visited in the period (the same people as "New first timers") ----
  // A blank answer is counted as "Not given". Decisions can be ticked more than once, so they can add up to more than the total.
  const ftTotal = cohort.length;
  const ftRow = (label: string, count: number) => ({ label, count, pct: pct(count, ftTotal) });
  const withNotGiven = (rows: { label: string; count: number }[]) => {
    const missing = ftTotal - rows.reduce((n, r) => n + r.count, 0);
    return [...rows, ...(missing > 0 ? [{ label: "Not given", count: missing }] : [])].map((r) => ftRow(r.label, r.count));
  };
  const branchCounts = new Map<string, { label: string; count: number }>(); // typed by hand, so spelling and case are matched loosely
  for (const x of cohort) {
    const b = (x.branch ?? "").trim();
    if (!b) continue;
    const e = branchCounts.get(b.toLowerCase());
    if (e) e.count++; else branchCounts.set(b.toLowerCase(), { label: b, count: 1 });
  }
  const firstTimerDetails = {
    total: ftTotal,
    sections: [
      { id: "branch", title: "Branch", rows: withNotGiven([...branchCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))) },
      { id: "age", title: "Age group", rows: withNotGiven(AGE_GROUPS.map((a) => ({ label: a.l, count: cohort.filter((x) => x.ageGroup === a.v).length }))) },
      { id: "heard", title: "How they heard about us", rows: withNotGiven(HOW_HEARD.map((h) => ({ label: h.l, count: cohort.filter((x) => x.how_heard === h.v).length }))) },
      { id: "born", title: "Born again", rows: withNotGiven([{ label: "Yes", count: cohort.filter((x) => x.born_again === true).length }, { label: "No", count: cohort.filter((x) => x.born_again === false).length }]) },
      { id: "decisions", title: "Decisions", rows: DECISIONS.map((d) => ftRow(d.l, cohort.filter((x) => x.decisions.includes(d.v)).length)) },
    ],
  };

  // ---- workforce: snapshot as of today ----
  const departmentRows = m.departments.map((d) => {
    // Serving = the serving department (a Worker, or a minister). Interested = wants to join it and is not serving anywhere yet.
    const workers = countWhere((x) => x.department_id === d.id && x.stage === "worker");
    const ministers = countWhere((x) => x.department_id === d.id && x.stage === "minister");
    const interested = countWhere((x) => x.interest_department_id === d.id && !x.department_id);
    return { name: d.name, workers, ministers, serving: workers + ministers, interested, gap: interested - (workers + ministers) };
  }).sort((a, b) => b.serving + b.interested - (a.serving + a.interested) || a.name.localeCompare(b.name));
  const noHomeCell = everyone.filter((x) => isMemberStage(x.stage) && !x.home_cell_id)
    .map((x) => ({ id: x.id, name: x.full_name, phone: x.phone, stageLabel: STAGE_LABEL[x.stage], memberSince: x.memberSince }));

  // Closed, not integrated: every follow-up is closed and the person has not joined a serving department, a home cell or a fellowship (today).
  const closedNotIntegrated = m.congregation.filter((x) => x.closedNotIntegrated).map((x) => {
    const fus = m.followUpsByPerson.get(x.id) ?? [];
    return { id: x.id, name: x.full_name, phone: x.phone, stageLabel: STAGE_LABEL[x.stage], pastoral: x.pastoralCare?.name ?? null, cell: x.cell?.name ?? null, lastClosed: fus.map((f) => f.closedAt).filter((d): d is string => !!d).sort().pop() ?? null };
  }).sort((a, b) => (b.lastClosed ?? "").localeCompare(a.lastClosed ?? ""));

  const phase2 = {
    closedNotIntegrated,
    lapseDays: LAPSE_DAYS,
    drop: { cur: dropMetrics(dCur), before: dropMetrics(dBefore), stopRows, topStop, neverList, lapsedList },
    breakdown: { total: everyone.length, gender, marital, genderStatus, areas, groupRows, cellRows },
    firstTimerDetails,
    workforce: { departmentRows, pastors: countWhere((x) => x.role === "pastor"), noHomeCell },
  };

  // Does the previous period have any recorded data to compare with?
  const compare = before.services > 0 || before.newFirstTimers > 0 || before.contacts > 0 || before.closed > 0;
  const hasActivity = cur.services > 0 || cur.newFirstTimers > 0 || cur.contacts > 0 || cur.closed > 0 || cur.integratedPeople > 0 || cur.workerAll > 0 || cur.ministerAll > 0;

  return { key, period, prev, error, cur, before, trend, newPeople, bucketUnit: period.days <= 100 ? "week" : "month", cohortRows, funnel, fuByGroup, fuByTouchpoint, hasActivity, compare, ...phase2 };
}

export type Report = ReturnType<typeof buildReport>;
