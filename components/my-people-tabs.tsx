"use client";

import Link from "next/link";
import { field } from "@/components/ui";
import { LinkSpinner, Spinner, useNav } from "@/components/spinner";

export type TabDef = { key: string; label: string; n: number; badge?: number };

const href = (tab: string, cell: string) => {
  const q = new URLSearchParams({ tab });
  if (cell) q.set("cell", cell);
  return `/my-people?${q.toString()}`;
};

/**
 * The tab bar of My people: one tab visible at a time, each with its count (the selected tab and virtual cell live in the address, so a refresh or a shared link
 * keeps them). On a phone the tabs scroll sideways. A leader of several virtual cells also gets a "Virtual cell" dropdown that filters every tab.
 * The grey line under the bar explains the selected tab only.
 */
export function MyPeopleTabs({ tabs, tab, cell, cells, help }: { tabs: TabDef[]; tab: string; cell: string; cells: { id: string; name: string }[]; help: string }) {
  const nav = useNav();
  return (
    <div className="mb-4">
      {cells.length > 1 && (
        <div className="mb-3 flex items-center gap-2">
          <label htmlFor="mp_cell" className="text-sm text-ink-2">Virtual cell:</label>
          <select id="mp_cell" value={cell} onChange={(e) => nav.push(href(tab, e.target.value))} className={`${field} !w-56`}>
            <option value="">All</option>
            {cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {nav.pending && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Spinner /> Loading…</span>}
        </div>
      )}
      <div role="tablist" aria-label="My people" className="flex flex-nowrap gap-1 overflow-x-auto whitespace-nowrap border-b border-line">
        {tabs.map((t) => {
          const on = t.key === tab;
          return (
            <Link key={t.key} href={href(t.key, cell)} role="tab" aria-selected={on}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${on ? "border-brand text-brand" : "border-transparent text-ink-3 hover:text-ink"}`}>
              {t.label}<LinkSpinner />
              <span className="num rounded-full bg-background px-2 py-0.5 text-xs text-ink-2">{t.n}</span>
              {!!t.badge && <span className="num rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{t.badge} overdue</span>}
            </Link>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-ink-3">{help}</p>
    </div>
  );
}
