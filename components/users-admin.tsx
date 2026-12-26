"use client";

import { useActionState, useRef, useState } from "react";
import { KeyRound, Plus, UserCheck, UserCog, UserX, X } from "lucide-react";
import { changeUserRole, createLogin, resetPassword, setUserActive } from "@/lib/user-actions";
import { MIN_PASSWORD } from "@/lib/auth-types";
import { MARITAL } from "@/lib/person-info";
import { btn, btnGhost, field } from "@/components/ui";
import { Spinner, SubmitButton } from "@/components/spinner";

const MODAL = "m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40";
const ROLE_OPTIONS = [
  { v: "admin", l: "Admin", hint: "Full access, including Users. Not listed as a person in People, Reports or Birthdays. Only an admin can create or change an admin" },
  { v: "pastor", l: "Pastor", hint: "Full access, including Users" },
  { v: "minister", l: "Minister", hint: "Full access, including Users. Cannot create or change Pastoral Care logins" },
  { v: "pastoral_coordinator", l: "Pastoral Care Coordinator", hint: "Assigns people and follows up. Sees Unassigned, all Pastoral Care follow-ups and First timers. No Dashboard, Reports, Oversight or Users. Only an admin or pastor can create or change this login" },
  { v: "pastoral_team", l: "Pastoral Care member", hint: "Follow-up only: sees just the first timers assigned to them. Only an admin or pastor can create or change this login" },
  { v: "leader", l: "Virtual cell leader", hint: "Sees the people and follow-ups of the virtual cells they lead (and any homogeneous group or fellowship). Home cells are not active yet" },
];

// Row actions are small icon buttons with a tooltip on a laptop, and labelled buttons when the row is a card on a phone.
const ICON_BTN = "inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-2 hover:bg-background disabled:opacity-50 md:size-8 md:justify-center md:p-0";
const Lbl = ({ children }: { children: string }) => <span className="md:hidden">{children}</span>;

export type PersonChoice = { id: string; label: string };

function Result({ error, ok }: { error?: string; ok?: string }) {
  return (
    <>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {ok && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{ok}</p>}
    </>
  );
}

function CreateForm({ people, onDone, allowed }: { people: PersonChoice[]; onDone: () => void; allowed: string[] }) {
  const [state, action, pending] = useActionState(createLogin, {});
  const [who, setWho] = useState("");
  const [role, setRole] = useState(allowed.includes("leader") ? "leader" : allowed[0] ?? "leader");
  const hint = ROLE_OPTIONS.find((r) => r.v === role)?.hint;

  return (
    <form action={action} className="space-y-3 p-5 text-left">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">Create a login</h2>
        <button type="button" onClick={onDone} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
      </div>

      <div><label htmlFor="cl_person" className="mb-1 block text-xs font-medium text-ink-3">Person</label>
        <select id="cl_person" name="person_id" required value={who} onChange={(e) => setWho(e.target.value)} className={field}>
          <option value="" disabled>Choose a person&hellip;</option>
          <option value="__new">+ Create a new person</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <p className="mt-1 text-xs text-ink-3">People who already have a login are not listed.</p></div>

      {who === "__new" && (
        <div className="space-y-3 rounded-lg border border-line bg-background/60 p-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="cl_surname" className="mb-1 block text-xs font-medium text-ink-3">Surname</label>
              <input id="cl_surname" name="new_surname" type="text" required className={field} /></div>
            <div><label htmlFor="cl_first" className="mb-1 block text-xs font-medium text-ink-3">First name</label>
              <input id="cl_first" name="new_first_name" type="text" required className={field} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="cl_gender" className="mb-1 block text-xs font-medium text-ink-3">Gender</label>
              <select id="cl_gender" name="new_gender" className={field}><option value="male">Male</option><option value="female">Female</option></select></div>
            <div><label htmlFor="cl_marital" className="mb-1 block text-xs font-medium text-ink-3">Marital status</label>
              <select id="cl_marital" name="new_marital" className={field}>{MARITAL.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></div>
          </div>
          <div><label htmlFor="cl_phone" className="mb-1 block text-xs font-medium text-ink-3">Phone (optional)</label>
            <input id="cl_phone" name="new_phone" type="tel" className={field} /></div>
          <p className="text-xs text-ink-3">Added to People as a member. Place them in a home cell from their profile.</p>
        </div>
      )}

      <div><label htmlFor="cl_email" className="mb-1 block text-xs font-medium text-ink-3">Email (their login)</label>
        <input id="cl_email" name="email" type="email" autoComplete="off" required className={field} /></div>
      <div><label htmlFor="cl_pw" className="mb-1 block text-xs font-medium text-ink-3">Temporary password</label>
        <input id="cl_pw" name="password" type="text" autoComplete="off" required minLength={MIN_PASSWORD} className={field} />
        <p className="mt-1 text-xs text-ink-3">At least {MIN_PASSWORD} characters. Share it with them; they can change it from the sidebar.</p></div>
      <div><label htmlFor="cl_role" className="mb-1 block text-xs font-medium text-ink-3">Role</label>
        <select id="cl_role" name="role" value={role} onChange={(e) => setRole(e.target.value)} className={field}>
          {ROLE_OPTIONS.filter((r) => allowed.includes(r.v)).map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
        </select>
        <p className="mt-1 text-xs text-ink-3">{hint}</p></div>

      <Result error={state.error} ok={state.ok} />
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={btnGhost} onClick={onDone}>{state.ok ? "Close" : "Cancel"}</button>
        {!state.ok && <button disabled={pending} className={btn}>{pending ? <><Spinner /> Creating…</> : "Create login"}</button>}
      </div>
    </form>
  );
}

/** Button + modal to create a login. The form is remounted on every close so it never shows an old result. */
/** `allowed` = the roles this user may give (the server checks again). */
export function CreateLoginModal({ people, allowed }: { people: PersonChoice[]; allowed: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className={btn} onClick={() => dialog.current?.showModal()}><Plus size={15} aria-hidden /> Create login</button>
      <dialog ref={dialog} onClose={() => setRound((n) => n + 1)} onClick={(e) => { if (e.target === dialog.current) close(); }} className={MODAL}>
        <CreateForm key={round} people={people} onDone={close} allowed={allowed} />
      </dialog>
    </>
  );
}

function ResetForm({ userId, name, onDone }: { userId: string; name: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(resetPassword, {});
  return (
    <form action={action} className="space-y-3 p-5 text-left">
      <input type="hidden" name="user_id" value={userId} />
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-ink">Reset password for {name}</h2>
        <button type="button" onClick={onDone} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
      </div>
      <div><label htmlFor={`rp_${userId}`} className="mb-1 block text-xs font-medium text-ink-3">New temporary password</label>
        <input id={`rp_${userId}`} name="password" type="text" autoComplete="off" required minLength={MIN_PASSWORD} className={field} />
        <p className="mt-1 text-xs text-ink-3">At least {MIN_PASSWORD} characters. Give it to {name}; they can change it after signing in.</p></div>
      <Result error={state.error} ok={state.ok} />
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={btnGhost} onClick={onDone}>{state.ok ? "Close" : "Cancel"}</button>
        {!state.ok && <button disabled={pending} className={btn}>{pending ? <><Spinner /> Saving…</> : "Reset password"}</button>}
      </div>
    </form>
  );
}

export function ResetPasswordModal({ userId, name }: { userId: string; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className={ICON_BTN} onClick={() => dialog.current?.showModal()} aria-label={`Reset password for ${name}`} title="Reset password"><KeyRound size={14} aria-hidden /><Lbl>Reset password</Lbl></button>
      <dialog ref={dialog} onClose={() => setRound((n) => n + 1)} onClick={(e) => { if (e.target === dialog.current) close(); }} className={MODAL}>
        <ResetForm key={round} userId={userId} name={name} onDone={close} />
      </dialog>
    </>
  );
}

/** Change someone else's role (a small dialog, and it asks first). Not shown for your own row: you cannot change your own role. */
export function RoleChanger({ userId, name, role, allowed }: { userId: string; name: string; role: string; allowed: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [choice, setChoice] = useState(role);
  const label = (v: string) => ROLE_OPTIONS.find((r) => r.v === v)?.l ?? v;
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className={ICON_BTN} onClick={() => dialog.current?.showModal()} aria-label={`Change role for ${name}`} title="Change role"><UserCog size={14} aria-hidden /><Lbl>Change role</Lbl></button>
      <dialog ref={dialog} onClose={() => setChoice(role)} onClick={(e) => { if (e.target === dialog.current) close(); }} className={MODAL}>
        <form action={changeUserRole} className="space-y-3 p-5 text-left"
          onSubmit={(e) => { if (choice === role || !window.confirm(`Change ${name} from ${label(role)} to ${label(choice)}? It applies the next time they open a page.`)) e.preventDefault(); else close(); }}>
          <input type="hidden" name="user_id" value={userId} />
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Change role for {name}</h2>
            <button type="button" onClick={close} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-background"><X size={16} /></button>
          </div>
          <select name="role" value={choice} onChange={(e) => setChoice(e.target.value)} aria-label={`Role for ${name}`} className={field}>
            {ROLE_OPTIONS.filter((r) => allowed.includes(r.v) || r.v === role).map((r) => <option key={r.v} value={r.v} disabled={!allowed.includes(r.v)}>{r.l}</option>)}
          </select>
          <p className="text-xs text-ink-3">{ROLE_OPTIONS.find((r) => r.v === choice)?.hint}</p>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={close}>Cancel</button>
            <SubmitButton disabled={choice === role} className={btn}>Change role</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Deactivate (asks first) or reactivate. You cannot deactivate yourself. */
export function ActiveToggle({ userId, name, active, isSelf }: { userId: string; name: string; active: boolean; isSelf: boolean }) {
  if (isSelf && active) return <span className="text-xs text-ink-3" title="You cannot deactivate your own account">(you)</span>;
  return (
    <form action={setUserActive}
      onSubmit={(e) => { if (active && !window.confirm(`Deactivate ${name}? They will not be able to log in until you reactivate them.`)) e.preventDefault(); }}>
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="active" value={active ? "0" : "1"} />
      <SubmitButton pendingLabel="" title={active ? "Deactivate" : "Reactivate"} aria-label={`${active ? "Deactivate" : "Reactivate"} ${name}`} className={`${ICON_BTN} ${active ? "text-red-700" : "text-green-800"}`}>
        {active ? <><UserX size={14} aria-hidden /><Lbl>Deactivate</Lbl></> : <><UserCheck size={14} aria-hidden /><Lbl>Reactivate</Lbl></>}
      </SubmitButton>
    </form>
  );
}
