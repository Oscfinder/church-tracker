import Link from "next/link";
import { fmtShort } from "@/lib/dates";
import type { Model } from "@/lib/compute";
import type { MissedItem } from "@/lib/missed-service";
import type { ContactMethod } from "@/lib/types";
import { MissedServiceActions } from "@/components/follow-up-actions";
import { Card, Empty, PersonLink, td, tdSn, th } from "@/components/ui";
import { IntegratedLine } from "@/components/integrated-line";
import type { Scope } from "@/lib/scope";
import { PagedTable } from "@/components/paged-table";

const METHOD_LABEL: Record<ContactMethod, string> = { call: "Called", sms: "SMS sent", whatsapp: "WhatsApp", visit: "Visited" };
const STATUS = { needs: "bg-amber-100 text-amber-900", contacted: "bg-sky-100 text-sky-900" } as const;

/**
 * The missed-service items as a table: who, cell and leader, the service they missed, how many in a row, the last contact, status and Log contact.
 * Used by the Follow-ups "Missed service" tab and by a cell leader's My people page.
 */
export function MissedTable({ items, m, empty, clearHref, authors, scope }: { items: MissedItem[]; m: Model; empty: string; clearHref?: string; authors?: Map<string, string>; scope?: Scope }) {
  return (
    <Card className="!p-0">
      {items.length === 0 ? (
        <Empty>
          {empty}
          {clearHref && <> <Link href={clearHref} className="font-medium text-brand underline">Clear filters</Link></>}
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
              <th className={th}>S/N</th><th className={th}>Person</th><th className={th}>Virtual cell and leader</th><th className={th}>Service missed</th>
              <th className={th}>In a row</th><th className={th}>Last contact</th><th className={th}>Status</th><th className={th}>Actions</th>
            </tr></thead>} rows={items.map((i, n) => {
                const p = m.personById.get(i.personId);
                const last = i.lastContact;
                const by = last?.logged_by ? m.personById.get(authors?.get(last.logged_by) ?? "")?.full_name ?? null : null; // who logged it
                return (
                  <tr key={i.key} className={i.overdue ? "bg-red-50/60" : "hover:bg-background/60"}>
                    <td className={tdSn}>{n + 1}</td>
                    <td className={td}>
                      <PersonLink id={i.personId} name={p?.full_name ?? "Unknown"} />
                      {p?.phone && <a href={`tel:${p.phone}`} className="block text-xs text-ink-3 hover:text-brand">{p.phone}</a>}
                      {scope && p && <IntegratedLine p={p} m={m} scope={scope} />}
                    </td>
                    <td className={td}>
                      <div className="font-medium">{i.cellName}</div>
                      <div className="text-xs text-ink-3">{i.leaderName ?? "No leader set"}</div>
                    </td>
                    <td className={`${td} num ${i.overdue ? "font-semibold text-red-700" : "text-ink-2"}`}>{fmtShort(i.lastDate)}</td>
                    <td className={`${td} num`}>{i.inRow}</td>
                    <td className={`${td} text-ink-2`}>
                      {last ? <>{METHOD_LABEL[last.method]} <span className="num">{fmtShort(last.created_at)}</span>{by ? ` by ${by}` : ""}{i.contacts.length > 1 ? ` · ${i.contacts.length} contacts` : ""}</> : <span className="text-ink-3">Not contacted yet</span>}
                    </td>
                    <td className={td}>
                      <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${i.overdue ? "bg-red-100 text-red-800" : STATUS[i.status]}`}>
                        {i.overdue ? "Overdue" : i.status === "needs" ? "Needs first contact" : "Contacted"}
                      </span>
                      {i.again && <div className="mt-1 text-xs text-ink-3">Missed again since the last contact</div>}
                    </td>
                    <td className={td}><MissedServiceActions personId={i.personId} serviceId={i.startServiceId} who={p?.full_name} /></td>
                  </tr>
                );
              })} />
        </div>
      )}
    </Card>
  );
}
