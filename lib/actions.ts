"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, loadModel } from "./db";
import { authorizeAttendance, authorizeFollowUp, authorizePlacement, getScope, isFullAccess, requireFullAccess, requireUser } from "./auth";
import { cleanEmail } from "./email-core";
import { newBatch } from "./email";
import { noteInvalidEmail, notifyAssignment, notifyRegistration } from "./notify";
import { CELL_SIZE, FELLOWSHIP } from "./compute";
import { isLockedForLeaders, loadActiveSubmissions } from "./attendance-lock";
import { todayISO } from "./dates";
import { birthdayColumns, makeFullName, maritalFellowshipKey, readBirthday, readFirstTimerDetails, tidyName, toMarital, type Marital } from "./person-info";
import type { AttendanceSubmission, ContactMethod, FollowUp, Group, HistoryRole, Role } from "./types";

const refresh = () => revalidatePath("/", "layout");
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function registerFirstTimer(fd: FormData) {
  const user = await requireFullAccess();
  const db = getDb();
  const surname = tidyName(str(fd, "surname")), firstName = tidyName(str(fd, "first_name"));
  if (!surname || !firstName) return; // both are required
  const name = makeFullName(firstName, surname);
  const batch = newBatch(); // ties this save to its email notices
  const email = cleanEmail(str(fd, "email"));
  const serviceId = str(fd, "service_id");
  const svc = serviceId ? check(await db.from("services").select("*").eq("id", serviceId).maybeSingle()) as { service_date: string } | null : null;
  const details = readFirstTimerDetails(fd); // branch, age group, occupation, how they heard, born again, decisions (information only)
  const birthday = readBirthday(fd, todayISO());
  const person = check(await db.from("people").insert({
    full_name: name,
    surname,
    first_name: firstName,
    phone: str(fd, "phone") || null,
    email: email.email,
    address: str(fd, "address") || null,
    gender: str(fd, "gender") === "female" ? "female" : "male",
    marital_status: toMarital(str(fd, "marital_status")),
    ...details,
    ...birthdayColumns(birthday),
    age_group: (birthday.kind === "ok" && birthday.ageGroup) || details.age_group, // a birth year sets the age group
    role: "attendee",
    first_visit_date: svc?.service_date ?? todayISO(),
  }).select().single()) as { id: string; gender: string; marital_status: string };

  if (serviceId) check(await db.from("attendance").insert({ person_id: person.id, service_id: serviceId }));

  // Pastoral Care gets them first, then cell / homogeneous group / fellowships.
  const groups = check(await db.from("groups").select("*")) as Group[];
  const fel = (name: string) => groups.find((g) => g.kind === "fellowship" && g.name === name)?.id ?? null;
  // Singles / Married fellowship follow-ups are only for Single and Married people. Widowed and Divorced people get just the Men's or Women's one.
  const maritalKey = maritalFellowshipKey(person.marital_status);
  const maritalFellowship = maritalKey ? fel(FELLOWSHIP[maritalKey]) : null;
  const rows = [
    { touchpoint: "pastoral_care", group_id: null },
    { touchpoint: "cell", group_id: null },
    { touchpoint: "homogeneous", group_id: null },
    ...(maritalKey ? [{ touchpoint: "fellowship", group_id: maritalFellowship }] : []),
    { touchpoint: "fellowship", group_id: fel(person.gender === "male" ? FELLOWSHIP.male : FELLOWSHIP.female) },
  ].map((r) => ({ ...r, person_id: person.id, status: "pending" }));
  const fus = check(await db.from("follow_ups").insert(rows).select()) as { id: string; touchpoint: string }[];

  if (fd.get("sms_sent") === "on") {
    const pc = fus.find((f) => f.touchpoint === "pastoral_care");
    if (pc) {
      check(await db.from("contact_logs").insert({ follow_up_id: pc.id, method: "sms", note: "Welcome SMS sent", logged_by: user.id }));
      check(await db.from("follow_ups").update({ status: "contacted" }).eq("id", pc.id));
    }
  }
  // Emails go out after the save has succeeded. Nothing here can undo it: a problem is logged and shown as a notice.
  try {
    if (email.invalid) await noteInvalidEmail(batch, name, person.id);
    const fellowships = [maritalFellowship, fel(person.gender === "male" ? FELLOWSHIP.male : FELLOWSHIP.female)]
      .map((gid) => groups.find((g) => g.id === gid)).filter((g): g is Group => !!g);
    await notifyRegistration(batch, db, { id: person.id, full_name: name, phone: str(fd, "phone") || null, email: email.email }, fellowships);
  } catch (e) {
    console.error("Email notifications failed:", e instanceof Error ? e.message : e);
  }
  refresh();
  if (str(fd, "return_to") === "first-timers") redirect(`/first-timers?added=${person.id}&notice=${batch}`);
  if (str(fd, "return_to") === "people") redirect(`/people?added=${person.id}&notice=${batch}`);
  redirect(`/checkin?${serviceId ? `service=${serviceId}&` : ""}added=${person.id}&notice=${batch}`);
}

/** Add an existing member directly: role "member", no first-timer follow-ups. */
export async function addMember(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const surname = tidyName(str(fd, "surname")), firstName = tidyName(str(fd, "first_name"));
  const homeCellId = str(fd, "home_cell_id");
  if (!surname || !firstName || !homeCellId) return; // both names are required, and a member must belong to a home cell
  const name = makeFullName(firstName, surname);
  const birthday = readBirthday(fd, todayISO());
  const batch = newBatch();
  const email = cleanEmail(str(fd, "email"));
  const groupId = str(fd, "group_id") || null;
  const person = check(await db.from("people").insert({
    full_name: name,
    surname,
    first_name: firstName,
    phone: str(fd, "phone") || null,
    email: email.email,
    address: str(fd, "address") || null,
    gender: str(fd, "gender") === "female" ? "female" : "male",
    marital_status: toMarital(str(fd, "marital_status")),
    ...birthdayColumns(birthday),
    ...(birthday.kind === "ok" && birthday.ageGroup ? { age_group: birthday.ageGroup } : {}), // a birth year sets the age group
    role: "member",
    home_cell_id: homeCellId,
    interest_department_id: str(fd, "interest_department_id") || null, // the department they want to join (not a serving department)
    group_id: groupId,
    first_visit_date: todayISO(),
  }).select().single()) as { id: string };
  check(await db.from("role_history").insert({ person_id: person.id, from_role: null, to_role: "member", changed_at: new Date().toISOString() }));
  // Tell the leaders of the home cell and (if chosen) the homogeneous group. The save is already done.
  try {
    if (email.invalid) await noteInvalidEmail(batch, name, person.id);
    const lite = { id: person.id, full_name: name, phone: str(fd, "phone") || null, email: email.email };
    await notifyAssignment(batch, db, lite, homeCellId);
    if (groupId) await notifyAssignment(batch, db, lite, groupId);
  } catch (e) {
    console.error("Email notifications failed:", e instanceof Error ? e.message : e);
  }
  refresh();
  redirect(`/people?added=${person.id}&notice=${batch}`);
}

export async function createService(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const date = str(fd, "service_date");
  const type = str(fd, "type") || "Sunday Service";
  if (!date) return;
  const existing = check(await db.from("services").select("*").eq("service_date", date).eq("type", type).maybeSingle()) as { id: string } | null;
  const id = existing?.id ?? (check(await db.from("services").insert({ service_date: date, type }).select().single()) as { id: string }).id;
  refresh();
  redirect(`/checkin?service=${id}`);
}

/** Delete a service and its attendance. Visit counts (and so stages) are recomputed from what is left. */
export async function deleteService(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const id = str(fd, "service_id");
  if (!id) return;
  check(await db.from("attendance").delete().eq("service_id", id)); // explicit: the demo store has no cascade
  check(await db.from("services").delete().eq("id", id));
  refresh();
  redirect("/checkin");
}

/** Full access can mark anyone. A leader of a virtual cell or home cell can mark only people in their own cells, on a service that already exists. */
export async function toggleAttendance(serviceId: string, personId: string, present: boolean) {
  const allowed = await authorizeAttendance(personId);
  if (!allowed) return; // out of scope (or not a cell / home cell leader): refuse
  const db = getDb();
  if (!allowed.full && !check(await db.from("services").select("*").eq("id", serviceId).maybeSingle())) return; // leaders cannot invent services
  // Once a cell's attendance is submitted for this service, a leader cannot mark or unmark anyone in it (checked here, so a direct call is refused too).
  // Full access can still change anything: they are the ones who re-open a cell.
  if (!allowed.full) {
    const person = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { cell_id: string | null; home_cell_id: string | null } | null;
    if (!person || (await isLockedForLeaders(person, serviceId))) return;
  }
  const found = check(await db.from("attendance").select("*").eq("service_id", serviceId).eq("person_id", personId)) as { id: string }[];
  if (present && !found.length) check(await db.from("attendance").insert({ service_id: serviceId, person_id: personId }));
  if (!present && found.length) check(await db.from("attendance").delete().eq("service_id", serviceId).eq("person_id", personId));
  refresh();
}

/**
 * Submit a cell's (or home cell's) attendance for a service. The cell's own leader can do it, and so can the pastor, minister and pastoral team
 * on the leader's behalf (stored as on_behalf, with the leader's name). It is final for the leader: from now on they cannot mark or unmark
 * anyone in it for that service until full access re-opens it. Stores who, which cell, which service and when.
 */
export async function submitAttendance(fd: FormData) {
  const user = await requireUser();
  const cellId = str(fd, "cell_id"), serviceId = str(fd, "service_id");
  if (!cellId || !serviceId) return;
  const db = getDb();
  const cell = check(await db.from("groups").select("*").eq("id", cellId).maybeSingle()) as Group | null;
  if (!cell || (cell.kind !== "cell" && cell.kind !== "home_cell")) return;
  const ownLeader = cell.leader_id === user.personId;
  if (!ownLeader && !isFullAccess(user.role)) return; // the cell's own leader, or full access on their behalf; nobody else
  const onBehalf = !ownLeader;
  if (!check(await db.from("services").select("*").eq("id", serviceId).maybeSingle())) return;
  if ((await loadActiveSubmissions(serviceId)).has(cellId)) return; // already submitted
  check(await db.from("attendance_submissions").insert({
    cell_id: cellId, service_id: serviceId, submitted_by: user.id, submitted_by_name: user.name, submitted_at: new Date().toISOString(),
    on_behalf: onBehalf, on_behalf_for_name: onBehalf ? cell.leader_name : null,
  }));
  refresh();
}

/** Re-open a submitted cell so its leader can mark attendance again. Pastor, minister and pastoral team only; each re-open is stored with who, when and an optional reason. */
export async function reopenAttendance(fd: FormData) {
  const user = await requireFullAccess();
  const cellId = str(fd, "cell_id"), serviceId = str(fd, "service_id");
  if (!cellId || !serviceId) return;
  const db = getDb();
  const sub = (await loadActiveSubmissions(serviceId)).get(cellId) as AttendanceSubmission | undefined;
  if (!sub) return; // nothing to re-open
  check(await db.from("attendance_reopens").insert({
    submission_id: sub.id, cell_id: cellId, service_id: serviceId, reopened_by: user.id, reopened_by_name: user.name,
    reopened_at: new Date().toISOString(), reason: str(fd, "reason").slice(0, 300) || null,
  }));
  refresh();
}

/**
 * Log a contact on a missed-service item (a first, second or third timer in a virtual cell who missed a submitted service).
 * The item is worked out on the server and must be open; a leader can only log on items of their own virtual cells (checked here,
 * so a direct call for someone else's item is refused). The contact records who logged it.
 */
export async function logMissedContact(personId: string, serviceId: string, method: ContactMethod, note: string) {
  const user = await requireUser();
  if (!["call", "sms", "visit", "whatsapp"].includes(method)) return;
  const scope = await getScope();
  const m = await loadModel();
  const item = m.missed.find((i) => i.personId === personId && i.startServiceId === serviceId && i.state === "open");
  if (!item) return; // no such open item
  if (!scope.full && !scope.groups.some((g) => g.kind === "cell" && g.id === item.cellId)) return; // not one of their virtual cells
  check(await getDb().from("missed_service_contacts").insert({
    person_id: personId, cell_id: item.cellId, service_id: item.startServiceId, method, note: String(note ?? "").trim().slice(0, 500) || null,
    created_at: new Date().toISOString(), logged_by: user.id,
  }));
  refresh();
}

export async function logContact(followUpId: string, method: ContactMethod, note: string) {
  const user = await authorizeFollowUp(followUpId);
  if (!user) return; // not a follow-up for a group this user leads
  const db = getDb();
  // logged_by records who made the contact, so Oversight credits the person who did it
  check(await db.from("contact_logs").insert({ follow_up_id: followUpId, method, note: note.trim() || null, logged_by: user.id }));
  check(await db.from("follow_ups").update({ status: "contacted" }).eq("id", followUpId).eq("status", "pending"));
  refresh();
}

export async function markIntegrated(followUpId: string) {
  if (!(await authorizeFollowUp(followUpId))) return; // not a follow-up for a group this user leads
  const db = getDb();
  check(await db.from("follow_ups").update({ status: "integrated", integrated_at: new Date().toISOString() }).eq("id", followUpId));
  refresh();
}

async function syncFollowUp(personId: string, touchpoint: "cell" | "homogeneous", groupId: string | null) {
  const db = getDb();
  check(await db.from("follow_ups").update({ group_id: groupId }).eq("person_id", personId).eq("touchpoint", touchpoint));
}

/** Add a virtual cell, home cell or homogeneous group. Fellowships are fixed (they follow gender and marital status). */
export async function createGroup(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const kind = str(fd, "kind");
  const name = str(fd, "name");
  if (!["cell", "home_cell", "homogeneous"].includes(kind) || !name) return;
  const dupe = check(await db.from("groups").select("*").eq("kind", kind).eq("name", name).maybeSingle()) as { id: string } | null;
  if (dupe) return; // same name already exists for this type
  // The leader is picked from the people list; groups store the leader's name.
  const leaderId = str(fd, "leader_id");
  const leader = leaderId ? check(await db.from("people").select("*").eq("id", leaderId).maybeSingle()) as { full_name: string } | null : null;
  check(await db.from("groups").insert({ name, kind, leader_name: leader?.full_name ?? null, leader_id: leader ? leaderId : null }));
  refresh();
}

/**
 * Move, remove or add the Singles / Married fellowship follow-up when a person's marital status changes.
 * Only Single and Married people have one. A follow-up that already has a logged contact is kept as it is (never moved or removed);
 * one with no contact moves to the new fellowship, or is removed if the new status has none (Widowed, Divorced).
 * Someone who has no follow-ups at all (for example a member added directly) is not put into the follow-up flow.
 */
async function syncMaritalFellowship(db: ReturnType<typeof getDb>, personId: string, marital: Marital) {
  const groups = check(await db.from("groups").select("*")) as Group[];
  const fellowship = (n: string) => groups.find((g) => g.kind === "fellowship" && g.name === n)?.id ?? null;
  const [singleId, marriedId] = [fellowship(FELLOWSHIP.single), fellowship(FELLOWSHIP.married)];
  const key = maritalFellowshipKey(marital);
  const targetId = key ? fellowship(FELLOWSHIP[key]) : null;
  const mine = check(await db.from("follow_ups").select("*").eq("person_id", personId)) as FollowUp[];
  if (!mine.length) return;
  const current = mine.filter((f) => f.touchpoint === "fellowship" && !!f.group_id && (f.group_id === singleId || f.group_id === marriedId));
  for (const f of current) {
    if (f.group_id === targetId) continue;
    const contacts = check(await db.from("contact_logs").select("*").eq("follow_up_id", f.id)) as { id: string }[];
    if (contacts.length) continue; // it has a logged contact: keep it
    if (targetId) check(await db.from("follow_ups").update({ group_id: targetId }).eq("id", f.id));
    else check(await db.from("follow_ups").delete().eq("id", f.id));
  }
  if (!current.length && targetId) check(await db.from("follow_ups").insert({ person_id: personId, touchpoint: "fellowship", group_id: targetId, status: "pending" }));
}

/** Edit a person's own details. The Men's / Women's fellowship follow-up moves with gender; the Singles / Married one follows marital status (see syncMaritalFellowship). */
export async function updatePerson(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const id = str(fd, "person_id");
  const surname = tidyName(str(fd, "surname")), firstName = tidyName(str(fd, "first_name"));
  if (!id || !surname || !firstName) return; // both names are required
  const name = makeFullName(firstName, surname);
  const gender = str(fd, "gender") === "female" ? "female" : "male";
  const marital = toMarital(str(fd, "marital_status"));
  const current = check(await db.from("people").select("*").eq("id", id).maybeSingle()) as { gender: string; marital_status: string; email: string | null } | null;
  if (!current) return;
  const [prevGender, prevMarital, prevEmail] = [current.gender, current.marital_status, current.email]; // read before the update (the demo store returns live rows)
  const email = cleanEmail(str(fd, "email")); // empty clears it; an invalid one is not saved (the old one stays)
  const details = readFirstTimerDetails(fd);
  const birthday = readBirthday(fd, todayISO());
  const patch: Record<string, unknown> = {
    full_name: name,
    surname,
    first_name: firstName,
    phone: str(fd, "phone") || null,
    email: email.invalid ? prevEmail : email.email,
    address: str(fd, "address") || null,
    gender,
    marital_status: marital,
    ...details,
  };
  if (birthday.kind !== "invalid") Object.assign(patch, birthdayColumns(birthday)); // empty clears it; an invalid date leaves the old one
  if (birthday.kind === "ok" && birthday.ageGroup) patch.age_group = birthday.ageGroup; // a birth year sets the age group
  check(await db.from("people").update(patch).eq("id", id));

  check(await db.from("groups").update({ leader_name: name }).eq("leader_id", id)); // keep the name shown for groups this person leads

  if (prevGender !== gender) {
    const groups = check(await db.from("groups").select("*")) as Group[];
    const fellowship = (n: string) => groups.find((g) => g.kind === "fellowship" && g.name === n)?.id ?? null;
    const fromId = fellowship(prevGender === "male" ? FELLOWSHIP.male : FELLOWSHIP.female), toId = fellowship(gender === "male" ? FELLOWSHIP.male : FELLOWSHIP.female);
    if (fromId && toId) check(await db.from("follow_ups").update({ group_id: toId }).eq("person_id", id).eq("touchpoint", "fellowship").eq("group_id", fromId));
  }
  if (prevMarital !== marital) await syncMaritalFellowship(db, id, marital);
  refresh();
  if (email.invalid) {
    const batch = newBatch();
    await noteInvalidEmail(batch, name, id);
    redirect(`/people/${id}?notice=${batch}`);
  }
}

/** Edit a cell, home cell or homogeneous group: name and leader. The type cannot change. A fellowship's name is fixed, so only its leader can be set. */
export async function editGroup(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const id = str(fd, "group_id");
  const name = str(fd, "name");
  if (!id || !name) return;
  const g = check(await db.from("groups").select("*").eq("id", id).maybeSingle()) as { kind: string; name: string; leader_name: string | null; leader_id: string | null } | null;
  if (!g) return;
  const [kind, oldName, oldLeader, oldLeaderId] = [g.kind, g.name, g.leader_name, g.leader_id];
  const newName = kind === "fellowship" ? oldName : name; // a fellowship's name is fixed: only its leader can change
  if (newName !== oldName) {
    const dupe = check(await db.from("groups").select("*").eq("kind", kind).eq("name", newName).maybeSingle()) as { id: string } | null;
    if (dupe && dupe.id !== id) return; // another group of this type already has that name
  }
  const leaderId = str(fd, "leader_id");
  let leader: string | null = oldLeader; // "__keep": the leader is not a person on record, leave as is
  let leaderRef: string | null = oldLeaderId;
  if (leaderId === "") { leader = null; leaderRef = null; }
  else if (leaderId !== "__keep") {
    const p = check(await db.from("people").select("*").eq("id", leaderId).maybeSingle()) as { full_name: string } | null;
    if (p) { leader = p.full_name; leaderRef = leaderId; }
  }
  check(await db.from("groups").update({ name: newName, leader_name: leader, leader_id: leaderRef }).eq("id", id));
  refresh();
}

type Before = { value: string | null; person: { id: string; full_name: string; phone: string | null; email: string | null } } | null;

/** The person and their current cell / home cell / group, read BEFORE it changes. */
async function personBefore(db: ReturnType<typeof getDb>, personId: string, column: "cell_id" | "home_cell_id" | "group_id"): Promise<Before> {
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { id: string; full_name: string; phone: string | null; email: string | null; cell_id: string | null; home_cell_id: string | null; group_id: string | null } | null;
  return p ? { value: p[column], person: { id: p.id, full_name: p.full_name, phone: p.phone, email: p.email } } : null;
}

/**
 * After a person was assigned to a cell or group: tell that group's leader. Saving the same group again emails no one (it is logged).
 * The save has already succeeded, so a problem with the email is only logged and shown as a notice. Redirects to the profile when there is a notice.
 */
async function assignedTo(db: ReturnType<typeof getDb>, personId: string, before: Before, newGroupId: string | null) {
  let notified = false;
  const batch = newBatch();
  if (newGroupId && before) {
    try {
      await notifyAssignment(batch, db, before.person, newGroupId, newGroupId === before.value);
      notified = true;
    } catch (e) {
      console.error("Email notifications failed:", e instanceof Error ? e.message : e);
    }
  }
  refresh();
  if (notified) redirect(`/people/${personId}?notice=${batch}`);
}

export async function assignCell(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const personId = str(fd, "person_id");
  const cellId = str(fd, "cell_id") || null;
  if (cellId) {
    const members = check(await db.from("people").select("*").eq("cell_id", cellId)) as { id: string }[];
    if (members.filter((m) => m.id !== personId).length >= CELL_SIZE) return; // cells hold 5
  }
  const before = await personBefore(db, personId, "cell_id"); // read first (the demo store returns live rows)
  check(await db.from("people").update({ cell_id: cellId }).eq("id", personId));
  await syncFollowUp(personId, "cell", cellId);
  await assignedTo(db, personId, before, cellId);
}

/** Home cells are for members and have no size limit. */
export async function assignHomeCell(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const personId = str(fd, "person_id");
  const homeCellId = str(fd, "home_cell_id") || null;
  if (homeCellId) {
    const g = check(await db.from("groups").select("*").eq("id", homeCellId).maybeSingle()) as { kind: string } | null;
    if (g?.kind !== "home_cell") return;
  }
  const before = await personBefore(db, personId, "home_cell_id");
  check(await db.from("people").update({ home_cell_id: homeCellId }).eq("id", personId));
  await assignedTo(db, personId, before, homeCellId);
}

export async function assignGroup(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const personId = str(fd, "person_id");
  const groupId = str(fd, "group_id") || null;
  const before = await personBefore(db, personId, "group_id");
  check(await db.from("people").update({ group_id: groupId }).eq("id", personId));
  await syncFollowUp(personId, "homogeneous", groupId);
  await assignedTo(db, personId, before, groupId);
}

/** The department a person WANTS to join (not where they serve). Full access only. */
export async function setInterestDepartment(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  check(await db.from("people").update({ interest_department_id: str(fd, "department_id") || null }).eq("id", str(fd, "person_id")));
  refresh();
}

/** What role_history calls someone: the pastor and ministers by role; anyone with a serving department is a worker. */
const historyLabel = (role: Role, serving: boolean): HistoryRole => (role === "pastor" || role === "minister" ? role : serving ? "worker" : role);

/** The "not serving" label for role_history: a Member (4+ visits, or added as one) or an attendee. */
async function notServingLabel(db: ReturnType<typeof getDb>, personId: string, role: Role): Promise<HistoryRole> {
  const visits = (check(await db.from("attendance").select("*").eq("person_id", personId)) as unknown[]).length;
  return role === "member" || visits > 3 ? "member" : "attendee";
}

/**
 * Place someone in a (serving) department, which makes them a Worker. Full access can place anyone (except the pastor, who is
 * general, and ministers, whose department is set with their role). A virtual cell leader can place only a Member from their own cell:
 * that is enforced here (authorizePlacement), not only in the screen. Becoming a worker is written to role_history.
 */
export async function placeInDepartment(fd: FormData) {
  const personId = str(fd, "person_id"), deptId = str(fd, "department_id");
  const auth = await authorizePlacement(personId);
  if (!auth || !deptId) return;
  const db = getDb();
  if (!check(await db.from("departments").select("*").eq("id", deptId).maybeSingle())) return;
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { role: Role; department_id: string | null } | null;
  if (!p || p.role === "pastor" || p.role === "minister") return;
  const [role, wasServing] = [p.role, !!p.department_id]; // read first (the demo store returns live rows)
  if (!auth.full && wasServing) return; // a cell leader only places Members who are not serving yet
  const from = await notServingLabel(db, personId, role);
  check(await db.from("people").update({ department_id: deptId }).eq("id", personId));
  if (!wasServing) check(await db.from("role_history").insert({ person_id: personId, from_role: from, to_role: "worker", changed_at: new Date().toISOString() }));
  refresh();
}

/** Take a Worker out of their department; they go back to being a Member (or an attendee). Full access only. Written to role_history. */
export async function removeFromDepartment(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const personId = str(fd, "person_id");
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { role: Role; department_id: string | null } | null;
  if (!p || !p.department_id || p.role === "pastor" || p.role === "minister") return; // a minister's department goes with the role
  const to = await notServingLabel(db, personId, p.role);
  check(await db.from("people").update({ department_id: null }).eq("id", personId));
  check(await db.from("role_history").insert({ person_id: personId, from_role: "worker", to_role: to, changed_at: new Date().toISOString() }));
  refresh();
}

/**
 * Role: Attendee (stage follows attendance), Member, Minister (needs a department) or Pastor (general, no department). There is no
 * Worker role: a worker is anyone with a serving department. Changing the role keeps the serving department, except the pastor's.
 */
export async function setRole(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const role = str(fd, "role") as Role;
  const dept = str(fd, "department_id") || null;
  if (!["attendee", "member", "minister", "pastor"].includes(role)) return;
  if (role === "minister" && !dept) return;
  const personId = str(fd, "person_id");
  const current = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { role: Role; department_id: string | null } | null;
  if (!current) return;
  const [curRole, curDept] = [current.role, current.department_id]; // read now: the demo store returns live rows that the update below mutates
  const newDept = role === "pastor" ? null : role === "minister" ? dept : curDept;
  check(await db.from("people").update({ role, department_id: newDept }).eq("id", personId));
  // Record the change with its date, but only if it changed who they are (a worker staying a worker is not a change). Old rows are never edited.
  const [from, to] = [historyLabel(curRole, !!curDept), historyLabel(role, !!newDept)];
  if (from !== to) {
    check(await db.from("role_history").insert({ person_id: personId, from_role: from, to_role: to, changed_at: new Date().toISOString() }));
  }
  refresh();
}

// ---- Departments (full access). Workers and ministers serve in one; people can also say which one they want to join.

/** Add a department. A name that already exists (any capitalisation) is ignored. */
export async function createDepartment(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const name = str(fd, "name").replace(/\s+/g, " ");
  if (!name || name.length > 60) return;
  const all = check(await db.from("departments").select("*")) as { id: string; name: string }[];
  if (all.some((d) => d.name.toLowerCase() === name.toLowerCase())) return;
  check(await db.from("departments").insert({ name }));
  refresh();
}

/** Rename a department. People keep it (they point at its id, not its name). */
export async function renameDepartment(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const id = str(fd, "department_id");
  const name = str(fd, "name").replace(/\s+/g, " ");
  if (!id || !name || name.length > 60) return;
  const all = check(await db.from("departments").select("*")) as { id: string; name: string }[];
  if (!all.some((d) => d.id === id) || all.some((d) => d.id !== id && d.name.toLowerCase() === name.toLowerCase())) return;
  check(await db.from("departments").update({ name }).eq("id", id));
  refresh();
}

/** Remove a department, only when nobody serves in it or wants to join it (otherwise people would quietly lose their place). */
export async function deleteDepartment(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const id = str(fd, "department_id");
  if (!id) return;
  const serving = check(await db.from("people").select("id").eq("department_id", id).limit(1)) as unknown[];
  const interested = check(await db.from("people").select("id").eq("interest_department_id", id).limit(1)) as unknown[];
  if (serving.length || interested.length) return;
  check(await db.from("departments").delete().eq("id", id));
  refresh();
}
