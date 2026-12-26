"use client";

import { useRef } from "react";
import { MapPin } from "lucide-react";
import { assignHomeCell, placeInDepartment, setFellowship } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";

type Opt = { id: string; name: string };

/**
 * A small "Place" button for a Not integrated person: opens Department, Home cell and Fellowship (only the ones this user may set).
 * Each one saves through the same action as the person's profile, and setting any of them makes the person Integrated. It never closes a follow-up.
 */
export function PlaceButton({ personId, name, departments, homeCells, fellowships }: { personId: string; name: string; departments: Opt[] | null; homeCells: Opt[] | null; fellowships: Opt[] | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  const block = (title: string, action: (fd: FormData) => Promise<void>, field_: string, opts: Opt[], blank: string, save: string) => (
    <form action={async (fd) => { if (!fd.get(field_)) return; try { await action(fd); } finally { close(); } }} className="space-y-2">
      <input type="hidden" name="person_id" value={personId} />
      <label className="text-xs font-medium text-ink-3">{title}</label>
      <select name={field_} defaultValue="" className={field}>
        <option value="">{blank}</option>
        {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <SubmitButton className={btn}>{save}</SubmitButton>
    </form>
  );
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={`${btnGhost} !px-2 !py-0.5 text-xs`}><MapPin size={11} aria-hidden /> Place</button>
      <dialog ref={dialog} onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto max-h-[92vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40">
        <div className="space-y-4 p-5">
          <div>
            <h2 className="text-base font-semibold">Place {name}</h2>
            <p className="mt-1 text-xs text-ink-3">Choosing any one makes the person Integrated. It does not close their follow-up.</p>
          </div>
          {departments && block("Department", placeInDepartment, "department_id", departments, "Choose a department", "Place in department")}
          {homeCells && block("Home cell", assignHomeCell, "home_cell_id", homeCells, "Choose a home cell", "Save home cell")}
          {fellowships && block("Fellowship", setFellowship, "fellowship_id", fellowships, "Choose a fellowship", "Save fellowship")}
          <button type="button" onClick={close} className={btnGhost}>Cancel</button>
        </div>
      </dialog>
    </>
  );
}
