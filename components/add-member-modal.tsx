"use client";

import { useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { addMember } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { FELLOWSHIP } from "@/lib/compute";
import { MARITAL, maritalFellowshipKey } from "@/lib/person-info";
import { BirthdayFields, NameFields } from "@/components/person-fields";
import type { Department, Group } from "@/lib/types";

/** "Add member" modal: registers an existing member directly (no first-timer follow-up flow). */
export function AddMemberModal({ departments, groups, homeCells }: { departments: Department[]; groups: Group[]; homeCells: Group[] }) {
  const [gender, setGender] = useState("male");
  const [marital, setMarital] = useState("single");
  // Fellowships follow gender and marital status automatically (same rule as the Cells & Groups page).
  // Singles / Married only for Single and Married people; Widowed and Divorced people are only in the Men's or Women's fellowship.
  const maritalKey = maritalFellowshipKey(marital);
  const fellowships = [...(maritalKey ? [FELLOWSHIP[maritalKey]] : []), gender === "male" ? FELLOWSHIP.male : FELLOWSHIP.female];
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className={btnGhost} onClick={() => dialog.current?.showModal()}>
        <UserPlus size={15} aria-hidden /> Add member
      </button>

      <dialog
        ref={dialog}
        onClose={() => { form.current?.reset(); setGender("male"); setMarital("single"); }}
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto max-h-[92vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form ref={form} action={async (fd) => { try { await addMember(fd); } finally { close(); } }} className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Add a member</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>

          <NameFields prefix="m" />
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_phone">Phone</label>
            <input id="m_phone" name="phone" type="tel" className={field} /></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_email">Email (optional)</label>
            <input id="m_email" name="email" type="email" pattern="[^\s@]+@[^\s@]+\.[^\s@]+" title="An email address such as name@example.com" className={field} /></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_address">Address</label>
            <input id="m_address" name="address" type="text" className={field} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_gender">Gender</label>
              <select id="m_gender" name="gender" value={gender} onChange={(e) => setGender(e.target.value)} className={field}><option value="male">Male</option><option value="female">Female</option></select></div>
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_marital">Marital status</label>
              <select id="m_marital" name="marital_status" value={marital} onChange={(e) => setMarital(e.target.value)} className={field}>{MARITAL.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></div>
          </div>
          <BirthdayFields prefix="m" />
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_home_cell">Home cell</label>
            <select id="m_home_cell" name="home_cell_id" required defaultValue="" className={field}>
              <option value="" disabled>Choose home cell…</option>
              {homeCells.map((c) => <option key={c.id} value={c.id}>{c.name}{c.leader_name ? ` (${c.leader_name})` : ""}</option>)}
            </select></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_group">Homogeneous group</label>
            <select id="m_group" name="group_id" defaultValue="" className={field}>
              <option value="">Not assigned</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select></div>
          <div className="rounded-lg bg-background px-3 py-2 text-xs text-ink-2">
            <span className="font-medium text-ink-3">Fellowships: </span>{fellowships.join(" and ")}
            <span className="text-ink-3"> (set by gender and status)</span>
          </div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="m_dept">Department they want to join (optional)</label>
            <select id="m_dept" name="interest_department_id" defaultValue="" className={field}>
              <option value="">None</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select></div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            <SubmitButton className={btn} pendingLabel="Adding…">Add member</SubmitButton>
          </div>
          <p className="text-xs text-ink-3">Members are added directly. No first-timer follow-ups are created.</p>
        </form>
      </dialog>
    </>
  );
}
