// Everything about a person's own details that is not tied to the database or to Next.js: names, marital status, the
// First Timers Form answers, and birthdays. Pure functions and constants, so forms, server actions, reports and the seed share them.

// ---------------------------------------------------------------------------
// Names. people.full_name is built by the app as "First Surname" so every screen that shows a name keeps working.
// ---------------------------------------------------------------------------

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** "First Surname". Either part may be empty (an old single-word name). */
export const tidyName = tidy;
export const makeFullName = (first: string, surname: string) => [tidy(first), tidy(surname)].filter(Boolean).join(" ");

/** Split an old full name: the last word is the surname, everything before it is the first name. */
export function splitFullName(full: string): { first_name: string; surname: string } {
  const words = tidy(full).split(" ").filter(Boolean);
  if (words.length === 0) return { first_name: "", surname: "" };
  if (words.length === 1) return { first_name: "", surname: words[0] };
  return { first_name: words.slice(0, -1).join(" "), surname: words[words.length - 1] };
}

// ---------------------------------------------------------------------------
// Marital status
// ---------------------------------------------------------------------------

export type Marital = "single" | "married" | "widowed" | "divorced";
export const MARITAL: { v: Marital; l: string }[] = [
  { v: "single", l: "Single" }, { v: "married", l: "Married" }, { v: "widowed", l: "Widowed" }, { v: "divorced", l: "Divorced" },
];
export const MARITAL_LABEL: Record<Marital, string> = { single: "Single", married: "Married", widowed: "Widowed", divorced: "Divorced" };
export const toMarital = (v: unknown): Marital => (MARITAL.some((m) => m.v === v) ? (v as Marital) : "single");
/** Only Single and Married people belong to the Singles / Married fellowships. Widowed and Divorced people have no marital fellowship. */
export const maritalFellowshipKey = (m: string): "single" | "married" | null => (m === "single" ? "single" : m === "married" ? "married" : null);

// ---------------------------------------------------------------------------
// First Timers Form answers
// ---------------------------------------------------------------------------

export type AgeGroup = "under_18" | "18_24" | "25_34" | "35_44" | "45_59" | "60_plus";
export const AGE_GROUPS: { v: AgeGroup; l: string }[] = [
  { v: "under_18", l: "Under 18" }, { v: "18_24", l: "18 to 24" }, { v: "25_34", l: "25 to 34" },
  { v: "35_44", l: "35 to 44" }, { v: "45_59", l: "45 to 59" }, { v: "60_plus", l: "60 and above" },
];
export const AGE_GROUP_LABEL = Object.fromEntries(AGE_GROUPS.map((a) => [a.v, a.l])) as Record<AgeGroup, string>;
export function ageGroupFromAge(age: number): AgeGroup {
  return age < 18 ? "under_18" : age <= 24 ? "18_24" : age <= 34 ? "25_34" : age <= 44 ? "35_44" : age <= 59 ? "45_59" : "60_plus";
}

export type HowHeard = "tv" | "online" | "family_friends" | "others";
export const HOW_HEARD: { v: HowHeard; l: string }[] = [
  { v: "tv", l: "TV" }, { v: "online", l: "Online / Social media" }, { v: "family_friends", l: "Family / Friends" }, { v: "others", l: "Others" },
];
export const HOW_HEARD_LABEL = Object.fromEntries(HOW_HEARD.map((h) => [h.v, h.l])) as Record<HowHeard, string>;

/** The four tick boxes. Decisions are information only: nothing is created from them. */
export type Decision = "member" | "renewing" | "water" | "spirit";
export const DECISIONS: { v: Decision; l: string }[] = [
  { v: "member", l: "Wants to become a member" },
  { v: "renewing", l: "Renewing commitment to Christ" },
  { v: "water", l: "Wants Water Baptism" },
  { v: "spirit", l: "Wants Holy Spirit Baptism" },
];
export const DECISION_LABEL = Object.fromEntries(DECISIONS.map((d) => [d.v, d.l])) as Record<Decision, string>;

/** The columns on people for the First Timers Form (everything optional). */
export type FirstTimerDetails = {
  branch: string | null;
  age_group: AgeGroup | null;
  occupation: string | null;
  how_heard: HowHeard | null;
  how_heard_other: string | null;
  born_again: boolean | null;
  decisions: Decision[];
};

// ---------------------------------------------------------------------------
// Birthdays
// ---------------------------------------------------------------------------

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export type Birthday = { birth_day: number | null; birth_month: number | null; birth_year: number | null };

export const isLeapYear = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInMonth = (month: number, year: number | null) => [31, year === null || isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];

/** "14 March" */
export const birthdayText = (day: number, month: number) => `${day} ${MONTH_NAMES[month - 1]}`;

/** Age on the given day (YYYY-MM-DD) for someone born on day/month/year. */
export function ageOn(b: { day: number; month: number; year: number }, today: string): number {
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - b.year - (tm < b.month || (tm === b.month && td < b.day) ? 1 : 0);
}

/** Does this person's birthday fall on this date? A 29 February birthday is marked on 28 February in years without a 29 February. */
export function birthdayOn(p: Birthday, date: string): boolean {
  if (!p.birth_day || !p.birth_month) return false;
  const [y, m, d] = date.split("-").map(Number);
  if (m === p.birth_month && d === p.birth_day) return true;
  return p.birth_month === 2 && p.birth_day === 29 && m === 2 && d === 28 && !isLeapYear(y);
}

/** The age group to show: worked out from the birth year when there is one (so it never goes stale), otherwise the one that was recorded. */
export function effectiveAgeGroup(p: Birthday & { age_group: AgeGroup | null }, today: string): AgeGroup | null {
  if (p.birth_day && p.birth_month && p.birth_year) return ageGroupFromAge(ageOn({ day: p.birth_day, month: p.birth_month, year: p.birth_year }, today));
  return p.age_group ?? null;
}

// ---------------------------------------------------------------------------
// Reading the forms (server side)
// ---------------------------------------------------------------------------

const text = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const whole = (fd: FormData, k: string) => {
  const t = text(fd, k, 6);
  return /^\d+$/.test(t) ? Number(t) : null;
};

/** The First Timers Form answers from a form. Anything that is not a known option is ignored. */
export function readFirstTimerDetails(fd: FormData): FirstTimerDetails {
  const how = text(fd, "how_heard");
  const howHeard = HOW_HEARD.find((h) => h.v === how)?.v ?? null;
  const age = text(fd, "age_group");
  const bornAgain = text(fd, "born_again");
  const picked = new Set(fd.getAll("decisions").map(String));
  return {
    branch: text(fd, "branch", 120) || null,
    age_group: AGE_GROUPS.find((a) => a.v === age)?.v ?? null,
    occupation: text(fd, "occupation", 120) || null,
    how_heard: howHeard,
    how_heard_other: howHeard === "others" ? text(fd, "how_heard_other") || null : null, // the text box only counts when Others is chosen
    born_again: bornAgain === "yes" ? true : bornAgain === "no" ? false : null,
    decisions: DECISIONS.filter((d) => picked.has(d.v)).map((d) => d.v),
  };
}

export type BirthdayRead =
  | { kind: "empty" } // nothing entered
  | { kind: "invalid" } // something entered, but it is not a real date
  | { kind: "ok"; day: number; month: number; year: number | null; ageGroup: AgeGroup | null };

/** Day, Month and an optional Year. Day and month go together; a year needs both; the date must be real and not in the future. */
export function readBirthday(fd: FormData, today: string): BirthdayRead {
  const [rd, rm, ry] = [text(fd, "birth_day", 6), text(fd, "birth_month", 6), text(fd, "birth_year", 6)];
  if (!rd && !rm && !ry) return { kind: "empty" };
  const day = whole(fd, "birth_day"), month = whole(fd, "birth_month");
  const year = ry ? whole(fd, "birth_year") : null;
  if (day === null || month === null || (ry && year === null)) return { kind: "invalid" };
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(month, year)) return { kind: "invalid" };
  if (year !== null) {
    const thisYear = Number(today.slice(0, 4));
    if (year < 1900 || year > thisYear) return { kind: "invalid" };
    const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (iso > today) return { kind: "invalid" };
    return { kind: "ok", day, month, year, ageGroup: ageGroupFromAge(ageOn({ day, month, year }, today)) };
  }
  return { kind: "ok", day, month, year: null, ageGroup: null };
}

/** The people columns for a birthday read from a form. For an update, an invalid or empty read is handled by the caller. */
export const birthdayColumns = (b: BirthdayRead): Birthday =>
  b.kind === "ok" ? { birth_day: b.day, birth_month: b.month, birth_year: b.year } : { birth_day: null, birth_month: null, birth_year: null };

// ---------------------------------------------------------------------------
// What the Edit person form is given
// ---------------------------------------------------------------------------

export type EditablePerson = Birthday & FirstTimerDetails & {
  id: string; full_name: string; surname: string; first_name: string; phone: string | null; email: string | null; address: string | null;
  gender: "male" | "female"; marital_status: Marital;
};

type PersonLike = Birthday & Partial<FirstTimerDetails> & {
  id: string; full_name: string; surname?: string | null; first_name?: string | null; phone: string | null; email: string | null; address: string | null;
  gender: "male" | "female"; marital_status: string;
};

/** A plain object for the Edit person form. Only full-access screens build this (it carries the First Timers Form answers). */
export function editablePerson(p: PersonLike): EditablePerson {
  const split = splitFullName(p.full_name);
  return {
    id: p.id, full_name: p.full_name,
    surname: p.surname || split.surname, first_name: p.first_name || (p.surname ? "" : split.first_name),
    phone: p.phone, email: p.email, address: p.address, gender: p.gender, marital_status: toMarital(p.marital_status),
    branch: p.branch ?? null, age_group: p.age_group ?? null, occupation: p.occupation ?? null, how_heard: p.how_heard ?? null,
    how_heard_other: p.how_heard_other ?? null, born_again: p.born_again ?? null, decisions: p.decisions ?? [],
    birth_day: p.birth_day, birth_month: p.birth_month, birth_year: p.birth_year,
  };
}
