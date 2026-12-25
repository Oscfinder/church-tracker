"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Spinner, useNav } from "@/components/spinner";
import { Search } from "lucide-react";
import { field } from "@/components/ui";

export type OversightParams = { range: string; from: string; to: string; type: string; q: string };

const url = (basePath: string, p: OversightParams) => {
  const q = new URLSearchParams();
  if (p.range) q.set("range", p.range);
  if (p.range === "custom") { if (p.from) q.set("from", p.from); if (p.to) q.set("to", p.to); }
  if (p.type) q.set("type", p.type);
  if (p.q.trim()) q.set("q", p.q.trim());
  const s = q.toString();
  return s ? `${basePath}?${s}` : basePath;
};

/** Type of virtual cell or group, and leader search. Both stay in the address along with the period, so a filtered view can be bookmarked or shared. */
export function OversightFilters({ params, types, leaders = [], basePath = "/oversight" }: { params: OversightParams; types: { value: string; label: string }[]; leaders?: { name: string; label: string }[]; basePath?: string }) {
  const router = useNav();
  const [q, setQ] = useState(params.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const narrowed = !!(params.type || params.q);

  function onSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.replace(url(basePath, { ...params, q: value })), 300);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {router.pending && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Spinner /> Loading…</span>}
      <select aria-label="Type of virtual cell or group" value={params.type} onChange={(e) => router.push(url(basePath, { ...params, type: e.target.value }))} className={`${field} min-w-[13rem] flex-1`}>
        <option value="">All types</option>
        {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <div className="relative min-w-[14rem] flex-[1.4]">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
        <input type="search" value={q} onChange={(e) => onSearch(e.target.value)} list="oversight-leaders" placeholder="Search a leader" aria-label="Search a leader" className={`${field} pl-9`} />
        {/* Suggestions show the leader and their units, "Bayo Adekunle - Cell 1, Home Cell 2"; choosing one fills in the name. */}
        <datalist id="oversight-leaders">{leaders.map((l) => <option key={l.name} value={l.name} label={l.label} />)}</datalist>
      </div>
      {narrowed && <Link href={url(basePath, { ...params, type: "", q: "" })} className="text-sm font-medium text-ink-3 underline hover:text-ink">Clear filters</Link>}
    </div>
  );
}
