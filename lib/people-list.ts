import { isMemberStage, type PersonView } from "./compute";

/** The People page's filters. The page and the People export use this one function, so the file matches what is on screen. */
export type PeopleFilter = {
  q: string; stage: string; nohome: boolean; branch?: string; age?: string; heard?: string;
  /** "yes" = Integrated, "no" = not Integrated, "closed" = Closed, not integrated (every follow-up closed and not Integrated). */
  integrated?: string;
};

export function filterPeople(people: PersonView[], f: PeopleFilter): PersonView[] {
  const t = f.q.trim().toLowerCase();
  return people.filter((p) =>
    (!f.stage || p.stage === f.stage) &&
    (!f.nohome || (isMemberStage(p.stage) && !p.home_cell_id)) &&
    (!f.branch || (p.branch ?? "").trim().toLowerCase() === f.branch.trim().toLowerCase()) &&
    (!f.age || p.ageGroup === f.age) &&
    (!f.heard || p.how_heard === f.heard) &&
    (!f.integrated || (f.integrated === "yes" ? p.integrated : f.integrated === "no" ? !p.integrated : f.integrated === "closed" ? p.closedNotIntegrated : true)) &&
    (!t || p.full_name.toLowerCase().includes(t) || (p.phone ?? "").includes(t) || (p.address ?? "").toLowerCase().includes(t)));
}
