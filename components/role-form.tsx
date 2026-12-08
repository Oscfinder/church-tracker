"use client";

import { useState } from "react";
import { setRole } from "@/lib/actions";
import { btn, field } from "@/components/ui";
import type { Department, Role } from "@/lib/types";
import { SubmitButton } from "@/components/spinner";

const ROLES: { v: Role; l: string }[] = [
  { v: "attendee", l: "Attendee (stage follows attendance)" },
  { v: "member", l: "Member" },
  { v: "minister", l: "Minister" },
  { v: "pastor", l: "Pastor (general, no department)" },
];

export function RoleForm({ personId, role: initial, departmentId, departments }: { personId: string; role: Role; departmentId: string | null; departments: Department[] }) {
  const [role, setR] = useState<Role>(initial);
  const needsDept = role === "minister"; // a minister has a department; workers are placed in one from the "Serving department" box
  return (
    <form action={setRole} className="space-y-2">
      <input type="hidden" name="person_id" value={personId} />
      <select name="role" value={role} onChange={(e) => setR(e.target.value as Role)} className={field}>
        {ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
      </select>
      {needsDept && (
        <select name="department_id" defaultValue={departmentId ?? ""} required className={field}>
          <option value="" disabled>Choose department…</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      )}
      <SubmitButton className={btn}>Save role</SubmitButton>
    </form>
  );
}
