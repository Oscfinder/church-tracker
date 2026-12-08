"use client";

import { useActionState } from "react";
import { changePassword } from "@/lib/auth-actions";
import { MIN_PASSWORD } from "@/lib/auth-types";
import { btn } from "@/components/ui";
import { PasswordInput } from "@/components/password-input";
import { Spinner } from "@/components/spinner";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  return (
    <form action={action} className="max-w-md space-y-4 rounded-xl border border-line bg-surface p-6">
      <div>
        <label htmlFor="current" className="mb-1 block text-xs font-medium text-ink-3">Current password</label>
        <PasswordInput id="current" name="current" autoComplete="current-password" required />
      </div>
      <div>
        <label htmlFor="next" className="mb-1 block text-xs font-medium text-ink-3">New password</label>
        <PasswordInput id="next" name="next" autoComplete="new-password" required minLength={MIN_PASSWORD} />
        <p className="mt-1 text-xs text-ink-3">At least {MIN_PASSWORD} characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="mb-1 block text-xs font-medium text-ink-3">Confirm new password</label>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" required />
      </div>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      {state.ok && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{state.ok}</p>}
      <button disabled={pending} className={btn}>{pending ? <><Spinner /> Saving…</> : "Change password"}</button>
    </form>
  );
}
