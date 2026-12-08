"use client";

import { useRef } from "react";
import { Pencil, X } from "lucide-react";
import { updatePerson } from "@/lib/actions";
import { MARITAL, type EditablePerson } from "@/lib/person-info";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { FirstTimerFields, NameFields } from "@/components/person-fields";

export type { EditablePerson };

/** Edit button + modal for a person's own details: name, contact, gender, marital status, the First Timers Form answers and birthday. Full access only. */
export function EditPersonModal({ person, compact }: { person: EditablePerson; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const close = () => dialog.current?.close();
  const id = (n: string) => `ep_${person.id}_${n}`;

  return (
    <>
      <button type="button" className={`${btnGhost} ${compact ? "!px-2.5 !py-1 text-xs" : ""}`} onClick={() => dialog.current?.showModal()} aria-label={`Edit ${person.full_name}`}>
        <Pencil size={compact ? 12 : 14} aria-hidden /> Edit
      </button>

      <dialog
        ref={dialog}
        onClose={() => form.current?.reset()}
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto max-h-[92vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form ref={form} action={async (fd) => { try { await updatePerson(fd); } finally { close(); } }} className="space-y-3 p-5 text-left">
          <input type="hidden" name="person_id" value={person.id} />
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Edit {person.full_name}</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>

          <NameFields prefix={`ep_${person.id}`} surname={person.surname} firstName={person.first_name} />
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("phone")}>Phone</label>
            <input id={id("phone")} name="phone" type="tel" defaultValue={person.phone ?? ""} className={field} /></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("email")}>Email</label>
            <input id={id("email")} name="email" type="email" pattern="[^\s@]+@[^\s@]+\.[^\s@]+" title="An email address such as name@example.com" defaultValue={person.email ?? ""} className={field} /></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("address")}>Address</label>
            <input id={id("address")} name="address" type="text" defaultValue={person.address ?? ""} className={field} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("gender")}>Gender</label>
              <select id={id("gender")} name="gender" defaultValue={person.gender} className={field}><option value="male">Male</option><option value="female">Female</option></select></div>
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor={id("marital")}>Marital status</label>
              <select id={id("marital")} name="marital_status" defaultValue={person.marital_status} className={field}>{MARITAL.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></div>
          </div>
          <FirstTimerFields prefix={`ep_${person.id}`} value={person} />

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            <SubmitButton className={btn}>Save changes</SubmitButton>
          </div>
          <p className="text-xs text-ink-3">Changing gender moves this person&apos;s Men&apos;s / Women&apos;s fellowship follow-up. Changing marital status moves or removes the Singles / Married one, unless it already has a logged contact.</p>
        </form>
      </dialog>
    </>
  );
}
