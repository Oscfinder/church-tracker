"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { LogIn } from "lucide-react";
import { login } from "@/lib/auth-actions";
import { Brand } from "@/components/brand";
import { btn, field } from "@/components/ui";

export type DemoAccount = { email: string; label: string; note: string };

/** Email and password sign-in. In demo mode it also lists the demo accounts so they can be filled in with one click. */
export function LoginForm({ demo, notice }: { demo: { accounts: DemoAccount[]; password: string } | null; notice?: string }) {
  const [state, action, pending] = useActionState(login, {});
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <div className="w-full max-w-md space-y-5">
      <div className="text-center">
        <div className="mb-3"><Brand size="lg" /></div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Growth Tracker</h1>
        <p className="mt-1 text-sm text-ink-3">Sign in to continue</p>
      </div>

      {demo && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Demo mode: no Supabase keys, so these sample accounts work.</p>
          <p className="mt-0.5 text-xs">Every demo account uses the password <code className="rounded bg-amber-100 px-1 font-semibold">{demo.password}</code>. Click one to fill in the form.</p>
          <ul className="mt-3 divide-y divide-amber-200 rounded-lg border border-amber-200 bg-white/60">
            {demo.accounts.map((a) => (
              <li key={a.email} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <div className="font-medium">{a.label} <span className="font-normal text-amber-800">&middot; {a.email}</span></div>
                  <div className="text-xs text-amber-800">{a.note}</div>
                </div>
                <button type="button" onClick={() => { setEmail(a.email); setPassword(demo.password); }}
                  className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-amber-100">Use</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form action={action} className="space-y-4 rounded-xl border border-line bg-surface p-6">
        <div>
          <label htmlFor="email" className="mb-1 block text-xs font-medium text-ink-3">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-xs font-medium text-ink-3">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </div>
        {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{notice}</p>}
        {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
        <button disabled={pending} className={`${btn} w-full`}><LogIn size={15} aria-hidden /> {pending ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="text-center text-sm"><Link href="/forgot-password" className="font-medium text-ink-3 hover:text-ink">Forgot your password?</Link></p>
    </div>
  );
}
