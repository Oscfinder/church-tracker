"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const SIZES = [10, 25, 50, 100];

/**
 * A table that shows its rows a page at a time. Pass the <thead> as `head` and the already-built <tr> elements as `rows`
 * (they carry their own S/N, so numbering continues across pages). Nothing is cut off: a download or export still has every row.
 * The bar under the table (count, rows per page, page buttons) always shows, except on small summary tables marked `quiet`.
 */
export function PagedTable({ head, rows, bodyClassName = "divide-y divide-line", tableClassName = "w-full text-sm", foot, initialSize = 25, label = "rows", scrollClassName, quiet = false }: {
  head: ReactNode; rows: ReactNode[]; bodyClassName?: string; tableClassName?: string; foot?: ReactNode; initialSize?: number; label?: string;
  /** When given, the table is wrapped in a div with these classes (for example a scrolling box) and the pager sits below it, outside the scroll. */
  scrollClassName?: string;
  /** Small summary tables: no pager bar until there are more than 10 rows. Every other table always shows it, so you can see it is paged. */
  quiet?: boolean;
}) {
  const [size, setSize] = useState(initialSize);
  const [page, setPage] = useState(1);
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page, pages); // the rows can shrink under us (a filter): never sit on a page that no longer exists
  const from = (current - 1) * size;
  const shown = rows.slice(from, from + size);
  const go = (n: number) => setPage(Math.min(Math.max(1, n), pages));

  // 1 … 4 5 [6] 7 8 … 20
  const numbers: (number | "gap")[] = [];
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - current) <= 1) numbers.push(n);
    else if (numbers[numbers.length - 1] !== "gap") numbers.push("gap");
  }

  const table = (
    <table className={tableClassName}>
      {head}
      <tbody className={bodyClassName}>{shown}</tbody>
      {foot}
    </table>
  );

  return (
    <>
      {scrollClassName ? <div className={scrollClassName}>{table}</div> : table}
      {total > 0 && (!quiet || total > SIZES[0]) && (
        <nav aria-label={`Pages of ${label}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line px-4 py-3 text-xs text-ink-3">
          <div className="flex items-center gap-3">
            <span role="status" className="num">Showing {from + 1}–{Math.min(from + size, total)} of {total}</span>
            <label className="flex items-center gap-1.5">
              <span className="sr-only sm:not-sr-only">Per page</span>
              <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1); }} aria-label={`Number of ${label} per page`}
                className="rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink">
                {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => go(current - 1)} disabled={current === 1} aria-label="Previous page"
                className="grid size-8 place-items-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft size={14} aria-hidden /></button>
              {numbers.map((n, i) => n === "gap"
                ? <span key={`g${i}`} aria-hidden className="px-1">…</span>
                : <button key={n} type="button" onClick={() => go(n)} aria-label={`Page ${n}`} aria-current={n === current ? "page" : undefined}
                    className={`num grid h-8 min-w-8 place-items-center rounded-lg border px-2 ${n === current ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-2 hover:bg-background"}`}>{n}</button>)}
              <button type="button" onClick={() => go(current + 1)} disabled={current === pages} aria-label="Next page"
                className="grid size-8 place-items-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-background disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight size={14} aria-hidden /></button>
            </div>
          )}
        </nav>
      )}
    </>
  );
}
