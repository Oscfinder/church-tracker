import Link from "next/link";
import { requireFullAccess } from "@/lib/auth";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { loadModel } from "@/lib/db";
import { attendanceCheck } from "@/lib/oversight";
import { fmtLong } from "@/lib/dates";
import { DEFAULT_BIRTHDAY_ROLE, birthdayRows } from "@/lib/birthdays";
import { AttendanceChart, FunnelChart } from "@/components/charts";
import { Card, Empty, PageHeader, PersonLink, Progress, Stat, StageBadge, StatusPill, btn } from "@/components/ui";

export default async function Dashboard() {
  await requireFullAccess(); // login + role check on the server (the proxy is only a first gate)
  const m = await loadModel();
  const { kpis, latestService } = m;
  const delta = kpis.latest && kpis.prev ? kpis.latest.total - kpis.prev.total : null;
  // Overdue = pending more than 3 days, or contacted with no new contact for 14+ days (lib/followup-rules.ts).
  const waited = (f: (typeof m.followUps)[number]) => (f.status === "contacted" ? f.sinceContact ?? 0 : f.ageDays);
  const overdue = m.followUps.filter((f) => f.overdue).sort((a, b) => waited(b) - waited(a)).slice(0, 8);
  const birthdays = birthdayRows(m.people, "week", m.today, { role: DEFAULT_BIRTHDAY_ROLE, dept: "", q: "" }); // workers this week, like the Birthdays page
  const recent = m.people.filter((p) => p.role === "attendee" && p.visits <= 3).sort((a, b) => b.first_visit_date.localeCompare(a.first_visit_date)).slice(0, 8);

  // To-do strip: what needs a pastor, minister or admin today. Items with nothing in them are left out.
  const notSubmitted = attendanceCheck(m).notSubmitted;
  const leadersOverdue = new Set(m.followUps.filter((f) => f.overdue && f.responsible).map((f) => f.responsible)).size;
  const todo = [
    { n: kpis.unassigned, text: kpis.unassigned === 1 ? "person is unassigned" : "people are unassigned", href: "/unassigned", red: true },
    { n: notSubmitted, text: notSubmitted === 1 ? "leader has not submitted attendance" : "leaders have not submitted attendance", href: "/oversight", red: false },
    { n: leadersOverdue, text: leadersOverdue === 1 ? "leader has overdue follow-ups" : "leaders have overdue follow-ups", href: "/oversight", red: false },
    { n: kpis.closedNotIntegrated, text: kpis.closedNotIntegrated === 1 ? "person is closed, not integrated" : "people are closed, not integrated", href: "/people?integrated=closed", red: false },
  ].filter((t) => t.n > 0);

  return (
    <>
      {todo.length > 0 && (
        <nav aria-label="To-do" className="mb-6 flex flex-wrap gap-2">
          {todo.map((t) => (
            <Link key={t.text} href={t.href} className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium hover:underline ${t.red ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
              <span className="num font-semibold">{t.n}</span>{t.text}
            </Link>
          ))}
        </nav>
      )}
      <PageHeader title="Growth overview" subtitle={latestService ? `Latest service: ${fmtLong(latestService.service_date)}` : "No services yet"}>
        <Link href="/checkin" className={btn}>Start check-in</Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Total people" value={kpis.total} hint="On record" />
        <Stat label="Last service attendance" value={kpis.latest?.total ?? "–"}
          hint={delta === null ? undefined : `${delta >= 0 ? "+" : ""}${delta} vs previous service`} />
        <Stat label="New this week" value={kpis.newThisWeek} hint="First timers" />
        <Stat label="Return rate" value={kpis.retention === null ? "–" : `${kpis.retention}%`} hint={`Came back, of ${kpis.cohortSize} new in 12 weeks`} />
        <Stat label="Open follow-ups" value={kpis.openFollowUps}
          hint={kpis.overdue ? `${kpis.overdue} overdue` : "Nothing overdue"} tone={kpis.overdue ? "warn" : undefined} />
      </div>
      {kpis.noHomeCell > 0 && (
        <Link href="/people?nohome=1" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-amber-800 hover:underline">
          <AlertTriangle size={14} aria-hidden />{kpis.noHomeCell} {kpis.noHomeCell === 1 ? "member has" : "members have"} no home cell
        </Link>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Attendance, last 12 services" className="lg:col-span-2"><AttendanceChart data={m.series} /></Card>
        <Card title="People by stage"><FunnelChart data={m.funnel} /></Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Needs attention" action={<Link href="/follow-ups?tab=needs" className="inline-flex items-center gap-1 text-xs font-medium text-brand">All overdue <ArrowRight size={13} /></Link>}>
          {overdue.length === 0 ? <Empty>Every follow-up is on track.</Empty> : (
            <ul className="divide-y divide-line">
              {overdue.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <PersonLink id={f.person.id} name={f.person.full_name} />
                    <div className="truncate text-xs text-ink-3">{f.label}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="num inline-flex items-center gap-1 text-xs font-medium text-red-700"><AlertTriangle size={12} aria-hidden />{f.status === "contacted" ? `${f.sinceContact}d since contact` : `${f.ageDays}d waiting`}</span>
                    <StatusPill status={f.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Newest visitors" action={<Link href="/first-timers" className="inline-flex items-center gap-1 text-xs font-medium text-brand">All <ArrowRight size={13} /></Link>}>
          {recent.length === 0 ? <Empty>No recent visitors.</Empty> : (
            <ul className="divide-y divide-line">
              {recent.map((p) => (
                <li key={p.id} className="py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <PersonLink id={p.id} name={p.full_name} />
                    <StageBadge stage={p.stage} />
                  </div>
                  <div className="mt-1.5"><Progress fus={m.followUpsByPerson.get(p.id) ?? []} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Birthdays this week" action={<Link href="/birthdays?tab=week" className="inline-flex items-center gap-1 text-xs font-medium text-brand">All <ArrowRight size={13} /></Link>}>
          {birthdays.length === 0 ? <Empty>No worker birthdays this week.</Empty> : (
            <>
              <div className="num text-3xl font-semibold tracking-tight text-ink">{birthdays.length}</div>
              <ul className="mt-2 divide-y divide-line">
                {birthdays.slice(0, 4).map((b) => (
                  <li key={b.person.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <PersonLink id={b.person.id} name={b.person.full_name} />
                    <span className="shrink-0 text-xs text-ink-3">{b.date === m.today ? "Today" : b.birthday}</span>
                  </li>
                ))}
              </ul>
              {birthdays.length > 4 && <Link href="/birthdays?tab=week" className="mt-2 inline-block text-xs font-medium text-brand">+ {birthdays.length - 4} more</Link>}
            </>
          )}
          <p className="mt-3 text-xs text-ink-3">Workers. Sunday to Saturday.</p>
        </Card>
      </div>
    </>
  );
}
