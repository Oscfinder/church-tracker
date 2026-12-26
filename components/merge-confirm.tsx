"use client";

import { useActionState } from "react";
import { mergePeople } from "@/lib/admin-actions";
import { SubmitButton } from "@/components/spinner";
import { btn } from "@/components/ui";

/** The last step of a merge: the preview above has said exactly what moves; this is the button. Never runs by itself. */
export function MergeConfirm({ keep, drop, keepName, dropName }: { keep: string; drop: string; keepName: string; dropName: string }) {
  const [state, action] = useActionState(mergePeople, {});
  if (state.ok) return <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{state.ok}</p>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="keep" value={keep} />
      <input type="hidden" name="drop" value={drop} />
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <SubmitButton className={btn} pendingLabel="Merging…">Merge {dropName} into {keepName}</SubmitButton>
    </form>
  );
}
