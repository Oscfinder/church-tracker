"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2, X } from "lucide-react";
import { previewDelete, runDelete, type DeleteKind, type DeletePreview } from "@/lib/admin-actions";
import { btnGhost, field } from "@/components/ui";
import { Spinner } from "@/components/spinner";

/**
 * Admin only (the page decides whether to show it; the server refuses anyone else). Opens a dialog with exactly what will be removed, with the counts,
 * and asks the Admin to type the person's name (or DELETE for several people) before it deletes. No undo.
 */
export function DeleteButton({ kind, ids, label = "Delete", compact = false, iconOnly = false, afterDelete = "refresh", className = "", onDone }: {
  kind: DeleteKind; ids: string[]; label?: string; compact?: boolean; iconOnly?: boolean; afterDelete?: "refresh" | string; className?: string; onDone?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [pending, start] = useTransition();

  async function open() {
    setLoading(true); setError(""); setTyped("");
    try {
      setPreview(await previewDelete(kind, ids));
      dialog.current?.showModal();
    } catch {
      setError("Could not check what would be deleted. Try again.");
    } finally { setLoading(false); }
  }
  const close = () => dialog.current?.close();
  function confirm() {
    start(async () => {
      const r = await runDelete(kind, ids, typed);
      if (r.error) { setError(r.error); return; }
      close();
      onDone?.();
      if (afterDelete === "refresh") router.refresh(); else router.push(afterDelete);
    });
  }
  const need = preview?.confirmWord ?? "";
  const ready = !preview?.blocked && (!need || (kind === "people" ? typed.trim() === need : typed.trim().replace(/\s+/g, " ").toLowerCase() === need.toLowerCase()));

  return (
    <>
      <button type="button" onClick={open} disabled={loading || ids.length === 0} title={error && !preview ? error : iconOnly ? label : undefined} aria-label={iconOnly ? label : undefined}
        className={`${iconOnly ? "inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 md:size-8 md:justify-center md:p-0" : compact ? "text-xs font-medium text-red-700 hover:underline disabled:opacity-60" : `${btnGhost} text-red-700`} ${className}`}>
        {loading ? <Spinner size={12} /> : iconOnly ? <><Trash2 size={14} aria-hidden /><span className="md:hidden">{label}</span></> : <><Trash2 size={compact ? 12 : 14} aria-hidden className="mr-1 inline align-[-2px]" />{label}</>}
      </button>
      <dialog ref={dialog} onClose={() => { setPreview(null); setTyped(""); setError(""); }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40">
        <div className="space-y-3 p-5 text-left">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">{preview?.title}</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>
          {preview?.blocked ? (
            <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{preview.blocked}</p>
          ) : (
            <>
              <p className="text-sm text-ink-2">This will remove or clear:</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-ink-2">{preview?.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
              <p className="text-sm font-medium text-red-800">There is no undo. It is written to the audit log.</p>
              {need && (
                <div>
                  <label htmlFor="del_typed" className="mb-1 block text-xs font-medium text-ink-3">{kind === "people" ? "Type DELETE to confirm" : `Type ${need} to confirm`}</label>
                  <input id="del_typed" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={field} />
                </div>
              )}
            </>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            {!preview?.blocked && (
              <button type="button" onClick={confirm} disabled={!ready || pending} aria-busy={pending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">
                {pending ? <><Spinner /> Deleting…</> : "Delete for good"}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
