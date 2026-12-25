"use client";

import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { createGroup } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { withUnits } from "@/lib/leader-label";

const KINDS = [
  { v: "cell", l: "Virtual cell", hint: "For newcomers. Holds up to 5 people." },
  { v: "home_cell", l: "Home cell", hint: "For members. No size limit." },
  { v: "homogeneous", l: "Homogeneous group", hint: "A group newcomers and members can be placed in, like Trailblazers or Ascent." },
] as const;

export type Leader = { id: string; name: string; stage: string; units: string }; // units: the groups they lead now, "Cell 1, Home Cell 2"
// Leaders come from members, workers, ministers and the pastor, listed in this order.
export const LEADER_GROUPS = [
  { stage: "pastor", label: "Pastors" },
  { stage: "minister", label: "Ministers" },
  { stage: "worker", label: "Workers" },
  { stage: "member", label: "Members" },
];

/** "Add cell or group" modal for the Church structure page. Fellowships are not listed: the four are fixed, and each person is placed in one on their profile. */
export function AddGroupModal({ leaders }: { leaders: Leader[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<(typeof KINDS)[number]["v"]>("cell");
  const close = () => dialog.current?.close();
  const current = KINDS.find((k) => k.v === kind)!;

  return (
    <>
      <button type="button" className={btn} onClick={() => dialog.current?.showModal()}>
        <Plus size={15} aria-hidden /> Add cell or group
      </button>

      <dialog
        ref={dialog}
        onClose={() => { form.current?.reset(); setKind("cell"); }}
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form ref={form} action={async (fd) => { try { await createGroup(fd); } finally { close(); } }} className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Add a cell or group</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>

          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="g_kind">Type</label>
            <select id="g_kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={field}>
              {KINDS.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}
            </select>
            <p className="mt-1 text-xs text-ink-3">{current.hint}</p></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="g_name">Name</label>
            <input id="g_name" name="name" type="text" required placeholder={kind === "cell" ? "e.g. Cell 13" : kind === "home_cell" ? "e.g. Home Cell 7" : "e.g. Ascent"} className={field} /></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="g_leader">Leader (optional)</label>
            <select id="g_leader" name="leader_id" defaultValue="" className={field}>
              <option value="">No leader yet</option>
              {LEADER_GROUPS.map((g) => {
                const list = leaders.filter((l) => l.stage === g.stage);
                return list.length ? <optgroup key={g.stage} label={g.label}>{list.map((l) => <option key={l.id} value={l.id}>{withUnits(l.name, l.units)}</option>)}</optgroup> : null;
              })}
            </select></div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            <SubmitButton className={btn} pendingLabel="Adding…">Add</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
