import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { getScope, requireUser, ROLE_LABEL } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { followUpScope, type FollowUpView } from "@/lib/compute";
import { attendanceCheck } from "@/lib/oversight";
import { openItems } from "@/lib/missed-service";
import { Card, PageHeader, PersonLink, StatusPill } from "@/components/ui";

/** One block of the to-do page. Hidden when it has nothing in it. */
function Section({ title, count, href, children }: { title: string; count: number; href?: string; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <Card title={`${title} (${count})`} action={href ? <Link href={href} className="text-xs font-medium text-brand hover:underline">Open &rarr;</Link> : undefined}>
      {children}
    </Card>
  );
}

const MAX = 10; // the page is a short list: the full list is one click away

function FollowUpList({ items }: { items: FollowUpView[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.slice(0, MAX).map((f) => (
        <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <div className="min-w-0">
            <PersonLink id={f.person.id} name={f.person.full_name} />
            <div className="truncate text-xs text-ink-3">{f.label}</div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {f.overdue && <span className="num inline-flex items-center gap-1 text-xs font-medium text-red-700"><AlertTriangle size={12} aria-hidden />{f.status === "contacted" ? `${f.sinceContact}d since contact` : `${f.ageDays}d waiting`}</span>}
            <StatusPill status={f.status} overdue={f.overdue} />
          </div>
        </li>
      ))}
      {items.length > MAX && <li className="py-2 text-xs text-ink-3">and {items.length - MAX} more</li>}
    </ul>
  );
}

function PeopleList({ people, note }: { people: { id: string; full_name: string }[]; note?: (id: string) => string }) {
  return (
    <ul className="divide-y divide-line">
      {people.slice(0, MAX).map((p) => (
        <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
          <PersonLink id={p.id} name={p.full_name} />
          {note && <span className="text-xs text-ink-3">{note(p.id)}</span>}
        </li>
      ))}
      {people.length > MAX && <li className="py-2 text-xs text-ink-3">and {people.length - MAX} more</li>}
    </ul>
  );
}

// Overdue first, then the longest waiting.
const byUrgency = (a: FollowUpView, b: FollowUpView) => Number(b.overdue) - Number(a.overdue) || b.ageDays - a.ageDays;

export default async function MyTodo() {
  const user = await requireUser();
  const scope = await getScope();
  if (scope.full) redirect("/"); // admin, pastor and minister have the Dashboard, with its own to-do strip
  // A login whose only group is a home cell: home cells do not take attendance for now (lib/features.ts).
  if (scope.homeCellOnly) {
    return (
      <>
        <PageHeader title="My to-do" subtitle={`Welcome, ${user.name} (${ROLE_LABEL[user.role]}).`} />
        <Card><p className="py-6 text-center text-sm text-ink-2">Home cells aren&apos;t active yet. Nothing for you to do here.</p></Card>
      </>
    );
  }
  const m = await loadModel();
  const sections: ReactNode[] = [];

  if (scope.pastoral) {
    const me = scope.pastoral.personId;
    const mine = m.followUps.filter((f) => f.touchpoint === "pastoral_care" && f.person.pastoral_care_id === me && f.status !== "closed");
    const notContacted = mine.filter((f) => f.status === "pending").sort(byUrgency);
    const overdue = mine.filter((f) => f.overdue).sort(byUrgency);
    const canClose = mine.filter((f) => f.status === "contacted" && f.logs.length > 0).sort(byUrgency);
    sections.push(
      <Section key="nc" title="My people not yet contacted" count={notContacted.length} href="/follow-ups"><FollowUpList items={notContacted} /></Section>,
      <Section key="od" title="My overdue follow-ups" count={overdue.length} href="/follow-ups"><FollowUpList items={overdue} /></Section>,
      <Section key="cl" title="Ready to close (a contact is logged)" count={canClose.length} href="/follow-ups"><FollowUpList items={canClose} /></Section>,
    );
    if (scope.pastoral.kind === "coordinator") {
      const unassigned = m.unassignedPeople.length;
      const all = m.followUps.filter((f) => f.touchpoint === "pastoral_care" && f.overdue);
      const by = new Map<string, FollowUpView[]>();
      for (const f of all) { const k = f.responsible ?? "Not assigned"; by.set(k, [...(by.get(k) ?? []), f]); }
      sections.unshift(
        unassigned > 0 ? (
          <Link key="un" href="/unassigned" className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-800 hover:bg-red-100">
            <span>{unassigned} {unassigned === 1 ? "person is" : "people are"} waiting to be assigned</span><span>Open Unassigned &rarr;</span>
          </Link>
        ) : null,
      );
      sections.push(
        <Section key="grp" title="Overdue Pastoral Care follow-ups, by person" count={all.length} href="/follow-ups">
          <div className="space-y-4">
            {[...by.entries()].sort((a, b) => b[1].length - a[1].length).map(([name, list]) => (
              <div key={name}>
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-3">{name} · {list.length} overdue</div>
                <FollowUpList items={list.sort(byUrgency)} />
              </div>
            ))}
          </div>
        </Section>,
      );
    }
  }
  if (!scope.pastoral || scope.groups.length > 0) {
    // A leader: virtual cell, homogeneous group or fellowship (home cells are switched off for now).
    const cellIds = new Set(scope.groups.filter((g) => g.kind === "cell").map((g) => g.id));
    const mineFu = m.followUps.filter((f) => scope.canActOnFollowUp(followUpScope(f)) && f.touchpoint !== "pastoral_care");
    const notContacted = mineFu.filter((f) => f.status === "pending").sort(byUrgency);
    const missed = cellIds.size ? openItems(m.missed).filter((i) => cellIds.has(i.cellId)).sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.startDate.localeCompare(b.startDate)) : [];
    const inCells = m.people.filter((p) => !!p.cell_id && cellIds.has(p.cell_id));
    const noChat = inCells.filter((p) => !p.group_chat_added_at);
    const notIntegrated = inCells.filter((p) => !p.integrated);
    const check = attendanceCheck(m);
    const mineAtt = check.rows.find((r) => r.id === user.personId);
    const attDue = !!check.service && !!mineAtt && (mineAtt.status === "not_submitted" || mineAtt.status === "partial");
    sections.push(
      <Section key="nc" title="People not yet contacted" count={notContacted.length} href="/follow-ups"><FollowUpList items={notContacted} /></Section>,
      <Section key="ms" title="Missed service: people to call" count={missed.length} href="/my-people?tab=missed">
        <PeopleList people={missed.map((i) => ({ id: i.personId, full_name: m.personById.get(i.personId)?.full_name ?? "Unknown" }))} note={(id) => (missed.find((i) => i.personId === id)?.overdue ? "Overdue" : "")} />
      </Section>,
      <Section key="gc" title="Not yet added to the group chat" count={noChat.length} href="/my-people?tab=chat"><PeopleList people={noChat} /></Section>,
      attDue && check.service ? (
        <Section key="att" title="Attendance not yet submitted" count={1} href="/checkin">
          <p className="text-sm text-ink-2">You have not submitted attendance for the latest service ({check.service.date}).</p>
        </Section>
      ) : null,
      <Section key="ni" title="People in my virtual cell not yet Integrated" count={notIntegrated.length} href="/my-people?tab=integrated"><PeopleList people={notIntegrated} /></Section>,
    );
  }

  const shown = sections.filter(Boolean);
  return (
    <>
      <PageHeader title="My to-do" subtitle={`Welcome, ${user.name} (${ROLE_LABEL[user.role]}). Only what needs you is shown.`} />
      {shown.length === 0 ? <Card><p className="py-6 text-center text-sm text-ink-3">Nothing needs you right now.</p></Card> : <div className="space-y-6">{shown}</div>}
    </>
  );
}
