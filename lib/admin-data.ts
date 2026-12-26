import "server-only";
import { getDb } from "./db";

// Small read helpers for the Admin settings screens and the Admin delete / reset actions. Admin only: callers check the role first.

type Db = ReturnType<typeof getDb>;
const CHUNK = 100;

/** Every row of a table (the API returns at most 1000 at a time). */
export async function allRows<T = Record<string, unknown>>(table: string, db: Db = getDb()): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select("*").order("id").range(from, from + 999);
    if (error) throw new Error(`Could not read "${table}": ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Rows of `table` where `column` is one of `ids` (chunked so the address stays short). */
export async function rowsIn<T = Record<string, unknown>>(table: string, column: string, ids: string[], db: Db = getDb()): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await db.from(table).select("*").in(column, ids.slice(i, i + CHUNK));
    if (error) throw new Error(`Could not read "${table}": ${error.message}`);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

export const countIn = async (table: string, column: string, ids: string[], db: Db = getDb()) => (await rowsIn(table, column, ids, db)).length;

/** Write one row to audit_log. Used for things the SQL functions do not log themselves (a login delete, the backup download). */
export async function writeAudit(a: { by: string; byName: string; action: string; targetType: string; targetId?: string | null; targetName?: string | null; detail?: unknown }, db: Db = getDb()): Promise<void> {
  const { error } = await db.from("audit_log").insert({ by_user: a.by, by_name: a.byName, action: a.action, target_type: a.targetType, target_id: a.targetId ?? null, target_name: a.targetName ?? null, detail: a.detail ?? null });
  if (error) throw new Error(`Could not write the audit log: ${error.message}`);
}
