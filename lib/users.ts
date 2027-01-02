import "server-only";
import type { AppRole, AppUser } from "./types";
import { isDemoMode } from "./env";
import { demoCreds } from "./demo-auth";
import { getAdminDb } from "./supabase-server";
import { isPastoralDepartment } from "./pastoral";

/** The auth user id for a login email (real mode). Null if there is none. */
export async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  const { data } = await getAdminDb().auth.admin.listUsers({ page: 1, perPage: 1000 });
  return data?.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase())?.id ?? null;
}

/** app_users.id -> person id, so a contact's logged_by can be turned into the person who made it. Empty if it cannot be read. */
export async function loadAuthors(): Promise<Map<string, string>> {
  try {
    const rows = ((await getAdminDb().from("app_users").select("*")).data ?? []) as AppUser[];
    return new Map(rows.map((r) => [r.id, r.person_id]));
  } catch {
    return new Map();
  }
}

export type LoginRow = { id: string; personId: string; name: string; email: string; role: AppRole; active: boolean; mustChange: boolean; lastLogin: string | null };

/** Everyone who has a login, with their email (from Supabase Auth) and last sign-in. For the Users screen. */
export async function listLogins(): Promise<LoginRow[]> {
  const db = getAdminDb();
  const rows = ((await db.from("app_users").select("*").order("created_at")).data ?? []) as AppUser[];
  if (!rows.length) return [];

  const people = ((await db.from("people").select("*").in("id", rows.map((r) => r.person_id))).data ?? []) as { id: string; full_name: string; email: string | null }[];
  const personById = new Map(people.map((p) => [p.id, p]));

  const auth = new Map<string, { email: string; lastLogin: string | null }>();
  if (isDemoMode) {
    for (const c of demoCreds().values()) auth.set(c.id, { email: c.email, lastLogin: c.lastLogin });
  } else {
    const { data } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) auth.set(u.id, { email: u.email ?? "", lastLogin: u.last_sign_in_at ?? null });
  }

  return rows.map((r) => ({
    id: r.id, personId: r.person_id, role: r.role, active: r.active, mustChange: !!r.must_change_password,
    name: personById.get(r.person_id)?.full_name ?? "Unknown",
    email: auth.get(r.id)?.email || personById.get(r.person_id)?.email || "",
    lastLogin: auth.get(r.id)?.lastLogin ?? null,
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A person who can be responsible for a newcomer's Pastoral Care: they have an active login AND either a Pastoral Care member / Coordinator role, or they serve
 * in the department named "Pastoral Care" (whatever their login role: Minister, leader and so on). Admin logins are never listed.
 */
export type PastoralPerson = { personId: string; name: string; role: AppRole; viaDepartment: boolean };

/** The people who can be given first timers, by name, for the "Pastoral Care member" dropdowns. Empty if it cannot be read. */
export async function loadPastoralTeam(): Promise<PastoralPerson[]> {
  try {
    const db = getAdminDb();
    const logins = ((await db.from("app_users").select("*").eq("active", true).neq("role", "admin")).data ?? []) as AppUser[];
    if (!logins.length) return [];
    const depts = ((await db.from("departments").select("*")).data ?? []) as { id: string; name: string }[];
    const pcIds = new Set(depts.filter((d) => isPastoralDepartment(d.name)).map((d) => d.id));
    const people = ((await db.from("people").select("*").in("id", logins.map((r) => r.person_id))).data ?? []) as { id: string; full_name: string; department_id: string | null }[];
    const byId = new Map(people.map((p) => [p.id, p]));
    return logins
      .map((r) => {
        const inDept = !!byId.get(r.person_id)?.department_id && pcIds.has(byId.get(r.person_id)!.department_id!);
        const byRole = r.role === "pastoral_team" || r.role === "pastoral_coordinator";
        return byRole || inDept ? { personId: r.person_id, name: byId.get(r.person_id)?.full_name ?? "Unknown", role: r.role as AppRole, viaDepartment: inDept && !byRole } : null;
      })
      .filter((x): x is PastoralPerson => !!x)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}
