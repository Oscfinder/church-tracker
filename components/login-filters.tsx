"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { field } from "@/components/ui";
import { Spinner, useNav } from "@/components/spinner";

type Opt = { value: string; label: string };
export type LoginParams = { role: string; q: string };

const href = (p: LoginParams) => {
  const q = new URLSearchParams();
  if (p.role) q.set("role", p.role);
  if (p.q.trim()) q.set("q", p.q.trim());
  const s = q.toString();
  return s ? `/users?${s}` : "/users";
};

/** The filters of the Logins tab: Role and a search for name or email. They live in the address, so a refresh or a shared link keeps them. */
export function LoginFilters({ params, roles }: { params: LoginParams; roles: Opt[] }) {
  const router = useNav();
  const [q, setQ] = useState(params.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function onSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.replace(href({ ...params, q: value })), 300);
  }
  const narrowed = !!(params.role || params.q);
  return (
    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
      <select aria-label="Role" value={params.role} onChange={(e) => router.push(href({ ...params, role: e.target.value }))} className={`${field} sm:w-60`}>
        <option value="">All roles</option>
        {roles.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <div className="relative min-w-[12rem] flex-1 sm:max-w-sm">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
        <input type="search" value={q} onChange={(e) => onSearch(e.target.value)} placeholder="Search name or email" aria-label="Search by name or email" className={`${field} pl-9`} />
      </div>
      {narrowed && <Link href="/users" className="text-sm font-medium text-ink-3 underline hover:text-ink">Clear filters</Link>}
      <span role="status" aria-label={router.pending ? "Loading" : undefined} className="inline-flex size-5 shrink-0 items-center justify-center text-ink-3 sm:ml-auto">{router.pending && <Spinner />}</span>
    </div>
  );
}
