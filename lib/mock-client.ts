import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildSeed } from "./seed";
import { demoAppUsers } from "./demo-auth";
import { todayISO } from "./dates";
import type { Snapshot } from "./types";

// Minimal in-memory stand-in for the supabase-js query builder (demo mode only).
// Supports exactly what the app uses: select/insert/update/delete + eq/in/order/range/single.

type Row = Record<string, unknown>;
const g = globalThis as unknown as { __churchMock?: Snapshot };

function store(): Record<string, Row[]> {
  g.__churchMock ??= buildSeed(todayISO());
  const s = g.__churchMock as unknown as Record<string, Row[]>;
  s.app_users ??= demoAppUsers(g.__churchMock) as unknown as Row[]; // logins for demo mode (not part of the sample-data snapshot)
  return s;
}

class Query implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private payload: Row | Row[] | null = null;
  private filters: ((r: Row) => boolean)[] = [];
  private ord: { col: string; asc: boolean } | null = null;
  private rng: [number, number] | null = null;
  private one: "single" | "maybe" | null = null;
  constructor(private table: string) {}

  select() { return this; }
  insert(p: Row | Row[]) { this.op = "insert"; this.payload = p; return this; }
  update(p: Row) { this.op = "update"; this.payload = p; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ord = { col, asc: o?.ascending !== false }; return this; }
  range(a: number, b: number) { this.rng = [a, b]; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  then<A, B>(ok?: ((v: { data: unknown; error: { message: string } | null }) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve(this.exec()).then(ok, bad);
  }

  private exec() {
    const rows = (store()[this.table] ??= []);
    const match = (r: Row) => this.filters.every((f) => f(r));
    let out: Row[] = [];
    if (this.op === "insert") {
      const list = Array.isArray(this.payload) ? this.payload : [this.payload as Row];
      for (const p of list) {
        const row: Row = { id: randomUUID(), created_at: new Date().toISOString(), ...p };
        if (this.table === "services") row.type ??= "Sunday Service";
        if (this.table === "people") { // the same defaults as the people table in schema.sql
          row.surname ??= ""; row.first_name ??= ""; row.decisions ??= [];
          for (const c of ["branch", "age_group", "occupation", "how_heard", "how_heard_other", "born_again", "birth_day", "birth_month", "birth_year"]) row[c] ??= null;
        }
        if (this.table === "follow_ups") { row.status ??= "pending"; row.integrated_at ??= null; row.group_id ??= null; }
        rows.push(row);
        out.push(row);
      }
    } else if (this.op === "update") {
      for (const r of rows) if (match(r)) { Object.assign(r, this.payload); out.push(r); }
    } else if (this.op === "delete") {
      const keep = rows.filter((r) => !match(r));
      out = rows.filter(match);
      rows.length = 0; rows.push(...keep);
    } else {
      out = rows.filter(match);
      if (this.ord) {
        const { col, asc } = this.ord;
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
      }
      if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
    }
    if (this.one) {
      if (!out[0] && this.one === "single") return { data: null, error: { message: "No rows found" } };
      return { data: out[0] ?? null, error: null };
    }
    return { data: out.map((r) => ({ ...r })), error: null };
  }
}

export const mockClient = { from: (t: string) => new Query(t) } as unknown as SupabaseClient;
