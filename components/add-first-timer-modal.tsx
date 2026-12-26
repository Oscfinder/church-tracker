"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, UserPlus, X } from "lucide-react";
import { registerFirstTimer } from "@/lib/actions";
import { MARITAL } from "@/lib/person-info";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { FirstTimerFields, NameFields } from "@/components/person-fields";

export type ServiceOption = { id: string; label: string };

/** "Register a first timer" modal, laid out like the church's First Timers Form. Submits the same server action as the check-in screen, then stays on this page. */
export function AddFirstTimerModal({ services, defaultServiceId, returnTo = "first-timers" }: { services: ServiceOption[]; defaultServiceId: string; returnTo?: "first-timers" | "people" | "checkin" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [dups, setDups] = useState<{ id: string; name: string; phone: string | null; email: string | null }[]>([]);

  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className={btn} onClick={() => dialog.current?.showModal()}>
        <UserPlus size={15} aria-hidden /> Add first timer
      </button>

      <dialog
        ref={dialog}
        onClose={() => { form.current?.reset(); setDups([]); }}
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="m-auto max-h-[92vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form ref={form} action={async (fd) => {
          // The server answers with a warning (and saves nothing) when this phone number or email is already on record.
          let keepOpen = false;
          try {
            const r = await registerFirstTimer(fd);
            if (r?.duplicates) { setDups(r.duplicates); keepOpen = true; }
          } finally { if (!keepOpen) close(); }
        }} className="space-y-3 p-5">
          <input type="hidden" name="return_to" value={returnTo} />
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Register a first timer</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>

          <NameFields prefix="ft" />
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="ft_phone">Phone</label>
            <input id="ft_phone" name="phone" type="tel" className={field} /></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="ft_email">Email (optional)</label>
            <input id="ft_email" name="email" type="email" pattern="[^\s@]+@[^\s@]+\.[^\s@]+" title="An email address such as name@example.com" className={field} />
            <p className="mt-1 text-xs text-ink-3">If they give one, they get a short welcome email, and Pastoral Care is told.</p></div>
          <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="ft_address">Address</label>
            <input id="ft_address" name="address" type="text" className={field} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="ft_gender">Gender</label>
              <select id="ft_gender" name="gender" className={field}><option value="male">Male</option><option value="female">Female</option></select></div>
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="ft_marital">Marital status</label>
              <select id="ft_marital" name="marital_status" className={field}>{MARITAL.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></div>
          </div>
          <FirstTimerFields prefix="ft" />
          {services.length > 0 && (
            <div><label className="mb-1 block text-xs font-medium text-ink-3" htmlFor="ft_service">Attended service</label>
              <select id="ft_service" name="service_id" defaultValue={defaultServiceId} className={field}>
                {services.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select></div>
          )}
          <label className="flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" name="sms_sent" /> Welcome SMS already sent</label>

          {dups.length > 0 && (
            <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              <p className="flex items-center gap-1.5 font-medium"><AlertTriangle size={14} aria-hidden /> This phone number or email is already on record.</p>
              <ul className="mt-1 space-y-0.5">
                {dups.map((d) => <li key={d.id}><Link href={`/people/${d.id}`} className="font-medium underline">{d.name}</Link>{d.phone ? ` · ${d.phone}` : ""}{d.email ? ` · ${d.email}` : ""} <span className="text-xs">(open the existing person)</span></li>)}
              </ul>
              <p className="mt-1 text-xs">If this is a different person, press Register anyway.</p>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            {dups.length > 0
              ? <SubmitButton name="allow_duplicate" value="1" className={btn} pendingLabel="Registering…">Register anyway</SubmitButton>
              : <SubmitButton className={btn} pendingLabel="Registering…">Register</SubmitButton>}
          </div>
          <p className="text-xs text-ink-3">Two follow-ups are created, Pastoral Care and Virtual cell. Nobody is assigned automatically: choose the Pastoral Care member and the virtual cell afterwards, from Unassigned.</p>
        </form>
      </dialog>
    </>
  );
}
