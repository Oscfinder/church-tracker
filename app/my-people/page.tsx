import Link from "next/link";
import { getPastoralMembership, getScope, requireUser, ROLE_LABEL } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { membersOfGroup, type PersonView } from "@/lib/compute";
import type { Group } from "@/lib/types";
import { setGroupChatAdded } from "@/lib/actions";
import { MissedTable } from "@/components/missed-table";
import { MyPeopleTabs, type TabDef } from "@/components/my-people-tabs";
import { MISSED_OVERDUE_DAYS, openItems } from "@/lib/missed-service";
import { loadAuthors } from "@/lib/users";
import { fmtShort } from "@/lib/dates";
import { Card, ClosedNotIntegratedBadge, Empty, IntegratedBadge, PageHeader, PersonLink, StageBadge, StatusPill, btnGhost, td, tdSn, th } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { PagedTable } from "@/components/paged-table";

const KIND_LABEL: Record<Group["kind"], string> = { cell: "Virtual cell", home_cell: "Home cell", homogeneous: "Homogeneous group", fellowship: "Fellowship" };
const KIND_ORDER: Group["kind"][] = ["cell", "home_cell", "homogeneous", "fellowship"];
// What a leader does for each kind of group.
const DOES: Record<Group["kind"], string> = {
  cell: "takes attendance and follows up",
  home_cell: "takes attendance",
  homogeneous: "follows up",
  fellowship: "follows up",
};

const phoneCell = (p: { phone: string | null }) => (p.phone ? <a href={`tel:${p.phone}`} className="hover:text-brand">{p.phone}</a> : "–");

/** A plain table of people with the given extra columns. */
function PeopleTable({ people, extraHead, extraCells, empty }: { people: PersonView[]; extraHead: string[]; extraCells: (p: PersonView) => React.ReactNode[]; empty: string }) {
  return (
    <Card className="!p-0">
      {people.length === 0 ? <Empty>{empty}</Empty> : (
        <div className="overflow-x-auto">
          <PagedTable label="people" tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
              <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Phone</th>{extraHead.map((h) => <th key={h} className={th}>{h}</th>)}
            </tr></thead>} rows={people.map((p, i) => (
              <tr key={p.id} className="hover:bg-background/60">
                <td className={tdSn}>{i + 1}</td>
                <td className={td}><PersonLink id={p.id} name={p.full_name} /></td>
                <td className={`${td} text-ink-2`}>{phoneCell(p)}</td>
                {extraCells(p).map((c, k) => <td key={k} className={td}>{c}</td>)}
              </tr>
            ))} />
        </div>
      )}
    </Card>
  );
}

export default async function MyPeople({ searchParams }: { searchParams: Promise<{ tab?: string; cell?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser(); // every role can open this page
  const scope = await getScope();

  // A login whose only group is a home cell: home cells do not take attendance for now (lib/features.ts).
  if (scope.homeCellOnly) {
    return (
      <>
        <PageHeader title="My people" subtitle={`Welcome, ${user.name} (${ROLE_LABEL[user.role]}).`} />
        <Card><p className="py-6 text-center text-sm text-ink-2">Home cells aren&apos;t active yet. Nothing for you to do here.</p></Card>
      </>
    );
  }

  const m = await loadModel();
  // Someone who serves in the Pastoral Care department has the Pastoral Care view even before anyone is assigned to them.
  const pm = await getPastoralMembership();
  const pastoralMe = scope.pastoral ?? (pm.inDept ? ({ kind: "member", personId: user.personId } as const) : null);

  // ------------------------------------------------------------------------------------------------ Pastoral Care member or Coordinator
  if (pastoralMe && (scope.full || scope.groups.length === 0)) {
    const me = pastoralMe.personId;
    const mine = m.people.filter((p) => p.pastoral_care_id === me).sort((a, b) => b.first_visit_date.localeCompare(a.first_visit_date));
    const fuOf = (p: PersonView) => (m.followUpsByPerson.get(p.id) ?? []).find((x) => x.touchpoint === "pastoral_care");
    const notContacted = mine.filter((p) => fuOf(p)?.status === "pending");
    const overdue = mine.filter((p) => fuOf(p)?.overdue);
    const ready = mine.filter((p) => { const f = fuOf(p); return f?.status === "contacted" && f.logs.length > 0; });
    const tabs: TabDef[] = [
      { key: "all", label: "All my people", n: mine.length },
      { key: "notcontacted", label: "Not yet contacted", n: notContacted.length },
      { key: "overdue", label: "Overdue", n: overdue.length },
      { key: "ready", label: "Ready to close", n: ready.length },
    ];
    const tab = tabs.some((t) => t.key === sp.tab) ? sp.tab! : "all";
    const help = {
      all: "The people assigned to you for Pastoral Care.",
      notcontacted: "Assigned to you with no contact logged yet. Make first contact within 3 days.",
      overdue: "Waiting more than 3 days for a first contact, or no new contact for 14 days or more.",
      ready: "A contact is logged. Close the follow-up yourself when you are done (it never closes by itself).",
    }[tab]!;
    const list = tab === "notcontacted" ? notContacted : tab === "overdue" ? overdue : tab === "ready" ? ready : mine;
    const empty = { all: `No one is assigned to you yet.${pastoralMe.kind === "coordinator" ? " You can assign people from Unassigned." : ""}`, notcontacted: "Everyone assigned to you has had a first contact.", overdue: "Nothing is overdue.", ready: "No follow-up is waiting to be closed." }[tab]!;
    return (
      <>
        <PageHeader title="My people" subtitle={`Welcome, ${user.name} (${ROLE_LABEL[user.role]}).`} />
        <MyPeopleTabs tabs={tabs} tab={tab} cell="" cells={[]} help={help} />
        <PeopleTable people={list} empty={empty}
          extraHead={["Virtual cell", "Pastoral Care follow-up", "Integrated", "Actions"]}
          extraCells={(p) => {
            const f = fuOf(p);
            return [
              p.cell?.name ?? "–",
              f ? <StatusPill key="s" status={f.status} overdue={f.overdue} /> : "–",
              p.closedNotIntegrated ? <ClosedNotIntegratedBadge key="c" /> : <IntegratedBadge key="i" integrated={p.integrated} />,
              <Link key="a" href="/follow-ups" className="text-xs font-medium text-brand hover:underline">Log contact or close &rarr;</Link>,
            ];
          }} />
      </>
    );
  }

  // ------------------------------------------------------------------------------------------------ A virtual cell leader (also homogeneous group and fellowship leaders)
  const led = [...scope.groups].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));
  const ledCells = led.filter((g) => g.kind === "cell");
  const cell = ledCells.some((c) => c.id === sp.cell) ? sp.cell! : ""; // the dropdown filters every tab
  const activeCells = cell ? ledCells.filter((c) => c.id === cell) : ledCells;
  const activeCellIds = new Set(activeCells.map((c) => c.id));

  const everyone = new Map<string, PersonView>();
  for (const g of cell ? activeCells : led) for (const p of membersOfGroup(m, g)) everyone.set(p.id, p);
  const all = [...everyone.values()];
  const inCells = m.people.filter((p) => !!p.cell_id && activeCellIds.has(p.cell_id));
  const missed = openItems(m.missed).filter((i) => activeCellIds.has(i.cellId))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(a.status === "contacted") - Number(b.status === "contacted") || a.startDate.localeCompare(b.startDate));
  // Members (4+ visits) with no Department, Home cell or Fellowship yet. Someone serving is a Worker (stage), so "member" here means not serving.
  const toPlace = inCells.filter((p) => p.stage === "member" && !p.department_id && !p.home_cell_id && !p.fellowship_id)
    .sort((a, b) => (b.memberSince ?? "").localeCompare(a.memberSince ?? ""));
  const noChat = inCells.filter((p) => !p.group_chat_added_at);
  const notIntegrated = inCells.filter((p) => !p.integrated);

  const tabs: TabDef[] = [
    { key: "all", label: "All my people", n: all.length },
    ...(ledCells.length ? [
      { key: "missed", label: "Missed service", n: missed.length, badge: missed.filter((i) => i.overdue).length },
      { key: "place", label: "New members to place", n: toPlace.length },
      { key: "chat", label: "Not in group chat", n: noChat.length },
      { key: "integrated", label: "Not yet Integrated", n: notIntegrated.length },
    ] : []),
  ];
  const tab = tabs.some((t) => t.key === sp.tab) ? sp.tab! : "all";
  const help = {
    all: "Everyone in the virtual cells you lead (and any homogeneous group or fellowship).",
    missed: `Newcomers in your virtual cells who were not marked present at a service whose attendance you submitted. Contact them within ${MISSED_OVERDUE_DAYS} days of the service; if they miss another one after your contact, it goes back to Needs first contact. It clears when they come back or become a member.`,
    place: "Members (4+ visits) not yet in a Department, Home cell or Fellowship. Place each one.",
    chat: "People in your virtual cells you have not yet marked as added to the virtual cell group chat. Ticking it does not make anyone Integrated.",
    integrated: "People in your virtual cells who have not yet joined a Department, Home cell or Fellowship.",
  }[tab]!;
  const cellFus = (p: PersonView) => (m.followUpsByPerson.get(p.id) ?? []).find((f) => f.touchpoint !== "pastoral_care" && !!f.group_id && led.some((g) => g.id === f.group_id));
  const chatText = (p: PersonView) => (p.group_chat_added_at ? `Added ${fmtShort(p.group_chat_added_at.slice(0, 10))}` : <span className="text-amber-800">Not yet added</span>);

  return (
    <>
      <PageHeader title="My people" subtitle={`Welcome, ${user.name} (${ROLE_LABEL[user.role]}).`} />
      {/* A leader who has also been given people for Pastoral Care: those people, and where to log contacts, come first. */}
      {pastoralMe && (() => {
        const me = pastoralMe.personId;
        const assigned = m.people.filter((p) => p.pastoral_care_id === me).sort((a, b) => b.first_visit_date.localeCompare(a.first_visit_date));
        const fuOf = (p: PersonView) => (m.followUpsByPerson.get(p.id) ?? []).find((x) => x.touchpoint === "pastoral_care");
        return (
          <section className="mb-6">
            <h2 className="mb-1 text-sm font-semibold text-ink">Assigned to you for Pastoral Care ({assigned.length})</h2>
            <p className="mb-2 text-xs text-ink-3">Log contacts and close these follow-ups from Follow-ups. Close is available once a contact is logged.</p>
            <PeopleTable people={assigned} empty="No one is assigned to you for Pastoral Care."
              extraHead={["Virtual cell", "Pastoral Care follow-up", "Integrated", "Actions"]}
              extraCells={(p) => {
                const f = fuOf(p);
                return [
                  p.cell?.name ?? "–",
                  f ? <StatusPill key="s" status={f.status} overdue={f.overdue} /> : "–",
                  p.closedNotIntegrated ? <ClosedNotIntegratedBadge key="c" /> : <IntegratedBadge key="i" integrated={p.integrated} />,
                  <Link key="a" href="/follow-ups" className="text-xs font-medium text-brand hover:underline">Log contact or close &rarr;</Link>,
                ];
              }} />
          </section>
        );
      })()}
      <MyPeopleTabs tabs={tabs} tab={tab} cell={cell} cells={ledCells.map((c) => ({ id: c.id, name: c.name }))} help={help} />

      {tab === "all" && (
        <>
          {led.length === 0 ? (
            <Card><Empty>{scope.full ? "You are not set as the leader of any virtual cell. Everyone is under Church structure." : "You are not set as the leader of any virtual cell yet. A pastor can do this from Church structure."}</Empty></Card>
          ) : (
            <>
              <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                {led.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-x-2">
                    <Link href={`/groups/${g.id}`} className="font-medium text-ink hover:text-brand hover:underline">{g.name}</Link>
                    <span className="text-xs text-ink-3">{KIND_LABEL[g.kind]} · Your role: {DOES[g.kind]}</span>
                    <Link href={`/groups/${g.id}`} className="text-xs font-medium text-brand hover:underline">Open {KIND_LABEL[g.kind].toLowerCase()} &rarr;</Link>
                  </li>
                ))}
              </ul>
              <PeopleTable people={all} empty="No one is in your virtual cells yet."
                extraHead={["Virtual cell or group", "Stage", "Integrated", "Group chat", "Pastoral Care", "Follow-up"]}
                extraCells={(p) => {
                  const f = cellFus(p);
                  return [
                    [p.cell, p.group, p.fellowship].filter((g): g is Group => !!g && led.some((l) => l.id === g.id)).map((g) => g.name).join(", ") || "–",
                    <StageBadge key="st" stage={p.stage} />,
                    <IntegratedBadge key="i" integrated={p.integrated} />,
                    p.cell_id ? chatText(p) : "–",
                    <span key="pc" className="text-xs text-ink-2">{m.pastoralStatusBy.get(p.id) ?? "–"}</span>,
                    f ? <StatusPill key="f" status={f.status} overdue={f.overdue} /> : "–",
                  ];
                }} />
            </>
          )}
        </>
      )}

      {tab === "missed" && <MissedTable items={missed} m={m} empty="No one in your virtual cells is waiting for a missed-service contact." authors={await loadAuthors()} />}

      {tab === "place" && (
        <Card className="!p-0">
          {toPlace.length === 0 ? <Empty>No one is waiting to be placed.</Empty> : (
            <div className="overflow-x-auto">
              <PagedTable label="people" tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                  <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Virtual cell</th><th className={th}>Member since</th><th className={th}>Wants to join</th><th className={th}>Home cell or Fellowship</th>
                </tr></thead>} rows={toPlace.map((p, i) => (
                  <tr key={p.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={p.id} name={p.full_name} sub={p.phone} /></td>
                    <td className={`${td} text-ink-2`}>{p.cell?.name ?? "–"}</td>
                    <td className={`${td} num text-ink-2`}>{p.memberSince ? fmtShort(p.memberSince) : "–"}</td>
                    <td className={`${td} text-ink-2`}>{p.interestDeptName ?? <span className="text-ink-3">Not said</span>}</td>
                    <td className={td}><Link href={`/people/${p.id}`} className="text-xs font-medium text-brand hover:underline">Open profile &rarr;</Link></td>
                  </tr>
                ))} />
            </div>
          )}
        </Card>
      )}

      {tab === "chat" && (
        <PeopleTable people={noChat} empty="Everyone in your virtual cells has been added to the group chat."
          extraHead={["Virtual cell", "Stage", "Added to the group chat"]}
          extraCells={(p) => [
            p.cell?.name ?? "–",
            <StageBadge key="st" stage={p.stage} />,
            <form key="f" action={setGroupChatAdded}>
              <input type="hidden" name="person_id" value={p.id} /><input type="hidden" name="added" value="1" />
              <SubmitButton className={`${btnGhost} !px-3 !py-1 text-xs`} pendingLabel="Saving…">Mark as added</SubmitButton>
            </form>,
          ]} />
      )}

      {tab === "integrated" && (
        <PeopleTable people={notIntegrated} empty="Everyone in your virtual cells is Integrated."
          extraHead={["Virtual cell", "Stage", "Actions"]}
          extraCells={(p) => [
            p.cell?.name ?? "–",
            <StageBadge key="st" stage={p.stage} />,
            <Link key="a" href={`/people/${p.id}`} className="text-xs font-medium text-brand hover:underline">Open profile &rarr;</Link>,
          ]} />
      )}
    </>
  );
}
