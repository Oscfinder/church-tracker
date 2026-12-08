"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { requestPasswordReset } from "@/lib/password-reset-actions";
import { btn, field } from "@/components/ui";
import { Spinner } from "@/components/spinner";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});
  return (
    <div className="w-full max-w-md space-y-5">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Forgot your password?</h1>
        <p className="mt-1 text-sm text-ink-3">Enter the email you sign in with and we will send you a link to choose a new one.</p>
      </div>

      <form action={action} className="space-y-4 rounded-xl border border-line bg-surface p-6">
        <div>
          <label htmlFor="email" className="mb-1 block text-xs font-medium text-ink-3">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required className={field} />
        </div>
        {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
        {state.ok && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{state.ok}</p>}
        {state.link && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-semibold">Demo mode: no email is sent.</p>
            <p className="mt-0.5 text-xs">The email would contain this link:</p>
            <a href={state.link} className="mt-1 block break-all text-xs font-medium underline">{state.link}</a>
          </div>
        )}
        <button disabled={pending} className={`${btn} w-full`}>{pending ? <Spinner /> : <Mail size={15} aria-hidden />} {pending ? "Sending…" : "Send reset link"}</button>
      </form>
      <p className="text-center text-sm"><Link href="/login" className="inline-flex items-center gap-1 font-medium text-ink-3 hover:text-ink"><ArrowLeft size={14} /> Back to sign in</Link></p>
    </div>
  );
}
