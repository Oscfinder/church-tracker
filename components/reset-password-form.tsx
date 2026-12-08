"use client";

import { useActionState } from "react";
import { resetPasswordWithToken } from "@/lib/password-reset-actions";
import { MIN_PASSWORD } from "@/lib/auth-types";
import { btn } from "@/components/ui";
import { PasswordInput } from "@/components/password-input";
import { Spinner } from "@/components/spinner";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordWithToken, {});
  return (
    <form action={action} className="space-y-4 rounded-xl border border-line bg-surface p-6">
      <input type="hidden" name="token" value={token} />
      <div>
        <label htmlFor="password" className="mb-1 block text-xs font-medium text-ink-3">New password</label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={MIN_PASSWORD} />
        <p className="mt-1 text-xs text-ink-3">At least {MIN_PASSWORD} characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="mb-1 block text-xs font-medium text-ink-3">Confirm new password</label>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <button disabled={pending} className={`${btn} w-full`}>{pending ? <><Spinner /> Saving…</> : "Set new password"}</button>
    </form>
  );
}
