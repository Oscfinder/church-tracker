import Link from "next/link";
import { getScope, requireUser, ROLE_LABEL } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { membersOfGroup } from "@/lib/compute";
import { isOverdue } from "@/lib/followup-rules";
import type { Group } from "@/lib/types";
import { placeInDepartment } from "@/lib/actions";
import { MissedTable } from "@/components/missed-table";
import { MISSED_OVERDUE_DAYS, openItems } from "@/lib/missed-service";
import { loadAuthors } from "@/lib/users";
import { fmtShort } from "@/lib/dates";
import { Card, ClosedNotIntegratedBadge, Empty, IntegratedBadge, PageHeader, PersonLink, Stat, StageBadge, StatusPill, btn, field, td, tdSn, th } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";
import { PagedTable } from "@/components/paged-table";

const KIND_LABEL: Record<Group["kind"], string> = { cell: "Virtual cell", home_cell: "Home cell", homogeneous: "Homogeneous group", fellowship: "Fellowship" };
const KIND_ORDER: Group["kind"][] = ["cell", "home_cell", "homogeneous", "fellowship"];
// What a leader does for each kind of group.
const DOES: Record<Group["kind"], string> = {
  cell: "Attendance and follow-ups",
  home_cell: "Attendance",
  homogeneous: "Follow-ups",
  fellowship: "Follow-ups",
};

export default async function MyPeople() {
  const user = await requireUser(); // every role can open this page
  const scope = await getScope();
  const m = await loadModel();

  // The groups this person leads (groups.leader_id = their person id), in a steady order.
  const led = [...scope.groups].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name));

  // A virtual cell leader places the people in their cells who have become Members (4+ visits) and are not in a department yet.
  const ledCellIds = new Set(led.filter((g) => g.kind === "cell").map((g) => g.id));
  const toPlace = ledCellIds.size
    ? m.people.filter((p) => p.stage === "member" && !p.department_id && !!p.cell_id && ledCellIds.has(p.cell_id))
      .sort((a, b) => (b.memberSince ?? "").localeCompare(a.memberSince ?? ""))
    : [];

  // Missed service: newcomers in their virtual cells who were not marked present at a service whose cell attendance has been submitted.
  const missedItems = ledCellIds.size
    ? openItems(m.missed).filter((i) => ledCellIds.has(i.cellId)).sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(a.status === "contacted") - Number(b.status === "contacted") || a.startDate.localeCompare(b.startDate))
    : [];

  // A Pastoral Care member or Coordinator: the people assigned to them.
  const assigned = scope.pastoral ? m.people.filter((p) => p.pastoral_care_id === scope.pastoral!.personId).sort((a, b) => b.first_visit_date.localeCompare(a.first_visit_date)) : [];

  return (
    <>
      <PageHeader title="My people" subtitle={`Welcome, ${user.name}. You are signed in as ${ROLE_LABEL[user.role]}. ${scope.pastoral ? "Here are the people assigned to you." : "Here are the people in the groups you lead."}`} />

      {scope.pastoral && (
        <Card className="mb-10 !p-0">
          {assigned.length === 0 ? <Empty>No one is assigned to you yet.{scope.pastoral.kind === "coordinator" ? " You can assign people from Unassigned." : ""}</Empty> : (
            <div className="overflow-x-auto">
              <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" label="people" head={<thead className="border-b border-line"><tr>
                  <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Phone</th><th className={th}>Virtual cell</th><th className={th}>Pastoral Care follow-up</th><th className={th}>Integrated</th>
                </tr></thead>} rows={assigned.map((p, i) => {
                    const f = (m.followUpsByPerson.get(p.id) ?? []).find((x) => x.touchpoint === "pastoral_care");
                    return (
                      <tr key={p.id} className={f?.overdue ? "bg-red-50/60" : "hover:bg-background/60"}>
                        <td className={tdSn}>{i + 1}</td>
                        <td className={td}><PersonLink id={p.id} name={p.full_name} /></td>
                        <td className={`${td} text-ink-2`}>{p.phone ? <a href={`tel:${p.phone}`} className="hover:text-brand">{p.phone}</a> : "–"}</td>
                        <td className={`${td} text-ink-2`}>{p.cell?.name ?? "–"}</td>
                        <td className={td}>{f ? <StatusPill status={f.status} overdue={f.overdue} /> : <span className="text-ink-3">–</span>}</td>
                        <td className={td}>{p.closedNotIntegrated ? <ClosedNotIntegratedBadge /> : <IntegratedBadge integrated={p.integrated} />}</td>
                      </tr>
                    );
                  })} />
            </div>
          )}
        </Card>
      )}

      {ledCellIds.size > 0 && (
        <section className="mb-10">
          <h2 className="mb-1 flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight text-ink">
            Missed service
            <span className="num rounded-full bg-background px-2 py-0.5 text-xs font-medium text-ink-2">{missedItems.length}</span>
            {missedItems.some((i) => i.overdue) && <span className="num rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{missedItems.filter((i) => i.overdue).length} overdue</span>}
          </h2>
          <p className="mb-3 text-sm text-ink-3">Newcomers in your cells who were not marked present at a service whose attendance you submitted. Contact them within {MISSED_OVERDUE_DAYS} days of the service; if they miss another one after your contact, it goes back to Needs contact. It clears when they come back or become a member.</p>
          <MissedTable items={missedItems} m={m} empty="No one in your cells is waiting for a missed-service contact." authors={await loadAuthors()} />
        </section>
      )}

      {ledCellIds.size > 0 && (
        <section className="mb-10">
          <h2 className="mb-1 text-lg font-semibold tracking-tight text-ink">New members to place</h2>
          <p className="mb-3 text-sm text-ink-3">People in your cells who have become members (4th visit) and are not in a department yet. Place each one in the department they will serve in.</p>
          <Card className="!p-0">
            {toPlace.length === 0 ? <Empty>No one is waiting to be placed.</Empty> : (
              <div className="overflow-x-auto">
                <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                    <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Virtual cell</th><th className={th}>Member since</th><th className={th}>Wants to join</th><th className={th}>Place in department</th>
                  </tr></thead>} rows={toPlace.map((p, i) => (
                      <tr key={p.id} className="hover:bg-background/60">
                        <td className={tdSn}>{i + 1}</td>
                        <td className={td}><PersonLink id={p.id} name={p.full_name} sub={p.phone} /></td>
                        <td className={`${td} text-ink-2`}>{p.cell?.name ?? "–"}</td>
                        <td className={`${td} num text-ink-2`}>{p.memberSince ? fmtShort(p.memberSince) : "–"}</td>
                        <td className={`${td} text-ink-2`}>{p.interestDeptName ?? <span className="text-ink-3">Not said</span>}</td>
                        <td className={td}>
                          <form action={placeInDepartment} className="flex items-center gap-2">
                            <input type="hidden" name="person_id" value={p.id} />
                            <select name="department_id" required defaultValue={p.interest_department_id ?? ""} aria-label={`Department for ${p.full_name}`} className={`${field} !w-56 !py-1.5`}>
                              <option value="" disabled>Choose a department…</option>
                              {m.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                            </select>
                            <SubmitButton className={`${btn} !px-3 !py-1.5`}>Place</SubmitButton>
                          </form>
                        </td>
                      </tr>
                    ))} />
              </div>
            )}
          </Card>
        </section>
      )}

      {led.length === 0 ? (
        scope.pastoral ? null : <Card><Empty>{scope.full ? "You are not set as the leader of any group. Everyone is under Church structure." : "You are not set as the leader of any group yet. A pastor can do this from Church structure."}</Empty></Card>
      ) : (
        <div className="space-y-10">
          {led.map((g) => {
            const members = membersOfGroup(m, g);
            const fus = m.followUps.filter((f) => f.group_id === g.id);
            const followUpOf = new Map(fus.map((f) => [f.person_id, f]));
            const contacted = fus.filter((f) => f.status === "contacted").length;
            const integrated = fus.filter((f) => f.status === "closed").length;
            const overdue = fus.filter((f) => isOverdue(f, m.today)).length;
            const tracksFollowUps = g.kind !== "home_cell"; // home cells are for attendance only

            return (
              <section key={g.id}>
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="text-lg font-semibold tracking-tight text-ink"><Link href={`/groups/${g.id}`} className="hover:text-brand hover:underline">{g.name}</Link></h2>
                  <span className="inline-block whitespace-nowrap rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-medium text-brand">{KIND_LABEL[g.kind]}</span>
                  <span className="text-xs text-ink-3">You: {DOES[g.kind].toLowerCase()}</span>
                  <Link href={`/groups/${g.id}`} className="ml-auto text-xs font-medium text-brand hover:underline">Open group &rarr;</Link>
                </div>

                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Stat label="Members" value={members.length} />
                  <Stat label="Contacted" value={tracksFollowUps ? contacted : "–"} hint={tracksFollowUps ? "Contact logged, not yet closed" : "No follow-ups for home cells"} />
                  <Stat label="Closed" value={tracksFollowUps ? integrated : "–"} hint={tracksFollowUps && fus.length ? `of ${fus.length} follow-ups` : undefined} />
                  <Stat label="Overdue" value={tracksFollowUps ? overdue : "–"} tone={overdue ? "warn" : undefined}
                    hint={tracksFollowUps ? "No first contact for 3+ days, or no contact for 14+ days" : undefined} />
                </div>

                <Card className="mt-4 !p-0">
                  {members.length === 0 ? <Empty>No one is in this group yet.</Empty> : (
                    <div className="overflow-x-auto">
                      <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                          <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Phone</th><th className={th}>Stage</th><th className={th}>Integrated</th>
                          {g.kind === "cell" && <th className={th}>Group chat</th>}
                          {tracksFollowUps && <th className={th}>Pastoral Care</th>}
                          {tracksFollowUps && <th className={th}>Follow-up</th>}
                        </tr></thead>} rows={members.map((p, i) => {
                            const f = followUpOf.get(p.id);
                            const over = f ? isOverdue(f, m.today) : false;
                            return (
                              <tr key={p.id} className={over ? "bg-red-50/60" : "hover:bg-background/60"}>
                                <td className={tdSn}>{i + 1}</td>
                                <td className={td}><PersonLink id={p.id} name={p.full_name} /></td>
                                <td className={`${td} text-ink-2`}>{p.phone ? <a href={`tel:${p.phone}`} className="hover:text-brand">{p.phone}</a> : "–"}</td>
                                <td className={td}><StageBadge stage={p.stage} /></td>
                                <td className={td}><IntegratedBadge integrated={p.integrated} /></td>
                                {g.kind === "cell" && <td className={`${td} text-xs text-ink-2`}>{p.group_chat_added_at ? `Added ${fmtShort(p.group_chat_added_at.slice(0, 10))}` : <span className="text-amber-800">Not yet added</span>}</td>}
                                {tracksFollowUps && <td className={`${td} text-xs text-ink-2`}>{m.pastoralStatusBy.get(p.id) ?? "–"}</td>}
                                {tracksFollowUps && <td className={td}>{f ? <StatusPill status={f.status} overdue={over} /> : <span className="text-ink-3">{"–"}</span>}</td>}
                              </tr>
                            );
                          })} />
                    </div>
                  )}
                </Card>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
