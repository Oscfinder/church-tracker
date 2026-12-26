import type {
  AppRole, Attendance, AttendanceSubmission, ContactLog, MissedServiceContact, Department, FollowUp, StoredFollowUpStatus, Group, HistoryRole, Person, Role, RoleHistory, Service, Snapshot,
} from "./types";
import { addDays, diffDays, lastSundayOnOrBefore } from "./dates";
import { AGE_GROUPS, ageGroupFromAge, ageOn, type Decision } from "./person-info";
import { activeSubmissionsByService } from "./attendance-core";
import { buildMissedItems } from "./missed-service";

// Deterministic demo data, relative to "today", so charts always look alive.

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const KIND = { dp: "d0000001", gr: "d0000002", pe: "d0000003", sv: "d0000004", at: "d0000005", fu: "d0000006", cl: "d0000007", rh: "d0000008", au: "d0000009" };
export const uid = (k: keyof typeof KIND, n: number) => `${KIND[k]}-0000-4000-8000-${String(n).padStart(12, "0")}`;

const MALE = ["Chinedu", "Emeka", "Tunde", "Ayo", "Segun", "Ifeanyi", "Femi", "Obinna", "Kelechi", "Daniel", "Samuel", "David", "Peter", "Joshua", "Michael", "Ikenna", "Tobi", "Uche", "Yusuf", "Kunle", "Bayo", "Nnamdi", "Sunday", "Gabriel"];
const FEMALE = ["Ngozi", "Blessing", "Funke", "Chioma", "Amaka", "Tola", "Bisi", "Ada", "Grace", "Esther", "Ruth", "Folake", "Ify", "Nkechi", "Sade", "Joy", "Mercy", "Victoria", "Dami", "Yetunde", "Precious", "Hannah", "Titi", "Kemi"];
const SUR = ["Okafor", "Adeyemi", "Balogun", "Eze", "Nwosu", "Ojo", "Adebayo", "Okonkwo", "Uche", "Ibrahim", "Afolabi", "Obi", "Olawale", "Chukwu", "Akinola", "Onyeka", "Bello", "Ogunleye", "Igwe", "Fashola", "Nnadi", "Salami", "Ekpo", "Agu"];
const STREETS = ["Allen Avenue, Ikeja", "Admiralty Way, Lekki", "Awolowo Road, Ikoyi", "Herbert Macaulay Way, Yaba", "Opebi Road, Ikeja", "Adeniran Ogunsanya St, Surulere", "Ago Palace Way, Okota", "Isaac John St, GRA Ikeja", "Ikorodu Road, Maryland", "Ajah Express Road, Ajah"];
/** Demo-mode logins (no Supabase keys). Each account belongs to one seeded person; every account uses DEMO_PASSWORD. */
export const DEMO_PASSWORD = "demo1234";
export const DEMO_ACCOUNTS: { key: string; email: string; role: AppRole; label: string; note: string }[] = [
  { key: "pastor", email: "pastor@demo.church", role: "pastor", label: "Pastor", note: "Full access" },
  { key: "minister", email: "minister@demo.church", role: "minister", label: "Minister", note: "Full access" },
  { key: "pastoral_team", email: "pastoral@demo.church", role: "pastoral_team", label: "Pastoral team", note: "Full access" },
  { key: "cell_leader", email: "cellleader@demo.church", role: "leader", label: "Cell leader", note: "Leads a virtual cell (attendance and follow-ups)" },
  { key: "home_cell_leader", email: "homeleader@demo.church", role: "leader", label: "Home cell leader", note: "Leads Home Cell 1 (attendance)" },
];
const DEPTS = ["Levites", "Venue Management Department (VMD)", "Ushering Department", "Pastoral Care Team", "W2 Media", "Bible Study"];
const HOMOGENEOUS = ["Trailblazers", "Ascent", "Pathfinders"]; // exactly three; the order keeps each group's id, leader and members
const FELLOWSHIPS = ["Singles Fellowship", "Married Fellowship", "Men's Fellowship", "Women's Fellowship"];

// A seeded "worker" is a person with a serving department; in the data they are role attendee (they have 4+ visits) plus department_id.
type Spec = { role: Role | "worker"; attend: number[]; pre?: boolean };

export function buildSeed(today: string): Snapshot {
  const r = rng(11);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const N = 12;
  const last = lastSundayOnOrBefore(today);
  const dates = Array.from({ length: N }, (_, i) => addDays(last, -7 * (N - 1 - i)));

  const departments: Department[] = DEPTS.map((name, i) => ({ id: uid("dp", i + 1), name }));
  const services: Service[] = dates.map((d, i) => ({ id: uid("sv", i + 1), service_date: d, type: "Sunday Service" }));

  const groups: Group[] = [];
  let gi = 1;
  const leaderName = (i: number) => `${FEMALE[(i * 5) % 24]} ${SUR[(i * 7 + 2) % 24]}`.replace(/^/, i % 2 ? "" : "");
  for (let i = 0; i < 12; i++) groups.push({ id: uid("gr", gi++), leader_id: null, name: `Cell ${i + 1}`, kind: "cell", leader_name: i % 2 ? `${MALE[(i * 3) % 24]} ${SUR[(i * 5 + 1) % 24]}` : leaderName(i) });
  HOMOGENEOUS.forEach((n, i) => groups.push({ id: uid("gr", gi++), leader_id: null, name: n, kind: "homogeneous", leader_name: `${MALE[(i * 6 + 4) % 24]} ${SUR[(i * 3 + 9) % 24]}` }));
  FELLOWSHIPS.forEach((n, i) => groups.push({ id: uid("gr", gi++), leader_id: null, name: n, kind: "fellowship", leader_name: `${(i % 2 ? FEMALE : MALE)[(i * 4 + 1) % 24]} ${SUR[(i * 5 + 11) % 24]}` }));
  // Home cells are appended last so existing ids stay the same.
  for (let i = 0; i < 6; i++) groups.push({ id: uid("gr", gi++), leader_id: null, name: `Home Cell ${i + 1}`, kind: "home_cell", leader_name: `${(i % 2 ? FEMALE : MALE)[(i * 5 + 3) % 24]} ${SUR[(i * 7 + 5) % 24]}` });
  const cells = groups.filter((g) => g.kind === "cell");
  const homeCells = groups.filter((g) => g.kind === "home_cell");
  const homo = groups.filter((g) => g.kind === "homogeneous");
  const fel = (name: string) => groups.find((g) => g.name === name)!;

  // ---- who attends when ----
  const specs: Spec[] = [];
  const all = Array.from({ length: N }, (_, i) => i);
  specs.push({ role: "pastor", attend: all.filter(() => r() > 0.08), pre: true });
  for (let i = 0; i < 4; i++) specs.push({ role: "minister", attend: all.filter(() => r() > 0.1), pre: true });
  for (let i = 0; i < 12; i++) specs.push({ role: "worker", attend: all.filter(() => r() > 0.2), pre: i < 8 });
  for (let i = 0; i < 26; i++) {
    const pre = i < 10;
    const s = pre ? 0 : (i - 10) % 8; // 0..7
    let a = all.filter((x) => x > s && r() < 0.75);
    a = [s, ...a];
    for (let x = N - 1; a.length < 4; x--) if (!a.includes(x)) a.push(x);
    specs.push({ role: "attendee", attend: a.sort((p, q) => p - q), pre: pre || s === 0 });
  }
  for (let i = 0; i < 4; i++) specs.push({ role: "attendee", attend: [9, 10, 11] });
  [[10, 11], [10, 11], [10, 11], [9, 10], [8, 11]].forEach((a) => specs.push({ role: "attendee", attend: a }));
  for (let i = 0; i < 6; i++) specs.push({ role: "attendee", attend: [11] });
  [6, 7, 8, 9, 10, 10].forEach((s) => specs.push({ role: "attendee", attend: [s] }));

  // ---- people ----
  const used = new Set<string>();
  const people: Person[] = [];
  let deptCounter = 0;
  specs.forEach((sp, i) => {
    const male = i % 2 === 0;
    let name = "", first = "", sur = "";
    for (let k = 0; ; k++) {
      first = (male ? MALE : FEMALE)[(i * 7 + k) % 24];
      sur = SUR[(i * 5 + 3 + k * 3) % 24];
      name = `${first} ${sur}`;
      if (!used.has(name)) break;
    }
    used.add(name);
    if (sp.role === "pastor") { first = `Pastor ${first}`; name = `${first} ${sur}`; }
    const firstIdx = sp.attend[0];
    const firstDate = sp.pre ? addDays(dates[0], -(120 + Math.floor(r() * 600))) : dates[firstIdx];
    const needsDept = sp.role === "worker" || sp.role === "minister";
    people.push({
      id: uid("pe", i + 1),
      full_name: name,
      surname: sur,
      first_name: first,
      address: `${(i * 13) % 90 + 1} ${STREETS[(i * 3) % STREETS.length]}`,
      email: null,
      phone: `080${pick(["3", "5", "6", "9"])}${String(Math.floor(r() * 1e7)).padStart(7, "0")}`,
      gender: male ? "male" : "female",
      marital_status: r() < 0.55 ? "single" : "married",
      branch: null, age_group: null, occupation: null, how_heard: null, how_heard_other: null, born_again: null, decisions: [],
      birth_day: null, birth_month: null, birth_year: null,
      role: sp.role === "worker" ? "attendee" : sp.role, // Worker is not a role: they are placed in a department instead
      department_id: needsDept ? departments[deptCounter++ % departments.length].id : null,
      interest_department_id: null,
      cell_id: null,
      group_id: null,
      home_cell_id: null,
      fellowship_id: null, pastoral_care_id: null, virtual_cell_assigned_at: null, pastoral_care_assigned_at: null,
      integrated_at: null, integrated_via: null, integrated_into: null, integrated_by_name: null,
      group_chat_added_at: null, group_chat_added_by_name: null,
      first_visit_date: firstDate,
      created_at: `${firstDate}T09:00:00Z`,
    });
  });

  // ---- cells & homogeneous groups ----
  let slot = 0;
  const inCell = (idx: number) => {
    const p = people[idx];
    if (slot >= cells.length * 5) return;
    p.cell_id = cells[Math.floor(slot / 5)].id;
    slot++;
  };
  specs.forEach((sp, i) => {
    if (sp.role === "worker" || (sp.role === "attendee" && sp.attend.length >= 4)) inCell(i);
  });
  specs.forEach((sp, i) => {
    if (sp.role === "attendee" && sp.attend.length < 4 && sp.attend[0] <= 10) inCell(i);
  });
  specs.forEach((sp, i) => {
    if (sp.role === "pastor") return;
    if (sp.attend[0] <= 10 || sp.role !== "attendee" || sp.attend.length >= 4) people[i].group_id = pick(homo).id;
    // the department they want to join, for attendees already in a cell (it is not a serving department)
    if (sp.role === "attendee" && people[i].cell_id && r() < 0.6) people[i].interest_department_id = pick(departments).id;
  });

  // ---- home cells: every member (4+ visits), worker, minister and pastor gets one ----
  // The two most recent members (attendees with 4+ visits) are left unassigned so the "no home cell" flag shows in the demo.
  const isMemberSpec = (sp: Spec) => sp.role !== "attendee" || sp.attend.length >= 4;
  const recentMembers = specs.map((sp, i) => ({ sp, i })).filter(({ sp }) => sp.role === "attendee" && sp.attend.length >= 4).slice(-2).map(({ i }) => i);
  let hc = 0;
  specs.forEach((sp, i) => {
    if (!isMemberSpec(sp) || recentMembers.includes(i)) return;
    people[i].home_cell_id = homeCells[hc++ % homeCells.length].id;
  });

  // ---- role history: when each pastor / minister / worker / directly-added member got their role ----
  // Dates are spread over the past year, never before the person's first visit. Attendees who become
  // members on their 4th visit have no role change, so they get no row (their date comes from attendance).
  const role_history: RoleHistory[] = [];
  let ri = 1;
  let rk = 0;
  const latestRoleDate = addDays(today, -10);
  const roleDate = (first: string) => {
    let d = addDays(first, 21 + ((rk * 29) % 150));
    const oldest = addDays(today, -360);
    if (d < oldest) d = addDays(oldest, (rk * 23) % 280);
    rk++;
    return d > latestRoleDate ? latestRoleDate : d;
  };
  const logRole = (pi: number, from: HistoryRole | null, to: HistoryRole, date: string) =>
    role_history.push({ id: uid("rh", ri++), person_id: people[pi].id, from_role: from, to_role: to, changed_at: `${date}T10:00:00Z` });
  specs.forEach((sp, i) => {
    if (sp.role === "pastor") logRole(i, null, "pastor", addDays(today, -360));
    else if (sp.role === "worker") logRole(i, "attendee", "worker", roleDate(people[i].first_visit_date));
    else if (sp.role === "minister") {
      const asWorker = roleDate(people[i].first_visit_date);
      logRole(i, "attendee", "worker", asWorker);
      const asMinister = addDays(asWorker, 45 + ((rk * 17) % 90));
      logRole(i, "worker", "minister", asMinister > latestRoleDate ? latestRoleDate : asMinister);
    }
  });
  // A few long-standing attendees were added to the system directly as members.
  let direct = 0;
  specs.forEach((sp, i) => {
    if (direct >= 3 || sp.role !== "attendee" || !sp.pre || sp.attend.length < 4 || recentMembers.includes(i)) return;
    people[i].role = "member";
    logRole(i, null, "member", roleDate(people[i].first_visit_date));
    direct++;
  });

  // ---- demo logins: five seeded people get the demo emails, and two of them lead a cell and a home cell ----
  const staff = (r: Role) => people.filter((p) => p.role === r);
  const pastoralDept = departments.find((d) => d.name === "Pastoral Care Team")?.id;
  const workerIds = new Set(people.filter((_, i) => specs[i].role === "worker").map((p) => p.id));
  const workers = people.filter((p) => workerIds.has(p.id));
  const pastoralWorker = workers.find((p) => p.department_id === pastoralDept) ?? workers[0];
  const spare = workers.filter((p) => p.id !== pastoralWorker.id);
  const demoPerson: Record<string, Person> = {
    pastor: staff("pastor")[0], minister: staff("minister")[0], pastoral_team: pastoralWorker,
    cell_leader: spare[0], home_cell_leader: spare[1],
  };
  for (const a of DEMO_ACCOUNTS) demoPerson[a.key].email = a.email;
  const leads = (groupName: string, p: Person) => {
    const g = groups.find((x) => x.name === groupName)!;
    g.leader_id = p.id;
    g.leader_name = p.full_name;
  };
  leads("Home Cell 1", demoPerson.home_cell_leader);

  // ---- email addresses for the demo people (example.com never delivers). A few have none, to show the "no email" warning. ----
  const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "");
  people.forEach((p, i) => { if (!p.email && i % 9 !== 8) p.email = `${slug(p.full_name)}@example.com`; });

  // ---- attendance ----
  const attendance: Attendance[] = [];
  let ai = 1;
  specs.forEach((sp, i) => sp.attend.forEach((x) => attendance.push({ id: uid("at", ai++), person_id: people[i].id, service_id: services[x].id })));

  // ---- follow-ups & logs for recent attendees ----
  const follow_ups: FollowUp[] = [];
  const contact_logs: ContactLog[] = [];
  let fi = 1, li = 1;
  const clampTs = (iso: string) => (iso.slice(0, 10) > today ? `${today}T12:00:00Z` : iso);
  specs.forEach((sp, i) => {
    const start = sp.attend[0];
    if (sp.role !== "attendee" || start < 6) return;
    const age = N - 1 - start;
    const p = people[i];
    const mk: { t: FollowUp["touchpoint"]; g: string | null }[] = [
      { t: "pastoral_care", g: null },
      { t: "cell", g: p.cell_id },
      { t: "homogeneous", g: p.group_id },
      { t: "fellowship", g: fel(p.marital_status === "single" ? "Singles Fellowship" : "Married Fellowship").id },
      { t: "fellowship", g: fel(p.gender === "male" ? "Men's Fellowship" : "Women's Fellowship").id },
    ];
    mk.forEach(({ t, g }) => {
      const roll = r();
      let status: StoredFollowUpStatus = "pending";
      if (age > 0) {
        if (t === "pastoral_care") status = roll < 0.85 ? "integrated" : "contacted";
        else if (!g) status = "pending";
        else if (age === 1) status = roll < 0.15 ? "integrated" : roll < 0.75 ? "contacted" : "pending";
        else if (age <= 3) status = roll < 0.55 ? "integrated" : roll < 0.92 ? "contacted" : "pending";
        else status = roll < 0.85 ? "integrated" : roll < 0.97 ? "contacted" : "pending";
      }
      const created = `${dates[start]}T10:00:00Z`;
      const id = uid("fu", fi++);
      follow_ups.push({
        id, person_id: p.id, touchpoint: t, group_id: g, status, created_at: created,
        integrated_at: status === "integrated" ? clampTs(`${addDays(dates[start], 2 + Math.floor(r() * 4))}T14:00:00Z`) : null,
        closed_at: null, closed_by: null,
      });
      if (status !== "pending") {
        const first = r() < 0.5 ? "call" : "sms";
        contact_logs.push({ id: uid("cl", li++), follow_up_id: id, logged_by: null, method: first, note: first === "sms" ? "SMS sent: welcome message" : "Called and welcomed them", created_at: clampTs(`${addDays(dates[start], 1)}T11:00:00Z`) });
        if (status === "integrated") contact_logs.push({ id: uid("cl", li++), follow_up_id: id, logged_by: null, method: pick(["call", "visit", "whatsapp"]), note: "Introduced to the group and invited to next meeting", created_at: clampTs(`${addDays(dates[start], 3)}T16:00:00Z`) });
      }
    });
  });
  void diffDays;
  // The demo cell leader leads the virtual cell with the most follow-ups among those that also have new members waiting to be placed
  // in a department (members with 4+ visits and no department), so their screens, including My people, have something to show.
  const visitCount = new Map<string, number>();
  for (const a of attendance) visitCount.set(a.person_id, (visitCount.get(a.person_id) ?? 0) + 1);
  const waiting = (c: Group) => people.filter((p) => p.cell_id === c.id && !p.department_id && p.role !== "minister" && p.role !== "pastor" && (p.role === "member" || (visitCount.get(p.id) ?? 0) >= 4)).length;
  const ranked = cells.map((c) => ({ c, n: follow_ups.filter((f) => f.group_id === c.id).length, w: waiting(c) })).sort((a, b) => b.n - a.n || a.c.name.localeCompare(b.c.name));
  const busiest = (ranked.find((x) => x.w > 0) ?? ranked[0]).c;
  // Missed service demo: two newcomers who came once and then stopped move into the demo leader's cell, and two of that cell's third timers move to
  // their old cells (so every cell keeps its size and each person's cell follow-up moves with them). The demo leader then has someone to follow up.
  {
    const idx = people.map((_, i) => i);
    const stopped = idx.filter((i) => specs[i].role === "attendee" && specs[i].attend.length === 1 && specs[i].attend[0] <= 8 && people[i].cell_id && people[i].cell_id !== busiest.id);
    const here = idx.filter((i) => people[i].cell_id === busiest.id && specs[i].role === "attendee" && specs[i].attend.length < 4);
    for (let k = 0; k < Math.min(2, stopped.length, here.length); k++) {
      const a = people[stopped[k]], t = people[here[k]];
      [a.cell_id, t.cell_id] = [t.cell_id, a.cell_id];
      for (const f of follow_ups) if (f.touchpoint === "cell") { if (f.person_id === a.id) f.group_id = a.cell_id; else if (f.person_id === t.id) f.group_id = t.cell_id; }
    }
  }
  leads(busiest.name, demoPerson.cell_leader);
  // ...and that cell always has one follow-up still waiting for its first contact, so the demo leader can try logging one.
  if (!follow_ups.some((f) => f.group_id === busiest.id && f.status === "pending")) {
    const f = follow_ups.filter((x) => x.group_id === busiest.id).sort((a, b) => Number(a.status === "integrated") - Number(b.status === "integrated") || b.created_at.localeCompare(a.created_at))[0];
    if (f) {
      f.status = "pending"; f.integrated_at = null;
      for (let i = contact_logs.length - 1; i >= 0; i--) if (contact_logs[i].follow_up_id === f.id) contact_logs.splice(i, 1);
    }
  }
  // Every other group gets a real person as its leader too (leader_id), so leader oversight has something to show.
  // The leaders are members, workers and ministers; the pastor and the demo logins are not used (they already lead or have their own role).
  const attended = new Map<string, number>();
  for (const x of attendance) attended.set(x.person_id, (attended.get(x.person_id) ?? 0) + 1);
  const taken = new Set(Object.values(demoPerson).map((p) => p.id));
  const pool = people.filter((p) => p.role !== "pastor" && !taken.has(p.id) && (p.role !== "attendee" || workerIds.has(p.id) || (attended.get(p.id) ?? 0) >= 4));
  let nextLeader = 0;
  for (const g of groups) if (!g.leader_id) leads(g.name, pool[nextLeader++ % pool.length]);
  // The Trailblazers leader has no email, so assigning someone to Trailblazers shows the "Leader has no email" warning in the demo.
  const trailblazersLeader = people.find((p) => p.id === groups.find((g) => g.name === "Trailblazers")?.leader_id);
  if (trailblazersLeader) trailblazersLeader.email = null;

  // ---- Everything below uses its own random stream (rng(29)), so the data above is exactly what it was before these fields existed. ----
  const rr = rng(29);
  const pickR = <T,>(a: T[]) => a[Math.floor(rr() * a.length)];
  const [ty, tmo] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");

  // Marital status: a few members and workers are Widowed or Divorced. Only people with no follow-ups, so the follow-up data is untouched.
  const withFollowUps = new Set(follow_ups.map((f) => f.person_id));
  const demoIds = new Set(Object.values(demoPerson).map((p) => p.id));
  people.filter((p) => !withFollowUps.has(p.id) && !demoIds.has(p.id) && p.role !== "pastor")
    .filter((_, k) => k % 4 === 1).slice(0, 8)
    .forEach((p, k) => { p.marital_status = k % 2 === 0 ? "widowed" : "divorced"; });

  // First Timers Form answers: for everyone except the pastor and people added directly as members (they never filled the form).
  // About one person in eight left the form's extra boxes blank, so the reports show "Not given".
  const BRANCHES = ["TCN Lekki", "TCN Lekki", "TCN Lekki", "TCN Ikeja", "TCN Ikeja", "TCN Yaba", "TCN Surulere", "TCN Ajah"];
  const JOBS = ["Teacher", "Engineer", "Trader", "Student", "Nurse", "Accountant", "Driver", "Designer", "Banker", "Civil servant", "Entrepreneur", "Software developer"];
  const OTHER_HEARD = ["A church flyer", "Passing by the venue", "A radio programme"];
  const AGE_WEIGHTS = [1, 4, 5, 3, 2, 1]; // under 18, 18-24, 25-34, 35-44, 45-59, 60+
  people.forEach((p) => {
    if (p.role === "pastor" || p.role === "member") return;
    const roll = rr();
    p.age_group = (() => { let x = rr() * AGE_WEIGHTS.reduce((a, b) => a + b, 0); for (let i = 0; i < AGE_WEIGHTS.length; i++) { x -= AGE_WEIGHTS[i]; if (x < 0) return AGE_GROUPS[i].v; } return AGE_GROUPS[1].v; })();
    if (roll < 0.125) return;
    p.branch = rr() < 0.85 ? pickR(BRANCHES) : null;
    p.occupation = rr() < 0.85 ? pickR(JOBS) : null;
    const h = rr();
    p.how_heard = h < 0.2 ? "tv" : h < 0.5 ? "online" : h < 0.85 ? "family_friends" : "others";
    if (p.how_heard === "others") p.how_heard_other = pickR(OTHER_HEARD);
    const b = rr();
    p.born_again = b < 0.6 ? true : b < 0.9 ? false : null;
    const odds: [Decision, number][] = [["member", 0.55], ["renewing", 0.35], ["water", 0.3], ["spirit", 0.3]];
    p.decisions = odds.filter(([, o]) => rr() < o).map(([d]) => d);
  });

  // Birthdays: workers first, so the Birthdays page has data in every tab (today, this week, this month, next month) whatever today is.
  const weekStart = addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay()); // the week runs Sunday to Saturday
  const monthDay = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, new Date(Date.UTC(y, m, 0)).getUTCDate()))}`;
  const [ny, nm] = tmo === 12 ? [ty + 1, 1] : [ty, tmo + 1];
  const slots = [
    today, addDays(weekStart, 1), addDays(weekStart, 4), addDays(weekStart, 6),
    monthDay(ty, tmo, 3), monthDay(ty, tmo, 11), monthDay(ty, tmo, 19), monthDay(ty, tmo, 28),
    monthDay(ny, nm, 2), monthDay(ny, nm, 9), monthDay(ny, nm, 17), monthDay(ny, nm, 25),
    addDays(today, 90), addDays(today, -45), addDays(today, 150), addDays(today, -120), addDays(today, 200), addDays(today, -200), addDays(today, 260),
  ];
  const visitsOf = new Map<string, number>();
  for (const a of attendance) visitsOf.set(a.person_id, (visitsOf.get(a.person_id) ?? 0) + 1);
  const rank = (p: Person) => workerIds.has(p.id) ? 0 : p.role === "minister" ? 1 : p.role === "pastor" ? 2 : p.role === "member" || (visitsOf.get(p.id) ?? 0) >= 4 ? 3 : 4;
  [...people].sort((a, b) => rank(a) - rank(b)).forEach((p, k) => {
    if (rank(p) >= 3 && k % 6 === 5) return; // some people have no birthday on record
    const date = slots[k % slots.length];
    p.birth_month = Number(date.slice(5, 7));
    p.birth_day = Number(date.slice(8, 10));
    const age = 19 + Math.floor(rr() * 45);
    if (k % 4 !== 3) { // the birth year is optional: some people only have the day and month
      p.birth_year = ty - age;
      p.age_group = ageGroupFromAge(ageOn({ day: p.birth_day, month: p.birth_month, year: p.birth_year }, today));
    }
  });


  // ---- Submit attendance and Missed service ----
  // Attendance for services 9, 10 and 11 (the 3 before the latest) was submitted for every virtual cell: by the demo cell leader for their own cell,
  // by the pastor on behalf of the other leaders. The latest service is left open, so the demo leader can still submit it.
  const pastorUser = uid("au", 1), cellLeaderUser = uid("au", 4);
  const pastorName = demoPerson.pastor.full_name;
  const attendance_submissions: AttendanceSubmission[] = [];
  let si = 1;
  for (const c of cells) {
    if (!people.some((p) => p.cell_id === c.id)) continue;
    for (const k of [N - 4, N - 3, N - 2]) {
      const own = c.id === busiest.id;
      attendance_submissions.push({
        id: uid("at", 5000 + si++), cell_id: c.id, service_id: services[k].id,
        submitted_by: own ? cellLeaderUser : pastorUser, submitted_by_name: own ? demoPerson.cell_leader.full_name : pastorName,
        submitted_at: `${addDays(services[k].service_date, 1)}T19:30:00Z`,
        on_behalf: !own, on_behalf_for_name: own ? null : c.leader_name,
      });
    }
  }
  // Contacts on missed-service items. The demo leader contacted one of their two right after the FIRST service it missed, and it has missed more since,
  // so it is back to Needs contact (shown as missed again); the other has never been contacted. In the other cells every second open item was contacted
  // after its newest missed service (so it is Contacted), and everyone who came back had been contacted first (right after the first service they missed).
  const stageNow = (p: Person) => (p.role === "attendee" && !p.department_id && (visitCount.get(p.id) ?? 0) <= 3 ? "first_timer" : "member");
  const items = buildMissedItems({
    today, groups, services, attendance, submissions: activeSubmissionsByService(attendance_submissions, []), contacts: [],
    people: people.map((p) => ({ id: p.id, role: p.role, cell_id: p.cell_id, first_visit_date: p.first_visit_date, stage: stageNow(p) })),
  });
  const missed_service_contacts: MissedServiceContact[] = [];
  const METHODS_CYCLE = ["call", "whatsapp", "sms", "visit"] as const;
  let mi = 1, openSeen = 0;
  const demoOpen = items.filter((i) => i.state === "open" && i.cellId === busiest.id).sort((a, b) => b.inRow - a.inRow || a.personId.localeCompare(b.personId));
  for (const it of items) {
    const returned = it.state === "returned";
    const own = it.cellId === busiest.id;
    const contact = returned ? true : it.state !== "open" ? false : own ? it === demoOpen[0] : openSeen++ % 2 === 0;
    if (!contact) continue;
    const startSvc = services.find((s) => s.id === it.startServiceId)!;
    const contactAfter = !returned && !own ? it.lastDate : startSvc.service_date; // other cells' open items: after the newest miss; the rest: after the first
    missed_service_contacts.push({
      id: uid("cl", 500 + mi), person_id: it.personId, cell_id: it.cellId, service_id: it.startServiceId, method: METHODS_CYCLE[mi % 4],
      note: mi % 3 === 0 ? null : mi % 3 === 1 ? "Called: was unwell, said they will come next Sunday" : "Sent a message to check on them",
      created_at: `${addDays(contactAfter, 1)}T12:00:00Z`, logged_by: own ? cellLeaderUser : null,
    });
    mi++;
  }

  return { people, groups, departments, services, attendance, follow_ups, contact_logs, role_history, attendance_submissions, attendance_reopens: [], missed_service_contacts };
}
