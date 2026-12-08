"use client";

import { useRef } from "react";
import { Pencil, X } from "lucide-react";
import { editGroup } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { LEADER_GROUPS, type Leader } from "@/components/add-group-modal";
import { withUnits } from "@/lib/leader-label";

export type EditableGroup = { id: string; name: string; kind: "cell" | "home_cell" | "homogeneous" | "fellowship"; leader_name: string | null };

const KIND_LABEL: Record<EditableGroup["kind"], string> = { cell: "Virtual cell", home_cell: "Home cell", homogeneous: "Homogeneous group", fellowship: "Fellowship" };
const KEEP = "__keep"; // the leader's name is not a person on record: leave it as it is

/** Edit button + modal for a cell or group: name and leader. The type cannot change. A fellowship's name is fixed (its members follow gender and status), so only its leader can be set. */
export function EditGroupModal({ group, leaders, compact }: { group: EditableGroup; leaders: Leader[]; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const close = () => dialog.current?.close();
  const id = (n: string) => `eg_${group.id}_${n}`;

  const match = leaders.find((l) => l.name === group.leader_name);
  const startValue = match ? match.id : group.leader_name ? KEEP : "";

  return (
    <>
      <button type="button" className={`${btnGhost} ${compact ? "!px-2.5 !py-1 text-xs" : ""}`} onClick={() => dialog.current?.showModal()} aria-label={`Edit ${group.name}`}>
        <Pencil size={compact ? 12 : 14} aria-hidden /> Edit
      </button>

      <dialog
        ref={dialog}
        onClose={() => form.current?.reset()}
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form ref={form} action={async (fd) => { try { await editGroup(fd); } finally { close(); } }} className="space-y-3 p-5 text-left">
          <input type="hidden" name="group_id" value={group.id} />
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Edit {group.name}</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>

          <div><span className="mb-1 block text-xs font-medium text-ink-3">Type</span>
            <p className="text-sm text-ink-2">{KIND_LABEL[group.kind]} <span className="text-xs text-ink-3">(cannot be changed)</span></p></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("name")}>Name</label>
            <input id={id("name")} name="name" type="text" required defaultValue={group.name} readOnly={group.kind === "fellowship"} className={`${field} ${group.kind === "fellowship" ? "bg-background text-ink-3" : ""}`} />
            {group.kind === "fellowship" && <p className="mt-1 text-xs text-ink-3">Fellowship names are fixed. Its members come from gender and marital status.</p>}</div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("leader")}>Leader</label>
            <select id={id("leader")} name="leader_id" defaultValue={startValue} className={field}>
              <option value="">No leader</option>
              {startValue === KEEP && <option value={KEEP}>{group.leader_name} (current)</option>}
              {LEADER_GROUPS.map((g) => {
                const list = leaders.filter((l) => l.stage === g.stage);
                return list.length ? <optgroup key={g.stage} label={g.label}>{list.map((l) => <option key={l.id} value={l.id}>{withUnits(l.name, l.units)}</option>)}</optgroup> : null;
              })}
            </select></div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            <SubmitButton className={btn}>Save changes</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
