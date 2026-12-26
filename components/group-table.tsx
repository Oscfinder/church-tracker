"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { td, tdSn, th } from "@/components/ui";
import { EditGroupModal } from "@/components/edit-group-modal";
import type { Leader } from "@/components/add-group-modal";
import { PagedTable } from "@/components/paged-table";
import { DeleteButton } from "@/components/delete-button";

export type GroupRow = {
  id: string; name: string; kind: "cell" | "home_cell" | "homogeneous" | "fellowship"; leader: string | null; memberCount: number;
  capacity?: number; // set for virtual cells: shown as "3/5"
  integrated: number; total: number; open: number; // first-timer follow-ups for this group
};

/** One table of cells or groups, same look as the People table. A row opens the group's detail page. */
export function GroupTable({ rows, empty, leaders, canDelete = false }: { rows: GroupRow[]; empty: string; leaders: Leader[]; canDelete?: boolean }) {
  const router = useRouter();

  return (
    <div className="overflow-x-auto">
      <PagedTable label="cells and groups" tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
          <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Leader</th>
          <th className={th}>Members</th><th className={th}>Follow-ups closed</th><th className={th}>Actions</th>
        </tr></thead>} rows={rows.length === 0 ? [<tr key="empty"><td colSpan={6} className="py-8 text-center text-sm text-ink-3">{empty}</td></tr>] : rows.map((r, i) => (
            <tr key={r.id} onClick={() => router.push(`/groups/${r.id}`)} className="cursor-pointer hover:bg-background/60">
              <td className={tdSn}>{i + 1}</td>
              <td className={td}>
                <Link href={`/groups/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink hover:text-brand hover:underline">{r.name}</Link>
              </td>
              <td className={`${td} text-ink-2`}>{r.leader ?? "–"}</td>
              <td className={`${td} num`}>{r.capacity ? `${r.memberCount}/${r.capacity}` : r.memberCount}</td>
              <td className={`${td} num text-ink-2`}>{r.total ? `${r.integrated} of ${r.total}` : "–"}</td>
              <td className={td} onClick={(e) => e.stopPropagation()}>
                <div className="flex flex-wrap items-center gap-3">
                  <EditGroupModal compact leaders={leaders} group={{ id: r.id, name: r.name, kind: r.kind, leader_name: r.leader }} />
                  {canDelete && r.kind !== "fellowship" && <DeleteButton kind="group" ids={[r.id]} label="Delete" compact />}
                  {r.open > 0
                    ? <Link href={`/follow-ups?group=${r.id}`} className="whitespace-nowrap text-xs font-medium text-brand hover:underline">{r.open} open follow-up{r.open === 1 ? "" : "s"} &rarr;</Link>
                    : <span className="text-xs text-ink-3">No open follow-ups</span>}
                </div>
              </td>
            </tr>
          ))} />
    </div>
  );
}
