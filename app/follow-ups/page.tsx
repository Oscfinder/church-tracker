import Link from "next/link";
import { requireFollowUpAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { followUpScope, type FollowUpView, type Model } from "@/lib/compute";
import { closeNeedsContact, daysSinceContact } from "@/lib/followup-rules";
import { fmtShort } from "@/lib/dates";
import type { ContactMethod, FollowUpStatus } from "@/lib/types";
import { FollowUpActions } from "@/components/follow-up-actions";
import { MissedTable } from "@/components/missed-table";
import { loadAuthors } from "@/lib/users";
import { MISSED_OVERDUE_DAYS, openItems, type MissedItem } from "@/lib/missed-service";
import { FollowUpFilters } from "@/components/follow-up-filters";
import { unitsText, withUnits } from "@/lib/leader-label";
import { Card, ClosedNotIntegratedBadge, Empty, PageHeader, PersonLink, StageBadge, StatusPill, btnGhost, th } from "@/components/ui";
import { IntegratedLine } from "@/components/integrated-line";
import type { Scope } from "@/lib/scope";
import { reopenRule } from "@/lib/reopen";
import { ReopenedTag } from "@/components/reopened-tag";
import { PagedTable } from "@/components/paged-table";

// leader, q, group and integrated are filters; tab picks the stage. status/touchpoint links from before still land somewhere sensible.
type SP = { tab?: string; leader?: string; q?: string; group?: string; status?: string; touchpoint?: string; integrated?: string };

const METHOD_LABEL: Record<ContactMethod, string> = { call: "Called", sms: "SMS sent", whatsapp: "WhatsApp", visit: "Visited" };
const LIMIT = 150; // the Missed service tab only
const TABS = ["needs", "progress", "closed", "missed"] as const;
type Tab = (typeof TABS)[number];
const TAB_STATUS: Record<Exclude<Tab, "missed">, FollowUpStatus> = { needs: "pending", progress: "contacted", closed: "closed" };
const HELP: Record<Tab, string> = {
  needs: "No contact logged yet. Overdue after 3 days.",
  progress: "Contacted and still open. Overdue after 14 days with no new contact.",
  closed: "Closed by hand, or a virtual cell follow-up 6 months after joining the cell.",
  missed: "Newcomers who missed a service their cell has submitted attendance for.",
};

/** One person and their follow-ups: the Pastoral Care one, and the virtual cell one (plus any older homogeneous group or fellowship one). */
type PersonRow = { person: FollowUpView["person"]; pc: FollowUpView | null; cell: FollowUpView[] };

export default async function FollowUps({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  // Full access, or a leader of a virtual cell, homogeneous group or fellowship (others are sent to /my-people).
  const { scope, user } = await requireFollowUpAccess();
  const m = await loadModel();
  // Full access sees everything. A leader sees the follow-ups of the groups they lead; a Pastoral Care member only the Pastoral Care follow-ups of the people assigned
  // to them; the Coordinator every Pastoral Care follow-up. (Checked here on the server, not only in the menu.)
  const mine = scope.full ? m.followUps : m.followUps.filter((f) => scope.canSeeFollowUp(followUpScope(f)));
  const showPC = scope.full || mine.some((f) => f.touchpoint === "pastoral_care");
  const showCell = scope.full || mine.some((f) => f.touchpoint !== "pastoral_care");

  const leader = sp.leader ?? "";
  const q = (sp.q ?? "").trim();
  const group = sp.group ?? "";
  const integrated = sp.integrated === "yes" || sp.integrated === "no" ? sp.integrated : "";
  const intOk = (p?: { integrated: boolean }) => !integrated || (integrated === "yes") === !!p?.integrated;
  const qLower = q.toLowerCase();
  const qDigits = q.replace(/\s/g, "");
  const matchesQ = (p?: { full_name: string; phone: string | null }) => !q || (p?.full_name ?? "").toLowerCase().includes(qLower) || (p?.phone ?? "").replace(/\s/g, "").includes(qDigits);

  // One row per person. The Responsible and group filters pick people (anyone with a follow-up that matches); the person then shows all their visible follow-ups.
  const byPerson = new Map<string, PersonRow>();
  for (const f of mine) {
    const row = byPerson.get(f.person_id) ?? { person: f.person, pc: null, cell: [] };
    if (f.touchpoint === "pastoral_care") row.pc = f; else row.cell.push(f);
    byPerson.set(f.person_id, row);
  }
  const all = [...byPerson.values()].filter((r) => {
    const fus = [r.pc, ...r.cell].filter((f): f is FollowUpView => !!f);
    return intOk(r.person) && matchesQ(r.person)
      && (!leader || fus.some((f) => f.responsible === leader))
      && (!group || fus.some((f) => f.group_id === group));
  });
  const fusOf = (r: PersonRow) => [r.pc, ...r.cell].filter((f): f is FollowUpView => !!f);
  const inTab = (r: PersonRow, st: FollowUpStatus) => fusOf(r).some((f) => f.status === st);
  const needs = all.filter((r) => inTab(r, "pending"));
  const progress = all.filter((r) => inTab(r, "contacted"));
  const closed = all.filter((r) => inTab(r, "closed"));
  const overdueIn = (r: PersonRow, st: FollowUpStatus) => fusOf(r).some((f) => f.status === st && f.overdue);
  const counts = { needs: needs.length, needsOverdue: needs.filter((r) => overdueIn(r, "pending")).length, progress: progress.length, closed: closed.length };

  // Missed service: newcomers in a virtual cell who missed a service whose attendance was submitted. Full access sees every cell's; a leader only their own cells' (they need a virtual cell).
  const ownCellIds = new Set(scope.groups.filter((g) => g.kind === "cell").map((g) => g.id));
  const missedAccess = scope.full || ownCellIds.size > 0;
  const missedBase = !missedAccess ? [] : openItems(m.missed).filter((i) =>
    (scope.full || ownCellIds.has(i.cellId)) &&
    (!leader || i.leaderName === leader) && (!group || i.cellId === group) && intOk(m.personById.get(i.personId)) && matchesQ(m.personById.get(i.personId)));
  const missedRows = [...missedBase].sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(a.status === "contacted") - Number(b.status === "contacted") || a.startDate.localeCompare(b.startDate));
  const counts2 = { ...counts, missed: missedAccess ? missedBase.length : null, missedOverdue: missedBase.filter((i) => i.overdue).length };

  // Links from before the rename ("integrated") land on Closed. With no tab chosen, open on the first stage that has someone in it.
  const wanted = sp.tab === "integrated" ? "closed" : sp.tab;
  const explicit: Tab | null = (TABS as readonly string[]).includes(wanted ?? "") && (wanted !== "missed" || missedAccess) ? (wanted as Tab) : sp.status === "integrated" || sp.status === "closed" ? "closed" : null;
  const tab: Tab = explicit ?? (counts.needs > 0 ? "needs" : counts.progress > 0 ? "progress" : counts.closed > 0 ? "closed" : "needs");

  const matching = tab === "missed" ? [] : (tab === "needs" ? needs : tab === "progress" ? progress : closed);
  const want = tab === "missed" ? "pending" : TAB_STATUS[tab];
  const hit = (r: PersonRow) => fusOf(r).filter((f) => f.status === want);
  const waited = (r: PersonRow) => Math.max(...hit(r).map((f) => (tab === "progress" ? daysSinceContact(f, m.today) ?? 0 : f.ageDays)));
  const latestClose = (r: PersonRow) => hit(r).map((f) => f.closedAt ?? "").sort().pop() ?? "";
  const sorted = [...matching].sort((a, b) =>
    tab === "closed" ? latestClose(b).localeCompare(latestClose(a))
      : Number(overdueIn(b, want)) - Number(overdueIn(a, want)) || waited(b) - waited(a));
  const narrowed = !!(leader || q || group || integrated);

  // One option per person responsible (the filter matches their name). A group leader's label lists every group they lead: "Bayo Adekunle - Cell 1, Home Cell 2".
  // A Pastoral Care member or Coordinator is listed with "Pastoral Care".
  const leaderOptions = scope.full ? (() => {
    const byName = new Map<string, typeof m.groups>();
    for (const g of m.groups) if (g.leader_name) byName.set(g.leader_name, [...(byName.get(g.leader_name) ?? []), g]);
    const out = new Map<string, string>();
    for (const [name, groups] of byName) if (groups.some((g) => g.kind !== "home_cell")) out.set(name, withUnits(name, unitsText(groups))); // only leaders with follow-ups to filter by
    for (const f of m.followUps) if (f.touchpoint === "pastoral_care" && f.responsible && !out.has(f.responsible)) out.set(f.responsible, withUnits(f.responsible, "Pastoral Care"));
    return [...out.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([value, label]) => ({ value, label }));
  })() : [];
  const ownGroups = scope.full ? [] : scope.groups.filter((g) => g.kind !== "home_cell");
  const groupObj = group && scope.canSeeGroup(group) ? m.groupById.get(group) : null;

  const flat = !scope.full && !(showPC && showCell); // Pastoral Care members, the Coordinator and leaders get one flat table (a leader who also has Pastoral Care people gets the two-column layout); full access keeps the Person | Pastoral Care | Virtual cell layout
  const pcMode = flat && showPC && !showCell;
  const cell = (f: FollowUpView | null, kind: "pc" | "cell") => <FollowUpCell f={f} kind={kind} want={want} tab={tab} m={m} scope={scope} user={user} />;
  const label = "mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-3 md:hidden";
  const colCls = "block px-4 py-3 align-top md:table-cell";

  return (
    <>
      <PageHeader title="Follow-ups" subtitle="Call, message or visit each person, and log every contact here. Closing a follow-up does not change the person's stage or whether they are Integrated." />

      <FollowUpFilters
        params={{ tab, leader, q, group, integrated }} counts={counts2}
        leaders={leaderOptions}
        groups={ownGroups.map((g) => ({ value: g.id, label: g.name }))}
        groupLabel={groupObj ? `${groupObj.name}${groupObj.leader_name ? ` (${groupObj.leader_name})` : ""}` : null}
      />
      <p className="mb-3 text-sm text-ink-3">{HELP[tab]}</p>

      {tab === "missed" ? <MissedTab items={missedRows} m={m} narrowed={narrowed} /> : (
      <Card className="!p-0">
        {sorted.length === 0 ? (
          <Empty>
            {narrowed ? "No follow-ups match these filters." : tab === "needs" ? "Everyone has had a first contact. 🎉" : tab === "progress" ? "No follow-up is in progress." : "No follow-up has been closed yet."}
            {narrowed && <> <Link href={`/follow-ups?tab=${tab}`} className="font-medium text-brand underline">Clear filters</Link></>}
          </Empty>
        ) : (
          flat ? (
          <PagedTable scrollClassName="max-h-[75vh] overflow-auto" label="people" tableClassName="block w-full text-sm md:table" bodyClassName="block divide-y divide-line md:table-row-group"
            head={<thead className="sticky top-0 z-10 hidden border-b border-line bg-surface md:table-header-group"><tr>
              <th className={th}>Person</th><th className={th}>Stage</th><th className={th}>Integrated</th><th className={th}>{pcMode ? "Virtual cell" : "Pastoral Care"}</th>
              <th className={th}>{pcMode ? "Pastoral Care status" : "Virtual cell status"}</th><th className={th}>Last contact</th><th className={th}>Actions</th>
            </tr></thead>}
            rows={sorted.map((r) => {
              // The follow-up this user works on: a Pastoral Care member's Pastoral Care one, a leader's own (the one in this tab first).
              const f = pcMode ? r.pc : r.cell.find((x) => x.status === want) ?? r.cell[0] ?? null;
              const dim = !!f && f.status !== want;
              const last = f?.logs[0];
              const since = f ? daysSinceContact(f, m.today) : null;
              const c = "block px-4 py-1.5 align-middle md:table-cell md:py-2";
              const lb = (t: string) => <span className={label}>{t}</span>;
              return (
                <tr key={r.person.id} className={`block py-2 hover:bg-background/60 md:table-row md:py-0 ${dim ? "opacity-60" : ""}`}>
                  <td className={c}>
                    <PersonLink id={r.person.id} name={r.person.full_name} />
                    {r.person.phone && <a href={`tel:${r.person.phone}`} className="block text-xs text-ink-3 hover:text-brand">{r.person.phone}</a>}
                  </td>
                  <td className={c}>{lb("Stage")}<StageBadge stage={r.person.stage} /></td>
                  <td className={c}>{lb("Integrated")}<IntegratedLine p={r.person} /></td>
                  <td className={`${c} text-xs text-ink-2`}>{lb(pcMode ? "Virtual cell" : "Pastoral Care")}
                    {pcMode
                      ? (r.cell[0] ? <><div className="text-sm font-medium text-ink">{r.cell[0].label}</div><div className="text-ink-3">{r.cell[0].responsible ?? "No leader set"}</div></> : <span className="text-ink-3">No virtual cell</span>)
                      : m.pastoralStatusBy.get(r.person.id)}
                  </td>
                  <td className={c}>{lb(pcMode ? "Pastoral Care status" : "Virtual cell status")}
                    {f ? <span className="inline-flex flex-wrap items-center gap-1.5"><StatusPill status={f.status} />{f.overdue && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Overdue</span>}<ReopenedTag reopens={f.reopens} /></span> : <span className="text-xs text-ink-3">–</span>}
                  </td>
                  <td className={`${c} text-xs text-ink-2`}>{lb("Last contact")}
                    {!f ? "–" : f.status === "closed" ? <>Closed {f.closedAt ? fmtShort(f.closedAt) : ""}{f.autoClosed ? " (6 months)" : ""}</>
                      : last ? <>{fmtShort(last.created_at)}{since !== null ? <span className="text-ink-3"> · {since}d ago</span> : ""}</>
                      : <span className="text-ink-3">Not yet · waiting {f.ageDays}d</span>}
                  </td>
                  <td className={c}>{lb("Actions")}
                    {!f ? null : f.unassigned
                      ? (scope.canAssign ? <Link href={`/people/${r.person.id}`} className={`${btnGhost} !px-3 !py-1 text-xs`}>Assign</Link> : <span className="text-xs text-ink-3">Waiting to be assigned</span>)
                      : (scope.canActOnFollowUp(followUpScope(f)) || f.status === "closed")
                        ? <FollowUpActions id={f.id} status={f.status} who={f.person.full_name} kind={f.touchpoint} needsContactToClose={closeNeedsContact(user.role, f.touchpoint)} hasContact={f.logs.length > 0} reopen={reopenRule(user, f)} />
                        : <span className="text-xs text-ink-3">Assigned to {f.responsible ?? "someone else"}</span>}
                  </td>
                </tr>
              );
            })} />
          ) :
          <PagedTable scrollClassName="max-h-[75vh] overflow-auto" label="people" tableClassName="block w-full text-sm md:table" bodyClassName="block divide-y divide-line md:table-row-group"
            head={<thead className="sticky top-0 z-10 hidden border-b border-line bg-surface md:table-header-group"><tr>
              <th className={th}>Person</th>{showPC && <th className={th}>Pastoral Care</th>}{showCell && <th className={th}>Virtual cell</th>}
            </tr></thead>}
            rows={sorted.map((r) => (
              <tr key={r.person.id} className="block py-1 hover:bg-background/60 md:table-row md:py-0">
                <td className={`${colCls} md:w-[26%]`}>
                  <PersonLink id={r.person.id} name={r.person.full_name} />
                  <div className="mt-1 flex flex-wrap items-center gap-1.5"><StageBadge stage={r.person.stage} />{r.person.closedNotIntegrated && <ClosedNotIntegratedBadge />}</div>
                  {r.person.phone && <a href={`tel:${r.person.phone}`} className="mt-1 block text-xs text-ink-3 hover:text-brand">{r.person.phone}</a>}
                  <IntegratedLine p={r.person} />
                </td>
                {showPC && <td className={colCls}><span className={label}>Pastoral Care</span>{cell(r.pc, "pc")}</td>}
                {showCell && <td className={colCls}><span className={label}>Virtual cell</span>
                  {r.cell.length === 0 ? cell(null, "cell") : <div className="space-y-4">{r.cell.map((f) => <div key={f.id}>{cell(f, "cell")}</div>)}</div>}
                </td>}
              </tr>
            ))} />
        )}
      </Card>
      )}
    </>
  );
}

/** One follow-up inside a person's row: who is responsible, the status chip (with a small red Overdue tag), the last contact, and its own Log contact and Close. */
function FollowUpCell({ f, kind, want, tab, m, scope, user }: { f: FollowUpView | null; kind: "pc" | "cell"; want: FollowUpStatus; tab: Tab; m: Model; scope: Scope; user: { id: string; role: string } }) {
  if (!f) return <span className="text-xs text-ink-3">{kind === "pc" ? "No Pastoral Care follow-up" : "No virtual cell follow-up"}</span>;
  const dim = tab !== "missed" && f.status !== want; // a follow-up that is not what this tab shows stays visible, dimmed, with its own status
  const last = f.logs[0]; // newest first
  const since = daysSinceContact(f, m.today);
  const who = kind === "pc"
    ? <div className="font-medium">{f.responsible ?? "Not assigned"}</div>
    : <div><div className="font-medium">{f.touchpoint === "cell" ? f.label : `${f.touchpoint === "fellowship" ? "Fellowship" : "Homogeneous group"}: ${f.label}`}</div><div className="text-xs text-ink-3">{f.responsible ?? "No leader set"}</div></div>;
  return (
    <div className={`space-y-1.5 ${dim ? "opacity-60" : ""}`}>
      {who}
      {f.unassigned ? (
        scope.canAssign
          ? <Link href={`/people/${f.person.id}`} className={`${btnGhost} !px-3 !py-1 text-xs`}>Assign</Link>
          : <span className="text-xs text-ink-3">Waiting to be assigned</span>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill status={f.status} />
            {f.overdue && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">Overdue</span>}
            <ReopenedTag reopens={f.reopens} />
          </div>
          <div className="text-xs text-ink-3">
            {f.status === "closed" ? <>Closed {f.closedAt ? fmtShort(f.closedAt) : ""}{f.autoClosed ? " (after 6 months)" : ""}</>
              : last ? <>{METHOD_LABEL[last.method]} {fmtShort(last.created_at)}{since !== null ? ` · ${since}d ago` : ""}{f.logs.length > 1 ? ` · ${f.logs.length} contacts` : ""}</>
              : <>Not contacted yet · waiting {f.ageDays}d</>}
          </div>
          {(scope.canActOnFollowUp(followUpScope(f)) || f.status === "closed")
            ? <FollowUpActions id={f.id} status={f.status} who={f.person.full_name} kind={f.touchpoint} needsContactToClose={closeNeedsContact(user.role, f.touchpoint)} hasContact={f.logs.length > 0} reopen={reopenRule(user, f)} />
            : <span className="text-xs text-ink-3">Assigned to {f.responsible ?? "someone else"}</span>}
        </>
      )}
    </div>
  );
}

/** The Missed service tab: the shared table with a short explanation above it. */
async function MissedTab({ items, m, narrowed }: { items: MissedItem[]; m: Model; narrowed: boolean }) {
  const authors = await loadAuthors();
  const rows = items.slice(0, LIMIT);
  return (
    <>
      <p className="mb-3 text-sm text-ink-3">
        Newcomers (first, second or third timers) in a virtual cell who were not marked present at a service whose attendance the cell has submitted.
        It clears when they attend a later service or become a member. If they miss another service after your last contact it goes back to Needs first contact. Overdue = still Needs first contact {MISSED_OVERDUE_DAYS} days after the service (after the newest missed one, once you have contacted them).
        {" "}Showing <span className="font-medium text-ink-2">{rows.length}</span>{items.length > LIMIT && <> of {items.length}</>}.
      </p>
      <MissedTable items={rows} m={m} empty={narrowed ? "No missed-service items match these filters." : "No one is waiting to be followed up for a missed service."} clearHref={narrowed ? "/follow-ups?tab=missed" : undefined} authors={authors} showIntegrated />
    </>
  );
}
