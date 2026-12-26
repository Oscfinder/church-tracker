"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "./db";
import { requireAdmin } from "./auth";
import { isDemoMode } from "./env";
import { getAdminDb } from "./supabase-server";
import { countIn, rowsIn, writeAudit } from "./admin-data";
import type { FormState } from "./auth-types";
import type { AppUser } from "./types";

// Everything here is ADMIN ONLY and checked on the server (requireAdmin) in every function, so Pastor, Minister and everyone else cannot call it
// even by sending the request by hand. The deletes and the merge run as single database functions (supabase/schema.sql), so each one either
// happens completely or not at all, and each is written to audit_log.

export type DeleteKind = "person" | "people" | "login" | "group" | "department";
export type DeletePreview = {
  title: string;
  /** What will be removed or cleared, with the exact counts. */
  lines: string[];
  /** The text that must be typed to confirm ("" = none): the person's name, or DELETE for several people. */
  confirmWord: string;
  /** Set when the delete is not allowed (your own login, the last Admin, a fixed fellowship). Nothing can be confirmed. */
  blocked?: string;
};

const n = (x: number, one: string, many = one + "s") => `${x} ${x === 1 ? one : many}`;
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
type PersonRow = { id: string; full_name: string };

/** The logins of these people, and whether deleting them is allowed (not your own, never the last Admin). */
async function loginSafety(meId: string, logins: AppUser[]): Promise<string | undefined> {
  if (logins.some((l) => l.id === meId)) return "You cannot delete your own login, or your own person record.";
  const admins = ((await getAdminDb().from("app_users").select("id, role")).data ?? []) as { id: string; role: string }[];
  const removing = new Set(logins.map((l) => l.id));
  if (admins.filter((a) => a.role === "admin").length > 0 && admins.filter((a) => a.role === "admin" && !removing.has(a.id)).length === 0 && logins.some((l) => l.role === "admin")) {
    return "That would remove the last remaining Admin. Make another person an Admin first.";
  }
  return undefined;
}

async function loginsOf(personIds: string[]): Promise<AppUser[]> {
  return (await rowsIn<AppUser>("app_users", "person_id", personIds, getAdminDb()));
}

/** What a delete would do, with exact counts, for the confirmation dialog. Does not change anything. */
export async function previewDelete(kind: DeleteKind, ids: string[]): Promise<DeletePreview> {
  const me = await requireAdmin();
  const db = getDb();
  ids = [...new Set(ids)].filter(Boolean);
  if (!ids.length) return { title: "Nothing selected", lines: [], confirmWord: "", blocked: "Nothing is selected." };

  if (kind === "person" || kind === "people") {
    const people = await rowsIn<PersonRow>("people", "id", ids, db);
    if (!people.length) return { title: "Not found", lines: [], confirmWord: "", blocked: "That person was not found." };
    const logins = await loginsOf(ids);
    const fus = await rowsIn<{ id: string }>("follow_ups", "person_id", ids, db);
    const lines = [
      n(await countIn("attendance", "person_id", ids, db), "attendance record"),
      n(fus.length, "follow-up"),
      n(await countIn("contact_logs", "follow_up_id", fus.map((f) => f.id), db), "contact log"),
      n(await countIn("email_log", "person_id", ids, db), "email log row"),
      n((await rowsIn<{ id: string }>("people", "pastoral_care_id", ids, db)).filter((p) => !ids.includes(p.id)).length, "person is assigned to them for Pastoral Care", "people are assigned to them for Pastoral Care") + " (they become unassigned)",
      n(await countIn("groups", "leader_id", ids, db), "cell or group they lead") + " (it loses its leader)",
      logins.length ? `${n(logins.length, "login")} (they can no longer sign in)` : "No login",
    ];
    const one = people.length === 1;
    return {
      title: one ? `Delete ${people[0].full_name}?` : `Delete ${people.length} people?`,
      lines: one ? lines : [`${people.map((p) => p.full_name).slice(0, 8).join(", ")}${people.length > 8 ? ` and ${people.length - 8} more` : ""}`, "Together, this removes:", ...lines],
      confirmWord: one ? people[0].full_name : "DELETE",
      blocked: await loginSafety(me.id, logins),
    };
  }

  if (kind === "login") {
    const logins = await rowsIn<AppUser>("app_users", "id", ids, getAdminDb());
    if (!logins.length) return { title: "Not found", lines: [], confirmWord: "", blocked: "That login was not found." };
    const person = (await rowsIn<PersonRow>("people", "id", [logins[0].person_id], db))[0];
    return {
      title: `Delete the login of ${person?.full_name ?? "this person"}?`,
      lines: ["Their sign-in is removed and they can no longer log in.", "Their person record, attendance, follow-ups and contact logs stay."],
      confirmWord: "",
      blocked: await loginSafety(me.id, logins),
    };
  }

  if (kind === "group") {
    const g = (await rowsIn<{ id: string; name: string; kind: string }>("groups", "id", ids, db))[0];
    if (!g) return { title: "Not found", lines: [], confirmWord: "", blocked: "That group was not found." };
    if (g.kind === "fellowship") return { title: g.name, lines: [], confirmWord: "", blocked: "The four fellowships are fixed and cannot be deleted." };
    const col = g.kind === "cell" ? "cell_id" : g.kind === "home_cell" ? "home_cell_id" : "group_id";
    const people = await countIn("people", col, [g.id], db);
    const label = g.kind === "cell" ? "virtual cell" : g.kind === "home_cell" ? "home cell" : "homogeneous group";
    return {
      title: `Delete the ${label} ${g.name}?`,
      lines: [
        `${n(people, "person")} ${people === 1 ? "is" : "are"} in it. They are NOT deleted: they are cleared from it${g.kind === "cell" ? " (and become unassigned again)" : ""}.`,
        n(await countIn("follow_ups", "group_id", [g.id], db), "follow-up") + " lose their link to it.",
        ...(g.kind !== "homogeneous" ? [n(await countIn("attendance_submissions", "cell_id", [g.id], db), "submitted attendance record") + " for it are removed."] : []),
      ],
      confirmWord: "",
    };
  }

  const d = (await rowsIn<{ id: string; name: string }>("departments", "id", ids, db))[0];
  if (!d) return { title: "Not found", lines: [], confirmWord: "", blocked: "That department was not found." };
  const serving = await countIn("people", "department_id", [d.id], db), want = await countIn("people", "interest_department_id", [d.id], db);
  return {
    title: `Delete the ${d.name} department?`,
    lines: [`${n(serving, "person")} serve${serving === 1 ? "s" : ""} in it and ${n(want, "person")} want${want === 1 ? "s" : ""} to join it. They are NOT deleted: they are cleared from it.`],
    confirmWord: "",
  };
}

/** Delete, after the same checks as the preview and the typed confirmation. No undo. */
export async function runDelete(kind: DeleteKind, ids: string[], typed: string): Promise<FormState> {
  const me = await requireAdmin();
  ids = [...new Set(ids)].filter(Boolean);
  const p = await previewDelete(kind, ids);
  if (p.blocked) return { error: p.blocked };
  if (p.confirmWord && (kind === "people" ? typed.trim() !== p.confirmWord : norm(typed) !== norm(p.confirmWord))) {
    return { error: kind === "people" ? "Type DELETE to confirm." : `Type the person's name (${p.confirmWord}) to confirm.` };
  }
  const db = getDb();
  const admin = getAdminDb();
  try {
    if (kind === "person" || kind === "people") {
      const logins = await loginsOf(ids);
      for (const id of ids) {
        const { error } = await db.rpc("delete_person", { p_person: id, p_by: me.id, p_by_name: me.name });
        if (error) throw new Error(error.message);
      }
      if (!isDemoMode) for (const l of logins) await admin.auth.admin.deleteUser(l.id); // the sign-in itself (the app_users row went with the person)
      revalidatePath("/", "layout");
      return { ok: ids.length === 1 ? "Deleted." : `Deleted ${ids.length} people.` };
    }
    if (kind === "login") {
      const [login] = await rowsIn<AppUser>("app_users", "id", ids, admin);
      const person = (await rowsIn<PersonRow>("people", "id", [login.person_id], db))[0];
      const { error } = await admin.from("app_users").delete().eq("id", login.id);
      if (error) throw new Error(error.message);
      if (!isDemoMode) await admin.auth.admin.deleteUser(login.id);
      await writeAudit({ by: me.id, byName: me.name, action: "delete_login", targetType: "login", targetId: login.person_id, targetName: person?.full_name ?? null, detail: { role: login.role } });
      revalidatePath("/", "layout");
      return { ok: "Login deleted. The person record is kept." };
    }
    const fn = kind === "group" ? "delete_group" : "delete_department";
    const { error } = await db.rpc(fn, kind === "group" ? { p_group: ids[0], p_by: me.id, p_by_name: me.name } : { p_dept: ids[0], p_by: me.id, p_by_name: me.name });
    if (error) throw new Error(error.message);
    revalidatePath("/", "layout");
    return { ok: "Deleted." };
  } catch (e) {
    console.error("Admin delete failed:", e instanceof Error ? e.message : e);
    return { error: `Could not delete: ${e instanceof Error ? e.message : "unknown error"}` };
  }
}

// ---------------------------------------------------------------------------
// Possible duplicates: merge
// ---------------------------------------------------------------------------

export type MergePreview = {
  keep: { id: string; name: string }; drop: { id: string; name: string };
  moves: string[]; blocked?: string;
};

/** Exactly what merging `drop` into `keep` would move. Does not change anything. */
export async function previewMerge(keepId: string, dropId: string): Promise<MergePreview> {
  await requireAdmin();
  const db = getDb();
  const [keep] = await rowsIn<PersonRow>("people", "id", [keepId], db);
  const [drop] = await rowsIn<PersonRow>("people", "id", [dropId], db);
  const out: MergePreview = { keep: { id: keepId, name: keep?.full_name ?? "?" }, drop: { id: dropId, name: drop?.full_name ?? "?" }, moves: [] };
  if (!keep || !drop || keepId === dropId) return { ...out, blocked: "Choose two different records that still exist." };
  const logins = await rowsIn<AppUser>("app_users", "person_id", [keepId, dropId], getAdminDb());
  if (logins.length > 1) return { ...out, blocked: "Both records have a login. Delete one of the logins first, then merge." };
  const att = await rowsIn<{ service_id: string }>("attendance", "person_id", [dropId], db);
  const keptAtt = new Set((await rowsIn<{ service_id: string }>("attendance", "person_id", [keepId], db)).map((a) => a.service_id));
  const fus = await rowsIn<{ id: string }>("follow_ups", "person_id", [dropId], db);
  const assigned = (await rowsIn<{ id: string }>("people", "pastoral_care_id", [dropId], db)).length;
  out.moves = [
    `${n(att.filter((a) => !keptAtt.has(a.service_id)).length, "attendance record")} move across` + (att.some((a) => keptAtt.has(a.service_id)) ? ` (${att.filter((a) => keptAtt.has(a.service_id)).length} service(s) both were ticked for count once)` : ""),
    `${n(fus.length, "follow-up")} with ${n(await countIn("contact_logs", "follow_up_id", fus.map((f) => f.id), db), "contact log")} (a follow-up of the same kind that ${keep.full_name} already has takes the contacts and keeps the more advanced status)`,
    `${n(assigned, "person")} who had ${drop.full_name} as their Pastoral Care person now ${assigned === 1 ? "has" : "have"} ${keep.full_name}`,
    `${n(await countIn("groups", "leader_id", [dropId], db), "cell or group")} led by ${drop.full_name} will be led by ${keep.full_name}`,
    `${n(await countIn("email_log", "person_id", [dropId], db), "email log row")}, role history, missed-service contacts and Integrated history move across`,
    logins.length ? `The login moves to ${keep.full_name}` : "No login involved",
    `Blank details on ${keep.full_name} (phone, email, address, cell, department and so on) are filled from ${drop.full_name}. Details already filled are never overwritten.`,
    `${drop.full_name} is then deleted. This cannot be undone.`,
  ];
  return out;
}

export async function mergePeople(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const keep = String(fd.get("keep") ?? ""), drop = String(fd.get("drop") ?? "");
  const pv = await previewMerge(keep, drop);
  if (pv.blocked) return { error: pv.blocked };
  const { data, error } = await getDb().rpc("merge_people", { p_keep: keep, p_drop: drop, p_by: me.id, p_by_name: me.name });
  if (error) return { error: `Could not merge: ${error.message}` };
  revalidatePath("/", "layout");
  const r = data as { attendance_moved: number; follow_ups: number; contact_logs: number };
  return { ok: `Merged ${pv.drop.name} into ${pv.keep.name}: ${r.attendance_moved} attendance, ${r.follow_ups} follow-up(s) and ${r.contact_logs} contact log(s) moved. Logged in the audit log.` };
}

// ---------------------------------------------------------------------------
// The reset tool (built, NOT run by anything: the Admin presses it)
// ---------------------------------------------------------------------------

/** Within this many minutes of downloading the backup, the reset may be run. */
const BACKUP_VALID_MINUTES = 120;

export async function resetPreview(): Promise<{ attendance: number; integrated: number; backupDownloaded: boolean }> {
  const me = await requireAdmin();
  const db = getDb();
  const att = ((await db.from("attendance").select("id", { count: "exact", head: true })).count) ?? 0;
  const integ = ((await db.from("people").select("id", { count: "exact", head: true }).not("integrated_at", "is", null)).count) ?? 0;
  const since = new Date(Date.now() - BACKUP_VALID_MINUTES * 60_000).toISOString();
  const { data } = await db.from("audit_log").select("id").eq("action", "reset_backup").eq("by_user", me.id).gte("at", since).limit(1);
  return { attendance: att, integrated: integ, backupDownloaded: (data ?? []).length > 0 };
}

export async function resetCheckinIntegrated(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (String(fd.get("confirm") ?? "").trim() !== "RESET") return { error: "Type RESET (in capitals) to confirm." };
  const pv = await resetPreview();
  if (!pv.backupDownloaded) return { error: `Download the full backup first (it counts for ${BACKUP_VALID_MINUTES / 60} hours).` };
  const { data, error } = await getDb().rpc("reset_checkin_integrated", { p_by: me.id, p_by_name: me.name });
  if (error) return { error: `Could not reset: ${error.message}` };
  revalidatePath("/", "layout");
  const r = data as { attendance_cleared: number; integrated_cleared: number };
  return { ok: `Done. Cleared ${r.attendance_cleared} attendance record(s) and the Integrated fields of ${r.integrated_cleared} person(s). Logged in the audit log.` };
}
