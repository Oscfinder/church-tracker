import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { duplicateGroups } from "@/lib/duplicates";
import { previewMerge } from "@/lib/admin-actions";
import { STAGE_LABEL } from "@/lib/compute";
import { fmtShort } from "@/lib/dates";
import { Card, Empty, PageHeader } from "@/components/ui";
import { MergeConfirm } from "@/components/merge-confirm";

const REASON = { phone: "Same phone number", email: "Same email", name: "Same name" } as const;

/** Admin only. Finds people who may be the same person and lets the Admin merge two records, after a preview. Nothing is ever merged automatically. */
export default async function Duplicates({ searchParams }: { searchParams: Promise<{ keep?: string; drop?: string }> }) {
  await requireAdmin();
  const { keep, drop } = await searchParams;
  const m = await loadModel();
  const groups = duplicateGroups(m.people);
  const preview = keep && drop ? await previewMerge(keep, drop) : null;

  return (
    <>
      <Link href="/admin" className="mb-4 inline-block text-sm text-ink-3 hover:text-ink">&larr; Admin settings</Link>
      <PageHeader title="Possible duplicates" subtitle="People who share a phone number, an email address or a full name. Pick the record to keep: you will see exactly what moves before anything happens." />

      {preview && (
        <Card title="Merge preview" className="mb-6 border-brand">
          {preview.blocked ? (
            <p role="alert" className="text-sm text-red-800">{preview.blocked}</p>
          ) : (
            <div className="space-y-3 text-sm">
              <p><strong>{preview.keep.name}</strong> is kept. <strong>{preview.drop.name}</strong> is merged into it and then deleted.</p>
              <ul className="list-disc space-y-1 pl-5 text-ink-2">{preview.moves.map((l, i) => <li key={i}>{l}</li>)}</ul>
              <p className="text-ink-3">The merge happens in one step (all or nothing) and is written to the audit log.</p>
              <div className="flex flex-wrap items-center gap-3">
                <MergeConfirm keep={preview.keep.id} drop={preview.drop.id} keepName={preview.keep.name} dropName={preview.drop.name} />
                <Link href="/admin/duplicates" className="text-sm font-medium text-ink-3 hover:underline">Cancel</Link>
              </div>
            </div>
          )}
        </Card>
      )}

      {groups.length === 0 ? <Card><Empty>No possible duplicates found.</Empty></Card> : (
        <div className="space-y-5">
          {groups.map((g) => (
            <Card key={g.people.map((p) => p.id).join("-")} title={`${g.people[0].full_name} · ${g.people.length} records`}
              action={<span className="flex flex-wrap gap-1.5">{g.reasons.map((r) => <span key={r} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{REASON[r]}</span>)}</span>}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-ink-3"><th className="py-1 pr-3">Record</th><th className="pr-3">Name</th><th className="pr-3">Phone</th><th className="pr-3">Email</th><th className="pr-3">Stage</th><th className="pr-3">Visits</th><th className="pr-3">First visit</th><th>Merge</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {g.people.map((p, i) => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 font-medium">{String.fromCharCode(65 + i)}</td>
                        <td className="pr-3"><Link href={`/people/${p.id}`} className="font-medium text-ink hover:text-brand hover:underline">{p.full_name}</Link>{p.systemUser && <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">Login</span>}</td>
                        <td className="pr-3 text-ink-2">{p.phone ?? "–"}</td>
                        <td className="pr-3 text-ink-2">{p.email ?? "–"}</td>
                        <td className="pr-3 text-ink-2">{STAGE_LABEL[p.stage]}</td>
                        <td className="num pr-3">{p.visits}</td>
                        <td className="num pr-3 text-ink-2">{fmtShort(p.first_visit_date)}</td>
                        <td className="space-x-3 whitespace-nowrap">
                          {g.people.filter((o) => o.id !== p.id).map((o) => (
                            <Link key={o.id} href={`/admin/duplicates?keep=${p.id}&drop=${o.id}`} className="text-xs font-medium text-brand hover:underline">
                              Keep {String.fromCharCode(65 + i)}, merge {String.fromCharCode(65 + g.people.indexOf(o))} into it
                            </Link>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
