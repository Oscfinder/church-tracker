"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, loadModel } from "./db";
import { authorizeAttendance, authorizeFollowUp, authorizePlacement, getScope, isFullAccess, requireAssigner, requireFullAccess, requireUser, type AuthUser } from "./auth";
import { cleanEmail } from "./email-core";
import { newBatch } from "./email";
import { noteInvalidEmail, notifyAssignment, notifyCellJoined, notifyPastoralAssigned, notifyRegistration, type CellAssignment, type PastoralAssignment, type Tally } from "./notify";
import { CELL_FOLLOW_UP_MONTHS, CELL_SIZE } from "./compute";
import { findMatches, normName, normPhone, type DupPerson } from "./duplicates";
import { HOME_CELL_ATTENDANCE_ENABLED } from "./features";
import { isLockedForLeaders, loadActiveSubmissions } from "./attendance-lock";
import { addMonths, todayISO } from "./dates";
import { birthdayColumns, makeFullName, readBirthday, readFirstTimerDetails, tidyName, toMarital } from "./person-info";
import type { FormState } from "./auth-types";
import { reopenReasonError, reopenRule } from "./reopen";
import { closeNeedsContact } from "./followup-rules";
import { isPastoralDepartment } from "./pastoral";
import type { FollowUp } from "./types";
import type { AttendanceSubmission, ContactMethod, Group, HistoryRole, IntegrationVia, Role } from "./types";

const refresh = () => revalidatePath("/", "layout");
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

type Db = ReturnType<typeof getDb>;

/** The fellowship id, only when it really is one of the four fellowships (otherwise null). */
async function validFellowship(db: Db, id: string): Promise<string | null> {
  if (!id) return null;
  const g = check(await db.from("groups").select("*").eq("id", id).maybeSingle()) as { kind: string } | null;
  return g?.kind === "fellowship" ? id : null;
}

/**
 * Mark someone Integrated, because they joined a serving department, a home cell or a fellowship. It is stored once (who, when and what they joined);
 * someone who is already Integrated keeps the first one. Every change is also written to integration_log.
 */
async function integrate(db: Db, personId: string, user: AuthUser, via: IntegrationVia, into: string) {
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { integrated_at: string | null } | null;
  if (!p || p.integrated_at) return;
  const at = new Date().toISOString();
  check(await db.from("people").update({ integrated_at: at, integrated_via: via, integrated_into: into, integrated_by: user.id, integrated_by_name: user.name }).eq("id", personId));
  check(await db.from("integration_log").insert({ person_id: personId, action: "integrated", via, into_name: into, by_user: user.id, by_name: user.name, at }));
}

/**
 * Can this person be responsible for a newcomer's Pastoral Care? They need an active login and either a Pastoral Care member / Coordinator role, or to serve in the
 * department named "Pastoral Care" (whatever their login role). Admin logins cannot.
 */
async function isPastoralPerson(db: Db, personId: string): Promise<boolean> {
  const rows = check(await db.from("app_users").select("*").eq("person_id", personId).eq("active", true)) as { role: string }[];
  if (rows.some((r) => r.role === "pastoral_team" || r.role === "pastoral_coordinator")) return true;
  if (!rows.some((r) => r.role !== "admin")) return false;
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { department_id: string | null } | null;
  if (!p?.department_id) return false;
  const d = check(await db.from("departments").select("*").eq("id", p.department_id).maybeSingle()) as { name: string } | null;
  return isPastoralDepartment(d?.name);
}

/** What the registration form shows when the phone number or email is already on record. */
export type DuplicateWarning = { duplicates: { id: string; name: string; phone: string | null; email: string | null }[] };

/** The same name and phone saved in the last minute: a double click or a re-sent form. Returns that person so the caller can go there instead of adding another. */
async function justAdded(db: Db, fullName: string, phone: string | null): Promise<string | null> {
  const since = new Date(Date.now() - 60_000).toISOString();
  const rows = check(await db.from("people").select("*").gte("created_at", since)) as (DupPerson & { created_at: string })[];
  return rows.find((r) => normName(r.full_name) === normName(fullName) && normPhone(r.phone) === normPhone(phone))?.id ?? null;
}

export async function registerFirstTimer(fd: FormData): Promise<DuplicateWarning | void> {
  const user = await requireAssigner(); // full access, or the Pastoral Care Coordinator
  const db = getDb();
  const surname = tidyName(str(fd, "surname")), firstName = tidyName(str(fd, "first_name"));
  if (!surname || !firstName) return; // both are required
  const name = makeFullName(firstName, surname);
  const batch = newBatch(); // ties this save to its email notices
  const email = cleanEmail(str(fd, "email"));
  const serviceId = str(fd, "service_id");
  const back = (id: string, notice?: string) => {
    const n = notice ? `&notice=${notice}` : "";
    if (str(fd, "return_to") === "first-timers") redirect(`/first-timers?added=${id}${n}`);
    if (str(fd, "return_to") === "people") redirect(`/people?added=${id}${n}`);
    redirect(`/checkin?${serviceId ? `service=${serviceId}&` : ""}added=${id}${n}`);
  };
  // Not twice by accident: a double click or a re-sent form must not add the same person again.
  const again = await justAdded(db, name, str(fd, "phone") || null);
  if (again) back(again);
  // The same phone number or email is already on record: say so and let the person choose (open the existing one, or register anyway).
  if (fd.get("allow_duplicate") !== "1") {
    const all = check(await db.from("people").select("*")) as DupPerson[];
    const hits = findMatches(all, { phone: str(fd, "phone"), email: email.email });
    if (hits.length) return { duplicates: hits.slice(0, 5).map((h) => ({ id: h.id, name: h.full_name, phone: h.phone, email: h.email })) };
  }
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
  }).select().single()) as { id: string };

  if (serviceId) check(await db.from("attendance").insert({ person_id: person.id, service_id: serviceId }));

  // Two follow-ups only: Pastoral Care and Virtual cell. Nobody is assigned automatically: the Pastoral Care person and the virtual cell
  // are chosen by hand (the person's profile, or the Unassigned screen). No homogeneous group or fellowship follow-up is created.
  const rows = [
    { touchpoint: "pastoral_care", group_id: null },
    { touchpoint: "cell", group_id: null },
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
    await notifyRegistration(batch, db, { id: person.id, full_name: name, phone: str(fd, "phone") || null, email: email.email });
  } catch (e) {
    console.error("Email notifications failed:", e instanceof Error ? e.message : e);
  }
  refresh();
  back(person.id, batch);
}

/** Add an existing member directly: role "member", no first-timer follow-ups. Joining a home cell makes them Integrated. */
export async function addMember(fd: FormData) {
  const user = await requireFullAccess();
  const db = getDb();
  const surname = tidyName(str(fd, "surname")), firstName = tidyName(str(fd, "first_name"));
  const homeCellId = str(fd, "home_cell_id");
  if (!surname || !firstName || !homeCellId) return; // both names are required, and a member must belong to a home cell
  const name = makeFullName(firstName, surname);
  const birthday = readBirthday(fd, todayISO());
  const batch = newBatch();
  const email = cleanEmail(str(fd, "email"));
  const groupId = str(fd, "group_id") || null;
  const sameAgain = await justAdded(db, name, str(fd, "phone") || null); // a double click must not add them twice
  if (sameAgain) redirect(`/people?added=${sameAgain}`);
  const fellowshipId = await validFellowship(db, str(fd, "fellowship_id"));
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
    fellowship_id: fellowshipId,
    first_visit_date: todayISO(),
  }).select().single()) as { id: string };
  // A member added to a home cell (or a fellowship) has joined one, so they are Integrated from the start.
  await integrate(db, person.id, user, "home_cell", (check(await db.from("groups").select("*").eq("id", homeCellId).maybeSingle()) as { name: string } | null)?.name ?? "a home cell");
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
  if (!cell || (cell.kind !== "cell" && !(HOME_CELL_ATTENDANCE_ENABLED && cell.kind === "home_cell"))) return; // home cells do not take attendance for now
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
  const auth = await authorizeFollowUp(followUpId);
  if (!auth) return; // not a follow-up this user may act on
  if (!["call", "sms", "visit", "whatsapp"].includes(method)) return;
  const db = getDb();
  if (await isClosed(db, auth.followUp)) return; // a closed follow-up takes no more contacts
  // logged_by records who made the contact, so Oversight credits the person who did it
  check(await db.from("contact_logs").insert({ follow_up_id: followUpId, method, note: String(note ?? "").trim() || null, logged_by: auth.user.id }));
  check(await db.from("follow_ups").update({ status: "contacted" }).eq("id", followUpId).eq("status", "pending"));
  refresh();
}

/** Closed by hand (old rows say "integrated"), or a virtual cell follow-up past its 6 months. */
async function isClosed(db: ReturnType<typeof getDb>, fu: { touchpoint: string; status: string; person_id: string }): Promise<boolean> {
  if (fu.status === "closed" || fu.status === "integrated") return true;
  if (fu.touchpoint !== "cell") return false;
  const p = check(await db.from("people").select("*").eq("id", fu.person_id).maybeSingle()) as { virtual_cell_assigned_at: string | null } | null;
  return !!p?.virtual_cell_assigned_at && addMonths(p.virtual_cell_assigned_at.slice(0, 10), CELL_FOLLOW_UP_MONTHS) <= todayISO();
}

/**
 * Close a follow-up. It never changes the person's stage or their Integrated badge, and Integrated never closes anything.
 * Pastoral Care: only by hand, by the assigned Pastoral Care person (or full access), and only after at least one contact is logged (enforced here, not only by the grey button).
 * Virtual cell: the cell's leader can close it before its 6 months are up, but only after at least one contact is logged on it (also enforced here); Admin, Pastor and Minister may close it any time. The automatic close after 6 months needs no contact. Other follow-ups (older fellowship / group ones): their leader or full access.
 */
export async function closeFollowUp(followUpId: string) {
  const auth = await authorizeFollowUp(followUpId);
  if (!auth) return;
  const db = getDb();
  if (await isClosed(db, auth.followUp)) return;
  if (closeNeedsContact(auth.user.role, auth.followUp.touchpoint)) {
    const logs = check(await db.from("contact_logs").select("id").eq("follow_up_id", followUpId).limit(1)) as unknown[];
    if (!logs.length) return; // log a contact first
  }
  check(await db.from("follow_ups").update({ status: "closed", closed_at: new Date().toISOString(), closed_by: auth.user.id }).eq("id", followUpId));
  refresh();
}

/**
 * Reopen a closed follow-up (back to In progress), with a required reason. Contacts are kept, and the person's stage and Integrated status are untouched.
 * Admin, Pastor, Minister, the Coordinator (Pastoral Care only) and the person who closed it. A virtual cell follow-up past its 6 months cannot be reopened.
 * Every reopen is written to follow_up_reopens (who, when, why) before the status changes.
 */
export async function reopenFollowUp(followUpId: string, reason: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const bad = reopenReasonError(String(reason ?? ""));
  if (bad) return { error: bad };
  const db = getDb();
  const fu = check(await db.from("follow_ups").select("*").eq("id", followUpId).maybeSingle()) as FollowUp | null;
  if (!fu) return { error: "This follow-up no longer exists." };
  if (fu.status !== "closed" && fu.status !== "integrated") return { error: "This follow-up is not closed." };
  const person = check(await db.from("people").select("*").eq("id", fu.person_id).maybeSingle()) as { virtual_cell_assigned_at: string | null } | null;
  const autoDate = fu.touchpoint === "cell" && person?.virtual_cell_assigned_at ? addMonths(person.virtual_cell_assigned_at.slice(0, 10), CELL_FOLLOW_UP_MONTHS) : null;
  const rule = reopenRule(user, { touchpoint: fu.touchpoint, status: "closed", autoClosed: false, pastWindow: !!autoDate && autoDate <= todayISO(), closed_by: fu.closed_by });
  if (!rule.can) return { error: rule.note ?? "You cannot reopen this follow-up." };
  const ins = await db.from("follow_up_reopens").insert({ follow_up_id: followUpId, reopened_by: user.id, reopened_by_name: user.name, reason: String(reason).trim() });
  if (ins.error) return { error: "Could not save the reopen. Has supabase/reopen.sql been run in Supabase?" };
  check(await db.from("follow_ups").update({ status: "contacted", closed_at: null, closed_by: null, integrated_at: null }).eq("id", followUpId));
  refresh();
  return {};
}

async function syncFollowUp(personId: string, touchpoint: "cell" | "homogeneous", groupId: string | null) {
  const db = getDb();
  check(await db.from("follow_ups").update({ group_id: groupId }).eq("person_id", personId).eq("touchpoint", touchpoint));
}

/** Add a virtual cell, home cell or homogeneous group. The four fellowships are fixed. */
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

/** Edit a person's own details. (The Fellowship is chosen by hand on the profile: gender and marital status no longer decide it.) */
export async function updatePerson(fd: FormData) {
  await requireFullAccess();
  const db = getDb();
  const id = str(fd, "person_id");
  const surname = tidyName(str(fd, "surname")), firstName = tidyName(str(fd, "first_name"));
  if (!id || !surname || !firstName) return; // both names are required
  const name = makeFullName(firstName, surname);
  const gender = str(fd, "gender") === "female" ? "female" : "male";
  const marital = toMarital(str(fd, "marital_status"));
  const current = check(await db.from("people").select("*").eq("id", id).maybeSingle()) as { email: string | null } | null;
  if (!current) return;
  const prevEmail = current.email; // read before the update (the demo store returns live rows)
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

/**
 * Put a newcomer in a virtual cell (max 5). Full access and the Coordinator can. The first time someone is put in a virtual cell the date is stored
 * (virtual_cell_assigned_at, which starts the 6 months of the cell follow-up). Moving them to another virtual cell, or clearing and choosing again, never resets it.
 */
async function setCell(db: Db, personId: string, cellId: string | null): Promise<boolean> {
  if (cellId) {
    const g = check(await db.from("groups").select("*").eq("id", cellId).maybeSingle()) as { kind: string } | null;
    if (g?.kind !== "cell") return false;
    const members = check(await db.from("people").select("*").eq("cell_id", cellId)) as { id: string }[];
    if (members.filter((m) => m.id !== personId).length >= CELL_SIZE) return false; // cells hold 5
  }
  const cur = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { virtual_cell_assigned_at: string | null } | null;
  if (!cur) return false;
  check(await db.from("people").update({ cell_id: cellId, ...(cellId && !cur.virtual_cell_assigned_at ? { virtual_cell_assigned_at: new Date().toISOString() } : {}) }).eq("id", personId));
  await syncFollowUp(personId, "cell", cellId);
  return true;
}

export async function assignCell(fd: FormData) {
  await requireAssigner();
  const db = getDb();
  const personId = str(fd, "person_id");
  const cellId = str(fd, "cell_id") || null;
  if (!(await mayAssign(personId))) return;
  const before = await personBefore(db, personId, "cell_id"); // read first (the demo store returns live rows)
  if (!(await setCell(db, personId, cellId))) return;
  // The cell's leader is emailed only when the person is NEW to this cell: saving the same cell again emails nobody. The save is already done.
  let notice: string | null = null;
  if (cellId && before && cellId !== before.value) {
    const batch = newBatch();
    try {
      await notifyCellJoined(batch, db, [await cellItem(db, personId, cellId)]);
      notice = batch;
    } catch (e) {
      console.error("Email notifications failed:", e instanceof Error ? e.message : e);
    }
  }
  refresh();
  if (notice) redirect(`/people/${personId}?notice=${notice}`);
}

type PersonFull = { id: string; full_name: string; phone: string | null; email: string | null; first_visit_date: string; pastoral_care_id: string | null; cell_id: string | null };
async function readPerson(db: Db, id: string): Promise<PersonFull | null> {
  return check(await db.from("people").select("*").eq("id", id).maybeSingle()) as PersonFull | null;
}
/** What the cell leader's email needs about someone who just joined: their details and who their Pastoral Care person is (now). */
async function cellItem(db: Db, personId: string, cellId: string): Promise<CellAssignment> {
  const p = (await readPerson(db, personId))!;
  const pc = p.pastoral_care_id ? await readPerson(db, p.pastoral_care_id) : null;
  return { person: p, cellId, pastoralName: pc?.full_name ?? null };
}

/** The Coordinator may only touch people she can see (newcomers, and her own); full access may touch anyone. */
async function mayAssign(personId: string): Promise<boolean> {
  const scope = await getScope();
  if (!scope.canAssign) return false;
  if (scope.full) return true;
  const p = check(await getDb().from("people").select("*").eq("id", personId).maybeSingle()) as Parameters<typeof scope.canSeePerson>[0] | null;
  return !!p && scope.canSeePerson(p);
}

/** Choose the Pastoral Care member or Coordinator responsible for a newcomer. Full access and the Coordinator (who may choose herself). */
export async function assignPastoralCare(fd: FormData) {
  await requireAssigner();
  const db = getDb();
  const personId = str(fd, "person_id");
  const pcId = str(fd, "pastoral_care_id") || null;
  if (!(await mayAssign(personId))) return;
  if (pcId && !(await isPastoralPerson(db, pcId))) return;
  const before = (await readPerson(db, personId))?.pastoral_care_id ?? null; // read first
  if (before === pcId) { refresh(); return; } // saved unchanged: nothing changes and nobody is emailed
  // The Pastoral Care clock (3 days to the first contact) starts now, for the new person.
  check(await db.from("people").update({ pastoral_care_id: pcId, pastoral_care_assigned_at: pcId ? new Date().toISOString() : null }).eq("id", personId));
  let notice: string | null = null;
  if (pcId) {
    const batch = newBatch();
    try {
      await notifyPastoralAssigned(batch, db, [{ person: (await readPerson(db, personId))!, recipientId: pcId }]);
      notice = batch;
    } catch (e) {
      console.error("Email notifications failed:", e instanceof Error ? e.message : e);
    }
  }
  refresh();
  if (notice) redirect(`/people/${personId}?notice=${notice}`);
}

/**
 * The Unassigned screen: assign several ticked people at once. A blank choice leaves that part as it is. A cell that is full stops the rest from
 * going into it (they stay on the list); the message says how many were done.
 */
export async function assignMany(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAssigner();
  const db = getDb();
  const ids = [...new Set(fd.getAll("ids").map(String).filter(Boolean))];
  const pcId = str(fd, "pastoral_care_id") || null;
  const cellId = str(fd, "cell_id") || null;
  if (!ids.length) return { error: "Tick at least one person." };
  if (!pcId && !cellId) return { error: "Choose a Pastoral Care member, a virtual cell, or both." };
  if (pcId && !(await isPastoralPerson(db, pcId))) return { error: "That person cannot be given Pastoral Care people (they need a login and a Pastoral Care role, or to serve in the Pastoral Care department)." };
  let pcDone = 0, cellDone = 0, cellFull = 0;
  const pcItems: PastoralAssignment[] = [], cellItems: CellAssignment[] = [];
  for (const id of ids) {
    if (!(await mayAssign(id))) continue;
    const before = await readPerson(db, id); // read first: only people who actually CHANGE are emailed
    if (!before) continue;
    if (pcId) {
      if (before.pastoral_care_id !== pcId) check(await db.from("people").update({ pastoral_care_id: pcId, pastoral_care_assigned_at: new Date().toISOString() }).eq("id", id));
      pcDone++;
    }
    if (cellId) { if (await setCell(db, id, cellId)) cellDone++; else cellFull++; }
    const after = await readPerson(db, id);
    if (!after) continue;
    if (pcId && before.pastoral_care_id !== pcId) pcItems.push({ person: after, recipientId: pcId });
    if (cellId && after.cell_id === cellId && before.cell_id !== cellId) cellItems.push({ person: after, cellId, pastoralName: after.pastoral_care_id ? (await readPerson(db, after.pastoral_care_id))?.full_name ?? null : null });
  }
  // One summary email per recipient, after everything is saved. Cell leaders are told who the Pastoral Care person is at that moment.
  const tally: Tally = { sent: 0, preview: 0, skipped: 0, failed: 0 };
  const batch = newBatch();
  try {
    if (pcItems.length) { const t = await notifyPastoralAssigned(batch, db, pcItems); for (const k of Object.keys(tally) as (keyof Tally)[]) tally[k] += t[k]; }
    if (cellItems.length) {
      const t = await notifyCellJoined(batch, db, cellItems); for (const k of Object.keys(tally) as (keyof Tally)[]) tally[k] += t[k];
    }
  } catch (e) {
    console.error("Email notifications failed:", e instanceof Error ? e.message : e);
  }
  refresh();
  const parts = [pcId ? `${pcDone} given a Pastoral Care member` : "", cellId ? `${cellDone} put in the virtual cell` : ""].filter(Boolean);
  const mail = tally.sent ? ` ${tally.sent} ${tally.sent === 1 ? "email" : "emails"} sent.` : "";
  const skipped = tally.skipped ? ` ${tally.skipped} not emailed (no address or no leader).` : "";
  const failed = tally.failed ? ` ${tally.failed} ${tally.failed === 1 ? "email" : "emails"} failed (saved anyway).` : "";
  if (cellFull) return { error: `${parts.join(", ")}. ${cellFull} could not be put in the virtual cell (it holds ${CELL_SIZE}).${mail}${skipped}${failed}` };
  return { ok: `${parts.join(", ")}.${mail}${skipped}${failed}` };
}

/**
 * Home cells are for members and have no size limit. Full access can set anyone's; a virtual cell leader can set the home cell of a Member in their own cell
 * (checked here). Joining a home cell makes the person Integrated.
 */
export async function assignHomeCell(fd: FormData) {
  const user = await requireUser();
  const scope = await getScope();
  const db = getDb();
  const personId = str(fd, "person_id");
  const homeCellId = str(fd, "home_cell_id") || null;
  const person = (await loadModel()).personById.get(personId);
  if (!person || !scope.canSetHomeCell(person)) return;
  let homeCellName = "";
  if (homeCellId) {
    const g = check(await db.from("groups").select("*").eq("id", homeCellId).maybeSingle()) as { kind: string; name: string } | null;
    if (g?.kind !== "home_cell") return;
    homeCellName = g.name;
  }
  const before = await personBefore(db, personId, "home_cell_id");
  check(await db.from("people").update({ home_cell_id: homeCellId }).eq("id", personId));
  if (homeCellId) await integrate(db, personId, user, "home_cell", homeCellName);
  await assignedTo(db, personId, before, homeCellId);
}

/** The Fellowship (one of the four fixed ones), chosen by hand. Full access, or the leader of the person's virtual cell. Joining one makes the person Integrated. */
export async function setFellowship(fd: FormData) {
  const user = await requireUser();
  const scope = await getScope();
  const db = getDb();
  const personId = str(fd, "person_id");
  const person = (await loadModel()).personById.get(personId);
  if (!person || !scope.canManageOwnCellPerson(person)) return;
  const fellowshipId = await validFellowship(db, str(fd, "fellowship_id"));
  check(await db.from("people").update({ fellowship_id: fellowshipId }).eq("id", personId));
  if (fellowshipId) {
    const g = check(await db.from("groups").select("*").eq("id", fellowshipId).maybeSingle()) as { name: string };
    await integrate(db, personId, user, "fellowship", g.name);
  }
  refresh();
}

/** "Added to the virtual cell group chat": ticked by the person's virtual cell leader (or full access), with the date. It does not make anyone Integrated. */
export async function setGroupChatAdded(fd: FormData) {
  const user = await requireUser();
  const scope = await getScope();
  const personId = str(fd, "person_id");
  const person = (await loadModel()).personById.get(personId);
  if (!person || !person.cell_id || !scope.canManageOwnCellPerson(person)) return;
  const added = str(fd, "added") === "1";
  check(await getDb().from("people").update(added
    ? { group_chat_added_at: new Date().toISOString(), group_chat_added_by_name: user.name }
    : { group_chat_added_at: null, group_chat_added_by_name: null }).eq("id", personId));
  refresh();
}

/** Undo Integrated. Admin, Pastor and Minister only; written to integration_log. It does not touch their department, home cell or fellowship. */
export async function undoIntegrated(fd: FormData) {
  const user = await requireFullAccess();
  const db = getDb();
  const personId = str(fd, "person_id");
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { integrated_at: string | null; integrated_via: string | null; integrated_into: string | null } | null;
  if (!p || !p.integrated_at) return;
  const [via, into] = [p.integrated_via, p.integrated_into]; // read first (the demo store returns live rows)
  check(await db.from("people").update({ integrated_at: null, integrated_via: null, integrated_into: null, integrated_by: null, integrated_by_name: null }).eq("id", personId));
  check(await db.from("integration_log").insert({ person_id: personId, action: "undone", via, into_name: into, by_user: user.id, by_name: user.name, at: new Date().toISOString() }));
  refresh();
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
  const dept = check(await db.from("departments").select("*").eq("id", deptId).maybeSingle()) as { name: string } | null;
  if (!dept) return;
  const p = check(await db.from("people").select("*").eq("id", personId).maybeSingle()) as { role: Role; department_id: string | null } | null;
  if (!p || p.role === "pastor" || p.role === "minister") return;
  const [role, wasServing] = [p.role, !!p.department_id]; // read first (the demo store returns live rows)
  if (!auth.full && wasServing) return; // a cell leader only places Members who are not serving yet
  const from = await notServingLabel(db, personId, role);
  check(await db.from("people").update({ department_id: deptId }).eq("id", personId));
  if (!wasServing) check(await db.from("role_history").insert({ person_id: personId, from_role: from, to_role: "worker", changed_at: new Date().toISOString() }));
  await integrate(db, personId, auth.user, "department", dept.name); // serving in a department makes the person Integrated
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
