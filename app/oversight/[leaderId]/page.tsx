import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireFullAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { fmtLong, fmtShort } from "@/lib/dates";
import { RANGES, resolvePeriod } from "@/lib/reports";
import { loadAuthors } from "@/lib/users";
import { KIND_LABEL, NO_ACTIVITY_DAYS, buildLeaderDetail } from "@/lib/oversight";
import type { ContactMethod } from "@/lib/types";
import { PeriodFilter } from "@/components/period-filter";
import { Card, Empty, PersonLink, Stat, StatusPill, td, tdSn, th } from "@/components/ui";
import { Hint, Note, pctText, span } from "../../reports/parts";

type SP = { range?: string; from?: string; to?: string };
const METHOD_LABEL: Record<ContactMethod, string> = { call: "Called", sms: "SMS sent", whatsapp: "WhatsApp", visit: "Visited" };
const dash = "–";

export default async function LeaderDetailPage({ params, searchParams }: { params: Promise<{ leaderId: string }>; searchParams: Promise<SP> }) {
  const { leaderId } = await params;
  const sp = await searchParams;
  await requireFullAccess(); // pastor, minister and pastoral team only
  const m = await loadModel();

  const R = resolvePeriod(m.today, sp.range, sp.from, sp.to);
  const d = buildLeaderDetail(m, leaderId, R.period, await loadAuthors());
  if (!d) notFound(); // not a leader of any group

  const x = d.metrics;
  const back = new URLSearchParams();
  if (sp.range) back.set("range", sp.range);
  if (sp.range === "custom") { if (sp.from) back.set("from", sp.from); if (sp.to) back.set("to", sp.to); }
  const backHref = `/oversight${back.toString() ? `?${back.toString()}` : ""}`;

  // Overdue first, then by name.
  const people = [...d.people].sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.name.localeCompare(b.name));

  return (
    <>
      <Link href={backHref} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> Oversight</Link>

      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{d.name}</h1>
          <span className="text-sm text-ink-3">{d.stageLabel}</span>
          {x.noActivity && <span className="inline-block whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">No activity</span>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
          <Link href={`/people/${d.id}`} className="font-medium text-brand hover:underline">Open profile</Link>
          {d.phone && <a href={`tel:${d.phone}`} className="hover:text-brand">{d.phone}</a>}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {d.groups.map((g) => (
            <Link key={g.id} href={`/groups/${g.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-sm font-medium text-ink-2 hover:bg-background">
              {g.name} <span className="text-xs font-normal text-ink-3">{KIND_LABEL[g.kind]}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-line bg-surface p-4">
        <PeriodFilter key={`${R.key}-${R.period.start}-${R.period.end}`} basePath={`/oversight/${d.id}`}
          options={RANGES.filter((r) => r.key !== "custom").map((r) => ({ key: r.key, label: r.label }))} current={sp.range === "custom" && !R.error ? "custom" : R.key}
          from={sp.range === "custom" && !R.error && sp.from ? sp.from : R.period.start} to={sp.range === "custom" && !R.error && sp.to ? sp.to : R.period.end} max={m.today} />
        {R.error && <p className="mt-3 text-sm font-medium text-amber-800">{R.error} Showing the last 3 months instead.</p>}
        <div className="mt-3 border-t border-line pt-3 text-sm text-ink-3"><span className="font-medium text-ink-2">{span(R.period.start, R.period.end)}</span> ({R.period.days} days)</div>
      </div>

      {x.tracksFollowUps ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Stat label="People" value={x.people} />
          <Stat label="Contacted" value={x.contacted} hint={<Hint delta={null} def="Follow-ups they logged a contact on in the period." />} />
          <Stat label="Integrated" value={x.integrated} hint={<Hint detail={`Rate ${pctText(x.rate)}`} delta={null} def="Integrated in the period." />} />
          <Stat label="Overdue" value={x.overdue} tone={x.overdue ? "warn" : undefined} hint={<Hint delta={null} def="At the end of the period." />} />
          <Stat label="Last activity" value={x.lastActivity ? fmtShort(x.lastActivity) : "None yet"}
            hint={<Hint detail={x.daysSinceActivity !== null ? `${x.daysSinceActivity} days ago` : undefined} delta={null} def={`Newest contact they logged. Flagged after ${NO_ACTIVITY_DAYS}+ days with open follow-ups.`} />} tone={x.noActivity ? "warn" : undefined} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5"><Stat label="People" value={x.people} hint={<Hint delta={null} def="Home cell: attendance only, no follow-ups." />} /></div>
      )}

      {d.attendance && d.service && (
        <p className={`mt-4 text-sm ${d.attendance.status === "not_submitted" || d.attendance.status === "partial" ? "font-medium text-red-700" : "text-ink-2"}`}>
          Attendance, {fmtLong(d.service.date)}: {d.attendance.status === "no_people" ? "no people yet." : `${d.attendance.status === "submitted" ? "submitted" : d.attendance.status === "partial" ? "only partly submitted" : "not submitted yet"} (${d.attendance.present} of ${d.attendance.people} present).`}
        </p>
      )}

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">People under them</h2>
      <Card className="!p-0">
        {people.length === 0 ? <Empty>No one is in their groups yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Group</th><th className={th}>Stage</th><th className={th}>Follow-up</th><th className={th}>Last contact</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {people.map((p, i) => (
                  <tr key={`${p.group.id}-${p.id}`} className={p.overdue ? "bg-red-50/40" : "hover:bg-background/60"}>
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={p.id} name={p.name} sub={p.phone} /></td>
                    <td className={`${td} whitespace-nowrap`}>{p.group.name}<span className="ml-1.5 text-xs text-ink-3">{KIND_LABEL[p.group.kind]}</span></td>
                    <td className={`${td} text-ink-2`}>{p.stageLabel}</td>
                    <td className={td}>{p.followUp ? <StatusPill status={p.followUp.status} overdue={p.overdue} /> : <span className="text-xs text-ink-3">{p.group.kind === "home_cell" ? "Attendance only" : dash}</span>}</td>
                    <td className={`${td} text-ink-2`}>
                      {p.followUp
                        ? p.lastContact
                          ? <><span className="font-medium">{METHOD_LABEL[p.lastContact.method]}</span> <span className="num">{fmtShort(p.lastContact.created_at)}</span> <span className="text-xs text-ink-3">({p.sinceContact}d ago)</span></>
                          : <span className="text-ink-3">Not contacted yet</span>
                        : <span className="text-xs text-ink-3">{p.lastSeen ? `Last seen ${fmtShort(p.lastSeen)}` : dash}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4"><Note>Status and overdue are as of today. Overdue first.</Note></div>
      </Card>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Recent contact logs</h2>
      <Card className="!p-0">
        {d.logs.length === 0 ? <Empty>{x.tracksFollowUps ? "No contact is credited to them yet." : "Home cells have no follow-up contacts."}</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Date</th><th className={th}>Person</th><th className={th}>Group</th><th className={th}>How</th><th className={th}>Note</th><th className={th}>Logged by</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {d.logs.map((l, i) => (
                  <tr key={l.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={`${td} num whitespace-nowrap text-ink-2`}>{fmtShort(l.date)}</td>
                    <td className={td}><PersonLink id={l.personId} name={l.personName} /></td>
                    <td className={`${td} text-ink-2`}>{l.groupName}</td>
                    <td className={td}>{METHOD_LABEL[l.method as ContactMethod] ?? l.method}</td>
                    <td className={`${td} text-ink-2`}>{l.note ?? dash}</td>
                    <td className={`${td} text-xs`}>{l.credit === "author" ? <span className="font-medium text-ink-2">Them</span> : <span className="text-ink-3" title="Logged before authors were recorded">Not recorded (credited to the group&apos;s leader)</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4"><Note>The 15 newest contacts credited to them: the ones they logged, plus older ones with no recorded author on their groups&apos; follow-ups.{d.loggedByOthers > 0 && <> {d.loggedByOthers} contact{d.loggedByOthers === 1 ? "" : "s"} on their groups&apos; follow-ups {d.loggedByOthers === 1 ? "was" : "were"} logged by someone else (for example a pastor) and {d.loggedByOthers === 1 ? "is" : "are"} credited to that person.</>}</Note></div>
      </Card>
    </>
  );
}
