import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isPastoralDepartment } from "./pastoral";
import type { AppRole, AppUser, Group } from "./types";
import { isDemoMode } from "./env";
import { DEMO_COOKIE, verifyDemoSession } from "./demo-session";
import { demoCredById } from "./demo-auth";
import { createSessionClient, getAdminDb } from "./supabase-server";
import { getDb, loadModel } from "./db";
import { buildScope, type PersonScopeFields, type Scope } from "./scope";

// The data access layer for login. Every page, server action and route handler calls into here:
// the proxy only does a cheap cookie check, so this is where a session is really verified.

export type AuthUser = { id: string; email: string; name: string; role: AppRole; personId: string; mustChangePassword: boolean };

export const ROLE_LABEL: Record<AppRole, string> = {
  admin: "Admin", pastor: "Pastor", minister: "Minister", pastoral_coordinator: "Pastoral Care Coordinator", pastoral_team: "Pastoral Care member", leader: "Virtual cell leader",
};
export const ROLES: AppRole[] = ["admin", "pastor", "minister", "pastoral_coordinator", "pastoral_team", "leader"];
/** Admin, pastor and minister see and change everything, including the Users screen. */
export const isFullAccess = (role: AppRole) => role === "admin" || role === "pastor" || role === "minister";
/** The two Pastoral Care logins: the Coordinator and the Pastoral Care member (stored as pastoral_team). */
export const isPastoralRole = (role: AppRole) => role === "pastoral_coordinator" || role === "pastoral_team";
/** Who may assign a Pastoral Care member and a virtual cell, and register first timers: full access and the Coordinator. */
export const canAssignPeople = (role: AppRole) => isFullAccess(role) || role === "pastoral_coordinator";
/** Only an admin can create or change an admin; only an admin or pastor can create or change a Coordinator or a Pastoral Care member. Everyone else with the Users screen (the minister) cannot. */
export const canManageLogin = (me: AppRole, target: AppRole) =>
  target === "admin" ? me === "admin" : isPastoralRole(target) ? me === "admin" || me === "pastor" : isFullAccess(me);
/** Where a user lands after logging in: the Dashboard for full access, My to-do for everyone else. */
export const homeFor = (role: AppRole) => (isFullAccess(role) ? "/" : "/my-todo");

/** The id and email of whoever the browser says it is: demo cookie, or the Supabase session. */
async function sessionIdentity(): Promise<{ id: string; email: string } | null> {
  if (isDemoMode) {
    const id = verifyDemoSession((await cookies()).get(DEMO_COOKIE)?.value);
    const cred = id ? demoCredById(id) : null;
    return cred ? { id: cred.id, email: cred.email } : null;
  }
  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.getUser(); // asks Supabase Auth, so a revoked or banned session is rejected
  return error || !data.user ? null : { id: data.user.id, email: data.user.email ?? "" };
}

/** Load the login record for an auth user id. Null when there is no record or the account is deactivated. */
export async function loadAppUser(id: string): Promise<(AppUser & { name: string }) | null> {
  const db = getAdminDb();
  const row = (await db.from("app_users").select("*").eq("id", id).maybeSingle()).data as AppUser | null;
  if (!row || !row.active) return null;
  const person = (await db.from("people").select("*").eq("id", row.person_id).maybeSingle()).data as { full_name: string } | null;
  return { ...row, name: person?.full_name ?? "Unknown" };
}

/** The logged-in user, or null (never redirects). Safe to call from the root layout and the login page. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  try {
    const who = await sessionIdentity();
    if (!who) return null;
    const au = await loadAppUser(who.id);
    return au ? { id: au.id, email: who.email, name: au.name, role: au.role, personId: au.person_id, mustChangePassword: !!au.must_change_password } : null;
  } catch (e) {
    console.error("Could not check the session:", e instanceof Error ? e.message : e);
    return null;
  }
});

/**
 * Pages and server actions that need any logged-in user. Someone still on a temporary password is sent to /change-password and
 * cannot use anything else, in pages or in direct action calls, until they choose a new one (only the change-password page and
 * action pass allowTemporaryPassword).
 */
export async function requireUser(opts: { allowTemporaryPassword?: boolean } = {}): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword && !opts.allowTemporaryPassword) redirect("/change-password");
  return user;
}

/** Pages and server actions for admin, pastor and minister. Everyone else is sent to their own My to-do page. */
export async function requireFullAccess(): Promise<AuthUser> {
  const user = await requireUser();
  if (!isFullAccess(user.role)) redirect(homeFor(user.role));
  return user;
}

/** Admin only: Admin settings (Possible duplicates, the reset tool, the audit log) and every delete button. Anyone else is sent home. */
export async function requireAdmin(): Promise<AuthUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect(homeFor(user.role));
  return user;
}

/** Full access, or the Pastoral Care Coordinator: First timers, Unassigned, and assigning a Pastoral Care member or a virtual cell. */
export async function requireAssigner(): Promise<AuthUser> {
  const user = await requireUser();
  if (!canAssignPeople(user.role)) redirect(homeFor(user.role));
  return user;
}

// ---------------------------------------------------------------------------
// Scope: what a leader may see and do. Worked out once from the groups they lead and used by every page and server action.
// ---------------------------------------------------------------------------

/**
 * The current user's scope. Full access = no limits; a Pastoral Care login = the people assigned to them (the Coordinator also sees every
 * newcomer and every Pastoral Care follow-up); a leader = the groups where groups.leader_id is their person id.
 */
/**
 * Whether this login works Pastoral Care besides its own role: `assigned` = someone has been assigned to them (this is what gives them the Pastoral Care follow-ups),
 * `inDept` = they serve in the department named "Pastoral Care" (this shows the My people menu even before anyone is assigned). Admin logins are never either.
 */
export const getPastoralMembership = cache(async (): Promise<{ assigned: boolean; inDept: boolean }> => {
  const user = await getCurrentUser();
  const none = { assigned: false, inDept: false };
  if (!user || user.role === "admin" || isPastoralRole(user.role)) return none; // the Pastoral Care roles already have all of it
  try {
    const db = getDb();
    const assigned = !!(await db.from("people").select("id").eq("pastoral_care_id", user.personId).limit(1)).data?.length;
    const me = (await db.from("people").select("*").eq("id", user.personId).maybeSingle()).data as { department_id: string | null } | null;
    let inDept = false;
    if (me?.department_id) {
      const d = (await db.from("departments").select("*").eq("id", me.department_id).maybeSingle()).data as { name: string } | null;
      inDept = isPastoralDepartment(d?.name);
    }
    return { assigned, inDept };
  } catch {
    return none;
  }
});

export const getScope = cache(async (): Promise<Scope> => {
  const user = await getCurrentUser();
  if (!user) return buildScope([], false); // not signed in: nothing
  // Anyone who has been given people to look after (a Minister or a leader who serves in the Pastoral Care department, say) also works those Pastoral Care follow-ups,
  // like a Pastoral Care member. Their login role and everything else they can see stay as they are. Admin logins are not part of the congregation.
  const asMember = (await getPastoralMembership()).assigned ? ({ kind: "member", personId: user.personId } as const) : null;
  if (isFullAccess(user.role)) return buildScope([], true, asMember);
  if (isPastoralRole(user.role)) return buildScope([], false, { kind: user.role === "pastoral_coordinator" ? "coordinator" : "member", personId: user.personId });
  const groups = ((await getDb().from("groups").select("*").eq("leader_id", user.personId)).data ?? []) as Group[];
  return buildScope(groups, false, asMember);
});

/** Check-in page: full access, or a leader of a virtual cell or home cell. Anyone else goes to /my-people. */
export async function requireAttendanceAccess(): Promise<{ user: AuthUser; scope: Scope }> {
  const user = await requireUser();
  const scope = await getScope();
  if (!scope.canTakeAttendance) redirect(homeFor(user.role));
  return { user, scope };
}

/** Follow-ups page: full access, a Pastoral Care login, or a leader of a virtual cell, homogeneous group or fellowship. */
export async function requireFollowUpAccess(): Promise<{ user: AuthUser; scope: Scope }> {
  const user = await requireUser();
  const scope = await getScope();
  if (!scope.canFollowUp) redirect(homeFor(user.role));
  return { user, scope };
}

/**
 * For the attendance server action: may this user mark this person present or absent?
 * Returns null when refused (out of scope, or not allowed at all), otherwise whether the user has full access.
 * Not signed in redirects to /login.
 */
export async function authorizeAttendance(personId: string): Promise<{ full: boolean } | null> {
  await requireUser();
  const scope = await getScope();
  if (scope.full) return { full: true };
  if (!scope.canTakeAttendance) return null;
  const person = (await getDb().from("people").select("*").eq("id", personId).maybeSingle()).data as PersonScopeFields | null;
  return person && scope.canMarkAttendance(person) ? { full: false } : null;
}

/**
 * For the "place in a department" server action: full access may place anyone; a leader of a virtual cell may place only a Member
 * (4+ visits, not serving yet) who is in one of THEIR cells. Anyone else gets null. Not signed in redirects to /login.
 */
export async function authorizePlacement(personId: string): Promise<{ user: AuthUser; full: boolean } | null> {
  const user = await requireUser();
  const scope = await getScope();
  if (scope.full) return { user, full: true };
  const person = (await loadModel()).personById.get(personId);
  return person && scope.canPlace(person) ? { user, full: false } : null;
}

/**
 * For the follow-up server actions: the user and the follow-up if they may act on it, otherwise null. Full access may act on any; a leader on
 * the follow-ups of groups they lead; a Pastoral Care member or Coordinator on the Pastoral Care follow-up of a person assigned to them.
 */
export async function authorizeFollowUp(followUpId: string): Promise<{ user: AuthUser; full: boolean; followUp: { id: string; touchpoint: string; group_id: string | null; status: string; person_id: string } } | null> {
  const user = await requireUser();
  const scope = await getScope();
  if (!scope.full && !scope.canFollowUp) return null;
  const db = getDb();
  const fu = (await db.from("follow_ups").select("*").eq("id", followUpId).maybeSingle()).data as { id: string; touchpoint: string; group_id: string | null; status: string; person_id: string } | null;
  if (!fu) return null;
  if (scope.full) return { user, full: true, followUp: fu };
  const person = (await db.from("people").select("*").eq("id", fu.person_id).maybeSingle()).data as { pastoral_care_id: string | null } | null;
  return scope.canActOnFollowUp({ group_id: fu.group_id, touchpoint: fu.touchpoint, pastoral_care_id: person?.pastoral_care_id ?? null }) ? { user, full: false, followUp: fu } : null;
}
