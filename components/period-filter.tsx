"use client";

import { useState } from "react";
import { Spinner, useNav } from "@/components/spinner";
import { CalendarRange } from "lucide-react";
import { btn, field } from "@/components/ui";

type Option = { key: string; label: string };

/**
 * Left: a Period dropdown of presets (applies at once). Right: a separate Custom range with From / To dates and Apply.
 * The date boxes always show the period being viewed, so they never contradict the selection.
 * Used by Reports and Oversight: `basePath` is the page, `extra` keeps that page's other filters in the address.
 */
export function PeriodFilter({ options, current, from, to, max, basePath = "/reports", extra = {} }: {
  options: Option[]; current: string; from: string; to: string; max: string; basePath?: string; extra?: Record<string, string>;
}) {
  const router = useNav();
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const isCustom = current === "custom";
  const invalid = !start || !end || start > end;
  const url = (p: Record<string, string>) => `${basePath}?${new URLSearchParams({ ...extra, ...p }).toString()}`;

  function apply(e: React.FormEvent) {
    e.preventDefault();
    if (!invalid) router.push(url({ range: "custom", from: start, to: end }));
  }

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        <label htmlFor="period" className="mb-1 flex items-center gap-1 text-xs font-medium text-ink-3"><CalendarRange size={12} aria-hidden /> Period</label>
        <select id="period" value={current} onChange={(e) => router.push(url({ range: e.target.value }))} className={`${field} !w-44`}>
          {isCustom && <option value="custom" disabled hidden>Custom range</option>}
          {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </div>

      <form onSubmit={apply} className="flex flex-wrap items-end gap-3" aria-label="Custom date range">
        <div>
          <label htmlFor="from" className="mb-1 block text-xs font-medium text-ink-3">Custom range: From</label>
          <input id="from" type="date" value={start} max={max} onChange={(e) => setStart(e.target.value)} className={`${field} !w-auto`} />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-xs font-medium text-ink-3">To</label>
          <input id="to" type="date" value={end} max={max} onChange={(e) => setEnd(e.target.value)} className={`${field} !w-auto`} />
        </div>
        <button className={btn} disabled={invalid || router.pending}>{router.pending ? <><Spinner /> Loading…</> : "Apply"}</button>
        {start && end && start > end && <p className="basis-full text-xs font-medium text-amber-800">The From date must be on or before the To date.</p>}
      </form>
    </div>
  );
}
