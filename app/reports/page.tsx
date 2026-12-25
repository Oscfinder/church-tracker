import { loadModel } from "@/lib/db";
import { requireFullAccess } from "@/lib/auth";
import { RANGES, buildReport, type FuRow } from "@/lib/reports";
import { AttendanceChart, NewPeopleChart } from "@/components/charts";
import Link from "next/link";
import { fmtShort } from "@/lib/dates";
import { Card, Empty, PageHeader, PersonLink, Stat, td, tdSn, th } from "@/components/ui";
import { BarList, Delta, ExportLinks, Hint, Note, pctText, span } from "./parts";
import { DropOff, PeopleBreakdown, Workforce } from "./sections";
import { PeriodFilter } from "@/components/period-filter";
import { PagedTable } from "@/components/paged-table";

type SP = { range?: string; from?: string; to?: string };

function FuTable({ rows, showLeader, nameLabel }: { rows: FuRow[]; showLeader?: boolean; nameLabel: string }) {
  return (
    <div className="overflow-x-auto">
      <PagedTable quiet tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
          <th className={th}>S/N</th><th className={th}>{nameLabel}</th>{showLeader && <th className={th}>Leader</th>}
          <th className={th}>Started</th><th className={th}>Contacts made</th><th className={th}>Closed</th>
          <th className={th}>Overdue</th><th className={th}>Avg days to first contact</th>
        </tr></thead>} rows={rows.map((r, i) => (
            <tr key={r.key} className="hover:bg-background/60">
              <td className={tdSn}>{i + 1}</td>
              <td className={`${td} font-medium`}>{r.name}</td>
              {showLeader && <td className={`${td} text-ink-2`}>{r.leader ?? "–"}</td>}
              <td className={`${td} num`}>{r.started}</td>
              <td className={`${td} num`}>{r.contacts}</td>
              <td className={`${td} num`}>{r.closed}</td>
              <td className={`${td} num ${r.overdue ? "font-semibold text-red-700" : ""}`}>{r.overdue}</td>
              <td className={`${td} num text-ink-2`}>{r.avgFirst === null ? "–" : r.avgFirst}</td>
            </tr>
          ))} />
    </div>
  );
}

export default async function Reports({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  await requireFullAccess(); // login + role check on the server (the proxy is only a first gate)
  const m = await loadModel();
  const R = buildReport(m, sp.range, sp.from, sp.to);
  const { cur, before, period, prev, compare } = R;
  const D = (props: Omit<Parameters<typeof Delta>[0], "compare">) => <Delta compare={compare} {...props} />;
  const unit = R.bucketUnit;
  const cohortTotal = R.cohortRows.reduce((s, r) => s + r.came, 0);
  // Export links carry the same period as the page.
  const qs = (() => {
    const p = new URLSearchParams();
    if (sp.range) p.set("range", sp.range);
    if (sp.from) p.set("from", sp.from);
    if (sp.to) p.set("to", sp.to);
    const t = p.toString();
    return t ? `&${t}` : "";
  })();

  return (
    <>
      <PageHeader title="Reports" subtitle="How the church is growing, how newcomers become members and workers, where people drop off, and how well follow-up is going.">
        <div className="flex items-center gap-2 text-sm text-ink-3">Export everything <ExportLinks table="all" qs={qs} /></div>
      </PageHeader>

      {/* Period filter */}
      <div className="mb-6 rounded-xl border border-line bg-surface p-4">
        {/* key: remount when the period changes so the date boxes follow it */}
        <PeriodFilter key={`${R.key}-${period.start}-${period.end}`} options={RANGES.filter((r) => r.key !== "custom").map((r) => ({ key: r.key, label: r.label }))} current={sp.range === "custom" && !R.error ? "custom" : R.key}
          from={sp.range === "custom" && !R.error && sp.from ? sp.from : period.start} to={sp.range === "custom" && !R.error && sp.to ? sp.to : period.end} max={m.today} />
        {R.error && <p className="mt-3 text-sm font-medium text-amber-800">{R.error} Showing the last 3 months instead.</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm text-ink-3">
          <span><span className="font-medium text-ink-2">{span(period.start, period.end)}</span> ({period.days} days)</span>
          <span>Compared with {span(prev.start, prev.end)}</span>
          {R.key !== "custom" && <span>Rolling: the last {period.days} days up to today</span>}
        </div>
        {!compare && <p className="mt-2 text-sm font-medium text-amber-800">The previous period has no recorded data, so changes are not shown.</p>}
      </div>

      {!R.hasActivity ? (
        <Card><Empty>No services, new first timers or follow-up activity were recorded in this period. Try a longer range or different dates.</Empty></Card>
      ) : (
        <>
          {/* Summary cards */}
          <div className="mb-2 flex items-center justify-end gap-2 text-xs text-ink-3">Summary <ExportLinks table="summary" qs={qs} /></div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="New first timers" value={cur.newFirstTimers}
              hint={<Hint delta={D({ cur: cur.newFirstTimers, prev: before.newFirstTimers })} def="People whose first visit fell in the period." />} />
            <Stat label="Average attendance" value={cur.avgAttendance ?? "–"}
              hint={<Hint detail={cur.services ? `${cur.services} service${cur.services === 1 ? "" : "s"}` : "No services in this period"}
                delta={D({ cur: cur.avgAttendance, prev: before.avgAttendance })} def="Check-ins per service held in the period." />} />
            <Stat label="First timer to member" value={pctText(cur.convRate)}
              hint={<Hint detail={cur.newFirstTimers ? `${cur.converted} of ${cur.newFirstTimers} first timers` : "No first timers in this period"}
                delta={D({ cur: cur.convRate, prev: before.convRate, pts: true })} def="Of first timers in the period, share who reached a 4th visit." />} />
            <Stat label="Member to worker" value={pctText(cur.workerRate)}
              hint={<Hint detail={cur.workerBase ? `${cur.workerFrom} of ${cur.workerBase} members` : "No members at the start of the period"}
                delta={D({ cur: cur.workerRate, prev: before.workerRate, pts: true })} def="Members at the start who became workers in the period." />} />
            <Stat label="Overdue follow-ups" value={cur.overdue} tone={cur.overdue ? "warn" : undefined}
              hint={<Hint delta={D({ cur: cur.overdue, prev: before.overdue, lowerIsBetter: true })} def="Open follow-ups that need a first contact for more than 3 days, or are in progress with no new contact for 14+ days, at the end of the period." />} />
          </div>

          {/* Growth */}
          <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Growth</h2>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Attendance per service" action={<ExportLinks table="attendance" qs={qs} />}>
              {R.trend.length === 0 ? <Empty>No services were held in this period.</Empty> : <AttendanceChart data={R.trend} />}
              <Note>Everyone checked in at each service. First-time visitors are people attending for the first time that day; returning is everyone else.</Note>
            </Card>
            <Card title={`New first timers per ${unit}`} action={<ExportLinks table="new-people" qs={qs} />}>
              {cur.newFirstTimers === 0 ? <Empty>No first timers in this period.</Empty> : <NewPeopleChart data={R.newPeople} />}
              <Note>People whose first visit fell in each {unit} ({unit === "week" ? "7-day blocks from the start of the period" : "calendar months"}). People added directly as members are not counted.</Note>
            </Card>
          </div>

          {/* Conversions */}
          <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Conversions</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="First timer to member" value={cur.newFirstTimers ? `${cur.converted} of ${cur.newFirstTimers}` : "–"}
              hint={<Hint detail={cur.convRate === null ? "No first timers in this period" : `${cur.convRate}% conversion rate`}
                delta={D({ cur: cur.convRate, prev: before.convRate, pts: true })} def="First timers in the period who have reached a 4th visit (counted as of today, so recent ones may still convert)." />} />
            <Stat label="Average days to become a member" value={cur.avgDays ?? "–"}
              hint={<Hint detail={cur.converted ? `Across ${cur.converted} people` : "No one has converted yet"}
                delta={D({ cur: cur.avgDays, prev: before.avgDays, unit: " days", lowerIsBetter: true })} def="Days from first visit to member-since date, for those who converted." />} />
            <Stat label="Member to worker" value={cur.workerAll}
              hint={<Hint detail={cur.workerBase ? `${cur.workerFrom} of ${cur.workerBase} members at the start (${pctText(cur.workerRate)})` : "No members at the start of the period"}
                delta={D({ cur: cur.workerAll, prev: before.workerAll })} def="Role changes to worker dated in the period. Rate: those who were members when the period began." />} />
            <Stat label="Worker to minister" value={cur.ministerAll}
              hint={<Hint detail={cur.ministerBase ? `${cur.ministerFrom} of ${cur.ministerBase} workers at the start (${pctText(cur.ministerRate)})` : "No workers at the start of the period"}
                delta={D({ cur: cur.ministerAll, prev: before.ministerAll })} def="Role changes to minister dated in the period. Rate: those who were workers when the period began." />} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title="Journey: how far first timers get" action={<ExportLinks table="funnel" qs={qs} />}>
              {R.funnel[0].count === 0 ? <Empty>No first timers checked in during this period.</Empty> : <BarList rows={R.funnel} />}
              <Note>Of first timers in the period who came at least once, how many reached each visit so far. Percentages are of those who came once.</Note>
            </Card>

            <Card title={`Cohorts: first visit ${unit}`} className="!p-0" action={<ExportLinks table="cohorts" qs={qs} />}>
              {cohortTotal === 0 ? <Empty>No first timers in this period.</Empty> : (
                <div className="overflow-x-auto">
                  <PagedTable quiet tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                      <th className={th}>S/N</th><th className={th}>{unit === "week" ? "Week of" : "Month"}</th>
                      <th className={`${th} text-right`}>Came</th><th className={`${th} text-right`}>Returned</th><th className={`${th} text-right`}>Became members</th>
                    </tr></thead>} rows={R.cohortRows.map((c, i) => (
                        <tr key={c.label + i} className="hover:bg-background/60">
                          <td className={tdSn}>{i + 1}</td>
                          <td className={td}>{c.label}</td>
                          <td className={`${td} num text-right`}>{c.came}</td>
                          <td className={`${td} num text-right`}>{c.returned} <span className="text-ink-3">({pctText(c.came ? Math.round((c.returned / c.came) * 100) : null)})</span></td>
                          <td className={`${td} num text-right`}>{c.members} <span className="text-ink-3">({pctText(c.came ? Math.round((c.members / c.came) * 100) : null)})</span></td>
                        </tr>
                      ))} />
                </div>
              )}
              <div className="px-5 pb-4"><Note>People grouped by when they first visited. Returned = came at least twice. Became members = reached a 4th visit (or was made a member), as of today.</Note></div>
            </Card>
          </div>

          {/* Drop-off */}
          <DropOff R={R} qs={qs} />

          {/* Follow-up performance */}
          <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Follow-up performance</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Contacts made" value={cur.contacts}
              hint={<Hint delta={D({ cur: cur.contacts, prev: before.contacts })} def="Calls, SMS, WhatsApp messages and visits logged in the period." />} />
            <Stat label="Follow-ups closed" value={cur.closed}
              hint={<Hint delta={D({ cur: cur.closed, prev: before.closed })} def="Follow-ups closed in the period: by hand, or by themselves after 6 months (virtual cell). Closing does not make anyone Integrated." />} />
            <Stat label="People who became Integrated" value={cur.integratedPeople}
              hint={<Hint delta={D({ cur: cur.integratedPeople, prev: before.integratedPeople })} def="People who joined a serving department, a home cell or a fellowship in the period." />} />
            <Stat label="Average days to first contact" value={cur.avgFirst ?? "–"}
              hint={<Hint detail={cur.started ? `${cur.started} follow-ups started` : "No follow-ups started"}
                delta={D({ cur: cur.avgFirst, prev: before.avgFirst, unit: " days", lowerIsBetter: true })} def="For follow-ups started in the period that have been contacted." />} />
          </div>

          <div className="mt-6 grid gap-6">
            <Card title="By leader or Pastoral Care member" className="!p-0" action={<ExportLinks table="followups-group" qs={qs} />}>
              {R.fuByGroup.length === 0 ? <Empty>No follow-up activity in this period.</Empty> : <FuTable rows={R.fuByGroup} showLeader nameLabel="Virtual cell, group or Pastoral Care member" />}
              <div className="px-5 pb-4"><Note>Started = follow-ups created in the period. Contacts made and Closed = logged or closed in the period. Overdue = needs a first contact for more than 3 days, or in progress with no new contact for 14+ days, at the end of the period. Pastoral Care follow-ups are listed under the Pastoral Care member responsible for them.</Note></div>
            </Card>
            <Card title="By kind of follow-up" className="!p-0" action={<ExportLinks table="followups-touchpoint" qs={qs} />}>
              {R.fuByTouchpoint.length === 0 ? <Empty>No follow-up activity in this period.</Empty> : <FuTable rows={R.fuByTouchpoint} nameLabel="Kind of follow-up" />}
              <div className="px-5 pb-4"><Note>The same measures, grouped by kind of follow-up (Pastoral Care, virtual cell, and older homogeneous group and fellowship ones).</Note></div>
            </Card>
          </div>

          <Card title="Closed, not integrated" className="mt-6 !p-0" action={<span className="flex items-center gap-3"><Link href="/people?integrated=closed" className="text-xs font-medium text-brand hover:underline">Open in People &rarr;</Link><ExportLinks table="closed-not-integrated" qs={qs} /></span>}>
            {R.closedNotIntegrated.length === 0 ? <Empty>No one is in this position: everyone whose follow-ups are all closed has joined a department, home cell or fellowship.</Empty> : (
              <div className="overflow-x-auto">
                <PagedTable quiet tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                    <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Stage</th><th className={th}>Pastoral Care member</th><th className={th}>Virtual cell</th><th className={th}>Last closed</th>
                  </tr></thead>} rows={R.closedNotIntegrated.map((x, i) => (
                      <tr key={x.id} className="hover:bg-background/60">
                        <td className={tdSn}>{i + 1}</td>
                        <td className={td}><PersonLink id={x.id} name={x.name} sub={x.phone} /></td>
                        <td className={`${td} text-ink-2`}>{x.stageLabel}</td>
                        <td className={`${td} text-ink-2`}>{x.pastoral ?? "–"}</td>
                        <td className={`${td} text-ink-2`}>{x.cell ?? "–"}</td>
                        <td className={`${td} num text-ink-2`}>{x.lastClosed ? fmtShort(x.lastClosed) : "–"}</td>
                      </tr>
                    ))} />
              </div>
            )}
            <div className="px-5 pb-4"><Note>People whose follow-ups are all closed and who have not joined a serving department, a home cell or a fellowship. Today, not affected by the period.</Note></div>
          </Card>
        </>
      )}

      <PeopleBreakdown R={R} qs={qs} />
      <Workforce R={R} qs={qs} />
    </>
  );
}
