import Link from "next/link";
import { getScope, requireUser } from "@/lib/auth";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { loadModel } from "@/lib/db";
import { groupsByLeader } from "@/lib/oversight";
import { unitsText } from "@/lib/leader-label";
import { CELL_SIZE, isMemberStage, membersOfGroup } from "@/lib/compute";
import { fmtShort } from "@/lib/dates";
import type { FollowUpStatus, Group } from "@/lib/types";
import { FollowUpActions } from "@/components/follow-up-actions";
import { closeNeedsContact } from "@/lib/followup-rules";
import { EditGroupModal } from "@/components/edit-group-modal";
import { Card, Empty, PersonLink, StageBadge, Stat, StatusPill, td, tdSn, th } from "@/components/ui";
import { PagedTable } from "@/components/paged-table";

const KIND_LABEL: Record<Group["kind"], string> = {
  cell: "Virtual cell", home_cell: "Home cell", homogeneous: "Homogeneous group", fellowship: "Fellowship",
};

export default async function GroupDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireUser();
  const scope = await getScope(); // full access, or the groups this leader leads
  const m = await loadModel();
  const g = m.groupById.get(id);
  if (!g || !scope.canSeeGroup(g.id)) notFound(); // someone else's group looks like it does not exist

  const members = membersOfGroup(m, g);
  const fus = m.followUps.filter((f) => f.group_id === g.id);
  const statusByPerson = new Map<string, FollowUpStatus>(fus.map((f) => [f.person_id, f.status]));
  const integrated = fus.filter((f) => f.status === "closed").length;
  const open = fus.filter((f) => f.status !== "closed").sort((a, b) => b.ageDays - a.ageDays);
  const overdue = open.filter((f) => f.overdue).length;

  return (
    <>
      <Link href={scope.full ? "/groups" : "/my-people"} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> {scope.full ? "Church structure" : "My people"}</Link>
      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{g.name}</h1>
          <span className="inline-block whitespace-nowrap rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-medium text-brand">{KIND_LABEL[g.kind]}</span>
          {scope.full && <EditGroupModal leaders={m.people.filter((p) => isMemberStage(p.stage)).map((p) => ({ id: p.id, name: p.full_name, stage: p.stage, units: unitsText(groupsByLeader(m).get(p.id) ?? []) }))} group={{ id: g.id, name: g.name, kind: g.kind, leader_name: g.leader_name }} />}
        </div>
        <p className="mt-2 text-sm text-ink-2">Leader: {g.leader_name ?? "–"}</p>
        {g.kind === "fellowship" && <p className="mt-1 text-xs text-ink-3">Members come from gender and marital status, so they cannot be edited here. You can set the leader.</p>}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Members" value={g.kind === "cell" ? `${members.length}/${CELL_SIZE}` : members.length} />
        <Stat label="Follow-ups closed" value={fus.length ? `${integrated} of ${fus.length}` : "–"} />
        <Stat label="Open follow-ups" value={open.length} />
        <Stat label="Overdue follow-ups" value={overdue} tone={overdue ? "warn" : undefined} hint={overdue ? "Pending 3+ days, or no contact for 14+ days" : undefined} />
      </div>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Members</h2>
      <Card className="!p-0">
        {members.length === 0 ? <Empty>No members yet.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Phone</th><th className={th}>Stage</th>
                <th className={th}>Department</th><th className={th}>Visits</th><th className={th}>Last seen</th><th className={th}>Follow-up</th>
              </tr></thead>} rows={members.map((p, i) => {
                  const st = statusByPerson.get(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-background/60">
                      <td className={tdSn}>{i + 1}</td>
                      <td className={td}><PersonLink id={p.id} name={p.full_name} /></td>
                      <td className={`${td} text-ink-2`}>{p.phone ?? "–"}</td>
                      <td className={td}><StageBadge stage={p.stage} /></td>
                      <td className={`${td} text-ink-2`}>{p.deptName ?? (p.role === "pastor" ? "General" : "–")}</td>
                      <td className={`${td} num`}>{p.visits}</td>
                      <td className={`${td} num text-ink-2`}>{p.lastSeen ? fmtShort(p.lastSeen) : "–"}</td>
                      <td className={td}>{st ? <StatusPill status={st} /> : <span className="text-ink-3">{"–"}</span>}</td>
                    </tr>
                  );
                })} />
          </div>
        )}
      </Card>

      <h2 className="mb-3 mt-8 text-sm font-semibold text-ink">Open follow-ups</h2>
      <Card className="!p-0">
        {open.length === 0 ? <Empty>No open follow-ups for this group.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Person</th><th className={th}>Waiting</th><th className={th}>Status</th><th className={th}>Actions</th>
              </tr></thead>} rows={open.map((f, i) => (
                  <tr key={f.id} className={f.overdue ? "bg-red-50/50" : "hover:bg-background/60"}>
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}>
                      <PersonLink id={f.person.id} name={f.person.full_name} />
                      {f.person.phone && <a href={`tel:${f.person.phone}`} className="block text-xs text-ink-3 hover:text-brand">{f.person.phone}</a>}
                    </td>
                    <td className={`${td} num ${f.overdue ? "font-semibold text-red-700" : "text-ink-2"}`}>{f.status === "contacted" ? <>{f.sinceContact}d since contact</> : <>{f.ageDays}d <span className="text-xs font-normal text-ink-3">({fmtShort(f.clockStart ?? f.created_at)})</span></>}</td>
                    <td className={td}><StatusPill status={f.status} /></td>
                    <td className={td}><FollowUpActions id={f.id} status={f.status} who={f.person.full_name} kind={f.touchpoint} needsContactToClose={closeNeedsContact(me.role, f.touchpoint)} hasContact={f.logs.length > 0} /></td>
                  </tr>
                ))} />
          </div>
        )}
      </Card>
    </>
  );
}
