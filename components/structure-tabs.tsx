"use client";

import Link from "next/link";
import { LinkSpinner } from "@/components/spinner";

export type StructureTab = { key: string; label: string; n: number };

/** The tab bar of Church structure: one section at a time with its count. The selected tab lives in the address (?tab=departments). On a phone the tabs scroll sideways. */
export function StructureTabs({ tabs, tab, help, basePath = "/groups", label = "Church structure" }: { tabs: StructureTab[]; tab: string; help?: string; basePath?: string; label?: string }) {
  return (
    <div className="mb-4">
      <div role="tablist" aria-label={label} className="flex flex-nowrap gap-1 overflow-x-auto whitespace-nowrap border-b border-line">
        {tabs.map((t) => {
          const on = t.key === tab;
          return (
            <Link key={t.key} href={`${basePath}?tab=${t.key}`} role="tab" aria-selected={on}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${on ? "border-brand text-brand" : "border-transparent text-ink-3 hover:text-ink"}`}>
              {t.label}<LinkSpinner />
              <span className="num rounded-full bg-background px-2 py-0.5 text-xs text-ink-2">{t.n}</span>
            </Link>
          );
        })}
      </div>
      {help && <p className="mt-2 text-xs text-ink-3">{help}</p>}
    </div>
  );
}
