import { addDays } from "./dates";
import { birthdayOn, birthdayText } from "./person-info";
import { STAGE_LABEL, type PersonView } from "./compute";

// The Birthdays page, the Dashboard card and the export all use these functions, so they always agree.

export type BirthdayTab = "today" | "week" | "month" | "next";
export const BIRTHDAY_TABS: { key: BirthdayTab; label: string }[] = [
  { key: "today", label: "Today" }, { key: "week", label: "This week" }, { key: "month", label: "This month" }, { key: "next", label: "Next month" },
];
export const DEFAULT_BIRTHDAY_TAB: BirthdayTab = "today";

export type BirthdayRole = "workers" | "all" | "ministers" | "members";
export const BIRTHDAY_ROLES: { v: BirthdayRole; l: string }[] = [
  { v: "all", l: "All" }, { v: "workers", l: "Workers" }, { v: "ministers", l: "Ministers" }, { v: "members", l: "Members" },
];
export const DEFAULT_BIRTHDAY_ROLE: BirthdayRole = "workers";

export type BirthdayFilter = { role: BirthdayRole; dept: string; q: string };

export const toTab = (v: string | undefined): BirthdayTab => BIRTHDAY_TABS.find((t) => t.key === v)?.key ?? DEFAULT_BIRTHDAY_TAB;
export const toRole = (v: string | undefined): BirthdayRole => BIRTHDAY_ROLES.find((r) => r.v === v)?.v ?? DEFAULT_BIRTHDAY_ROLE;

const pad = (n: number) => String(n).padStart(2, "0");
const monthRange = (year: number, month: number) => ({ start: `${year}-${pad(month)}-01`, end: `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}` });

/** The dates a tab covers. This week runs Sunday to Saturday and contains today. */
export function tabRange(tab: BirthdayTab, today: string): { start: string; end: string } {
  const [y, m] = today.split("-").map(Number);
  if (tab === "today") return { start: today, end: today };
  if (tab === "week") {
    const start = addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
    return { start, end: addDays(start, 6) };
  }
  if (tab === "month") return monthRange(y, m);
  return m === 12 ? monthRange(y + 1, 1) : monthRange(y, m + 1);
}

export type BirthdayRow = {
  person: PersonView;
  date: string; // the day this birthday falls on, inside the tab's dates
  birthday: string; // "14 March"
  turning: number | null; // only when the birth year is known
};

const matchesRole = (p: PersonView, role: BirthdayRole) =>
  role === "all" ? true : role === "workers" ? p.stage === "worker" : role === "ministers" ? p.stage === "minister" : p.stage === "member";

/** Everyone with a birthday inside the tab's dates who matches the filters, in date order (then by surname). */
export function birthdayRows(people: PersonView[], tab: BirthdayTab, today: string, f: BirthdayFilter): BirthdayRow[] {
  const { start, end } = tabRange(tab, today);
  const dates: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  const q = f.q.trim().toLowerCase();
  const rows: BirthdayRow[] = [];
  for (const p of people) {
    if (!p.birth_day || !p.birth_month) continue;
    if (!matchesRole(p, f.role)) continue;
    if (f.dept && p.department_id !== f.dept) continue;
    if (q && !p.full_name.toLowerCase().includes(q) && !(p.phone ?? "").includes(q) && !(p.email ?? "").toLowerCase().includes(q)) continue;
    const date = dates.find((d) => birthdayOn(p, d));
    if (!date) continue;
    rows.push({ person: p, date, birthday: birthdayText(p.birth_day, p.birth_month), turning: p.birth_year ? Number(date.slice(0, 4)) - p.birth_year : null });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date)); // the sort is stable, so people keep their surname order within a day
}

export const roleLabel = (p: PersonView) => STAGE_LABEL[p.stage];
