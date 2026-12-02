"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import type { AppUser } from "./types";
import type { FormState } from "./auth-types";
import { MIN_PASSWORD } from "./auth-types";
import { homeFor, requireUser } from "./auth";
import { isDemoMode, supabaseAnonKey, supabaseUrl } from "./env";
import { DEMO_COOKIE, DEMO_SESSION_HOURS, signDemoSession } from "./demo-session";
import { demoCredById, demoCreds } from "./demo-auth";
import { createSessionClient, getAdminDb } from "./supabase-server";

const BAD_LOGIN = "Incorrect email or password.";
const NO_ACCESS = "This account does not have access to the tracker. Ask a pastor to set you up.";
const DEACTIVATED = "This account has been deactivated. Ask a pastor to reactivate it.";

async function appUserRow(id: string) {
  return (await getAdminDb().from("app_users").select("*").eq("id", id).maybeSingle()).data as AppUser | null;
}

export async function login(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  let home: string;
  try {
    if (isDemoMode) {
      const cred = demoCreds().get(email);
      if (!cred || cred.password !== password) return { error: BAD_LOGIN };
      const row = await appUserRow(cred.id);
      if (!row) return { error: NO_ACCESS };
      if (!row.active) return { error: DEACTIVATED };
      cred.lastLogin = new Date().toISOString();
      (await cookies()).set(DEMO_COOKIE, signDemoSession(cred.id), {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: DEMO_SESSION_HOURS * 3600,
      });
      home = row.must_change_password ? "/change-password" : homeFor(row.role);
    } else {
      const supabase = await createSessionClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) return { error: /banned/i.test(error?.message ?? "") ? DEACTIVATED : BAD_LOGIN };
      const row = await appUserRow(data.user.id);
      if (!row || !row.active) {
        await supabase.auth.signOut();
        return { error: row ? DEACTIVATED : NO_ACCESS };
      }
      home = row.must_change_password ? "/change-password" : homeFor(row.role);
    }
  } catch (e) {
    console.error("Login failed:", e instanceof Error ? e.message : e);
    return { error: "Sign-in is not set up correctly on the server. Check SUPABASE_SERVICE_ROLE_KEY and that schema.sql has been run." };
  }
  redirect(home);
}

export async function logout() {
  if (isDemoMode) (await cookies()).delete(DEMO_COOKIE);
  else await (await createSessionClient()).auth.signOut();
  redirect("/login");
}

/** Change your own password. Needs the current password. */
export async function changePassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser({ allowTemporaryPassword: true }); // the one action a temporary-password user may use
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  if (!current || !next) return { error: "Fill in your current and new password." };
  if (next.length < MIN_PASSWORD) return { error: `The new password must be at least ${MIN_PASSWORD} characters.` };
  if (next !== confirm) return { error: "The new password and its confirmation do not match." };
  if (next === current) return { error: "Choose a password different from the current one." };

  try {
    if (isDemoMode) {
      const cred = demoCredById(user.id);
      if (!cred || cred.password !== current) return { error: "Your current password is not right." };
      cred.password = next;
    } else {
      // Check the current password with a throwaway client so the browser's own session is untouched.
      const probe = createClient(supabaseUrl!, supabaseAnonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await probe.auth.signInWithPassword({ email: user.email, password: current });
      if (error) return { error: "Your current password is not right." };
      const { error: updateError } = await getAdminDb().auth.admin.updateUserById(user.id, { password: next });
      if (updateError) return { error: "Could not change the password. Try again." };
    }
  } catch (e) {
    console.error("Change password failed:", e instanceof Error ? e.message : e);
    return { error: "Could not change the password. Try again." };
  }
  await getAdminDb().from("app_users").update({ must_change_password: false }).eq("id", user.id); // they chose this one: no longer temporary
  if (user.mustChangePassword) redirect(homeFor(user.role));
  return { ok: "Your password has been changed." };
}
