"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { field } from "@/components/ui";
import type { Leader } from "@/components/add-group-modal";

const KEEP = "__keep"; // the leader's name is not a person on record: leave it as it is

/**
 * A searchable leader picker for the add and edit forms of a cell or group. It submits `name` (the person's id, "" for no leader, or "__keep"), like the dropdown it replaces.
 * "Not leading anything yet" comes first, then "Already leading" (a person may lead more than one group, so they can still be chosen), each sorted by name.
 * Arrow keys move, Enter chooses, Escape closes. The list is as wide as the field, which is the full width of the form on a phone.
 */
export function LeaderPicker({ id, name = "leader_id", leaders, defaultValue = "", keepName }: { id: string; name?: string; leaders: Leader[]; defaultValue?: string; keepName?: string | null }) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  // The form's reset (the add and edit dialogs reset it on close) puts the picker back to where it started.
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const onReset = () => setTimeout(() => { setValue(defaultValue); setOpen(false); setQ(""); });
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const { notLeading, leading } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = leaders.filter((l) => !needle || l.name.toLowerCase().includes(needle)).sort((a, b) => a.name.localeCompare(b.name));
    return { notLeading: list.filter((l) => !l.units), leading: list.filter((l) => !!l.units) };
  }, [leaders, q]);

  // One flat list in the order shown, for the arrow keys.
  const rows: { value: string; label: string; sub?: string }[] = [
    { value: "", label: "No leader" },
    ...(keepName ? [{ value: KEEP, label: keepName, sub: "current, not on record" }] : []),
    ...notLeading.map((l) => ({ value: l.id, label: l.name })),
    ...leading.map((l) => ({ value: l.id, label: l.name, sub: `Leads ${l.units}` })),
  ];
  const selected = value === "" ? "No leader" : value === KEEP ? keepName ?? "" : leaders.find((l) => l.id === value)?.name ?? "No leader";

  function choose(v: string) { setValue(v); setOpen(false); setQ(""); }
  function toggle() {
    if (open) { setOpen(false); return; }
    setOpen(true); setQ(""); setActive(Math.max(0, rows.findIndex((r) => r.value === value)));
    setTimeout(() => input.current?.focus());
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(rows.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); const r = rows[Math.min(active, rows.length - 1)]; if (r) choose(r.value); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  }
  useEffect(() => { document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" }); }, [active, listId, open]);

  const item = (r: (typeof rows)[number], i: number) => (
    <li key={`${r.value}-${i}`} id={`${listId}-${i}`} role="option" aria-selected={r.value === value}
      onMouseDown={(e) => { e.preventDefault(); choose(r.value); }} onMouseEnter={() => setActive(i)}
      className={`flex cursor-pointer items-start gap-2 px-3 py-2 text-sm ${i === active ? "bg-background" : ""}`}>
      <span className="mt-0.5 w-4 shrink-0">{r.value === value && <Check size={14} aria-hidden className="text-brand" />}</span>
      <span className="min-w-0">
        <span className="block text-ink">{r.label}</span>
        {r.sub && <span className="block text-xs text-ink-3">{r.sub}</span>}
      </span>
    </li>
  );
  const head = (t: string) => <li key={t} role="presentation" className="bg-background/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-3">{t}</li>;
  const top = rows.length - notLeading.length - leading.length; // "No leader" and the current-name row come first

  return (
    <div ref={root} className="relative">
      <input type="hidden" name={name} value={value} />
      <button type="button" id={id} onClick={toggle} aria-haspopup="listbox" aria-expanded={open} className={`${field} flex items-center justify-between gap-2 text-left`}>
        <span className="truncate">{selected}</span><ChevronDown size={15} aria-hidden className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-lg border border-line bg-surface shadow-lg">
          <div className="relative border-b border-line">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input ref={input} type="search" value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKey}
              placeholder="Search by name" aria-label="Search leaders by name" role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={`${listId}-${active}`}
              className="w-full bg-transparent py-2.5 pl-9 pr-3 text-sm outline-none" />
          </div>
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {rows.slice(0, top).map((r, i) => item(r, i))}
            {notLeading.length > 0 && head("Not leading anything yet")}
            {notLeading.map((l, k) => item(rows[top + k], top + k))}
            {leading.length > 0 && head("Already leading")}
            {leading.map((l, k) => item(rows[top + notLeading.length + k], top + notLeading.length + k))}
            {notLeading.length + leading.length === 0 && <li role="presentation" className="px-3 py-3 text-sm text-ink-3">No one matches.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
