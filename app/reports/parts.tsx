import { ArrowDown, ArrowUp, Download } from "lucide-react";
import { fmtShort } from "@/lib/dates";

export const pctText = (n: number | null) => (n === null ? "–" : `${n}%`);
export const when = (iso: string) => `${fmtShort(iso)} ${iso.slice(0, 4)}`;
/** "15 Nov 2025 – 14 Nov 2026"; the start only repeats the year when it differs from the end. */
export const span = (start: string, end: string) => `${start.slice(0, 4) === end.slice(0, 4) ? fmtShort(start) : when(start)} – ${when(end)}`;

/** Change vs the previous period of the same length. `pts` = percentage points, `unit` = suffix such as " days". */
export function Delta({ cur, prev, compare, pts, unit = "", lowerIsBetter }: { cur: number | null; prev: number | null; compare: boolean; pts?: boolean; unit?: string; lowerIsBetter?: boolean }) {
  if (!compare) return null; // the page says once that the previous period has no data
  if (cur === null || prev === null) return <span className="text-ink-3">Nothing to compare in the previous period</span>;
  const diff = Math.round((cur - prev) * 10) / 10;
  if (diff === 0) return <span className="text-ink-3">No change vs previous period</span>;
  const up = diff > 0;
  const good = up !== !!lowerIsBetter;
  const Icon = up ? ArrowUp : ArrowDown;
  const rel = !pts && !unit && prev ? ` (${up ? "+" : "−"}${Math.abs(Math.round((diff / prev) * 100))}%)` : "";
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1 font-medium ${good ? "text-green-700" : "text-red-700"}`}>
      <Icon size={12} aria-hidden />{Math.abs(diff)}{pts ? " pts" : unit}{rel}
      <span className="font-normal text-ink-3">vs previous period</span>
    </span>
  );
}

export const Note = ({ children }: { children: React.ReactNode }) => <p className="mt-3 text-xs text-ink-3">{children}</p>;

/** Hint lines under a stat: detail, change vs previous period, definition. */
export const Hint = ({ detail, delta, def }: { detail?: React.ReactNode; delta: React.ReactNode; def: string }) => (
  <div className="space-y-0.5">
    {detail && <div className="font-medium text-ink-2">{detail}</div>}
    {delta && <div>{delta}</div>}
    <div className="text-ink-3">{def}</div>
  </div>
);

/** Same bar style as the Journey list. */
export function BarList({ rows }: { rows: { label: string; count: number; pct: number | null }[] }) {
  return (
    <ul className="space-y-4">
      {rows.map((s) => (
        <li key={s.label}>
          <div className="flex justify-between text-sm"><span className="text-ink-2">{s.label}</span><span className="num font-medium">{s.count} <span className="text-ink-3">({pctText(s.pct)})</span></span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-[#2a78d6]" style={{ width: `${s.pct ?? 0}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** Excel / PDF download links for one report table (or "all"). Plain links: the server builds the file from the same period. */
export function ExportLinks({ table, qs }: { table: string; qs: string }) {
  const cls = "inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-xs font-medium text-ink-2 hover:bg-background";
  return (
    <span className="flex items-center gap-1.5">
      <a href={`/reports/export?format=xlsx&table=${table}${qs}`} download className={cls} aria-label={`Download ${table} as Excel`}><Download size={12} aria-hidden />Excel</a>
      <a href={`/reports/export?format=pdf&table=${table}${qs}`} download className={cls} aria-label={`Download ${table} as PDF`}><Download size={12} aria-hidden />PDF</a>
    </span>
  );
}
