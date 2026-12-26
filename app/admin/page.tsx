import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { Card, Empty, PageHeader, td, tdSn, th } from "@/components/ui";
import { PagedTable } from "@/components/paged-table";

type Audit = { id: string; at: string; by_name: string; action: string; target_name: string | null; detail: Record<string, unknown> | null };

const ACTION: Record<string, string> = {
  merge_people: "Merged two records", delete_person: "Deleted a person", delete_login: "Deleted a login", delete_group: "Deleted a cell or group",
  delete_department: "Deleted a department", reset_backup: "Downloaded the reset backup", reset_checkin_integrated: "Ran the reset (check-in and Integrated)",
};
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Admin settings: not in the main menu (link from the Users screen). Admin only. */
export default async function AdminSettings() {
  await requireAdmin();
  const { data } = await getDb().from("audit_log").select("*").order("at", { ascending: false }).range(0, 199);
  const log = (data ?? []) as Audit[];
  const tools = [
    { href: "/admin/duplicates", title: "Possible duplicates", text: "People with the same phone number, email or name, with a Merge that moves everything onto one record." },
    { href: "/admin/reset", title: "Reset check-in and Integrated records", text: "Clears attendance and the Integrated fields, after a forced full backup. Nothing runs until you press it." },
  ];
  return (
    <>
      <PageHeader title="Admin settings" subtitle="Only an Admin sees this page. Every merge, delete and reset is written to the audit log below." />
      <div className="mb-8 grid gap-4 md:grid-cols-2">
        {tools.map((t) => (
          <Link key={t.href} href={t.href} className="rounded-xl border border-line bg-surface p-5 hover:border-brand">
            <div className="text-sm font-semibold text-ink">{t.title}</div>
            <p className="mt-1 text-sm text-ink-2">{t.text}</p>
          </Link>
        ))}
      </div>
      <h2 className="mb-3 text-sm font-semibold text-ink">Audit log</h2>
      <Card className="!p-0">
        {log.length === 0 ? <Empty>Nothing has been merged, deleted or reset yet.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" label="entries" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>When</th><th className={th}>Who</th><th className={th}>What</th><th className={th}>Target</th><th className={th}>Details</th>
              </tr></thead>} rows={log.map((e, i) => (
                  <tr key={e.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={`${td} num whitespace-nowrap text-ink-2`}>{when(e.at)}</td>
                    <td className={td}>{e.by_name}</td>
                    <td className={`${td} whitespace-nowrap`}>{ACTION[e.action] ?? e.action}</td>
                    <td className={`${td} text-ink-2`}>{e.target_name ?? "–"}</td>
                    <td className={`${td} text-xs text-ink-3`}>{e.detail ? Object.entries(e.detail).map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v)}`).join(", ") : ""}</td>
                  </tr>
                ))} />
          </div>
        )}
      </Card>
    </>
  );
}
