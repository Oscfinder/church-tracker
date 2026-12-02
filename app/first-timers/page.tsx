import Link from "next/link";
import { requireFullAccess } from "@/lib/auth";
import { CheckCircle2 } from "lucide-react";
import { loadModel } from "@/lib/db";
import { fmtLong, fmtShort } from "@/lib/dates";
import type { Stage } from "@/lib/compute";
import { AddFirstTimerModal } from "@/components/add-first-timer-modal";
import { EmailNotices } from "@/components/email-notices";
import { Card, Empty, PageHeader, PersonLink, Progress, StageBadge, td, tdSn, th } from "@/components/ui";

const TABS: { key: string; label: string; stages: Stage[] }[] = [
  { key: "all", label: "All newcomers", stages: ["first_timer", "second_timer", "third_timer"] },
  { key: "first", label: "First timers", stages: ["first_timer"] },
  { key: "second", label: "Second timers", stages: ["second_timer"] },
  { key: "third", label: "Third timers", stages: ["third_timer"] },
];

export default async function FirstTimers({ searchParams }: { searchParams: Promise<{ tab?: string; added?: string; notice?: string }> }) {
  const { tab = "all", added: addedId, notice } = await searchParams;
  await requireFullAccess(); // login + role check on the server (the proxy is only a first gate)
  const m = await loadModel();
  const newcomers = m.people.filter((p) => p.role === "attendee" && p.visits <= 3);
  const added = addedId ? m.personById.get(addedId) : null;
  const serviceOptions = [...m.services].reverse().slice(0, 6).map((s) => ({ id: s.id, label: `${fmtLong(s.service_date)}${s.type !== "Sunday Service" ? ` · ${s.type}` : ""}` }));
  const active = TABS.find((t) => t.key === tab) ?? TABS[0];
  const rows = newcomers.filter((p) => active.stages.includes(p.stage)).sort((a, b) => b.first_visit_date.localeCompare(a.first_visit_date));

  return (
    <>
      <PageHeader title="First timers" subtitle="Follow each newcomer through Pastoral Care, their cell, group and fellowship until they are integrated.">
        <AddFirstTimerModal services={serviceOptions} defaultServiceId={m.latestService?.id ?? ""} />
      </PageHeader>
      <EmailNotices batch={notice} />
      {added && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <CheckCircle2 size={16} aria-hidden />
          <span><strong>{added.full_name}</strong> registered. Follow-ups were created for Pastoral Care, cell, group and fellowship.</span>
          <Link href={`/people/${added.id}`} className="ml-auto font-medium underline">Open profile</Link>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => {
          const n = newcomers.filter((p) => t.stages.includes(p.stage)).length;
          return (
            <Link key={t.key} href={t.key === "all" ? "/first-timers" : `/first-timers?tab=${t.key}`}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${t.key === active.key ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink-2 hover:bg-background"}`}>
              {t.label} <span className="num ml-1 opacity-80">{n}</span>
            </Link>
          );
        })}
      </div>
      <Card className="!p-0">
        {rows.length === 0 ? <Empty>No one here yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Stage</th><th className={th}>First visit</th>
                <th className={th}>Visits</th><th className={th}>Integration progress</th><th className={th}>Wants to join</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((p, i) => (
                  <tr key={p.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={p.id} name={p.full_name} sub={p.phone} /></td>
                    <td className={td}><StageBadge stage={p.stage} /></td>
                    <td className={`${td} num text-ink-2`}>{fmtShort(p.first_visit_date)}</td>
                    <td className={`${td} num`}>{p.visits}</td>
                    <td className={td}><Progress fus={m.followUpsByPerson.get(p.id) ?? []} /></td>
                    <td className={`${td} text-ink-2`}>{p.interestDeptName ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
