"use client";

import { useRef } from "react";
import { X } from "lucide-react";
import { createService } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";

/**
 * "+ New service" on Check-in (full access). It used to be a small popover under the button, which ran off the right edge of a phone.
 * Now it is a modal dialog like the app's other forms: on a phone a bottom sheet (full width, stuck to the bottom, clear of the safe area),
 * from 768px up a small centred box. Same form and the same createService action.
 */
export function NewServiceMenu({ defaultDate }: { defaultDate: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className={btnGhost} onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">+ New service</button>

      <dialog
        ref={dialog}
        aria-labelledby="new-service-title"
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90vh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-b-0 border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40 md:inset-0 md:m-auto md:h-fit md:w-80 md:max-w-sm md:rounded-xl md:border-b"
      >
        <form action={async (fd) => { try { await createService(fd); } finally { close(); } }} className="space-y-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-left md:pb-4">
          <div className="flex items-center justify-between">
            <h2 id="new-service-title" className="text-base font-semibold text-ink">New service</h2>
            <button type="button" onClick={close} aria-label="Close" className="grid size-11 place-items-center rounded-full text-ink-3 hover:bg-background"><X size={16} aria-hidden /></button>
          </div>
          <div><label htmlFor="ns_date" className="mb-1 block text-xs font-medium text-ink-3">Date</label>
            <input id="ns_date" type="date" name="service_date" required defaultValue={defaultDate} className={field} /></div>
          <div><label htmlFor="ns_type" className="mb-1 block text-xs font-medium text-ink-3">Type</label>
            <input id="ns_type" type="text" name="type" defaultValue="Sunday Service" className={field} /></div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={`${btnGhost} min-h-11 !px-4`} onClick={close}>Cancel</button>
            <SubmitButton className={`${btn} min-h-11 !px-4`} pendingLabel="Creating…">Create</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
