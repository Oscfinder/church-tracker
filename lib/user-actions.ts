"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { AppRole, AppUser } from "./types";
import type { FormState } from "./auth-types";
import { EMAIL_PATTERN, MIN_PASSWORD } from "./auth-types";
import { ROLES, canManageLogin, requireFullAccess } from "./auth";
import { isDemoMode } from "./env";
import { demoCredById, demoCreds } from "./demo-auth";
import { getDb } from "./db";
import { getAdminDb } from "./supabase-server";
import { todayISO } from "./dates";
import { makeFullName, tidyName, toMarital } from "./person-info";
import { findMatches, normName, type DupPerson } from "./duplicates";

// The Users screen. Every action here is for admin, pastor and minister only, checked on the server. On top of that, only an admin can touch an admin
// login, and only an admin or pastor can create or change a Pastoral Care Coordinator or Pastoral Care member login (canManageLogin).

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Create a login for an existing person (or a new one): the auth account, the app_users row and the email on the person. */
export async function createLogin(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireFullAccess();
  const role = str(fd, "role") as AppRole;
  const email = str(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const choice = str(fd, "person_id");
  if (!ROLES.includes(role)) return { error: "Choose a role." };
  if (!canManageLogin(me.role, role)) return { error: role === "admin" ? "Only an admin can create an admin login." : "Only an admin or pastor can create a Pastoral Care Coordinator or Pastoral Care member login." };
  if (!EMAIL_PATTERN.test(email)) return { error: "Enter a valid email address." };
  if (password.length < MIN_PASSWORD) return { error: `The temporary password must be at least ${MIN_PASSWORD} characters.` };
  if (!choice) return { error: "Choose a person, or create a new one." };

  const admin = getAdminDb();
  const data = getDb();
  let personId = choice;
  let createdPerson = false;
  let linkedExisting = false;
  let name = "";

  try {
    if (choice === "__new") {
      const surname = tidyName(str(fd, "new_surname")), firstName = tidyName(str(fd, "new_first_name"));
      if (!surname || !firstName) return { error: "Enter the new person's surname and first name." };
      name = makeFullName(firstName, surname);
      // Never a second record for someone already on record: a matching phone number or email links this login to that person instead.
      const everyone = ((await data.from("people").select("*")).data ?? []) as DupPerson[];
      const match = findMatches(everyone, { phone: str(fd, "new_phone"), email })[0];
      if (match) {
        const taken = (await admin.from("app_users").select("*").eq("person_id", match.id).maybeSingle()).data as AppUser | null;
        if (taken) return { error: `${match.full_name} (same phone number or email) already has a login.` };
        personId = match.id;
        name = match.full_name;
        linkedExisting = true;
      } else if (everyone.some((p) => normName(p.full_name) === normName(name))) {
        return { error: `A person named ${name} is already on record. Choose them from the list instead of creating a second record.` };
      }
    }
    if (choice === "__new" && !linkedExisting) {
      const surname = tidyName(str(fd, "new_surname")), firstName = tidyName(str(fd, "new_first_name"));
      const person = (await data.from("people").insert({
        full_name: name,
        surname,
        first_name: firstName,
        phone: str(fd, "new_phone") || null,
        email,
        gender: str(fd, "new_gender") === "female" ? "female" : "male",
        marital_status: toMarital(str(fd, "new_marital")),
        role: "member",
        first_visit_date: todayISO(),
      }).select().single()).data as { id: string } | null;
      if (!person) return { error: "Could not create the person." };
      personId = person.id;
      createdPerson = true;
      await data.from("role_history").insert({ person_id: personId, from_role: null, to_role: "member", changed_at: new Date().toISOString() });
    }
    if (choice !== "__new") {
      const person = (await data.from("people").select("*").eq("id", choice).maybeSingle()).data as { full_name: string } | null;
      if (!person) return { error: "That person was not found." };
      name = person.full_name;
      const existing = (await admin.from("app_users").select("*").eq("person_id", choice).maybeSingle()).data as AppUser | null;
      if (existing) return { error: `${name} already has a login.` };
    }

    // The auth account
    let userId: string;
    if (isDemoMode) {
      if (demoCreds().has(email)) throw new Error("exists");
      userId = randomUUID();
      demoCreds().set(email, { id: userId, email, password, lastLogin: null });
    } else {
      const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !created.user) throw new Error(error?.message ?? "create failed");
      userId = created.user.id;
    }

    // The login record, then the email on the person; undo everything if the record cannot be saved.
    const { error: rowError } = await admin.from("app_users").insert({ id: userId, person_id: personId, role, active: true, must_change_password: true });
    if (rowError) {
      if (isDemoMode) demoCreds().delete(email); else await admin.auth.admin.deleteUser(userId);
      throw new Error(rowError.message);
    }
    if (!createdPerson) await data.from("people").update({ email }).eq("id", personId);
  } catch (e) {
    if (createdPerson) await data.from("people").delete().eq("id", personId); // do not leave a person without a login
    const msg = e instanceof Error ? e.message : "";
    if (/exists|already|registered|duplicate/i.test(msg)) return { error: "That email address already has a login." };
    console.error("Create login failed:", msg);
    return { error: "Could not create the login. Check the details and try again." };
  }

  revalidatePath("/users");
  return { ok: `Login created for ${name}${linkedExisting ? " (linked to the person already on record)" : ""}. Give them the email and the temporary password; they can change it from the sidebar.` };
}

export async function resetPassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireFullAccess();
  const userId = str(fd, "user_id");
  const password = String(fd.get("password") ?? "");
  if (password.length < MIN_PASSWORD) return { error: `The password must be at least ${MIN_PASSWORD} characters.` };
  const admin = getAdminDb();
  const row = (await admin.from("app_users").select("*").eq("id", userId).maybeSingle()).data as AppUser | null;
  if (!row) return { error: "That login was not found." };
  if (!canManageLogin(me.role, row.role)) return { error: row.role === "admin" ? "Only an admin can reset an admin's password." : "Only an admin or pastor can reset this login's password." };
  try {
    if (isDemoMode) {
      const cred = demoCredById(userId);
      if (!cred) return { error: "That login was not found." };
      cred.password = password;
    } else {
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) return { error: "Could not reset the password. Try again." };
    }
  } catch (e) {
    console.error("Reset password failed:", e instanceof Error ? e.message : e);
    return { error: "Could not reset the password. Try again." };
  }
  await admin.from("app_users").update({ must_change_password: true }).eq("id", userId); // a password an admin chose is temporary
  revalidatePath("/users");
  return { ok: "Password reset. Give the person the new temporary password; they must choose their own when they next sign in." };
}

/** Change an existing login's role. Full access only, and never your own (so you cannot lock yourself out or promote yourself). */
export async function changeUserRole(fd: FormData) {
  const me = await requireFullAccess();
  const userId = str(fd, "user_id");
  const role = str(fd, "role") as AppRole;
  if (!userId || userId === me.id || !ROLES.includes(role)) return;
  const admin = getAdminDb();
  const row = (await admin.from("app_users").select("*").eq("id", userId).maybeSingle()).data as AppUser | null;
  if (!row || row.role === role) return;
  if (!canManageLogin(me.role, row.role) || !canManageLogin(me.role, role)) return; // admin logins: admin only; Coordinator and Pastoral Care member logins: admin or pastor only
  await admin.from("app_users").update({ role }).eq("id", userId); // read from the database on every request, so it applies at once
  revalidatePath("/users");
}

/** Deactivate or reactivate a login. A deactivated user cannot log in, and an open session stops working. */
export async function setUserActive(fd: FormData) {
  const me = await requireFullAccess();
  const userId = str(fd, "user_id");
  const active = str(fd, "active") === "1";
  if (!userId || (userId === me.id && !active)) return; // you cannot lock yourself out
  const admin = getAdminDb();
  const row = (await admin.from("app_users").select("*").eq("id", userId).maybeSingle()).data as AppUser | null;
  if (!row) return;
  if (!canManageLogin(me.role, row.role)) return; // same rule as above
  await admin.from("app_users").update({ active }).eq("id", userId);
  if (!isDemoMode) await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" }); // also stops tokens already issued
  revalidatePath("/users");
}
