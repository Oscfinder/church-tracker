import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminDb } from "./supabase-server";
import { isDemoMode } from "./env";
import { buildModel } from "./compute";
import { todayISO } from "./dates";
import type { Snapshot, TableName } from "./types";

/** Always false on this branch (no demo mode). See lib/env.ts. */
export const isDemo = isDemoMode;

/**
 * The data client. Every table is locked to the public (anon) key, so the server reads and writes with the service role key
 * (server only: this file cannot be imported by a client component). The app checks the signed-in user's role and scope before
 * it calls this. In demo mode it is the in-memory store.
 */
export function getDb(): SupabaseClient {
  return getAdminDb();
}

async function fetchAll<T>(table: TableName): Promise<T[]> {
  const db = getDb();
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select("*").order("id").range(from, from + 999);
    if (error) throw new Error(`Could not read "${table}": ${error.message}. Did you run supabase/schema.sql?`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** People who have an Admin login. They run the system, they are not part of the congregation, so they are left out of every list, count and report. */
async function adminPersonIds(): Promise<Set<string>> {
  try {
    const { data } = await getDb().from("app_users").select("person_id").eq("role", "admin");
    return new Set(((data ?? []) as { person_id: string }[]).map((r) => r.person_id));
  } catch {
    return new Set(); // no app_users table yet (schema.sql not run): nothing to hide
  }
}

/** Everyone with a login except admins (who are removed from the snapshot anyway). They are "system users": managed on the Users screen, not counted in the congregation. */
async function loginPersonIds(): Promise<string[]> {
  try {
    const { data } = await getDb().from("app_users").select("person_id, role");
    return [...new Set(((data ?? []) as { person_id: string; role: string }[]).filter((r) => r.role !== "admin").map((r) => r.person_id))];
  } catch {
    return [];
  }
}

/** A table added later: until its SQL has been run it reads as empty instead of breaking every page. */
async function fetchOptional<T>(table: TableName): Promise<T[]> {
  try { return await fetchAll<T>(table); } catch { return []; }
}

export async function loadSnapshot(): Promise<Snapshot> {
  const [people, groups, departments, services, attendance, follow_ups, contact_logs, role_history, attendance_submissions, attendance_reopens, missed_service_contacts] = await Promise.all([
    fetchAll("people"), fetchAll("groups"), fetchAll("departments"), fetchAll("services"),
    fetchAll("attendance"), fetchAll("follow_ups"), fetchAll("contact_logs"), fetchAll("role_history"),
    fetchAll("attendance_submissions"), fetchAll("attendance_reopens"), fetchAll("missed_service_contacts"),
  ]);
  const admins = await adminPersonIds();
  return { people: admins.size ? people.filter((p) => !admins.has((p as { id: string }).id)) : people, groups, departments, services, attendance, follow_ups, contact_logs, role_history, attendance_submissions, attendance_reopens, missed_service_contacts, follow_up_reopens: await fetchOptional("follow_up_reopens"), login_person_ids: await loginPersonIds() } as Snapshot;
}

/** One computed model per request. */
export const loadModel = cache(async () => buildModel(await loadSnapshot(), todayISO()));
