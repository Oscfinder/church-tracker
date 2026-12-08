"use client";

import { CheckCheck, RotateCcw } from "lucide-react";
import { reopenAttendance, submitAttendance } from "@/lib/actions";
import { btn, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";

/** A leader's Submit attendance button for one cell. Submitting is final for them, so it asks first. */
export function SubmitAttendanceButton({ cellId, serviceId, cellName, forLeader }: { cellId: string; serviceId: string; cellName: string; forLeader?: string | null | false }) {
  // forLeader (full access only): submit on behalf of the cell's leader; false/undefined = the leader submitting for themselves
  const onBehalf = forLeader !== undefined && forLeader !== false;
  return (
    <form action={submitAttendance}
      onSubmit={(e) => {
        const msg = onBehalf
          ? `Submit attendance for ${cellName} on behalf of ${forLeader || "its leader"}?\n\nThe leader will not be able to mark or unmark anyone in ${cellName} for this service afterwards. It is recorded as submitted on their behalf by you. You can re-open it later.`
          : `Submit attendance for ${cellName}?\n\nThis is final: you will not be able to mark or unmark anyone in ${cellName} for this service afterwards. Only a pastor, minister or the pastoral team can re-open it.`;
        if (!window.confirm(msg)) e.preventDefault();
      }}>
      <input type="hidden" name="cell_id" value={cellId} />
      <input type="hidden" name="service_id" value={serviceId} />
      <SubmitButton className={`${onBehalf ? btnGhost : btn} !px-3 !py-1.5`} pendingLabel="Submitting…"><CheckCheck size={14} aria-hidden /> {onBehalf ? "Submit for leader" : "Submit attendance"}</SubmitButton>
    </form>
  );
}

/** Re-open a submitted cell (full access only), with an optional reason that is stored. */
export function ReopenAttendanceButton({ cellId, serviceId, cellName }: { cellId: string; serviceId: string; cellName: string }) {
  return (
    <form action={reopenAttendance} className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => { if (!window.confirm(`Re-open ${cellName} for this service? Its leader will be able to mark attendance again.`)) e.preventDefault(); }}>
      <input type="hidden" name="cell_id" value={cellId} />
      <input type="hidden" name="service_id" value={serviceId} />
      <input type="text" name="reason" maxLength={300} placeholder="Reason (optional)" aria-label={`Reason for re-opening ${cellName}`} className={`${field} !w-48 !py-1.5 text-xs`} />
      <SubmitButton className={`${btnGhost} !px-2.5 !py-1.5 text-xs`} pendingLabel="Re-opening…"><RotateCcw size={12} aria-hidden /> Re-open</SubmitButton>
    </form>
  );
}
