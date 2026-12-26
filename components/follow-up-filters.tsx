"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { field } from "@/components/ui";
import { LinkSpinner, Spinner, useNav } from "@/components/spinner";

type Opt = { value: string; label: string };
export type Params = { tab: string; type: string; leader: string; q: string; group: string; integrated: string }; // integrated: "" (all), "yes" or "no"

const href = (p: Params) => {
  const q = new URLSearchParams({ tab: p.tab });
  if (p.type) q.set("type", p.type);
  if (p.leader) q.set("leader", p.leader);
  if (p.q.trim()) q.set("q", p.q.trim());
  if (p.group) q.set("group", p.group);
  if (p.integrated === "yes" || p.integrated === "no") q.set("integrated", p.integrated);
  return `/follow-ups?${q.toString()}`;
};

/**
 * Four tabs (where a follow-up is in its journey) and one filter row. Filters that do not apply are hidden:
 * a leader has no "person responsible" filter (it is always them), and sees a kind-of-follow-up filter only if more than one kind applies.
 */
export function FollowUpFilters({ params, counts, types, leaders, groups, groupLabel }: {
  params: Params;
  counts: { needs: number; needsOverdue: number; progress: number; closed: number; missed: number | null; missedOverdue: number }; // missed: null = this user has no virtual cell, so no Missed service tab
  types: Opt[];     // responsible group (touchpoint): shown when there is a choice
  leaders: Opt[];   // leader names: full access only
  groups: Opt[];    // the leader's own groups: shown to a leader who leads more than one
  groupLabel: string | null;
}) {
  const router = useNav();
  const [q, setQ] = useState(params.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const go = (next: Partial<Params>) => router.push(href({ ...params, ...next }));
  function onSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.replace(href({ ...params, q: value })), 300);
  }

  const tabs = [
    { key: "needs", label: "Needs first contact", n: counts.needs, badge: counts.needsOverdue },
    { key: "progress", label: "In progress", n: counts.progress, badge: 0 },
    { key: "closed", label: "Closed", n: counts.closed, badge: 0 },
    ...(counts.missed === null ? [] : [{ key: "missed", label: "Missed service", n: counts.missed, badge: counts.missedOverdue }]),
  ];
  const showType = types.length > 1 && params.tab !== "missed"; // the kind of follow-up is a follow-up idea; missed-service items always belong to a virtual cell
  const showLeader = leaders.length > 0;
  const showGroup = groups.length > 1;
  const narrowed = !!(params.type || params.leader || params.q || params.group || params.integrated);
  const ctl = "min-w-[13rem] flex-1";

  return (
    <div className="mb-4 space-y-3">
      <div role="tablist" aria-label="Follow-up stage" className="flex flex-wrap gap-1 border-b border-line">
        {tabs.map((t) => {
          const on = params.tab === t.key;
          return (
            <Link key={t.key} href={href({ ...params, tab: t.key })} role="tab" aria-selected={on}
              className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${on ? "border-brand text-brand" : "border-transparent text-ink-3 hover:text-ink"}`}>
              {t.label}<LinkSpinner />
              <span className="num rounded-full bg-background px-2 py-0.5 text-xs text-ink-2">{t.n}</span>
              {t.badge > 0 && <span className="num rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{t.badge} overdue</span>}
            </Link>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {router.pending && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Spinner /> Loading…</span>}
        {showType && (
          <select aria-label="Kind of follow-up" value={params.type} onChange={(e) => go({ type: e.target.value })} className={`${field} ${ctl}`}>
            <option value="">All kinds of follow-up</option>
            {types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
        {showLeader && (
          <select aria-label="Person responsible" value={params.leader} onChange={(e) => go({ leader: e.target.value })} className={`${field} ${ctl}`}>
            <option value="">Everyone responsible</option>
            {leaders.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
        {showGroup && (
          <select aria-label="Virtual cell or group I lead" value={params.group} onChange={(e) => go({ group: e.target.value })} className={`${field} ${ctl}`}>
            <option value="">All that I lead</option>
            {groups.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
        <select aria-label="Integrated" value={params.integrated} onChange={(e) => go({ integrated: e.target.value })} className={`${field} ${ctl}`}>
          <option value="">All (Integrated or not)</option>
          <option value="yes">Integrated</option>
          <option value="no">Not integrated</option>
        </select>
        <div className="relative min-w-[14rem] flex-[1.4]">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input type="search" value={q} onChange={(e) => onSearch(e.target.value)} placeholder="Search name or phone" aria-label="Search by name or phone" className={`${field} pl-9`} />
        </div>
        {narrowed && <Link href={href({ tab: params.tab, type: "", leader: "", q: "", group: "", integrated: "" })} className="text-sm font-medium text-ink-3 underline hover:text-ink">Clear filters</Link>}
      </div>

      {params.group && groupLabel && !showGroup && (
        <p className="flex items-center gap-2 text-sm text-ink-3">
          Showing only <span className="font-medium text-ink-2">{groupLabel}</span>
          <Link href={href({ ...params, group: "" })} aria-label="Remove the filter" className="inline-flex items-center rounded-full border border-line p-0.5 hover:bg-background"><X size={12} /></Link>
        </p>
      )}
    </div>
  );
}
