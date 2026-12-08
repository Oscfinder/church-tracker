"use client";

import { useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import { LogOut } from "lucide-react";
import { logout } from "@/lib/auth-actions";
import { btnGhost } from "@/components/ui";
import { Spinner } from "@/components/spinner";

function ConfirmButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
      {pending ? <><Spinner /> Logging out…</> : "Log out"}
    </button>
  );
}

/**
 * The sidebar's Log out link. It asks first: a small dialog with Cancel (focused first) and Log out. Escape and a click outside the box close it,
 * the same as Cancel. Log out runs the same server action as before (demo cookie, or the Supabase session) and goes to /login.
 */
export function LogoutButton({ triggerClassName, iconSize = 12 }: { triggerClassName?: string; iconSize?: number } = {}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = `${useId()}-logout-title`; // the sidebar and the More sheet each have one, so the id must be unique
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={triggerClassName ?? "inline-flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-brand"}>
        <LogOut size={iconSize} aria-hidden /> Log out
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={(e) => { if (e.target === dialog.current) close(); }} // a click on the dimmed area outside the box
        className="m-auto w-[calc(100%-2rem)] max-w-xs rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form action={logout} className="space-y-4 p-5 text-left">
          <h2 id={titleId} className="text-base font-semibold text-ink">Log out of Growth Tracker?</h2>
          <div className="flex justify-end gap-2">
            {/* Cancel comes first and has autoFocus, so focus starts on it (and Enter does not log anyone out by accident) */}
            <button type="button" autoFocus className={`${btnGhost} min-h-11 !px-4`} onClick={close}>Cancel</button>
            <ConfirmButton />
          </div>
        </form>
      </dialog>
    </>
  );
}
