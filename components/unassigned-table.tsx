"use client";

import { useActionState, useState } from "react";
import { assignMany } from "@/lib/actions";
import type { FormState } from "@/lib/auth-types";
import { PagedTable } from "@/components/paged-table";
import { SubmitButton } from "@/components/spinner";
import { PersonLink, btn, field, td, tdSn, th } from "@/components/ui";

export type UnassignedRow = { id: string; name: string; phone: string | null; firstVisit: string; pastoralId: string; cellId: string };
export type Opt = { id: string; label: string; disabled?: boolean };

const none: FormState = {};

/** The message under a form, polite so a screen reader announces it. */
function Message({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="text-xs font-medium text-red-700">{state.error}</p>;
  if (state.ok) return <p role="status" className="text-xs font-medium text-green-700">{state.ok}</p>;
  return null;
}

/** One person's two dropdowns with its own Save. A blank choice leaves that part as it is. */
function RowForm({ row, team, cells }: { row: UnassignedRow; team: Opt[]; cells: Opt[] }) {
  const [state, action] = useActionState(assignMany, none);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="ids" value={row.id} />
      <select name="pastoral_care_id" defaultValue={row.pastoralId} aria-label={`Pastoral Care member for ${row.name}`} className={`${field} !w-56 !py-1.5`}>
        <option value="">{row.pastoralId ? "Keep as is" : "Pastoral Care member…"}</option>
        {team.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <select name="cell_id" defaultValue={row.cellId} aria-label={`Virtual cell for ${row.name}`} className={`${field} !w-44 !py-1.5`}>
        <option value="">{row.cellId ? "Keep as is" : "Virtual cell…"}</option>
        {cells.map((o) => <option key={o.id} value={o.id} disabled={o.disabled && o.id !== row.cellId}>{o.label}</option>)}
      </select>
      <SubmitButton className={`${btn} !px-3 !py-1.5`}>Save</SubmitButton>
      <Message state={state} />
    </form>
  );
}

/** The Unassigned list: an inline form per person, and tick-several to give them all the same Pastoral Care member and/or virtual cell. */
export function UnassignedTable({ rows, team, cells }: { rows: UnassignedRow[]; team: Opt[]; cells: Opt[] }) {
  const [picked, setPicked] = useState<Set<string>>(new Set()); // kept here so ticks survive moving between pages
  const [state, action] = useActionState(assignMany, none);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allIds = rows.map((r) => r.id);
  const allOn = rows.length > 0 && allIds.every((id) => picked.has(id));
  const live = new Set(allIds);
  const chosen = [...picked].filter((id) => live.has(id)); // someone assigned meanwhile drops off the list: drop their tick too

  return (
    <>
      <form action={action} className="border-b border-line bg-background/60 px-5 py-3">
        {chosen.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
        <div className="flex flex-wrap items-center gap-2">
          <span className="num text-sm font-medium text-ink">{chosen.length} ticked</span>
          <select name="pastoral_care_id" defaultValue="" aria-label="Pastoral Care member for everyone ticked" className={`${field} !w-60 !py-1.5`}>
            <option value="">Pastoral Care member…</option>
            {team.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <select name="cell_id" defaultValue="" aria-label="Virtual cell for everyone ticked" className={`${field} !w-48 !py-1.5`}>
            <option value="">Virtual cell…</option>
            {cells.map((o) => <option key={o.id} value={o.id} disabled={o.disabled}>{o.label}</option>)}
          </select>
          <SubmitButton disabled={chosen.length === 0} className={`${btn} !px-3 !py-1.5`}>Assign ticked</SubmitButton>
          {chosen.length > 0 && <button type="button" onClick={() => setPicked(new Set())} className="text-xs font-medium text-ink-3 hover:underline">Clear ticks</button>}
        </div>
        <div className="mt-1.5"><Message state={state} /></div>
      </form>
      <div className="overflow-x-auto">
        <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" label="people"
          head={<thead className="border-b border-line"><tr>
            <th className={th}><input type="checkbox" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(allIds))} aria-label="Tick everyone on the list" /></th>
            <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>First visit</th><th className={th}>Assign</th>
          </tr></thead>}
          rows={rows.map((r, i) => (
            <tr key={r.id} className="hover:bg-background/60">
              <td className={td}><input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Tick ${r.name}`} /></td>
              <td className={tdSn}>{i + 1}</td>
              <td className={td}><PersonLink id={r.id} name={r.name} sub={r.phone} /></td>
              <td className={`${td} num text-ink-2`}>{r.firstVisit}</td>
              <td className={td}><RowForm row={r} team={team} cells={cells} /></td>
            </tr>
          ))} />
      </div>
    </>
  );
}
