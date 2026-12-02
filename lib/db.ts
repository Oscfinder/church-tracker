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

export async function loadSnapshot(): Promise<Snapshot> {
  const [people, groups, departments, services, attendance, follow_ups, contact_logs, role_history, attendance_submissions, attendance_reopens, missed_service_contacts] = await Promise.all([
    fetchAll("people"), fetchAll("groups"), fetchAll("departments"), fetchAll("services"),
    fetchAll("attendance"), fetchAll("follow_ups"), fetchAll("contact_logs"), fetchAll("role_history"),
    fetchAll("attendance_submissions"), fetchAll("attendance_reopens"), fetchAll("missed_service_contacts"),
  ]);
  return { people, groups, departments, services, attendance, follow_ups, contact_logs, role_history, attendance_submissions, attendance_reopens, missed_service_contacts } as Snapshot;
}

/** One computed model per request. */
export const loadModel = cache(async () => buildModel(await loadSnapshot(), todayISO()));
