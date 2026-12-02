import Link from "next/link";
import { fmtShort } from "@/lib/dates";
import type { Report } from "@/lib/reports";
import { DeptChart } from "@/components/charts";
import { Card, Empty, PersonLink, Stat, StageBadge, StatusPill, td, tdSn, th } from "@/components/ui";
import type { Stage } from "@/lib/compute";
import { BarList, Delta, ExportLinks, Hint, Note, pctText, span, when } from "./parts";

type P = { R: Report; qs: string };

const Section = ({ title }: { title: string }) => (
  <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">{title}</h2>
);
const dash = "–";

// ---------------------------------------------------------------------------
// Drop-off
// ---------------------------------------------------------------------------
export function DropOff({ R, qs }: P) {
  const { drop, compare, lapseDays } = R;
  const c = drop.cur, b = drop.before;
  const D = (props: Omit<Parameters<typeof Delta>[0], "compare">) => <Delta compare={compare} {...props} />;

  return (
    <>
      <Section title="Drop-off" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="First timers who never returned" value={pctText(c.neverRate)}
          hint={<Hint detail={c.eligible ? `${c.never} of ${c.eligible} first timers` : "No first timers had a chance to return yet"}
            delta={D({ cur: c.neverRate, prev: b.neverRate, pts: true, lowerIsBetter: true })}
            def="Came once and not back, although a later service has been held." />} />
        <Stat label="First timers who stopped attending" value={c.stopped}
          hint={<Hint detail={c.stopped ? undefined : "None in this period"}
            delta={D({ cur: c.stopped, prev: b.stopped, lowerIsBetter: true })}
            def={`First timers in the period who attended before but not in the last ${lapseDays} days.`} />} />
        <Stat label="Lapsed members" value={c.lapsed ?? dash} tone={c.lapsed ? "warn" : undefined}
          hint={<Hint detail={c.lapsed === null ? "No attendance recorded yet" : undefined}
            delta={D({ cur: c.lapsed, prev: b.lapsed, lowerIsBetter: true })}
            def={`Members, workers, ministers and pastors with no attendance in ${lapseDays} days, at the end of the period.`} />} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Where people stop" action={<ExportLinks table="stop-points" qs={qs} />}>
          {drop.topStop === null ? <Empty>No first timers in this period have stopped attending.</Empty> : (
            <>
              <BarList rows={drop.stopRows} />
              <p className="mt-4 text-sm text-ink-2">Most people stop <span className="font-medium text-ink">{drop.topStop.label.replace("After", "after")}</span> ({drop.topStop.count} of {c.stopped}).</p>
            </>
          )}
          <Note>First timers in the period who attended but have not come in the last {lapseDays} days, grouped by how many visits they made before stopping. Recent first timers cannot count as stopped yet.</Note>
        </Card>

        <Card title="First timers who never returned" className="!p-0" action={<ExportLinks table="never-returned" qs={qs} />}>
          {drop.neverList.length === 0 ? <Empty>Everyone who had a chance to come back did.</Empty> : (
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b border-line bg-surface"><tr>
                  <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>First visit</th><th className={th}>Days since</th><th className={th}>Pastoral Care</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {drop.neverList.map((x, i) => (
                    <tr key={x.id} className="hover:bg-background/60">
                      <td className={tdSn}>{i + 1}</td>
                      <td className={td}><PersonLink id={x.id} name={x.name} sub={x.phone} /></td>
                      <td className={`${td} num text-ink-2`}>{fmtShort(x.firstVisit)}</td>
                      <td className={`${td} num`}>{x.daysSince}</td>
                      <td className={td}>{x.pastoral ? <StatusPill status={x.pastoral} /> : <span className="text-ink-3">{dash}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="px-5 pb-4"><Note>The people worth a call: first timers in the period who came once and have not been back.</Note></div>
        </Card>
      </div>

      <Card title="Lapsed members" className="mt-6 !p-0" action={<ExportLinks table="lapsed" qs={qs} />}>
        {c.lapsed === null ? <Empty>No attendance was recorded before the end of this period.</Empty>
          : drop.lapsedList.length === 0 ? <Empty>No lapsed members. Everyone at member level has attended in the last {lapseDays} days.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Stage</th><th className={th}>Home cell</th><th className={th}>Last seen</th><th className={th}>Days absent</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {drop.lapsedList.map((x, i) => (
                  <tr key={x.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={x.id} name={x.name} sub={x.phone} /></td>
                    <td className={td}><StageBadge stage={x.stage as Stage} /></td>
                    <td className={`${td} text-ink-2`}>{x.homeCell ?? dash}</td>
                    <td className={`${td} num text-ink-2`}>{x.lastSeen ? when(x.lastSeen) : "Never"}</td>
                    <td className={`${td} num font-medium`}>{x.daysAbsent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4"><Note>Members, workers, ministers and pastors with no check-in in the {lapseDays} days up to the end of the period. A new member with no attendance counts only after {lapseDays} days as a member.</Note></div>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// People breakdown (snapshot of everyone on record)
// ---------------------------------------------------------------------------
export function PeopleBreakdown({ R, qs }: P) {
  const b = R.breakdown;
  const share = (n: number) => (b.total ? Math.round((n / b.total) * 100) : null);

  return (
    <>
      <Section title="People breakdown" />
      <p className="-mt-2 mb-4 text-sm text-ink-3">Everyone on record today ({b.total} people). These are not affected by the period.</p>
      {b.total === 0 ? <Card><Empty>No one is on record yet.</Empty></Card> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Gender and status" action={<ExportLinks table="gender-status" qs={qs} />}>
            <BarList rows={b.gender.map((g) => ({ ...g, pct: share(g.count) }))} />
            <div className="my-4 border-t border-line" />
            <BarList rows={b.marital.map((g) => ({ ...g, pct: share(g.count) }))} />
            <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Gender</th><th className={`${th} text-right`}>Single</th><th className={`${th} text-right`}>Married</th><th className={`${th} text-right`}>Widowed</th><th className={`${th} text-right`}>Divorced</th><th className={`${th} text-right`}>Total</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {b.genderStatus.map((g, i) => (
                  <tr key={g.label} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td><td className={td}>{g.label}</td>
                    <td className={`${td} num text-right`}>{g.single}</td><td className={`${td} num text-right`}>{g.married}</td><td className={`${td} num text-right`}>{g.widowed}</td><td className={`${td} num text-right`}>{g.divorced}</td><td className={`${td} num text-right font-medium`}>{g.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Note>Gender and marital status as recorded on each profile.</Note>
          </Card>

          <Card title="Homogeneous groups" action={<ExportLinks table="group" qs={qs} />}>
            <BarList rows={b.groupRows} />
            <Note>How many people are in each group. Not in a group = no homogeneous group chosen yet.</Note>
          </Card>

          <Card title="Where people live" className="!p-0" action={<ExportLinks table="area" qs={qs} />}>
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 border-b border-line bg-surface"><tr>
                  <th className={th}>S/N</th><th className={th}>Area</th><th className={`${th} text-right`}>People</th><th className={`${th} text-right`}>%</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {b.areas.map((a, i) => (
                    <tr key={a.label} className="hover:bg-background/60">
                      <td className={tdSn}>{i + 1}</td>
                      <td className={`${td} ${a.label === "No address" ? "text-amber-800" : ""}`}>{a.label}</td>
                      <td className={`${td} num text-right`}>{a.count}</td><td className={`${td} num text-right text-ink-3`}>{pctText(a.pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 pb-4"><Note>Area is the part of the address after the last comma, for example &ldquo;12 Allen Avenue, Ikeja&rdquo; is Ikeja.</Note></div>
          </Card>
        </div>
      )}

      <FirstTimerDetails R={R} qs={qs} />

      {b.total > 0 && (
        <Card title="Cells" className="mt-6 !p-0" action={<ExportLinks table="cell" qs={qs} />}>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 border-b border-line bg-surface"><tr>
                <th className={th}>S/N</th><th className={th}>Cell</th><th className={th}>Type</th><th className={th}>People</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {b.cellRows.map((c, i) => (
                  <tr key={c.name} className={`hover:bg-background/60 ${c.type === "Not assigned" ? "bg-amber-50/60" : ""}`}>
                    <td className={tdSn}>{i + 1}</td>
                    <td className={`${td} font-medium`}>{c.name}</td>
                    <td className={`${td} text-ink-2`}>{c.type}</td>
                    <td className={`${td} num`}>{c.capacity ? `${c.people}/${c.capacity}` : c.people}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 pb-4"><Note>Virtual cells hold newcomers (max 5); home cells hold members. The last two rows count people who have not been placed yet.</Note></div>
        </Card>
      )}
    </>
  );
}

/** The First Timers Form answers for people who first visited in the selected period. */
function FirstTimerDetails({ R, qs }: P) {
  const d = R.firstTimerDetails;
  return (
    <>
      <div className="mb-3 mt-8 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">First timer details</h2>
        <ExportLinks table="ft-details" qs={qs} />
      </div>
      <p className="-mt-2 mb-4 text-sm text-ink-3">
        The {d.total} first {d.total === 1 ? "timer" : "timers"} whose first visit fell in the selected period ({span(R.period.start, R.period.end)}). Unlike the rest of the breakdown, these follow the period.
      </p>
      {d.total === 0 ? <Card><Empty>No first timers in this period.</Empty></Card> : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            {d.sections.map((s) => (
              <Card key={s.id} title={s.title}>
                <BarList rows={s.rows} />
                {s.id === "decisions" && <Note>A person can tick more than one, so these can add up to more than {d.total}. Decisions are for information only: they do not create follow-ups.</Note>}
                {s.id !== "decisions" && s.rows.some((r) => r.label === "Not given") && <Note>Not given = the box was left blank on the form.</Note>}
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Workforce (snapshot)
// ---------------------------------------------------------------------------
export function Workforce({ R, qs }: P) {
  const w = R.workforce;
  const chart = w.departmentRows.map((d) => ({ name: d.name, serving: d.serving, interested: d.interested }));
  const anyone = w.departmentRows.some((d) => d.serving || d.interested);

  return (
    <>
      <Section title="Workforce" />
      <p className="-mt-2 mb-4 text-sm text-ink-3">Workers and ministers today. These are not affected by the period.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Serving vs interested">
          {anyone ? <DeptChart data={chart} /> : <Empty>No one is in a department yet.</Empty>}
          <Note>Serving = workers and ministers in the department. Interested = everyone else who chose it (newcomers and members). The pastor is general and not in a department.</Note>
        </Card>

        <Card title="Workers and ministers by department" className="!p-0" action={<ExportLinks table="departments" qs={qs} />}>
          {w.departmentRows.length === 0 ? <Empty>No departments yet.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-line"><tr>
                  <th className={th}>S/N</th><th className={th}>Department</th><th className={`${th} text-right`}>Workers</th><th className={`${th} text-right`}>Ministers</th>
                  <th className={`${th} text-right`}>Serving</th><th className={`${th} text-right`}>Interested</th><th className={`${th} text-right`}>Difference</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {w.departmentRows.map((d, i) => (
                    <tr key={d.name} className="hover:bg-background/60">
                      <td className={tdSn}>{i + 1}</td>
                      <td className={`${td} font-medium`}>{d.name}</td>
                      <td className={`${td} num text-right`}>{d.workers}</td><td className={`${td} num text-right`}>{d.ministers}</td>
                      <td className={`${td} num text-right font-medium`}>{d.serving}</td><td className={`${td} num text-right`}>{d.interested}</td>
                      <td className={`${td} num text-right ${d.gap > 0 ? "text-amber-800" : "text-ink-3"}`}>{d.gap > 0 ? `+${d.gap}` : d.gap}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="px-5 pb-4"><Note>Difference = interested minus serving. A positive number means more people want to join than are serving, so there may be room to place them.</Note></div>
        </Card>
      </div>

      <Card title="Members without a home cell" className="mt-6 !p-0"
        action={<span className="flex items-center gap-3"><Link href="/people?nohome=1" className="text-xs font-medium text-brand hover:underline">Open in People &rarr;</Link><ExportLinks table="no-home-cell" qs={qs} /></span>}>
        {w.noHomeCell.length === 0 ? <Empty>Every member belongs to a home cell.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Stage</th><th className={th}>Member since</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {w.noHomeCell.map((x, i) => (
                  <tr key={x.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={x.id} name={x.name} sub={x.phone} /></td>
                    <td className={`${td} text-ink-2`}>{x.stageLabel}</td>
                    <td className={`${td} num text-ink-2`}>{x.memberSince ? when(x.memberSince) : dash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4"><Note>Members, workers, ministers and pastors who have not been placed in a home cell yet. Assign one from their profile.</Note></div>
      </Card>
    </>
  );
}
