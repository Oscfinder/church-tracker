"use client";

import { useMemo, useState, useTransition } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { toggleAttendance } from "@/lib/actions";
import { STAGES, type Stage } from "@/lib/compute";
import { StageBadge, field, td, tdSn, th } from "@/components/ui";
import { Spinner } from "@/components/spinner";
import { PagedTable } from "@/components/paged-table";

export type CheckInRow = {
  id: string; name: string; phone: string | null; stageLabel: string; present: boolean;
  stage: string; gender: string; marital: string;
  dept: string; cell: string; group: string; // "" when not set
  locked?: boolean; // this person's cell was submitted for this service: a leader cannot change them (full access still can)
  address: string; visits: number; lastSeen: string; // lastSeen is display text
};

const NONE = "__none";
type Filters = { stage: string; gender: string; marital: string; dept: string; cell: string; group: string };
const EMPTY: Filters = { stage: "", gender: "", marital: "", dept: "", cell: "", group: "" };

const distinct = (vals: string[]) => [...new Set(vals.filter(Boolean))].sort((a, b) => a.localeCompare(b));
const matches = (filter: string, value: string) => !filter || (filter === NONE ? !value : value === filter);

export function CheckInList({ serviceId, rows }: { serviceId: string; rows: CheckInRow[] }) {
  const [q, setQ] = useState("");
  const [onlyAbsent, setOnlyAbsent] = useState(false);
  const [f, setF] = useState<Filters>(EMPTY);
  const [present, setPresent] = useState(() => new Set(rows.filter((r) => r.present).map((r) => r.id)));
  const [, start] = useTransition();
  const [saving, setSaving] = useState<Set<string>>(() => new Set()); // rows whose tick is still being saved

  const options = useMemo(() => ({
    dept: distinct(rows.map((r) => r.dept)),
    cell: distinct(rows.map((r) => r.cell)),
    group: distinct(rows.map((r) => r.group)),
  }), [rows]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) =>
      (!t || r.name.toLowerCase().includes(t) || (r.phone ?? "").includes(t)) &&
      (!onlyAbsent || !present.has(r.id)) &&
      (!f.stage || r.stage === f.stage) && (!f.gender || r.gender === f.gender) && (!f.marital || r.marital === f.marital) &&
      matches(f.dept, r.dept) && matches(f.cell, r.cell) && matches(f.group, r.group));
  }, [rows, q, onlyAbsent, present, f]);

  const filtering = q.trim() !== "" || onlyAbsent || Object.values(f).some(Boolean);
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const lockedIds = useMemo(() => new Set(rows.filter((r) => r.locked).map((r) => r.id)), [rows]);

  function toggle(id: string) {
    if (lockedIds.has(id)) return; // submitted: read-only (the server refuses it too)
    const now = !present.has(id);
    setPresent((s) => { const n = new Set(s); if (now) n.add(id); else n.delete(id); return n; });
    setSaving((s) => new Set(s).add(id));
    start(async () => {
      try { await toggleAttendance(serviceId, id, now); }
      finally { setSaving((s) => { const n = new Set(s); n.delete(id); return n; }); }
    });
  }

  const selectCls = (active: boolean) =>
    `${field} !py-1.5 ${active ? "!border-brand bg-brand/5 font-medium text-brand" : ""}`;

  // The six category filters, rendered as labelled selects and (when active) as removable chips.
  const filters: { key: keyof Filters; label: string; all: string; none?: string; opts: { v: string; l: string }[] }[] = [
    { key: "stage", label: "Stage", all: "All stages", opts: STAGES.map((x) => ({ v: x.key, l: x.label })) },
    { key: "gender", label: "Gender", all: "Any", opts: [{ v: "male", l: "Male" }, { v: "female", l: "Female" }] },
    { key: "marital", label: "Status", all: "Any", opts: [{ v: "single", l: "Single" }, { v: "married", l: "Married" }, { v: "widowed", l: "Widowed" }, { v: "divorced", l: "Divorced" }] },
    { key: "dept", label: "Department", all: "All departments", none: "No department", opts: options.dept.map((v) => ({ v, l: v })) },
    { key: "cell", label: "Virtual cell", all: "All virtual cells", none: "No virtual cell", opts: options.cell.map((v) => ({ v, l: v })) },
    { key: "group", label: "Homogeneous group", all: "All homogeneous groups", none: "No homogeneous group", opts: options.group.map((v) => ({ v, l: v })) },
  ];
  const chipLabel = (fl: (typeof filters)[number]) =>
    f[fl.key] === NONE ? fl.none! : fl.opts.find((o) => o.v === f[fl.key])?.l ?? f[fl.key];
  const activeFilters = filters.filter((fl) => f[fl.key]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input type="search" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)}
            className="w-full rounded-lg border border-line py-2 pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20" />
        </div>
        <div role="group" aria-label="Attendance filter" className="inline-flex rounded-lg border border-line bg-background p-0.5 text-sm font-medium">
          {([[false, "Everyone"], [true, "Not yet present"]] as const).map(([val, label]) => (
            <button key={label} type="button" aria-pressed={onlyAbsent === val} onClick={() => setOnlyAbsent(val)}
              className={`rounded-md px-3 py-1.5 ${onlyAbsent === val ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}>{label}</button>
          ))}
        </div>
      </div>

      <div className="mb-3 rounded-xl border border-line bg-background/60 p-3">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">
          <SlidersHorizontal size={13} aria-hidden /> Filter by
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {filters.map((fl) => (
            <label key={fl.key} className="block min-w-0">
              <span className="mb-1 block text-[11px] font-medium text-ink-3">{fl.label}</span>
              <select aria-label={`Filter by ${fl.label.toLowerCase()}`} value={f[fl.key]} onChange={set(fl.key)} className={selectCls(!!f[fl.key])}>
                <option value="">{fl.all}</option>
                {fl.none && <option value={NONE}>{fl.none}</option>}
                {fl.opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </label>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="num text-ink-3">Showing <strong className="font-semibold text-ink-2">{shown.length}</strong> of {rows.length}</span>
        <span className="num rounded-full bg-brand/10 px-2.5 py-0.5 font-medium text-brand">{present.size} present</span>
        {activeFilters.map((fl) => (
          <button key={fl.key} type="button" onClick={() => setF((p) => ({ ...p, [fl.key]: "" }))} aria-label={`Remove ${fl.label} filter`}
            className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-2.5 py-0.5 font-medium text-brand hover:bg-brand/10">
            {chipLabel(fl)} <X size={11} aria-hidden />
          </button>
        ))}
        {filtering && (
          <button type="button" className="ml-auto font-medium text-ink-3 underline hover:text-ink" onClick={() => { setQ(""); setOnlyAbsent(false); setF(EMPTY); }}>Clear all</button>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-line">
        <PagedTable label="people" scrollClassName="max-h-[560px] overflow-auto" tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="sticky top-0 z-10 border-b border-line bg-surface">
            <tr>
              <th className={th}>Here</th><th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Stage</th>
              <th className={th}>Address</th><th className={th}>Department</th><th className={th}>Virtual cell</th><th className={th}>Homogeneous group</th>
              <th className={th}>Visits</th><th className={th}>Last seen</th>
            </tr>
          </thead>} rows={[
            ...shown.map((r, i) => {
              const here = present.has(r.id);
              const locked = lockedIds.has(r.id);
              return (
                <tr key={r.id} onClick={() => toggle(r.id)} className={`${locked ? "" : "cursor-pointer"} ${here ? "bg-brand/5" : locked ? "" : "hover:bg-background/60"}`}>
                  <td className={td}>
                    <input type="checkbox" className="size-4 disabled:cursor-not-allowed" aria-label={locked ? `${r.name}: attendance submitted (read-only)` : `Mark ${r.name} present`} checked={here} disabled={locked}
                      title={locked ? "Attendance was submitted for this cell. A pastor can re-open it." : undefined}
                      onClick={(e) => e.stopPropagation()} onChange={() => toggle(r.id)} />
                    {saving.has(r.id) && <span role="status" aria-label="Saving" className="ml-1.5 inline-block align-middle text-ink-3"><Spinner size={12} /></span>}
                  </td>
                  <td className={tdSn}>{i + 1}</td>
                  <td className={td}><span className="font-medium text-ink">{r.name}</span>{r.phone && <span className="ml-2 whitespace-nowrap text-xs text-ink-3">{r.phone}</span>}</td>
                  <td className={`${td} whitespace-nowrap`}><StageBadge stage={r.stage as Stage} /></td>
                  <td className={`${td} min-w-40 text-ink-2`}>{r.address || "\u2013"}</td>
                  <td className={`${td} text-ink-2`}>{r.dept || "\u2013"}</td>
                  <td className={`${td} whitespace-nowrap text-ink-2`}>{r.cell || "\u2013"}</td>
                  <td className={`${td} whitespace-nowrap text-ink-2`}>{r.group || "\u2013"}</td>
                  <td className={`${td} num`}>{r.visits}</td>
                  <td className={`${td} num whitespace-nowrap text-ink-2`}>{r.lastSeen}</td>
                </tr>
              );
            }),
            ...(!shown.length ? [<tr key="empty"><td colSpan={10} className="py-8 text-center text-sm text-ink-3">No one matches. Try clearing a filter, or use Add first timer above.</td></tr>] : []),
          ]} />
      </div>
    </div>
  );
}
