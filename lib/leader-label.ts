// How a leader is shown in a dropdown or a search result: "Bayo Adekunle - Cell 1, Home Cell 2".
// The part after the dash is every group they lead (virtual cell, home cell, homogeneous group, fellowship), cells first.
// Pure, so pages and client components share it.

const KIND_ORDER = ["cell", "home_cell", "homogeneous", "fellowship"];

/** "Cell 1, Home Cell 2": the groups, cells first, then by name. Empty when there are none. */
export function unitsText(groups: { name: string; kind: string }[]): string {
  return [...groups]
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name))
    .map((g) => g.name).join(", ");
}

/** "Name - units", or just the name for someone who leads nothing yet. */
export const withUnits = (name: string, units: string) => (units ? `${name} - ${units}` : name);
