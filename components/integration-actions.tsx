"use client";

import { Undo2 } from "lucide-react";
import { undoIntegrated } from "@/lib/actions";
import { btnGhost } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";

/** Undo Integrated (Admin, Pastor and Minister only; the server checks again). Asks first. It does not touch the person's department, home cell or fellowship. */
export function UndoIntegratedButton({ personId, name }: { personId: string; name: string }) {
  return (
    <form action={undoIntegrated}
      onSubmit={(e) => { if (!window.confirm(`Undo Integrated for ${name}? Their department, home cell and fellowship stay as they are. This is recorded.`)) e.preventDefault(); }}>
      <input type="hidden" name="person_id" value={personId} />
      <SubmitButton className={`${btnGhost} !px-2.5 !py-1 text-xs`}><Undo2 size={12} aria-hidden /> Undo Integrated</SubmitButton>
    </form>
  );
}
