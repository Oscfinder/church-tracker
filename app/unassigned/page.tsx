import { requireAssigner, getScope } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { loadPastoralTeam } from "@/lib/users";
import { pastoralOptions } from "@/lib/pastoral";
import { CELL_SIZE } from "@/lib/compute";
import { fmtShort } from "@/lib/dates";
import { Card, Empty, PageHeader } from "@/components/ui";
import { UnassignedTable } from "@/components/unassigned-table";

export default async function Unassigned() {
  await requireAssigner(); // admin, pastor, minister and the Pastoral Care Coordinator
  const scope = await getScope();
  const m = await loadModel();
  const team = pastoralOptions(await loadPastoralTeam(), m.people);
  const list = m.unassignedPeople.filter((p) => scope.canSeePerson(p)).sort((a, b) => b.first_visit_date.localeCompare(a.first_visit_date));
  const cells = m.cells.map((c) => {
    const n = m.people.filter((p) => p.cell_id === c.id).length;
    return { id: c.id, label: `${c.name} (${n}/${CELL_SIZE})${n >= CELL_SIZE ? " full" : ""}`, disabled: n >= CELL_SIZE };
  });
  const rows = list.map((p) => ({ id: p.id, name: p.full_name, phone: p.phone, firstVisit: fmtShort(p.first_visit_date), pastoralId: p.pastoral_care_id ?? "", cellId: p.cell_id ?? "" }));

  return (
    <>
      <PageHeader title="Unassigned" subtitle="First, second and third timers who still have no Pastoral Care member or no virtual cell. Choose one or both, or tick several and assign them together." />
      <Card className="!p-0">
        {rows.length === 0 ? <Empty>Everyone has a Pastoral Care member and a virtual cell.</Empty> : <UnassignedTable rows={rows} team={team.map((t) => ({ id: t.id, label: t.label }))} cells={cells} />}
      </Card>
    </>
  );
}
