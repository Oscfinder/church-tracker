"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { ChevronDown, Search } from "lucide-react";
import { ReopenAttendanceButton, SubmitAttendanceButton } from "@/components/attendance-submit";
import { field } from "@/components/ui";

// The Check-in "who has submitted attendance" panel. Only the layout lives here: submitting, locking, re-opening and who may do what are
// unchanged (the buttons are the same components and the same server actions as before).

export type PanelRow = {
  id: string;
  name: string;
  kind: "cell" | "home_cell";
  leader: string | null;
  here: number; // present at this service
  total: number; // people in the cell
  sub: { by: string; at: string; onBehalf: boolean; forName: string | null } | null; // at: the date and time, already formatted
  reopen: { by: string; at: string; reason: string | null } | null; // the last re-open (shown to full access only)
};

const submittedText = (s: NonNullable<PanelRow["sub"]>) => `Submitted by ${s.by}${s.onBehalf ? ` on behalf of ${s.forName ?? "the leader"}` : ""}, ${s.at}`;
type Filter = "not" | "done" | "all";

/** What goes in the Action column / the end of a bar: Submit (or Submit for leader), Re-open, or Read-only. */
function Action({ row, serviceId, full }: { row: PanelRow; serviceId: string; full: boolean }) {
  if (row.sub) return full ? <ReopenAttendanceButton cellId={row.id} serviceId={serviceId} cellName={row.name} /> : <span className="text-xs text-ink-3">Read-only</span>;
  return <SubmitAttendanceButton cellId={row.id} serviceId={serviceId} cellName={row.name} forLeader={full ? row.leader ?? null : undefined} />;
}

const KIND = { cell: "Virtual cell", home_cell: "Home cell" } as const;

/**
 * A slim bar per cell, for a leader who leads one or two: the cell, "3 of 5 present", and Submit attendance. When it is submitted it says who and when,
 * and stays read-only.
 */
export function LeaderBars({ rows, serviceId }: { rows: PanelRow[]; serviceId: string }) {
  return (
    <div className="mb-5 space-y-2">
      {rows.map((r) => (
        <div key={r.id} role="group" aria-label={`${r.name} attendance`} data-cell={r.name} data-status={r.sub ? "submitted" : "not_submitted"}
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm">
          <div className="min-w-0">
            <span className="font-medium text-ink">{r.name}</span>
            <span className="num ml-2 text-xs text-ink-3">{r.here} of {r.total} present</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {r.sub ? (
              <>
                <span className="inline-block rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-900">{submittedText(r.sub)}</span>
                <span className="text-xs text-ink-3">Read-only</span>
              </>
            ) : <Action row={r} serviceId={serviceId} full={false} />}
          </div>
        </div>
      ))}
    </div>
  );
}

// the five columns from the tablet size up; on a phone each row stacks
const COLS = "md:grid-cols-[minmax(7rem,1fr)_minmax(7rem,1fr)_4.5rem_minmax(0,2.2fr)_auto]";

/**
 * Collapsed by default: one line with the title, "3 of 12 cells submitted", a small progress bar and an arrow. Open (and remembered per user in this
 * browser): a segmented filter (All, Not submitted, Submitted, each with its count; it starts on Not submitted), a small search for a cell or leader,
 * and a compact list that scrolls inside the panel (about 320px) so it never pushes the attendance list off the screen.
 * Every row is in the page whether or not it is shown (hidden rows are just not displayed).
 */
export function SubmissionPanel({ rows, serviceId, mode, userKey, title }: { rows: PanelRow[]; serviceId: string; mode: "full" | "leader"; userKey: string; title: string }) {
  const full = mode === "full";
  const bodyId = useId();
  const [chosen, setChosen] = useState<boolean | null>(null); // set once they open or close it in this visit
  const [filter, setFilter] = useState<Filter>("not");
  const [q, setQ] = useState("");
  const storageKey = `checkin-submissions-open:${userKey}`;

  // Remember open or closed for this user (in this browser). The server always renders it closed; in the browser it opens if they left it open.
  const remembered = useSyncExternalStore(
    (notify) => { window.addEventListener("storage", notify); return () => window.removeEventListener("storage", notify); },
    () => { try { return window.localStorage.getItem(storageKey) === "1"; } catch { return false; } },
    () => false,
  );
  const open = chosen ?? remembered;
  function toggle() {
    const next = !open;
    setChosen(next);
    try { window.localStorage.setItem(storageKey, next ? "1" : "0"); } catch { /* storage may be unavailable: it still works for this visit */ }
  }

  const done = rows.filter((r) => r.sub).length;
  const counts = { all: rows.length, not: rows.length - done, done };
  const t = q.trim().toLowerCase();
  const shown = (r: PanelRow) => (filter === "all" || (filter === "done" ? !!r.sub : !r.sub)) && (!t || r.name.toLowerCase().includes(t) || (r.leader ?? "").toLowerCase().includes(t));
  const anyShown = rows.some(shown);
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0;

  const seg = (key: Filter, label: string) => (
    <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
      className={`min-h-9 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium ${filter === key ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}>
      {label} <span className="num">{counts[key]}</span>
    </button>
  );

  return (
    <section className="mb-5 rounded-xl border border-line bg-surface" data-submission-panel>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={bodyId}
        className="flex min-h-12 w-full flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2 text-left">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <span className="num text-xs text-ink-2" data-summary>{done} of {rows.length} cells submitted</span>
        <span role="progressbar" aria-label="Virtual cells submitted" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done} className="order-last h-1.5 w-full overflow-hidden rounded-full bg-stone-100 sm:order-none sm:w-28 sm:flex-none">
          <span className="block h-full rounded-full bg-[#2a78d6]" style={{ width: `${pct}%` }} />
        </span>
        <ChevronDown size={16} aria-hidden className={`ml-auto shrink-0 text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <div id={bodyId} className={open ? "border-t border-line" : "hidden"}>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2">
          <div role="group" aria-label="Show cells" className="inline-flex rounded-lg border border-line bg-background p-0.5">
            {seg("all", "All")}{seg("not", "Not submitted")}{seg("done", "Submitted")}
          </div>
          <div className="relative min-w-40 flex-1">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a cell or leader" aria-label="Search a cell or leader" className={`${field} !py-1.5 pl-8 text-xs`} />
          </div>
        </div>

        <div role="table" aria-label="Virtual cells and whether their attendance is submitted" className="max-h-80 overflow-y-auto border-t border-line">
          <div role="row" className={`sticky top-0 z-10 hidden gap-x-3 border-b border-line bg-surface px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3 md:grid ${COLS}`}>
            <div role="columnheader">Virtual cell</div><div role="columnheader">Leader</div><div role="columnheader">Present</div><div role="columnheader">Status</div><div role="columnheader" className="text-right">Action</div>
          </div>
          <div className="divide-y divide-line">
            {rows.map((r) => (
              <div key={r.id} role="row" data-cell={r.name} data-status={r.sub ? "submitted" : "not_submitted"}
                className={shown(r) ? `grid grid-cols-2 items-center gap-x-3 gap-y-1 px-3 py-1.5 text-xs md:py-1 ${COLS}` : "hidden"}>
                <div role="cell" className="col-start-1 row-start-1 min-w-0 md:col-auto md:row-auto">
                  <span className="text-sm font-medium text-ink">{r.name}</span>
                  <span className="ml-1.5 text-[11px] text-ink-3 md:hidden">{KIND[r.kind]}</span>
                </div>
                <div role="cell" className="num col-start-2 row-start-1 justify-self-end text-ink-2 md:col-auto md:row-auto md:justify-self-start">{r.here} of {r.total}</div>
                <div role="cell" className="col-span-2 min-w-0 truncate text-ink-3 md:col-auto md:text-ink-2">{r.leader ?? "No leader set"}</div>
                <div role="cell" className="col-span-2 min-w-0 md:col-auto">
                  {r.sub
                    ? <span className="inline-block max-w-full rounded-full bg-green-100 px-2 py-0.5 font-medium leading-snug text-green-900">{submittedText(r.sub)}</span>
                    : <span className="text-ink-3">Not submitted</span>}
                  {full && r.reopen && <div className="mt-0.5 text-[11px] leading-snug text-ink-3">Re-opened by {r.reopen.by} on {r.reopen.at}{r.reopen.reason ? `: ${r.reopen.reason}` : ""}</div>}
                </div>
                <div role="cell" className="col-span-2 md:col-auto md:flex md:justify-end"><Action row={r} serviceId={serviceId} full={full} /></div>
              </div>
            ))}
          </div>
          {!anyShown && <p className="px-4 py-6 text-center text-xs text-ink-3">{rows.length && !t && filter === "not" ? "Every cell has submitted." : "No cells match."}</p>}
        </div>
      </div>
    </section>
  );
}
