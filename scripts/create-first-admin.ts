// Creates the first admin login, for a project that uses real Supabase (not demo mode).
//
//   1. Run supabase/schema.sql in the Supabase SQL editor (it creates the app_users table).
//   2. Put these in .env.local (see .env.example):
//        NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//        FIRST_ADMIN_EMAIL, FIRST_ADMIN_PASSWORD, FIRST_ADMIN_NAME
//      optional: FIRST_ADMIN_PERSON_ID (use an existing person), FIRST_ADMIN_GENDER (male|female), FIRST_ADMIN_MARITAL (single|married|widowed|divorced)
//   3. npx tsx scripts/create-first-admin.ts
//
// It stops if a pastor login already exists, so running it twice does nothing. Remove FIRST_ADMIN_PASSWORD from the
// file afterwards and change the password from the sidebar after your first login.
import { createClient } from "@supabase/supabase-js";
import { makeFullName, splitFullName } from "../lib/person-info";

for (const f of [".env.local", ".env"]) { try { process.loadEnvFile(f); } catch { /* not there: the variables may be set in the shell, or in the other file */ } }

const env = (k: string) => (process.env[k] ?? "").trim();
const url = env("NEXT_PUBLIC_SUPABASE_URL");
const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
const email = env("FIRST_ADMIN_EMAIL").toLowerCase();
const password = env("FIRST_ADMIN_PASSWORD");
const name = env("FIRST_ADMIN_NAME");
const personIdFromEnv = env("FIRST_ADMIN_PERSON_ID");
const split = splitFullName(name);

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

const missing = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "FIRST_ADMIN_EMAIL", "FIRST_ADMIN_PASSWORD"].filter((k) => !env(k));
if (!personIdFromEnv && !name) missing.push("FIRST_ADMIN_NAME (or FIRST_ADMIN_PERSON_ID)");
if (missing.length) fail(`Missing environment variables:\n  - ${missing.join("\n  - ")}\nAdd them to .env.local (see .env.example) and run this again.`);
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("FIRST_ADMIN_EMAIL is not a valid email address.");
if (password.length < 8) fail("FIRST_ADMIN_PASSWORD must be at least 8 characters.");

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function main() {
  const { data: existing, error: existingError } = await db.from("app_users").select("id").in("role", ["admin", "pastor"]).limit(1);
  if (existingError) fail(`Could not read app_users: ${existingError.message}\nHave you run supabase/schema.sql?`);
  if (existing?.length) fail("An admin or pastor login already exists, so nothing was changed. Use the Users screen to add more logins.");

  // The person this login belongs to: an existing one, or a new pastor record.
  let personId = personIdFromEnv;
  let createdPerson = false;
  if (personId) {
    const { data, error } = await db.from("people").select("id").eq("id", personId).maybeSingle();
    if (error || !data) fail(`FIRST_ADMIN_PERSON_ID ${personId} was not found in people.`);
    await db.from("people").update({ email }).eq("id", personId);
  } else {
    const { data, error } = await db.from("people").insert({
      full_name: makeFullName(split.first_name, split.surname), // "First Surname"; the last word of FIRST_ADMIN_NAME is the surname
      surname: split.surname,
      first_name: split.first_name,
      email,
      gender: env("FIRST_ADMIN_GENDER") === "female" ? "female" : "male",
      marital_status: ["single", "widowed", "divorced"].includes(env("FIRST_ADMIN_MARITAL")) ? env("FIRST_ADMIN_MARITAL") : "married",
      role: "member", // the admin runs the system: not a pastor, and left out of the church lists
      first_visit_date: new Date().toISOString().slice(0, 10),
    }).select("id").single();
    if (error || !data) fail(`Could not create the person: ${error?.message}`);
    personId = data.id;
    createdPerson = true;
    await db.from("role_history").insert({ person_id: personId, from_role: null, to_role: "member", changed_at: new Date().toISOString() });
  }

  const undo = async () => { if (createdPerson) await db.from("people").delete().eq("id", personId); };

  const { data: created, error: authError } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (authError || !created.user) { await undo(); fail(`Could not create the login: ${authError?.message}`); }

  const { error: rowError } = await db.from("app_users").insert({ id: created.user.id, person_id: personId, role: "admin", active: true, must_change_password: true });
  if (rowError) {
    await db.auth.admin.deleteUser(created.user.id);
    await undo();
    fail(`Could not save the login record: ${rowError.message}`);
  }

  console.log(`\nCreated the first admin login for ${email}.\nSign in at /login: you will be asked to choose a new password straight away. Then remove FIRST_ADMIN_PASSWORD from .env.local.\n`);
}

main().catch((e) => fail(`Unexpected error: ${e instanceof Error ? e.message : String(e)}`));
