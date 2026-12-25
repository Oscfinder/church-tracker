import Link from "next/link";
import { requireFullAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { fmtDateTime, fmtLong, fmtShort } from "@/lib/dates";
import { RANGES, resolvePeriod } from "@/lib/reports";
import { loadAuthors, loadPastoralTeam } from "@/lib/users";
import { KIND_LABEL, KIND_ORDER, NO_ACTIVITY_DAYS, buildOversight, groupsByLeader, type LeaderRow } from "@/lib/oversight";
import { PeriodFilter } from "@/components/period-filter";
import { OversightFilters } from "@/components/oversight-filters";
import { unitsText, withUnits } from "@/lib/leader-label";
import { Card, Empty, PageHeader, Stat, td, tdSn, th } from "@/components/ui";
import { ExportLinks, Hint, Note, pctText, span } from "../reports/parts";
import { PagedTable } from "@/components/paged-table";

type SP = { range?: string; from?: string; to?: string; type?: string; q?: string };
const dash = "–";

/** The period of a row's follow-up numbers in the address, so the detail page opens on the same period. */
const periodQs = (sp: SP) => {
  const p = new URLSearchParams();
  if (sp.range) p.set("range", sp.range);
  if (sp.range === "custom") { if (sp.from) p.set("from", sp.from); if (sp.to) p.set("to", sp.to); }
  return p.toString();
};

function GroupsCell({ row }: { row: LeaderRow }) {
  return (
    <ul className="space-y-0.5">
      {row.groups.map((g) => (
        <li key={g.id} className="whitespace-nowrap">
          <Link href={`/groups/${g.id}`} className="font-medium text-ink hover:text-brand hover:underline">{g.name}</Link>
          <span className="ml-1.5 text-xs text-ink-3">{KIND_LABEL[g.kind]}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function Oversight({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await requireFullAccess(); // admin, pastor and minister only (everyone else is sent to their My to-do page)
  const m = await loadModel();

  const R = resolvePeriod(m.today, sp.range, sp.from, sp.to);
  const type = sp.type && sp.type in KIND_LABEL ? sp.type : "";
  const q = (sp.q ?? "").trim();
  const data = buildOversight(m, R.period, { type, q }, await loadAuthors(), await loadPastoralTeam());
  const { summary: s, rows, reconcile, attendance, pastoral, groupChat } = data;
  const filtered = !!(type || q);

  const pq = periodQs(sp);
  const qs = (() => {
    const p = new URLSearchParams(pq);
    if (type) p.set("type", type);
    if (q) p.set("q", q);
    const t = p.toString();
    return t ? `&${t}` : "";
  })();
  const extra: Record<string, string> = {};
  if (type) extra.type = type;
  if (q) extra.q = q;

  return (
    <>
      <PageHeader title="Oversight" subtitle="How each leader and each Pastoral Care member is following up their people. A contact is credited to the person who logged it. Older contacts with no recorded author are credited to the leader of the virtual cell or group (or the Pastoral Care member responsible).">
        <div className="flex items-center gap-2 text-sm text-ink-3">Export the leader table <ExportLinks table="oversight" qs={qs} /></div>
      </PageHeader>

      {/* Filters: period (same as Reports), group type and leader search. All of them stay in the address. */}
      <div className="mb-6 rounded-xl border border-line bg-surface p-4">
        <PeriodFilter key={`${R.key}-${R.period.start}-${R.period.end}`} basePath="/oversight" extra={extra}
          options={RANGES.filter((r) => r.key !== "custom").map((r) => ({ key: r.key, label: r.label }))} current={sp.range === "custom" && !R.error ? "custom" : R.key}
          from={sp.range === "custom" && !R.error && sp.from ? sp.from : R.period.start} to={sp.range === "custom" && !R.error && sp.to ? sp.to : R.period.end} max={m.today} />
        {R.error && <p className="mt-3 text-sm font-medium text-amber-800">{R.error} Showing the last 3 months instead.</p>}
        <div className="mt-3 border-t border-line pt-3">
          <OversightFilters params={{ range: sp.range ?? "", from: sp.from ?? "", to: sp.to ?? "", type, q }} types={KIND_ORDER.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            leaders={[...groupsByLeader(m).entries()].flatMap(([id, groups]) => { const p = m.personById.get(id); return p ? [{ name: p.full_name, label: withUnits(p.full_name, unitsText(groups)) }] : []; }).sort((a, b) => a.name.localeCompare(b.name))} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-ink-3">
          <span><span className="font-medium text-ink-2">{span(R.period.start, R.period.end)}</span> ({R.period.days} days)</span>
          {R.key !== "custom" && <span>Rolling: the last {R.period.days} days up to today</span>}
          {filtered && <span>Filtered: {[type && KIND_LABEL[type as keyof typeof KIND_LABEL], q && `"${q}"`].filter(Boolean).join(", ")}</span>}
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Leaders with open follow-ups" value={s.leadersWithOpen} hint={<Hint detail={`of ${s.leaders} leader${s.leaders === 1 ? "" : "s"}`} delta={null} def="Leaders with at least one follow-up still open." />} />
        <Stat label="Open follow-ups" value={s.open} hint={<Hint delta={null} def="Not yet closed, at the end of the period, in the groups shown." />} />
        <Stat label="Overdue" value={s.overdue} tone={s.overdue ? "warn" : undefined}
          hint={<Hint delta={null} def="Needs a first contact for more than 3 days, or in progress with no new contact for 14+ days." />} />
        <Stat label="Share closed" value={pctText(s.rate)} hint={<Hint delta={null} def="Of all their follow-ups, the share closed by the end of the period." />} />
        <Stat label="Leaders with no activity" value={s.noActivity} tone={s.noActivity ? "warn" : undefined}
          hint={<Hint delta={null} def={`Open follow-ups but no contact logged for ${NO_ACTIVITY_DAYS}+ days.`} />} />
      </div>
      <p className="mt-3 text-xs text-ink-3">
        Overdue across the app: <span className="font-medium text-ink-2">{reconcile.total}</span> (the Dashboard shows this too when the period ends today).
        {" "}<span className="font-medium text-ink-2">{reconcile.leaders}</span> are in leaders&apos; groups
        {reconcile.pastoral > 0 && <>, <span className="font-medium text-ink-2">{reconcile.pastoral}</span> are Pastoral Care (no group leader)</>}
        {reconcile.noLeader > 0 && <>, <span className="font-medium text-ink-2">{reconcile.noLeader}</span> are in groups with no leader set</>}.
        {data.groupsWithoutLeader > 0 && <> Set a leader for those groups from Church structure.</>}
      </p>

      {/* Pastoral Care workload, group chat, closed-not-integrated: today's numbers */}
      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Pastoral Care workload</h2>
      <Card className="!p-0">
        {pastoral.length === 0 ? <Empty>No Pastoral Care member or Coordinator has a login yet. Create one from Users.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable quiet tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Pastoral Care member</th><th className={th}>People assigned</th><th className={th}>Open follow-ups</th><th className={th}>Not yet contacted</th><th className={th}>Overdue</th>
              </tr></thead>} rows={pastoral.map((r, i) => (
                  <tr key={r.id ?? "none"} className={r.id === null ? "bg-amber-50/60" : r.overdue ? "bg-red-50/40" : "hover:bg-background/60"}>
                    <td className={tdSn}>{i + 1}</td>
                    <td className={`${td} font-medium`}>{r.name}{r.isCoordinator && <span className="ml-1.5 text-xs font-normal text-ink-3">Coordinator</span>}</td>
                    <td className={`${td} num`}>{r.assigned}</td>
                    {r.id === null ? <td className={`${td} text-xs text-ink-3`} colSpan={3}><Link href="/unassigned" className="font-medium text-brand underline">Open Unassigned</Link></td> : (
                      <>
                        <td className={`${td} num`}>{r.open}</td>
                        <td className={`${td} num`}>{r.needsContact}</td>
                        <td className={`${td} num ${r.overdue ? "font-semibold text-red-700" : "text-ink-3"}`}>{r.overdue}</td>
                      </>
                    )}
                  </tr>
                ))} />
          </div>
        )}
        <div className="px-5 pb-4"><Note>Today, not affected by the period. People assigned = everyone given to them as their Pastoral Care member, so the work can be shared fairly. Coordinators are counted too.</Note></div>
      </Card>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Virtual cell group chats</h2>
      <Card className="!p-0">
        {groupChat.length === 0 ? <Empty>Everyone in a virtual cell has been added to their group chat.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable quiet tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Virtual cell</th><th className={th}>Leader</th><th className={th}>Not yet added to the group chat</th>
              </tr></thead>} rows={groupChat.map((r, i) => (
                  <tr key={r.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><Link href={`/groups/${r.id}`} className="font-medium text-ink hover:text-brand hover:underline">{r.name}</Link></td>
                    <td className={`${td} text-ink-2`}>{r.leader ?? "No leader set"}</td>
                    <td className={`${td} num font-medium text-amber-800`}>{r.missing} of {r.total}</td>
                  </tr>
                ))} />
          </div>
        )}
        <div className="px-5 pb-4"><Note>Today. The leader of each virtual cell ticks &ldquo;Added to the group chat&rdquo; on each person&apos;s profile. It does not make anyone Integrated.</Note></div>
      </Card>

      {data.closedNotIntegrated > 0 && (
        <p className="mt-6 text-sm text-ink-2">
          <span className="font-medium text-amber-800">{data.closedNotIntegrated}</span> {data.closedNotIntegrated === 1 ? "person has" : "people have"} all their follow-ups closed and {data.closedNotIntegrated === 1 ? "has" : "have"} not joined a department, home cell or fellowship.{" "}
          <Link href="/people?integrated=closed" className="font-medium text-brand underline">Closed, not integrated</Link>
        </p>
      )}

      {/* Leader table */}
      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Leaders</h2>
      <Card className="!p-0" title={`${rows.length} leader${rows.length === 1 ? "" : "s"}, overdue first`} action={<ExportLinks table="oversight" qs={qs} />}>
        {rows.length === 0 ? (
          <Empty>
            {filtered ? "No leader matches these filters." : "No virtual cell or group has a leader set yet. Set leaders from Church structure."}
            {filtered && <> <Link href={`/oversight${pq ? `?${pq}` : ""}`} className="font-medium text-brand underline">Clear filters</Link></>}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Leader</th><th className={th}>Virtual cell or group(s)</th><th className={th}>People</th>
                <th className={th}>Contacted</th><th className={th}>Closed</th><th className={th}>Overdue</th>
                <th className={th}>Last activity</th><th className={th}>Avg days to first contact</th><th className={th}>Share closed</th>
                <th className={th}>Missed service</th><th className={th}>Missed: contacted</th><th className={th}>Missed: overdue</th><th className={th}>Missed: returned</th>
              </tr></thead>} rows={rows.map((r, i) => (
                  <tr key={r.id} className={r.overdue ? "bg-red-50/40" : "hover:bg-background/60"}>
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}>
                      <Link href={`/oversight/${r.id}${pq ? `?${pq}` : ""}`} className="font-medium text-ink hover:text-brand hover:underline">{r.name}</Link>
                      <div className="text-xs text-ink-3">{r.stageLabel}</div>
                    </td>
                    <td className={td}><GroupsCell row={r} /></td>
                    <td className={`${td} num`}>{r.people}</td>
                    {r.tracksFollowUps ? (
                      <>
                        <td className={`${td} num`}>{r.contacted}</td>
                        <td className={`${td} num`}>{r.closed}</td>
                        <td className={`${td} num ${r.overdue ? "font-semibold text-red-700" : "text-ink-3"}`}>{r.overdue}</td>
                        <td className={td}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="num whitespace-nowrap text-ink-2">{r.lastActivity ? `${fmtShort(r.lastActivity)} (${r.daysSinceActivity}d ago)` : "None yet"}</span>
                            {r.noActivity && <span className="inline-block whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">No activity</span>}
                          </div>
                        </td>
                        <td className={`${td} num text-ink-2`}>{r.avgFirst ?? dash}</td>
                        <td className={`${td} num`}>{pctText(r.rate)}</td>
                        {r.groups.some((g) => g.kind === "cell") ? (
                          <>
                            <td className={`${td} num`}>{r.missed}</td>
                            <td className={`${td} num`}>{r.missedContacted}</td>
                            <td className={`${td} num ${r.missedOverdue ? "font-semibold text-red-700" : "text-ink-3"}`}>{r.missedOverdue}</td>
                            <td className={`${td} num`}>{r.missedReturned}</td>
                          </>
                        ) : <td className={`${td} text-xs text-ink-3`} colSpan={4}>Virtual cells only</td>}
                      </>
                    ) : (
                      <td className={`${td} text-xs text-ink-3`} colSpan={10}>Home cell: attendance only, no follow-ups</td>
                    )}
                  </tr>
                ))} />
          </div>
        )}
        <div className="px-5 pb-4">
          <Note>
            Contacted = follow-ups they logged a contact on in the period. Closed = closed in the period. Overdue = at the end of the period.
            Last activity = the newest contact credited to them. Avg days to first contact = for follow-ups started in the period. Share closed = closed by the end of the period, of all their follow-ups.
            Missed service (virtual cells only) = newcomers who missed a service whose attendance the cell submitted, the first missed service falling in the period; contacted = a contact logged and no later service missed since (at the end of the period); overdue = still needs contact 3 days after the service (after the newest missed one, once contacted); returned = contacted and then came to a later service.
            &ldquo;No activity&rdquo; is shown only for a leader who still has open follow-ups.
          </Note>
        </div>
      </Card>

      {/* Attendance check: from the Submit attendance records */}
      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Attendance check</h2>
      <Card className="!p-0" title={attendance.service ? `Latest Sunday service: ${fmtLong(attendance.service.date)}` : "Latest Sunday service"}>
        {!attendance.service ? <Empty>No Sunday service has been held yet.</Empty> : attendance.rows.length === 0 ? <Empty>No virtual cell or home cell has a leader set yet.</Empty> : (
          <>
            <p className={`px-5 pt-4 text-sm ${attendance.notSubmitted ? "font-medium text-red-700" : "text-green-800"}`}>
              {attendance.notSubmitted
                ? `${attendance.notSubmitted} of ${attendance.rows.length} virtual cell and home cell leaders have not submitted attendance for their virtual cells and home cells yet.`
                : `All ${attendance.rows.filter((r) => r.status !== "no_people").length} virtual cell and home cell leaders with people have submitted attendance.`}
            </p>
            <div className="mt-3 overflow-x-auto">
              <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                  <th className={th}>S/N</th><th className={th}>Leader</th><th className={th}>Virtual cell or home cell</th><th className={th}>People</th><th className={th}>Present</th><th className={th}>Attendance</th>
                </tr></thead>} rows={attendance.rows.map((r, i) => (
                    <tr key={r.id} className={r.status === "not_submitted" || r.status === "partial" ? "bg-red-50/40" : "hover:bg-background/60"}>
                      <td className={tdSn}>{i + 1}</td>
                      <td className={td}><Link href={`/oversight/${r.id}${pq ? `?${pq}` : ""}`} className="font-medium text-ink hover:text-brand hover:underline">{r.name}</Link></td>
                      <td className={td}>
                        <ul className="space-y-0.5">{r.groups.map((g) => <li key={g.id} className="whitespace-nowrap">{g.name}<span className="ml-1.5 text-xs text-ink-3">{KIND_LABEL[g.kind]}</span></li>)}</ul>
                      </td>
                      <td className={`${td} num`}>{r.people}</td>
                      <td className={`${td} num`}>{r.present}</td>
                      <td className={td}>
                        {r.status === "not_submitted" && <span className="inline-block whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">Not submitted</span>}
                        {r.status === "partial" && <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Partly submitted</span>}
                        {r.status === "submitted" && <span className="inline-block whitespace-nowrap rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-900">Submitted</span>}
                        {r.status === "no_people" && <span className="text-xs text-ink-3">No people yet</span>}
                        {r.status !== "no_people" && (
                          <ul className="mt-1 space-y-0.5 text-xs text-ink-3">
                            {r.submissions.map(({ group, sub }) => (
                              <li key={group.id}>
                                {group.name}: {sub ? `submitted by ${sub.submitted_by_name}${sub.on_behalf ? ` on behalf of ${sub.on_behalf_for_name ?? "the leader"}` : ""} on ${fmtDateTime(sub.submitted_at)}` : "not submitted"}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))} />
            </div>
          </>
        )}
        <div className="px-5 pb-4">
          <Note>Always the latest Sunday service, whatever period is chosen above. This comes from the Submit attendance records: a leader has submitted when every virtual cell and home cell they lead has been submitted (by them, or on their behalf).</Note>
        </div>
      </Card>
    </>
  );
}
