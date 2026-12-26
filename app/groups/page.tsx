import { loadModel } from "@/lib/db";
import { requireFullAccess } from "@/lib/auth";
import { groupsByLeader } from "@/lib/oversight";
import { unitsText } from "@/lib/leader-label";
import { CELL_SIZE, isMemberStage, membersOfGroup } from "@/lib/compute";
import type { Group } from "@/lib/types";
import { AddGroupModal } from "@/components/add-group-modal";
import { GroupTable, type GroupRow } from "@/components/group-table";
import { DepartmentsPanel } from "@/components/departments-panel";
import { Card, PageHeader } from "@/components/ui";

export default async function Groups() {
  const me = await requireFullAccess(); // login + role check on the server (the proxy is only a first gate)
  const isAdmin = me.role === "admin"; // only the Admin sees the Delete buttons (the server checks again)
  const m = await loadModel();

  // One table row per cell/group: how many people, and how its first-timer follow-ups are going.
  const rowFor = (g: Group, capacity?: number): GroupRow => {
    const fus = m.followUps.filter((f) => f.group_id === g.id);
    const integrated = fus.filter((f) => f.status === "closed").length;
    return {
      id: g.id, name: g.name, kind: g.kind, leader: g.leader_name, capacity,
      memberCount: membersOfGroup(m, g).length,
      integrated, total: fus.length, open: fus.length - integrated,
    };
  };

  const led = groupsByLeader(m);
  const leaders = m.people.filter((p) => isMemberStage(p.stage)).map((p) => ({ id: p.id, name: p.full_name, stage: p.stage, units: unitsText(led.get(p.id) ?? []) }));

  const sections: { title: string; empty: string; rows: GroupRow[] }[] = [
    { title: "Virtual cells (newcomers)", empty: "No virtual cells yet.", rows: m.cells.map((c) => rowFor(c, CELL_SIZE)) },
    { title: "Home cells (members)", empty: "No home cells yet.", rows: m.homeCells.map((c) => rowFor(c)) },
    { title: "Homogeneous groups", empty: "No groups yet.", rows: m.homogeneous.map((g) => rowFor(g)) },
    { title: "Fellowships", empty: "No fellowships yet.", rows: m.fellowships.map((g) => rowFor(g)) },
  ];

  const departments = m.departments.map((d) => ({
    id: d.id, name: d.name,
    serving: m.people.filter((p) => p.department_id === d.id).length,
    interested: m.people.filter((p) => p.interest_department_id === d.id).length,
  })).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader title="Church structure" subtitle="Virtual cells of 5 for newcomers, home cells for members, homogeneous groups and fellowships, with how many first-timer follow-ups each has closed.">
        <AddGroupModal leaders={leaders} />
      </PageHeader>

      {sections.map((s, i) => (
        <section key={s.title} className={i === 0 ? "" : "mt-8"}>
          <h2 className="mb-3 text-sm font-semibold text-ink">{s.title}</h2>
          <Card className="!p-0"><GroupTable rows={s.rows} empty={s.empty} leaders={leaders} canDelete={isAdmin} /></Card>
        </section>
      ))}

      <section className="mt-8">
        <h2 className="mb-1 text-sm font-semibold text-ink">Departments</h2>
        <p className="mb-3 text-xs text-ink-3">Where workers and ministers serve. Place a person from their profile (Serving department).</p>
        <Card className="!p-0"><DepartmentsPanel rows={departments} canDelete={isAdmin} /></Card>
      </section>
    </>
  );
}
