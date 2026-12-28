"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CircleCheck, Home, MessageCircle, MessageSquare, Phone, RotateCcw, X } from "lucide-react";
import { closeFollowUp, logContact, logMissedContact, reopenFollowUp } from "@/lib/actions";
import { REOPEN_MAX_CHARS } from "@/lib/reopen";
import { btnGhost, field } from "@/components/ui";
import type { ContactMethod, FollowUpStatus, Touchpoint } from "@/lib/types";
import { Spinner } from "@/components/spinner";

const METHODS: { v: ContactMethod; l: string; Icon: typeof Phone }[] = [
  { v: "call", l: "Call", Icon: Phone },
  { v: "sms", l: "SMS sent", Icon: MessageSquare },
  { v: "whatsapp", l: "WhatsApp", Icon: MessageCircle },
  { v: "visit", l: "Visit", Icon: Home },
];

/** The dialog is only mounted while open, so a long list of follow-ups stays light. */
function LogDialog({ id, who, onClose, onSave }: { id: string; who?: string; onClose: () => void; onSave: (method: ContactMethod, note: string) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [method, setMethod] = useState<ContactMethod>("call");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => { ref.current?.showModal(); }, []);

  function save(e: React.FormEvent) {
    e.preventDefault();
    start(async () => { await onSave(method, note); onClose(); });
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={save} className="space-y-4 p-5 text-left">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">Log a contact</h2>
            {who && <p className="text-sm text-ink-3">{who}</p>}
          </div>
          <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-ink-3">How did you reach them?</legend>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.map(({ v, l, Icon }) => (
              <label key={v} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${method === v ? "border-brand bg-brand/5 text-brand" : "border-line text-ink-2 hover:bg-background"}`}>
                <input type="radio" name="method" value={v} checked={method === v} onChange={() => setMethod(v)} className="sr-only" />
                <Icon size={15} aria-hidden /> {l}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor={`note-${id}`} className="mb-1 block text-xs font-medium text-ink-3">Note (optional)</label>
          <textarea id={`note-${id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="What was said, or what to do next" className={`${field} resize-none`} />
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={() => ref.current?.close()}>Cancel</button>
          <button disabled={pending} className="inline-flex items-center justify-center rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
            {pending ? <><Spinner /> Saving…</> : "Save contact"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

const KIND_LABEL: Record<Touchpoint, string> = { pastoral_care: "Pastoral Care", cell: "Virtual cell", homogeneous: "Homogeneous group", fellowship: "Fellowship" };

/** "Close this follow-up?": nothing is saved until "Yes, close it". Cancel, Escape and a click outside only dismiss it. Mounted only while open. */
function CloseDialog({ who, kind, onClose, onConfirm }: { who?: string; kind?: Touchpoint; onClose: () => void; onConfirm: () => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  useEffect(() => { ref.current?.showModal(); }, []);
  const confirm = () => { if (pending) return; start(async () => { await onConfirm(); onClose(); }); };
  return (
    <dialog ref={ref} onClose={onClose}
      onCancel={(e) => { if (pending) e.preventDefault(); }}
      onClick={(e) => { if (e.target === ref.current && !pending) ref.current?.close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40">
      <div className="space-y-4 p-5 text-left">
        <h2 className="text-base font-semibold text-ink">Close this follow-up?</h2>
        <p className="text-sm text-ink-2">
          {who ?? "This person"}{kind ? ` - ${KIND_LABEL[kind]}` : ""}. Closing does not change their stage or whether they are Integrated.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} disabled={pending} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="button" onClick={confirm} disabled={pending} aria-busy={pending}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50">
            {pending ? <><Spinner /> Closing…</> : "Yes, close it"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** "Reopen this follow-up?": a reason is required, and nothing is reopened until "Yes, reopen it". Mounted only while open. */
function ReopenDialog({ id, who, kind, onClose }: { id: string; who?: string; kind?: Touchpoint; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => { ref.current?.showModal(); }, []);
  const ready = reason.trim().split(/\s+/).filter(Boolean).length >= 2 && reason.trim().length >= 8;
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !ready) return;
    start(async () => {
      const r = await reopenFollowUp(id, reason);
      if (r.error) { setError(r.error); return; }
      onClose();
    });
  }
  return (
    <dialog ref={ref} onClose={onClose}
      onCancel={(e) => { if (pending) e.preventDefault(); }}
      onClick={(e) => { if (e.target === ref.current && !pending) ref.current?.close(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40">
      <form onSubmit={save} className="space-y-4 p-5 text-left">
        <h2 className="text-base font-semibold text-ink">Reopen this follow-up?</h2>
        <p className="text-sm text-ink-2">
          {who ?? "This person"}{kind ? ` - ${KIND_LABEL[kind]}` : ""}. It goes back to In progress and keeps its logged contacts. Their stage and Integrated status do not change.
        </p>
        <div>
          <label htmlFor={`reopen-${id}`} className="mb-1 block text-xs font-medium text-ink-3">Reason (required)</label>
          <textarea id={`reopen-${id}`} value={reason} onChange={(e) => { setReason(e.target.value); setError(""); }} rows={3} maxLength={REOPEN_MAX_CHARS} required
            placeholder="Why is it being reopened?" className={`${field} resize-none`} />
          <div className="mt-1 text-right text-xs text-ink-3 num">{reason.length}/{REOPEN_MAX_CHARS}</div>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} disabled={pending} onClick={() => ref.current?.close()}>Cancel</button>
          <button disabled={pending || !ready} aria-busy={pending}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
            {pending ? <><Spinner /> Reopening…</> : "Yes, reopen it"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/**
 * Two clear buttons per follow-up: Log contact (opens a small form) and Close. A Pastoral Care follow-up can only be closed after a contact has been
 * logged (the button is greyed out until then; the server checks it too). Closing never changes the person's stage or Integrated badge.
 */
export function FollowUpActions({ id, status, disabled, who, kind, needsContactToClose, hasContact, reopen }: { id: string; status: FollowUpStatus; disabled?: boolean; who?: string; kind?: Touchpoint; needsContactToClose?: boolean; hasContact?: boolean; reopen?: { can: boolean; note: string | null } }) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  if (status === "closed") {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xs text-ink-3">Closed</span>
        {reopen?.can && (
          <button type="button" onClick={() => setReopening(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-2 hover:bg-background">
            <RotateCcw size={12} aria-hidden /> Reopen
          </button>
        )}
        {reopen?.note && <span className="text-xs text-ink-3">{reopen.note}</span>}
        {reopening && <ReopenDialog id={id} who={who} kind={kind} onClose={() => setReopening(false)} />}
      </div>
    );
  }
  const blocked = !!needsContactToClose && !hasContact;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" disabled={disabled} onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50">
        <Phone size={12} aria-hidden /> Log contact
      </button>
      <button type="button" disabled={disabled || blocked} title={blocked ? "Log a contact first" : "Close this follow-up"}
        onClick={() => setClosing(true)}
        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-2 hover:bg-background disabled:cursor-not-allowed disabled:opacity-50">
        <CircleCheck size={12} aria-hidden /> Close
      </button>
      {open && <LogDialog id={id} who={who} onClose={() => setOpen(false)} onSave={(m, n) => logContact(id, m, n)} />}
      {closing && <CloseDialog who={who} kind={kind} onClose={() => setClosing(false)} onConfirm={() => closeFollowUp(id)} />}
    </div>
  );
}

/** The same Log contact flow for a missed-service item (a person who missed a service whose cell attendance was submitted). */
export function MissedServiceActions({ personId, serviceId, who }: { personId: string; serviceId: string; who?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50">
        <Phone size={12} aria-hidden /> Log contact
      </button>
      {open && <LogDialog id={`${personId}-${serviceId}`} who={who} onClose={() => setOpen(false)} onSave={(m, n) => logMissedContact(personId, serviceId, m, n)} />}
    </div>
  );
}
