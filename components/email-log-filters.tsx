"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { field } from "@/components/ui";
import { Spinner, useNav } from "@/components/spinner";

type Opt = { value: string; label: string };
export type EmailParams = { type: string; status: string; q: string };

const href = (p: EmailParams) => {
  const q = new URLSearchParams({ tab: "emails" });
  if (p.type) q.set("type", p.type);
  if (p.status) q.set("status", p.status);
  if (p.q.trim()) q.set("q", p.q.trim());
  return `/users?${q.toString()}`;
};

/** The filters of the Email log tab: Type, Status and a search for the recipient. They live in the address, like the tab. */
export function EmailLogFilters({ params, types, statuses }: { params: EmailParams; types: Opt[]; statuses: Opt[] }) {
  const router = useNav();
  const [q, setQ] = useState(params.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const go = (next: Partial<EmailParams>) => router.push(href({ ...params, ...next }));
  function onSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.replace(href({ ...params, q: value })), 300);
  }
  const narrowed = !!(params.type || params.status || params.q);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      {router.pending && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Spinner /> Loading…</span>}
      <select aria-label="Type of email" value={params.type} onChange={(e) => go({ type: e.target.value })} className={`${field} min-w-[11rem] flex-1 sm:max-w-[14rem]`}>
        <option value="">All types</option>
        {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <select aria-label="Status of email" value={params.status} onChange={(e) => go({ status: e.target.value })} className={`${field} min-w-[9rem] flex-1 sm:max-w-[11rem]`}>
        <option value="">All statuses</option>
        {statuses.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <div className="relative min-w-[12rem] flex-[1.4]">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
        <input type="search" value={q} onChange={(e) => onSearch(e.target.value)} placeholder="Search recipient" aria-label="Search by recipient name or email" className={`${field} pl-9`} />
      </div>
      {narrowed && <Link href="/users?tab=emails" className="text-sm font-medium text-ink-3 underline hover:text-ink">Clear filters</Link>}
    </div>
  );
}
