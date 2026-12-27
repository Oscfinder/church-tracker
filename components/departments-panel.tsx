"use client";

import { Plus } from "lucide-react";
import { createDepartment, deleteDepartment, renameDepartment } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { DeleteButton } from "@/components/delete-button";

export type DepartmentRow = { id: string; name: string; serving: number; interested: number };

/** The list of departments for the Church structure page: add, rename, remove (only when nobody is in it or wants it). */
export function DepartmentsPanel({ rows, canDelete = false }: { rows: DepartmentRow[]; canDelete?: boolean }) {
  return (
    <div>
      <form action={createDepartment} className="flex flex-wrap items-end gap-2 p-4">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor="dept_new" className="mb-1 block text-xs font-medium text-ink-3">New department</label>
          <input id="dept_new" name="name" required maxLength={60} placeholder="For example Ushering" className={field} />
        </div>
        <SubmitButton className={`${btn} min-h-11`} pendingLabel="Adding…"><Plus size={15} aria-hidden /> Add department</SubmitButton>
      </form>
      {rows.length === 0 ? (
        <p className="border-t border-line px-4 py-6 text-sm text-ink-3">No departments yet. Add the ones your church has: workers and ministers are set in them from their profile.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((d) => {
            const inUse = d.serving + d.interested > 0;
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <form action={renameDepartment} className="flex min-w-0 flex-1 basis-64 items-center gap-2">
                  <input type="hidden" name="department_id" value={d.id} />
                  <input name="name" defaultValue={d.name} required maxLength={60} aria-label={`Name of ${d.name}`} className={`${field} !py-1.5`} />
                  <SubmitButton className={`${btnGhost} !px-3 !py-1.5 text-xs`}>Rename</SubmitButton>
                </form>
                <span className="text-xs text-ink-3">{d.serving} serving{d.interested ? `, ${d.interested} want to join` : ""}</span>
                <form action={deleteDepartment} onSubmit={(e) => { if (!window.confirm(`Remove the ${d.name} department?`)) e.preventDefault(); }}>
                  <input type="hidden" name="department_id" value={d.id} />
                  <SubmitButton disabled={inUse} pendingLabel="Removing…" title={inUse ? "People are in this department or want to join it" : undefined} className={`${btnGhost} !px-3 !py-1.5 text-xs`}>Remove</SubmitButton>
                </form>
                {canDelete && <DeleteButton kind="department" ids={[d.id]} label="Delete (Admin)" compact />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
