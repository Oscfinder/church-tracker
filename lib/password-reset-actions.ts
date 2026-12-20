"use server";

import { redirect } from "next/navigation";
import type { AppUser } from "./types";
import type { FormState } from "./auth-types";
import { EMAIL_PATTERN, MIN_PASSWORD } from "./auth-types";
import { isDemoMode } from "./env";
import { demoCredById, demoCreds } from "./demo-auth";
import { passwordResetMessage } from "./email-core";
import { emailConfig, newBatch, sendEmail } from "./email";
import { checkResetToken, consumeResetToken, createResetToken, RESET_MINUTES } from "./password-reset";
import { getAdminDb } from "./supabase-server";
import { findAuthUserIdByEmail } from "./users";

// "Forgot password". These two actions are PUBLIC on purpose (nobody is signed in), so they are careful instead of role-checked:
// they never reveal whether an email has an account, they are rate limited, and the reset link is single-use, expires, and is
// stored only as a hash.

const SAME_ANSWER = `If that email belongs to an account, we have sent a link to choose a new password. It works once and expires in ${RESET_MINUTES} minutes.`;

export async function requestPasswordReset(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) return { error: "Enter a valid email address." };

  const cfg = emailConfig();
  // About the server, not about any account, so it is safe to say: nothing can be sent.
  if (!cfg.demo && !cfg.apiKey) return { error: "Password reset emails are not set up on this server. Ask a pastor to reset your password from the Users screen." };

  try {
    const db = getAdminDb();
    const userId = isDemoMode ? demoCreds().get(email)?.id ?? null : await findAuthUserIdByEmail(email);
    if (!userId) return { ok: SAME_ANSWER };
    const row = (await db.from("app_users").select("*").eq("id", userId).maybeSingle()).data as AppUser | null;
    if (!row || !row.active) return { ok: SAME_ANSWER }; // a deactivated person cannot reset their way back in
    const token = await createResetToken(userId);
    if (!token) return { ok: SAME_ANSWER }; // asked too often: say nothing different

    const person = (await db.from("people").select("*").eq("id", row.person_id).maybeSingle()).data as { full_name: string } | null;
    const url = `${cfg.appUrl.replace(/\/+$/, "")}/reset-password?token=${token}`;
    await sendEmail({
      batch: newBatch(), type: "password_reset", to: email, recipientName: person?.full_name ?? null,
      message: passwordResetMessage({ name: person?.full_name ?? "there", url, minutes: RESET_MINUTES, appUrl: cfg.appUrl }), personId: row.person_id,
    });
    // Demo mode sends nothing, so the link is shown on screen to let the flow be tried. A real server never shows it.
    return cfg.demo ? { ok: SAME_ANSWER, link: url } : { ok: SAME_ANSWER };
  } catch (e) {
    console.error("Password reset request failed:", e instanceof Error ? e.message : e);
    return { ok: SAME_ANSWER }; // do not reveal a problem that depends on the account
  }
}

export async function resetPasswordWithToken(_prev: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("token") ?? "");
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  const INVALID = "This link is not valid any more. Ask for a new one.";

  if (!(await checkResetToken(token))) return { error: INVALID };
  // Check the password first, so a typo does not use the link up.
  if (password.length < MIN_PASSWORD) return { error: `The new password must be at least ${MIN_PASSWORD} characters.` };
  if (password !== confirm) return { error: "The new password and its confirmation do not match." };

  const userId = await consumeResetToken(token);
  if (!userId) return { error: INVALID };
  try {
    const admin = getAdminDb();
    if (isDemoMode) {
      const cred = demoCredById(userId);
      if (!cred) return { error: INVALID };
      cred.password = password;
    } else {
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) return { error: "Could not change the password. Ask for a new link and try again." };
    }
    await admin.from("app_users").update({ must_change_password: false }).eq("id", userId); // they chose this one themselves
  } catch (e) {
    console.error("Password reset failed:", e instanceof Error ? e.message : e);
    return { error: "Could not change the password. Ask for a new link and try again." };
  }
  redirect("/login?reset=1");
}
