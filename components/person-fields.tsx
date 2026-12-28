"use client";

import { useEffect, useRef, useState } from "react";
import { AGE_GROUPS, DECISIONS, HOW_HEARD, MONTH_NAMES, type Birthday, type FirstTimerDetails } from "@/lib/person-info";
import { field } from "@/components/ui";

// Form pieces shared by Add first timer, Add member and Edit person. Each is a plain group of named inputs inside the caller's <form>.

const LABEL = "mb-1 block text-xs font-medium text-ink-3";

/** Surname and First name: both required. The app builds the full name ("First Surname") from them. */
export function NameFields({ prefix, surname = "", firstName = "" }: { prefix: string; surname?: string; firstName?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div><label className={LABEL} htmlFor={`${prefix}_surname`}>Surname</label>
        <input id={`${prefix}_surname`} name="surname" type="text" required defaultValue={surname} autoComplete="family-name" className={field} /></div>
      <div><label className={LABEL} htmlFor={`${prefix}_first_name`}>First name</label>
        <input id={`${prefix}_first_name`} name="first_name" type="text" required defaultValue={firstName} autoComplete="given-name" className={field} /></div>
    </div>
  );
}

/** Day, Month and an optional Year. Day and month go together; a birth year sets the age group. */
export function BirthdayFields({ prefix, value }: { prefix: string; value?: Birthday }) {
  const thisYear = new Date().getFullYear();
  return (
    <div>
      <div className={LABEL}>Birthday</div>
      <div className="grid grid-cols-[5rem_1fr_6rem] gap-2">
        <select id={`${prefix}_birth_day`} name="birth_day" defaultValue={value?.birth_day ?? ""} aria-label="Birthday: day" className={field}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <select id={`${prefix}_birth_month`} name="birth_month" defaultValue={value?.birth_month ?? ""} aria-label="Birthday: month" className={field}>
          <option value="">Month</option>
          {MONTH_NAMES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <input id={`${prefix}_birth_year`} name="birth_year" type="number" inputMode="numeric" min={1900} max={thisYear} placeholder="Year" defaultValue={value?.birth_year ?? ""} aria-label="Birthday: year (optional)" className={field} />
      </div>
      <p className="mt-1 text-xs text-ink-3">The year is optional. If you give it, the age group is set for you.</p>
    </div>
  );
}

/**
 * The First Timers Form questions, in the order of the paper form: branch, age group (with the birthday), occupation,
 * how they heard about us, born again, and the four decisions. All optional.
 */
/** Adding a first timer (no `value`) starts the Branch as "Satellite"; editing someone shows what is saved, even if empty. */
export function FirstTimerFields({ prefix, value }: { prefix: string; value?: Partial<FirstTimerDetails> & Partial<Birthday> }) {
  const initialHow = value?.how_heard ?? "";
  const [how, setHow] = useState<string>(initialHow);
  const select = useRef<HTMLSelectElement>(null);
  // The dialog resets its form when it closes; put the "Others" text box back to match.
  useEffect(() => {
    const form = select.current?.form;
    if (!form) return;
    const onReset = () => setTimeout(() => setHow(initialHow));
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [initialHow]);
  const picked = new Set<string>(value?.decisions ?? []);

  return (
    <div className="space-y-3">
      <div><label className={LABEL} htmlFor={`${prefix}_branch`}>Branch (the TCN branch you attended)</label>
        <input id={`${prefix}_branch`} name="branch" type="text" defaultValue={value ? value.branch ?? "" : "Satellite"} className={field} /></div>
      <div><label className={LABEL} htmlFor={`${prefix}_age_group`}>Age group</label>
        <select id={`${prefix}_age_group`} name="age_group" defaultValue={value?.age_group ?? ""} className={field}>
          <option value="">Not given</option>
          {AGE_GROUPS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
        </select></div>
      <BirthdayFields prefix={prefix} value={{ birth_day: value?.birth_day ?? null, birth_month: value?.birth_month ?? null, birth_year: value?.birth_year ?? null }} />
      <div><label className={LABEL} htmlFor={`${prefix}_occupation`}>Occupation</label>
        <input id={`${prefix}_occupation`} name="occupation" type="text" defaultValue={value?.occupation ?? ""} className={field} /></div>
      <div><label className={LABEL} htmlFor={`${prefix}_how_heard`}>How did you hear about us?</label>
        <select ref={select} id={`${prefix}_how_heard`} name="how_heard" value={how} onChange={(e) => setHow(e.target.value)} className={field}>
          <option value="">Not given</option>
          {HOW_HEARD.map((h) => <option key={h.v} value={h.v}>{h.l}</option>)}
        </select>
        {how === "others" && (
          <input name="how_heard_other" type="text" defaultValue={value?.how_heard_other ?? ""} placeholder="Please say how" aria-label="How did you hear about us: other" className={`${field} mt-2`} />
        )}</div>
      <div><label className={LABEL} htmlFor={`${prefix}_born_again`}>Are you born again?</label>
        <select id={`${prefix}_born_again`} name="born_again" defaultValue={value?.born_again === true ? "yes" : value?.born_again === false ? "no" : ""} className={field}>
          <option value="">Not given</option><option value="yes">Yes</option><option value="no">No</option>
        </select></div>
      <fieldset>
        <legend className={LABEL}>Decisions (tick all that apply)</legend>
        <div className="space-y-1.5">
          {DECISIONS.map((d) => (
            <label key={d.v} className="flex items-center gap-2 text-sm text-ink-2">
              <input type="checkbox" name="decisions" value={d.v} defaultChecked={picked.has(d.v)} /> {d.l}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-ink-3">For information only. Ticking these does not create any follow-up.</p>
      </fieldset>
    </div>
  );
}
