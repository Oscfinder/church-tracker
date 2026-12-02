"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteService } from "@/lib/actions";
import { btnGhost, field } from "@/components/ui";

export type ServiceChoice = { id: string; label: string; present: number };

/** Dropdown of every service (newest first) with a delete button for the selected one. `canManage` (full access only) shows the delete button; a leader can only choose a service. */
export function ServicePicker({ services, currentId, canManage = true }: { services: ServiceChoice[]; currentId: string; canManage?: boolean }) {
  const router = useRouter();
  const current = services.find((s) => s.id === currentId);

  if (!services.length) return null;
  return (
    <>
      <select
        aria-label="Choose a service"
        value={currentId}
        onChange={(e) => router.push(`/checkin?service=${e.target.value}`)}
        className={`${field} !w-auto min-w-72 max-w-full`}
      >
        {services.map((s) => <option key={s.id} value={s.id}>{s.label} ({s.present} present)</option>)}
      </select>

      {current && canManage && (
        <form
          action={deleteService}
          onSubmit={(e) => {
            const ok = window.confirm(
              `Delete "${current.label}"?\n\nThis removes its ${current.present} attendance record${current.present === 1 ? "" : "s"}. ` +
              `People's visit counts, and so their first/second/third timer or member stage, will be recalculated. This cannot be undone.`,
            );
            if (!ok) e.preventDefault();
          }}
        >
          <input type="hidden" name="service_id" value={current.id} />
          <button className={`${btnGhost} text-red-700`} aria-label="Delete this service"><Trash2 size={14} aria-hidden /> Delete</button>
        </form>
      )}
    </>
  );
}
