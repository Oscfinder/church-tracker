"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { LogIn } from "lucide-react";
import { login } from "@/lib/auth-actions";
import { Brand } from "@/components/brand";
import { btn, field } from "@/components/ui";
import { PasswordInput } from "@/components/password-input";
import { Spinner } from "@/components/spinner";

/** Email and password sign-in. */
export function LoginForm({ notice }: { notice?: string }) {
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

      <form action={action} className="space-y-4 rounded-xl border border-line bg-surface p-6">
        <div>
          <label htmlFor="email" className="mb-1 block text-xs font-medium text-ink-3">Email</label>
          <input id="email" name="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block text-xs font-medium text-ink-3">Password</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{notice}</p>}
        {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
        <button disabled={pending} className={`${btn} w-full`}>{pending ? <Spinner /> : <LogIn size={15} aria-hidden />} {pending ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="text-center text-sm"><Link href="/forgot-password" className="font-medium text-ink-3 hover:text-ink">Forgot your password?</Link></p>
    </div>
  );
}
