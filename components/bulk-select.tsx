"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { DeleteButton } from "@/components/delete-button";

// Admin only: tick people on the People list and delete them together. The selection is kept here, so it survives moving between pages of the table.

type Sel = { picked: Set<string>; toggle: (id: string) => void; clear: () => void; setAll: (ids: string[]) => void };
const Ctx = createContext<Sel | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const sel: Sel = {
    picked,
    toggle: (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    clear: () => setPicked(new Set()),
    setAll: (ids) => setPicked(new Set(ids)),
  };
  return <Ctx.Provider value={sel}>{children}</Ctx.Provider>;
}

export function RowCheck({ id, name }: { id: string; name: string }) {
  const s = useContext(Ctx);
  if (!s) return null;
  return <input type="checkbox" checked={s.picked.has(id)} onChange={() => s.toggle(id)} aria-label={`Select ${name}`} className="size-4" />;
}

/** The bar above the table: how many are ticked, tick everyone on the list, and Delete selected. */
export function BulkBar({ allIds }: { allIds: string[] }) {
  const s = useContext(Ctx);
  if (!s) return null;
  const picked = [...s.picked].filter((id) => allIds.includes(id)); // someone no longer on the list (filtered out) is dropped
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-background/60 px-4 py-2.5 text-sm">
      <span className="num font-medium text-ink">{picked.length} selected</span>
      <button type="button" className="text-xs font-medium text-brand hover:underline" onClick={() => s.setAll(allIds)}>Select all {allIds.length} on this list</button>
      {picked.length > 0 && <button type="button" className="text-xs font-medium text-ink-3 hover:underline" onClick={s.clear}>Clear</button>}
      <span className="ml-auto"><DeleteButton kind="people" ids={picked} label="Delete selected" onDone={s.clear} /></span>
    </div>
  );
}
