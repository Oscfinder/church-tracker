import type { Model, PersonView } from "@/lib/compute";
import type { Scope } from "@/lib/scope";
import { IntegratedBadge } from "@/components/ui";
import { PlaceButton } from "@/components/place-button";

/**
 * The Integrated badge for a Follow-ups row ("Integrated: Choir" or "Not integrated"). On a Not integrated row, anyone who may set it for this person
 * also gets a small Place button. The permissions are the same ones the person's profile uses, and the server actions check them again.
 */
export function IntegratedLine({ p, m, scope }: { p: PersonView; m: Model; scope: Scope }) {
  const canDept = scope.canPlace(p) && p.role !== "pastor" && p.role !== "minister";
  const canHome = scope.canSetHomeCell(p);
  const canFellowship = scope.canManageOwnCellPerson(p);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <IntegratedBadge integrated={p.integrated} into={p.integrated ? p.integrated_into : null} />
      {!p.integrated && (canDept || canHome || canFellowship) && (
        <PlaceButton personId={p.id} name={p.full_name}
          departments={canDept ? m.departments.map((d) => ({ id: d.id, name: d.name })) : null}
          homeCells={canHome ? m.homeCells.map((c) => ({ id: c.id, name: c.name })) : null}
          fellowships={canFellowship ? m.fellowships.map((g) => ({ id: g.id, name: g.name })) : null} />
      )}
    </div>
  );
}
