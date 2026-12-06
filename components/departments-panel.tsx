"use client";

import { useFormStatus } from "react-dom";
import { Plus } from "lucide-react";
import { createDepartment, deleteDepartment, renameDepartment } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";

/** Greyed out and unclickable while its form is being saved, so a department cannot be added twice. */
function AddButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} aria-busy={pending} className={`${btn} min-h-11 disabled:cursor-not-allowed disabled:opacity-50 disabled:blur-[1px]`}>
      <Plus size={15} aria-hidden /> {pending ? "Adding…" : "Add department"}
    </button>
  );
}

export type DepartmentRow = { id: string; name: string; serving: number; interested: number };

/** The list of departments for the Cells & Groups page: add, rename, remove (only when nobody is in it or wants it). */
export function DepartmentsPanel({ rows }: { rows: DepartmentRow[] }) {
  return (
    <div>
      <form action={createDepartment} className="flex flex-wrap items-end gap-2 p-4">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor="dept_new" className="mb-1 block text-xs font-medium text-ink-3">New department</label>
          <input id="dept_new" name="name" required maxLength={60} placeholder="For example Ushering" className={field} />
        </div>
        <AddButton />
      </form>
      {rows.length === 0 ? (
        <p className="border-t border-line px-4 py-6 text-sm text-ink-3">No departments yet. Add the ones your church has: workers and ministers are placed in them.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((d) => {
            const inUse = d.serving + d.interested > 0;
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <form action={renameDepartment} className="flex min-w-0 flex-1 basis-64 items-center gap-2">
                  <input type="hidden" name="department_id" value={d.id} />
                  <input name="name" defaultValue={d.name} required maxLength={60} aria-label={`Name of ${d.name}`} className={`${field} !py-1.5`} />
                  <button className={`${btnGhost} !px-3 !py-1.5 text-xs`}>Rename</button>
                </form>
                <span className="text-xs text-ink-3">{d.serving} serving{d.interested ? `, ${d.interested} want to join` : ""}</span>
                <form action={deleteDepartment} onSubmit={(e) => { if (!window.confirm(`Remove the ${d.name} department?`)) e.preventDefault(); }}>
                  <input type="hidden" name="department_id" value={d.id} />
                  <button disabled={inUse} title={inUse ? "People are in this department or want to join it" : undefined} className={`${btnGhost} !px-3 !py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50`}>Remove</button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
