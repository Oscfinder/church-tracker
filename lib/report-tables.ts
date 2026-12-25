import { fmtShort } from "./dates";
import type { Report } from "./reports";
import { isMemberStage, type PersonView } from "./compute";
import { AGE_GROUP_LABEL, HOW_HEARD_LABEL, MARITAL_LABEL, toMarital } from "./person-info";
import { BIRTHDAY_TABS, roleLabel, type BirthdayRow } from "./birthdays";
import { KIND_LABEL, NO_ACTIVITY_DAYS, type OversightData } from "./oversight";

/** A report as plain rows and columns: what the Excel and PDF exports are built from. */
export type Cell = string | number | null;
export type ExportTable = { id: string; title: string; note: string; columns: string[]; rows: Cell[][] };

export const TABLE_TITLES: Record<string, string> = {
  people: "People",
  birthdays: "Birthdays",
  oversight: "Leader oversight",
  summary: "Summary",
  attendance: "Attendance per service",
  "new-people": "New first timers",
  funnel: "Journey funnel",
  cohorts: "Cohorts",
  "followups-group": "Follow-ups by leader or Pastoral Care member",
  "followups-touchpoint": "Follow-ups by kind",
  "closed-not-integrated": "Closed, not integrated",
  "never-returned": "First timers who never returned",
  "stop-points": "Where people stop",
  lapsed: "Lapsed members",
  "gender-status": "Gender and status",
  area: "People by area",
  group: "People by homogeneous group",
  cell: "People by virtual cell and home cell",
  departments: "Workers and ministers by department",
  "no-home-cell": "Members without a home cell",
  "ft-details": "First timer details",
};

const dash = (v: Cell | undefined) => (v === undefined ? null : v);
const rate = (v: number | null) => dash(v);

export function reportTables(R: Report): ExportTable[] {
  const { cur, before, drop, breakdown: b, workforce: w } = R;
  const cmp = R.compare;
  const prevOf = (v: number | null): Cell => (cmp ? v : null);
  const dc = drop.cur, db = drop.before;
  const unit = R.bucketUnit === "week" ? "Week of" : "Month";

  const tables: ExportTable[] = [
    {
      id: "summary", title: TABLE_TITLES.summary,
      note: "Previous period = the period of the same length that ends the day before this one starts. Blank = no data to compare. Rates are percentages.",
      columns: ["Measure", "This period", "Previous period"],
      rows: !R.hasActivity ? [] : [
        ["New first timers", cur.newFirstTimers, prevOf(before.newFirstTimers)],
        ["Services held", cur.services, prevOf(before.services)],
        ["Average attendance", rate(cur.avgAttendance), prevOf(before.avgAttendance)],
        ["First timers who became members", cur.converted, prevOf(before.converted)],
        ["First timer to member rate (%)", rate(cur.convRate), prevOf(before.convRate)],
        ["Average days to become a member", rate(cur.avgDays), prevOf(before.avgDays)],
        ["Promotions to worker", cur.workerAll, prevOf(before.workerAll)],
        ["Member to worker rate (%)", rate(cur.workerRate), prevOf(before.workerRate)],
        ["Promotions to minister", cur.ministerAll, prevOf(before.ministerAll)],
        ["Worker to minister rate (%)", rate(cur.ministerRate), prevOf(before.ministerRate)],
        ["Overdue follow-ups (end of period)", cur.overdue, prevOf(before.overdue)],
        ["Follow-ups started", cur.started, prevOf(before.started)],
        ["Contacts made", cur.contacts, prevOf(before.contacts)],
        ["Follow-ups closed", cur.closed, prevOf(before.closed)],
        ["People who became Integrated", cur.integratedPeople, prevOf(before.integratedPeople)],
        ["Average days to first contact", rate(cur.avgFirst), prevOf(before.avgFirst)],
        ["First timers who never returned", dc.never, prevOf(db.never)],
        ["Never returned rate (%)", rate(dc.neverRate), prevOf(db.neverRate)],
        ["First timers who stopped attending", dc.stopped, prevOf(db.stopped)],
        ["Lapsed members (end of period)", rate(dc.lapsed), prevOf(db.lapsed)],
      ],
    },
    {
      id: "attendance", title: TABLE_TITLES.attendance,
      note: "Everyone checked in at each service. First-time visitors attended for the first time that day; returning is everyone else.",
      columns: ["Service date", "Returning", "First-time visitors", "Total"],
      rows: R.trend.map((t) => [t.date, t.returning, t.newcomers, t.total]),
    },
    {
      id: "new-people", title: TABLE_TITLES["new-people"],
      note: "People whose first visit fell in each week or month. People added directly as members are not counted.",
      columns: [unit, "New first timers"],
      rows: R.newPeople.map((n) => [n.label, n.count]),
    },
    {
      id: "funnel", title: TABLE_TITLES.funnel,
      note: "Of first timers in the period who came at least once, how many reached each visit so far.",
      columns: ["Step", "People", "% of those who came once"],
      rows: R.funnel.map((f) => [f.label, f.count, rate(f.pct)]),
    },
    {
      id: "cohorts", title: TABLE_TITLES.cohorts,
      note: "People grouped by when they first visited. Returned = came at least twice. Became members = reached a 4th visit (or was made a member), as of today.",
      columns: [unit, "Came", "Returned", "Became members"],
      rows: R.cohortRows.map((c) => [c.label, c.came, c.returned, c.members]),
    },
    {
      id: "followups-group", title: TABLE_TITLES["followups-group"],
      note: "Started = follow-ups created in the period. Contacts made and Closed = logged or closed in the period. Overdue = needs a first contact for more than 3 days, or in progress with no new contact for 14+ days, at the end of the period. Pastoral Care follow-ups are listed under the Pastoral Care member responsible.",
      columns: ["Virtual cell, group or Pastoral Care member", "Leader", "Started", "Contacts made", "Closed", "Overdue", "Avg days to first contact"],
      rows: R.fuByGroup.map((r) => [r.name, r.leader, r.started, r.contacts, r.closed, r.overdue, rate(r.avgFirst)]),
    },
    {
      id: "followups-touchpoint", title: TABLE_TITLES["followups-touchpoint"],
      note: "The same measures grouped by kind of follow-up (Pastoral Care, virtual cell, and older homogeneous group and fellowship ones).",
      columns: ["Kind of follow-up", "Started", "Contacts made", "Closed", "Overdue", "Avg days to first contact"],
      rows: R.fuByTouchpoint.map((r) => [r.name, r.started, r.contacts, r.closed, r.overdue, rate(r.avgFirst)]),
    },
    {
      id: "never-returned", title: TABLE_TITLES["never-returned"],
      note: "First timers in the period who came once and have not been back, although a later service has been held.",
      columns: ["Name", "Phone", "First visit", "Days since", "Pastoral care follow-up"],
      rows: drop.neverList.map((x) => [x.name, x.phone, x.firstVisit, x.daysSince, x.pastoral]),
    },
    {
      id: "stop-points", title: TABLE_TITLES["stop-points"],
      note: `First timers in the period who attended but have not come in the last ${R.lapseDays} days, by how many visits they made.`,
      columns: ["When they stopped", "People", "% of those who stopped"],
      rows: drop.stopRows.map((x) => [x.label, x.count, rate(x.pct)]),
    },
    {
      id: "lapsed", title: TABLE_TITLES.lapsed,
      note: `Members, workers, ministers and pastors with no attendance in the ${R.lapseDays} days up to the end of the period.`,
      columns: ["Name", "Phone", "Stage", "Home cell", "Last seen", "Days absent"],
      rows: drop.lapsedList.map((x) => [x.name, x.phone, x.stageLabel, x.homeCell, x.lastSeen, x.daysAbsent]),
    },
    {
      id: "gender-status", title: TABLE_TITLES["gender-status"],
      note: "Everyone on record today. Not affected by the period.",
      columns: ["Gender", "Single", "Married", "Widowed", "Divorced", "Total"],
      rows: [...b.genderStatus.map((g) => [g.label, g.single, g.married, g.widowed, g.divorced, g.total] as Cell[]), ["All", b.marital[0].count, b.marital[1].count, b.marital[2].count, b.marital[3].count, b.total]],
    },
    {
      id: "area", title: TABLE_TITLES.area,
      note: "Area = the part of the address after the last comma. Everyone on record today.",
      columns: ["Area", "People", "% of everyone"],
      rows: b.areas.map((a) => [a.label, a.count, rate(a.pct)]),
    },
    {
      id: "ft-details", title: TABLE_TITLES["ft-details"],
      note: `The ${R.firstTimerDetails.total} first timers whose first visit fell in the period (the same people as New first timers). Not given = the box was left blank. Decisions can be ticked more than once, so those rows can add up to more than the total. Decisions are for information only.`,
      columns: ["Question", "Answer", "People", "% of first timers"],
      rows: R.firstTimerDetails.sections.flatMap((s) => s.rows.map((r) => [s.title, r.label, r.count, rate(r.pct)] as Cell[])),
    },
    {
      id: "group", title: TABLE_TITLES.group,
      note: "Homogeneous groups. Everyone on record today.",
      columns: ["Homogeneous group", "People", "% of everyone"],
      rows: b.groupRows.map((g) => [g.label, g.count, rate(g.pct)]),
    },
    {
      id: "cell", title: TABLE_TITLES.cell,
      note: "Virtual cells (newcomers, max 5) and home cells (members). Everyone on record today.",
      columns: ["Virtual cell or home cell", "Type", "People", "Capacity"],
      rows: b.cellRows.map((c) => [c.name, c.type, c.people, c.capacity]),
    },
    {
      id: "departments", title: TABLE_TITLES.departments,
      note: "Serving = workers + ministers. Interested = other people who chose the department. Difference = interested minus serving. The pastor is general and not in a department.",
      columns: ["Department", "Workers", "Ministers", "Serving", "Interested", "Interested minus serving"],
      rows: w.departmentRows.map((d) => [d.name, d.workers, d.ministers, d.serving, d.interested, d.gap]),
    },
    {
      id: "closed-not-integrated", title: TABLE_TITLES["closed-not-integrated"],
      note: "People whose follow-ups are all closed and who have not joined a serving department, a home cell or a fellowship. Today, not affected by the period.",
      columns: ["Name", "Phone", "Stage", "Pastoral Care member", "Virtual cell", "Last closed"],
      rows: R.closedNotIntegrated.map((x) => [x.name, x.phone, x.stageLabel, x.pastoral, x.cell, x.lastClosed]),
    },
    {
      id: "no-home-cell", title: TABLE_TITLES["no-home-cell"],
      note: "Members, workers, ministers and pastors who have not been placed in a home cell.",
      columns: ["Name", "Phone", "Stage", "Member since"],
      rows: w.noHomeCell.map((x) => [x.name, x.phone, x.stageLabel, x.memberSince]),
    },
  ];
  return tables;
}

/** The People list (with the page's current filters) for the Excel and PDF exports. Includes each person's email. */
export function peopleTable(people: PersonView[], describe: string): ExportTable {
  return {
    id: "people",
    title: TABLE_TITLES.people,
    note: `Everyone on the People page${describe ? ` (${describe})` : ""}, sorted by surname. Virtual cell or home cell = the home cell for members and the virtual cell for newcomers. Age group comes from the birth year when there is one. Integrated = joined a serving department, a home cell or a fellowship.`,
    columns: ["Surname", "First name", "Phone", "Email", "Address", "Gender", "Marital status", "Branch", "Age group", "How heard", "Stage", "Integrated", "Department", "Virtual cell or home cell", "Homogeneous group", "Fellowship", "Pastoral Care member", "Visits", "Last seen"],
    rows: people.map((p) => [
      p.surname, p.first_name, p.phone, p.email, p.address, p.gender === "male" ? "Male" : "Female", MARITAL_LABEL[toMarital(p.marital_status)],
      p.branch, p.ageGroup ? AGE_GROUP_LABEL[p.ageGroup] : null, p.how_heard ? (p.how_heard === "others" && p.how_heard_other ? `Others: ${p.how_heard_other}` : HOW_HEARD_LABEL[p.how_heard]) : null,
      p.stage.replace("_", " "), p.integrated ? "Yes" : "No", p.deptName, (isMemberStage(p.stage) ? p.homeCell?.name : p.cell?.name) ?? null, p.group?.name ?? null, p.fellowship?.name ?? null, p.pastoralCare?.name ?? null, p.visits, p.lastSeen,
    ]),
  };
}

/** One tab of the Birthdays page (with its filters) for the Excel and PDF exports. */
export function birthdaysTable(rows: BirthdayRow[], tab: string, describe: string): ExportTable {
  const label = BIRTHDAY_TABS.find((t) => t.key === tab)?.label ?? tab;
  return {
    id: "birthdays",
    title: TABLE_TITLES.birthdays,
    note: `${label}${describe ? ` (${describe})` : ""}, in date order. Turning is shown only when the birth year is known. This week runs Sunday to Saturday.`,
    columns: ["Name", "Role", "Department", "Birthday", "Turning", "Phone", "Email"],
    rows: rows.map((r) => [r.person.full_name, roleLabel(r.person), r.person.deptName ?? (r.person.role === "pastor" ? "General" : null), r.birthday, r.turning, r.person.phone, r.person.email]),
  };
}

/** The leader table from Oversight, as rows for the Excel and PDF exports. */
export function oversightTable(o: OversightData): ExportTable {
  const filt = [o.filters.type ? `type of virtual cell or group: ${KIND_LABEL[o.filters.type as keyof typeof KIND_LABEL] ?? o.filters.type}` : "", o.filters.q ? `leader search: "${o.filters.q}"` : ""].filter(Boolean).join(", ");
  return {
    id: "oversight",
    title: TABLE_TITLES.oversight,
    note: `How each leader is following up their people, sorted by overdue. Contacted = follow-ups they logged a contact on in the period; Closed = closed in the period; Overdue = needs a first contact for more than 3 days, or in progress with no new contact for 14+ days, at the end of the period; Share closed = closed by the end of the period of all their follow-ups; No activity = open follow-ups and no contact logged for ${NO_ACTIVITY_DAYS}+ days. Contacts are credited to the person who logged them; older contacts with no recorded author are credited to the group's leader. ${filt ? "Filters: " + filt + "." : ""}`.trim(),
    columns: ["Leader", "Virtual cells and groups", "Types", "People", "Contacted", "Closed", "Overdue", "Last activity", "Avg days to first contact", "Share closed (%)", "Flag", "Missed service", "Missed: contacted", "Missed: overdue", "Missed: returned"],
    rows: o.rows.map((r) => [
      r.name,
      r.groups.map((g) => g.name).join("; "),
      [...new Set(r.groups.map((g) => KIND_LABEL[g.kind]))].join("; "),
      r.people,
      r.tracksFollowUps ? r.contacted : null,
      r.tracksFollowUps ? r.closed : null,
      r.tracksFollowUps ? r.overdue : null,
      r.lastActivity,
      r.tracksFollowUps ? r.avgFirst : null,
      r.tracksFollowUps ? r.rate : null,
      r.noActivity ? "No activity" : "",
      r.groups.some((g) => g.kind === "cell") ? r.missed : null,
      r.groups.some((g) => g.kind === "cell") ? r.missedContacted : null,
      r.groups.some((g) => g.kind === "cell") ? r.missedOverdue : null,
      r.groups.some((g) => g.kind === "cell") ? r.missedReturned : null,
    ]),
  };
}

/** "15 Nov 2025 to 14 Nov 2026" for file headings. */
export const periodText = (start: string, end: string) => `${fmtShort(start)} ${start.slice(0, 4)} to ${fmtShort(end)} ${end.slice(0, 4)}`;
