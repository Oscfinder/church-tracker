import { loadModel } from "@/lib/db";
import { requireFullAccess } from "@/lib/auth";
import { groupsByLeader } from "@/lib/oversight";
import { unitsText } from "@/lib/leader-label";
import { CELL_SIZE, isMemberStage, membersOfGroup } from "@/lib/compute";
import type { Group } from "@/lib/types";
import { AddGroupModal } from "@/components/add-group-modal";
import { GroupTable, type GroupRow } from "@/components/group-table";
import { DepartmentsPanel } from "@/components/departments-panel";
import { StructureTabs } from "@/components/structure-tabs";
import { Card, PageHeader } from "@/components/ui";

export default async function Groups({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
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

  const sections = {
    cells: { empty: "No virtual cells yet.", rows: m.cells.map((c) => rowFor(c, CELL_SIZE)) },
    home: { empty: "No home cells yet.", rows: m.homeCells.map((c) => rowFor(c)) },
    homogeneous: { empty: "No groups yet.", rows: m.homogeneous.map((g) => rowFor(g)) },
    fellowships: { empty: "No fellowships yet.", rows: m.fellowships.map((g) => rowFor(g)) },
  };

  const departments = m.departments.map((d) => ({
    id: d.id, name: d.name,
    serving: m.people.filter((p) => p.department_id === d.id).length,
    interested: m.people.filter((p) => p.interest_department_id === d.id).length,
  })).sort((a, b) => a.name.localeCompare(b.name));

  const TABS = [
    { key: "cells", label: "Virtual cells", n: sections.cells.rows.length, kind: "cell" as const, help: "Newcomer cells of 5, with how many follow-ups each has closed." },
    { key: "home", label: "Home cells", n: sections.home.rows.length, kind: "home_cell" as const, help: "Cells for members, with no size limit." },
    { key: "homogeneous", label: "Homogeneous groups", n: sections.homogeneous.rows.length, kind: "homogeneous" as const, help: "Groups newcomers and members can be placed in, like Trailblazers or Ascent." },
    { key: "fellowships", label: "Fellowships", n: sections.fellowships.rows.length, kind: null, help: "The fixed fellowships. A person is placed in one from their profile." },
    { key: "departments", label: "Departments", n: departments.length, kind: null, help: "Where workers and ministers serve. Set a person's department from their profile (Serving department)." },
  ];
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];

  return (
    <>
      <PageHeader title="Church structure" subtitle="Your virtual cells, home cells, groups, fellowships and departments.">
        {tab.kind && <AddGroupModal key={tab.kind} leaders={leaders} kind={tab.kind} />}
      </PageHeader>

      <StructureTabs tabs={TABS.map(({ key, label, n }) => ({ key, label, n }))} tab={tab.key} help={tab.help} />

      {tab.key === "departments"
        ? <Card className="!p-0"><DepartmentsPanel rows={departments} canDelete={isAdmin} /></Card>
        : <Card className="!p-0"><GroupTable rows={sections[tab.key as keyof typeof sections].rows} empty={sections[tab.key as keyof typeof sections].empty} leaders={leaders} canDelete={isAdmin} /></Card>}
    </>
  );
}
