// Generates supabase/seed.sql (sample data) relative to today's date.
//   npx tsx scripts/gen-seed.ts
import { writeFileSync } from "node:fs";
import { buildSeed } from "../lib/seed";
import { todayISO } from "../lib/dates";

const s = buildSeed(todayISO());
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
// Arrays (the decisions) become Postgres array literals, booleans stay booleans.
const q = (v: unknown): string =>
  v === null || v === undefined ? "null"
  : typeof v === "boolean" ? String(v)
  : Array.isArray(v) ? lit(`{${v.map((x) => `"${String(x).replace(/(["\\])/g, "\\$1")}"`).join(",")}}`)
  : lit(String(v));
function ins(table: string, cols: string[], rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const vals = rows.map((r) => `(${cols.map((c) => q(r[c])).join(", ")})`).join(",\n  ");
  return `insert into ${table} (${cols.join(", ")}) values\n  ${vals}\non conflict do nothing;\n\n`;
}
let sql = "-- Sample data (generated). Run AFTER schema.sql. Safe to re-run.\n\n";
sql += ins("departments", ["id", "name"], s.departments);
sql += ins("groups", ["id", "name", "kind", "leader_name"], s.groups);
sql += ins("people", ["id", "full_name", "surname", "first_name", "phone", "email", "address", "gender", "marital_status", "branch", "age_group", "occupation", "how_heard", "how_heard_other", "born_again", "decisions", "birth_day", "birth_month", "birth_year", "role", "department_id", "interest_department_id", "cell_id", "group_id", "home_cell_id", "first_visit_date", "created_at"], s.people);
// groups.leader_id references people, so it is set once the people rows exist
for (const g of s.groups.filter((x) => x.leader_id)) sql += `update groups set leader_id = ${q(g.leader_id)} where id = ${q(g.id)};\n`;
sql += "\n";
sql += ins("role_history", ["id", "person_id", "from_role", "to_role", "changed_at"], s.role_history);
sql += ins("services", ["id", "service_date", "type"], s.services);
sql += ins("attendance", ["id", "person_id", "service_id"], s.attendance);
sql += ins("follow_ups", ["id", "person_id", "touchpoint", "group_id", "status", "created_at", "integrated_at"], s.follow_ups);
// "Submit attendance" and "Missed service" demo rows (submitted_by / logged_by point at logins, which only exist in demo mode, so they are left empty here)
sql += ins("attendance_submissions", ["id", "cell_id", "service_id", "submitted_by_name", "submitted_at", "on_behalf", "on_behalf_for_name"], s.attendance_submissions);
sql += ins("missed_service_contacts", ["id", "person_id", "cell_id", "service_id", "method", "note", "created_at"], s.missed_service_contacts);
sql += ins("contact_logs", ["id", "follow_up_id", "method", "note", "created_at"], s.contact_logs);
writeFileSync("supabase/seed.sql", sql);
console.log(`seed.sql written: ${s.people.length} people, ${s.attendance.length} attendance rows, ${s.follow_ups.length} follow-ups`);
