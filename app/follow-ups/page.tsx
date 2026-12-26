import Link from "next/link";
import { requireFollowUpAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { TOUCHPOINT_LABEL, followUpScope } from "@/lib/compute";
import { daysSinceContact, isOverdue } from "@/lib/followup-rules";
import { fmtShort } from "@/lib/dates";
import type { ContactMethod, Touchpoint } from "@/lib/types";
import { FollowUpActions } from "@/components/follow-up-actions";
import { MissedTable } from "@/components/missed-table";
import { loadAuthors } from "@/lib/users";
import { MISSED_OVERDUE_DAYS, openItems, type MissedItem } from "@/lib/missed-service";
import { FollowUpFilters } from "@/components/follow-up-filters";
import { unitsText, withUnits } from "@/lib/leader-label";
import { Card, ClosedNotIntegratedBadge, Empty, PageHeader, PersonLink, StatusPill, td, tdSn, th } from "@/components/ui";
import { IntegratedLine } from "@/components/integrated-line";
import type { Scope } from "@/lib/scope";
import { PagedTable } from "@/components/paged-table";

// type, leader, q and group are filters; tab picks the stage. status/touchpoint/overdue links from before still land somewhere sensible.
type SP = { tab?: string; type?: string; leader?: string; q?: string; group?: string; status?: string; touchpoint?: string; integrated?: string };

const METHOD_LABEL: Record<ContactMethod, string> = { call: "Called", sms: "SMS sent", whatsapp: "WhatsApp", visit: "Visited" };
const LIMIT = 150;
const TABS = ["needs", "progress", "closed", "missed"] as const;
type Tab = (typeof TABS)[number];

export default async function FollowUps({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  // Full access, or a leader of a virtual cell, homogeneous group or fellowship (others are sent to /my-people).
  const { scope } = await requireFollowUpAccess();
  const m = await loadModel();
  // Full access sees everything. A leader sees the follow-ups of the groups they lead; a Pastoral Care member only the Pastoral Care follow-ups of the people assigned
  // to them; the Coordinator every Pastoral Care follow-up. (Checked here on the server, not only in the menu.)
  const mine = scope.full ? m.followUps : m.followUps.filter((f) => scope.canSeeFollowUp(followUpScope(f)));

  const typeRaw = sp.type ?? sp.touchpoint ?? "";
  const type = typeRaw in TOUCHPOINT_LABEL ? typeRaw : "";
  const leader = sp.leader ?? "";
  const q = (sp.q ?? "").trim();
  const group = sp.group ?? "";
  const integrated = sp.integrated === "yes" || sp.integrated === "no" ? sp.integrated : "";
  const intOk = (p?: { integrated: boolean }) => !integrated || (integrated === "yes") === !!p?.integrated;
  const qLower = q.toLowerCase();

  // Everything except the tab: the tab counts follow these filters.
  const base = mine.filter((f) =>
    (!type || f.touchpoint === type) &&
    (!leader || f.responsible === leader) &&
    (!group || f.group_id === group) && intOk(f.person) &&
    (!q || f.person.full_name.toLowerCase().includes(qLower) || (f.person.phone ?? "").replace(/\s/g, "").includes(q.replace(/\s/g, ""))));

  const needs = base.filter((f) => f.status === "pending");
  const progress = base.filter((f) => f.status === "contacted");
  const closed = base.filter((f) => f.status === "closed");
  const counts = { needs: needs.length, needsOverdue: needs.filter((f) => isOverdue(f, m.today)).length, progress: progress.length, closed: closed.length };

  // With no tab chosen, open on the first stage that has something in it (so a link to a group never lands on an empty tab).
  // Missed service: newcomers in a virtual cell who missed a service whose attendance was submitted. Full access sees every cell's; a leader only their own cells' (they need a virtual cell).
  const ownCellIds = new Set(scope.groups.filter((g) => g.kind === "cell").map((g) => g.id));
  const missedAccess = scope.full || ownCellIds.size > 0;
  const missedBase = !missedAccess ? [] : openItems(m.missed).filter((i) =>
    (scope.full || ownCellIds.has(i.cellId)) &&
    (!leader || i.leaderName === leader) && (!group || i.cellId === group) && intOk(m.personById.get(i.personId)) &&
    (!q || (m.personById.get(i.personId)?.full_name ?? "").toLowerCase().includes(qLower) || (m.personById.get(i.personId)?.phone ?? "").replace(/\s/g, "").includes(q.replace(/\s/g, ""))));
  const missedRows = [...missedBase].sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(a.status === "contacted") - Number(b.status === "contacted") || a.startDate.localeCompare(b.startDate));
  const counts2 = { ...counts, missed: missedAccess ? missedBase.length : null, missedOverdue: missedBase.filter((i) => i.overdue).length };

  // Links from before the rename ("integrated") land on Closed.
  const wanted = sp.tab === "integrated" ? "closed" : sp.tab;
  const explicit: Tab | null = (TABS as readonly string[]).includes(wanted ?? "") && (wanted !== "missed" || missedAccess) ? (wanted as Tab) : sp.status === "integrated" || sp.status === "closed" ? "closed" : null;
  const tab: Tab = explicit ?? (counts.needs > 0 ? "needs" : counts.progress > 0 ? "progress" : counts.closed > 0 ? "closed" : "needs");

  const list = tab === "needs" ? needs : tab === "progress" ? progress : tab === "closed" ? closed : [];
  const rank = (f: (typeof list)[number]) => (tab === "closed" ? 0 : isOverdue(f, m.today) ? 1 : 0);
  const waited = (f: (typeof list)[number]) => (tab === "progress" ? daysSinceContact(f, m.today) ?? 0 : f.ageDays);
  const matching = [...list].sort((a, b) =>
    tab === "closed" ? (b.closedAt ?? "").localeCompare(a.closedAt ?? "")
      : rank(b) - rank(a) || waited(b) - waited(a));
  const rows = matching.slice(0, LIMIT);
  const narrowed = !!(type || leader || q || group || integrated);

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
  // Filters that apply: a leader has no leader filter, and a type filter only if their groups cover more than one touchpoint.
  const typeKeys = (Object.keys(TOUCHPOINT_LABEL) as Touchpoint[]).filter((tp) => scope.full || mine.some((f) => f.touchpoint === tp));
  
  const ownGroups = scope.full ? [] : scope.groups.filter((g) => g.kind !== "home_cell");
  const groupObj = group && scope.canSeeGroup(group) ? m.groupById.get(group) : null;
  const waitHeader = tab === "progress" ? "Last contact" : tab === "closed" ? "Closed on" : "Waiting";

  return (
    <>
      <PageHeader title="Follow-ups" subtitle="Call, message or visit each person, and log every contact here. Closing a follow-up does not change the person's stage or whether they are Integrated." />

      <FollowUpFilters
        params={{ tab, type, leader, q, group, integrated }} counts={counts2}
        types={typeKeys.map((tp) => ({ value: tp, label: TOUCHPOINT_LABEL[tp] }))}
        leaders={leaderOptions}
        groups={ownGroups.map((g) => ({ value: g.id, label: g.name }))}
        groupLabel={groupObj ? `${groupObj.name}${groupObj.leader_name ? ` (${groupObj.leader_name})` : ""}` : null}
      />

      {tab === "missed" ? <MissedTab items={missedRows} m={m} narrowed={narrowed} scope={scope} /> : <>
      <p className="mb-3 text-sm text-ink-3">
        {tab === "needs" && "No contact has been logged yet. Overdue = waiting more than 3 days for a first contact."}
        {tab === "progress" && "A contact has been logged and the follow-up is still open. Overdue = no new contact logged for 14 days or more."}
        {tab === "closed" && "A Pastoral Care follow-up is closed by hand. A virtual cell follow-up closes by itself 6 months after the person joined the virtual cell (it can be closed earlier)."}
        {" "}Showing <span className="font-medium text-ink-2">{rows.length}</span>{matching.length > LIMIT && <> of {matching.length}</>}.
      </p>

      <Card className="!p-0">
        {rows.length === 0 ? (
          <Empty>
            {narrowed ? "No follow-ups match these filters." : tab === "needs" ? "Everyone has had a first contact. 🎉" : tab === "progress" ? "No follow-up is in progress." : "No follow-up has been closed yet."}
            {narrowed && <> <Link href={`/follow-ups?tab=${tab}`} className="font-medium text-brand underline">Clear filters</Link></>}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Person</th><th className={th}>Responsible</th><th className={th}>{waitHeader}</th><th className={th}>Status</th><th className={th}>Actions</th>
              </tr></thead>} rows={rows.map((f, i) => {
                  const over = isOverdue(f, m.today);
                  const last = f.logs[0]; // newest first
                  const since = daysSinceContact(f, m.today);
                  return (
                    <tr key={f.id} className={over ? "bg-red-50/60" : "hover:bg-background/60"}>
                      <td className={tdSn}>{i + 1}</td>
                      <td className={td}>
                        <PersonLink id={f.person.id} name={f.person.full_name} />
                        {f.person.phone && <a href={`tel:${f.person.phone}`} className="block text-xs text-ink-3 hover:text-brand">{f.person.phone}</a>}
                        <IntegratedLine p={f.person} m={m} scope={scope} />
                        {tab === "closed" && f.person.closedNotIntegrated && <div className="mt-1"><ClosedNotIntegratedBadge /></div>}
                      </td>
                      <td className={td}>
                        <div className="font-medium">{TOUCHPOINT_LABEL[f.touchpoint]}</div>
                        <div className="text-xs text-ink-3">
                          {f.touchpoint === "pastoral_care" ? (f.responsible ?? "Not assigned") : `${f.label}${f.responsible ? ` · ${f.responsible}` : ""}`}
                        </div>
                        {/* A virtual cell leader sees where Pastoral Care has got to with this person */}
                        {f.touchpoint === "cell" && <div className="mt-1 text-xs text-ink-2">Pastoral Care: {m.pastoralStatusBy.get(f.person_id)}</div>}
                      </td>
                      <td className={`${td} num ${over ? "font-semibold text-red-700" : "text-ink-2"}`}>
                        {tab === "progress" ? <>{since === null ? "–" : `${since}d ago`} <span className="text-xs font-normal text-ink-3">{last ? `(${fmtShort(last.created_at)})` : ""}</span></>
                          : tab === "closed" ? <>{f.closedAt ? fmtShort(f.closedAt) : "–"}{f.autoClosed && <span className="block text-xs font-normal text-ink-3">after 6 months</span>}</>
                          : <>{f.ageDays}d <span className="text-xs font-normal text-ink-3">({fmtShort(f.clockStart ?? f.created_at)})</span></>}
                      </td>
                      <td className={td}>
                        <StatusPill status={f.status} overdue={over} />
                        {tab !== "closed" && (
                          <div className="mt-1 text-xs text-ink-3">
                            {last ? `${METHOD_LABEL[last.method]} ${fmtShort(last.created_at)}${f.logs.length > 1 ? ` · ${f.logs.length} contacts` : ""}` : "Not contacted yet"}
                          </div>
                        )}
                      </td>
                      <td className={td}>
                        {f.unassigned
                          ? (scope.canAssign
                            ? <Link href={`/people/${f.person.id}`} className="text-xs font-medium text-amber-800 underline">Assign first</Link>
                            : <span className="text-xs text-ink-3">Waiting to be assigned</span>)
                          : scope.canActOnFollowUp(followUpScope(f))
                            ? <FollowUpActions id={f.id} status={f.status} who={f.person.full_name} needsContactToClose={f.touchpoint === "pastoral_care"} hasContact={f.logs.length > 0} />
                            : <span className="text-xs text-ink-3">Assigned to {f.responsible ?? "someone else"}</span>}
                      </td>
                    </tr>
                  );
                })} />
          </div>
        )}
      </Card>
      </>}
    </>
  );
}

/** The Missed service tab: the shared table with a short explanation above it. */
async function MissedTab({ items, m, narrowed, scope }: { items: MissedItem[]; m: Awaited<ReturnType<typeof loadModel>>; narrowed: boolean; scope: Scope }) {
  const authors = await loadAuthors();
  const rows = items.slice(0, LIMIT);
  return (
    <>
      <p className="mb-3 text-sm text-ink-3">
        Newcomers (first, second or third timers) in a virtual cell who were not marked present at a service whose attendance the cell has submitted.
        It clears when they attend a later service or become a member. If they miss another service after your last contact it goes back to Needs first contact. Overdue = still Needs first contact {MISSED_OVERDUE_DAYS} days after the service (after the newest missed one, once you have contacted them).
        {" "}Showing <span className="font-medium text-ink-2">{rows.length}</span>{items.length > LIMIT && <> of {items.length}</>}.
      </p>
      <MissedTable items={rows} m={m} empty={narrowed ? "No missed-service items match these filters." : "No one is waiting to be followed up for a missed service."} clearHref={narrowed ? "/follow-ups?tab=missed" : undefined} authors={authors} scope={scope} />
    </>
  );
}
