import type { Attendance, Group, MissedServiceContact, Service, AttendanceSubmission } from "./types";
import { diffDays } from "./dates";

// Missed service (pure: no database, no Next.js).
//
// Who: a first, second or third timer assigned to a VIRTUAL cell (only virtual cells make items).
// When: a service whose attendance has been SUBMITTED for that cell, and they were not marked present. A service whose cell is not
//       submitted (or was re-opened) says nothing: we cannot tell an absence from an unmarked check-in.
// One item = one run of consecutive missed services: (person, the first service of the run). It shows the latest missed service and how
// many services they missed in a row. Services whose cell was not submitted neither count nor break the run; a service they attended ends it.
// Clears when: they attend a later service (the run ends), or they stop being a first/second/third timer (a member, a worker...).
// Status: Needs contact until a contact is logged on the item, then Contacted. If they miss ANOTHER service after the last contact (a missed
//       service dated after the day of that contact), it goes back to Needs contact. Earlier contacts and the in-a-row count stay.
// Overdue: still Needs contact and more than OVERDUE_DAYS days since the clock start. The clock starts at the first service of the run;
//       once there has been a contact it restarts at the NEWEST missed service (so: 3 days after that service).

export const MISSED_OVERDUE_DAYS = 3;
const TIMER_STAGES = new Set(["first_timer", "second_timer", "third_timer"]);

export type MissedState = "open" | "returned" | "member";
export type MissedItem = {
  key: string; // personId:startServiceId
  personId: string;
  cellId: string;
  cellName: string;
  leaderId: string | null;
  leaderName: string | null;
  startServiceId: string;
  startDate: string; // the first service of the run
  lastServiceId: string;
  lastDate: string; // the latest missed service: "the service date missed"
  inRow: number; // submitted services missed in a row (this run)
  serviceDates: string[]; // every submitted service they missed in this run, oldest first
  contacts: MissedServiceContact[]; // newest first
  lastContact: MissedServiceContact | null;
  status: "needs" | "contacted";
  hasContact: boolean; // at least one contact was ever logged on the item
  again: boolean; // had a contact, but missed another service after the last one: back to Needs contact
  overdue: boolean;
  state: MissedState; // open = still to do; returned = they came back (the run ended); member = no longer a first/second/third timer
  returnedDate: string | null; // the service they came back to
};

const day = (iso: string) => iso.slice(0, 10);

/**
 * The status of an item on a given day: has it been contacted since the newest miss, and is it overdue? Used for today (the screens) and for the
 * end of an Oversight period. Only contacts and missed services up to that day count. A missed service is "after" a contact when its date is later
 * than the day the contact was logged.
 */
export function missedStatusAt(i: { startDate: string; serviceDates: string[]; contacts: { created_at: string }[] }, asOf: string) {
  const contactDays = i.contacts.map((c) => day(c.created_at)).filter((d) => d <= asOf).sort();
  const lastContact = contactDays[contactDays.length - 1] ?? null;
  const missed = i.serviceDates.filter((d) => d <= asOf);
  const newest = missed[missed.length - 1] ?? i.startDate;
  const contacted = lastContact !== null && !missed.some((d) => d > lastContact);
  const clockStart = lastContact !== null ? newest : i.startDate;
  return { hasContact: lastContact !== null, contacted, again: lastContact !== null && !contacted, clockStart, overdue: !contacted && diffDays(asOf, clockStart) > MISSED_OVERDUE_DAYS };
}

export type MissedInput = {
  today: string;
  people: { id: string; role: string; cell_id: string | null; first_visit_date: string; stage: string }[];
  groups: Group[];
  services: Service[];
  attendance: Pick<Attendance, "person_id" | "service_id">[];
  /** "serviceId:cellId" -> the submission in force (see activeSubmissionsByService). */
  submissions: Map<string, AttendanceSubmission>;
  contacts: MissedServiceContact[];
};

export function buildMissedItems(x: MissedInput): MissedItem[] {
  const services = x.services.filter((s) => s.service_date <= x.today).sort((a, b) => a.service_date.localeCompare(b.service_date) || a.id.localeCompare(b.id));
  const groupById = new Map(x.groups.map((g) => [g.id, g]));
  const here = new Set(x.attendance.map((a) => `${a.person_id}:${a.service_id}`));
  const contactsBy = new Map<string, MissedServiceContact[]>();
  for (const c of x.contacts) (contactsBy.get(`${c.person_id}:${c.service_id}`) ?? contactsBy.set(`${c.person_id}:${c.service_id}`, []).get(`${c.person_id}:${c.service_id}`)!).push(c);

  const out: MissedItem[] = [];
  for (const p of x.people) {
    const cell = p.cell_id ? groupById.get(p.cell_id) : undefined;
    if (p.role !== "attendee" || !cell || cell.kind !== "cell") continue; // only virtual cells create items

    let before = 0; // services they attended before this one
    let run: { start: Service; last: Service; count: number; dates: string[] } | null = null;
    const finish = (r: NonNullable<typeof run>, endedBy: Service | null) => {
      const contacts = [...(contactsBy.get(`${p.id}:${r.start.id}`) ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const open = endedBy === null;
      const timer = TIMER_STAGES.has(p.stage);
      const state: MissedState = open ? (timer ? "open" : "member") : "returned";
      out.push({
        key: `${p.id}:${r.start.id}`, personId: p.id, cellId: cell.id, cellName: cell.name, leaderId: cell.leader_id, leaderName: cell.leader_name,
        startServiceId: r.start.id, startDate: r.start.service_date, lastServiceId: r.last.id, lastDate: r.last.service_date, inRow: r.count,
        serviceDates: r.dates, contacts, lastContact: contacts[0] ?? null, ...(({ contacted, hasContact, again, overdue }) => ({ status: contacted ? "contacted" as const : "needs" as const, hasContact, again, overdue: state === "open" && overdue }))(missedStatusAt({ startDate: r.start.service_date, serviceDates: r.dates, contacts }, x.today)),
        state, returnedDate: endedBy ? endedBy.service_date : null,
      });
    };

    for (const s of services) {
      if (here.has(`${p.id}:${s.id}`)) {
        if (run) { finish(run, s); run = null; } // they came back: the run ends
        before++;
        continue;
      }
      if (s.service_date <= p.first_visit_date) continue; // not a newcomer yet at that service
      if (before > 3) continue; // already past their 4th visit
      if (!x.submissions.has(`${s.id}:${cell.id}`)) continue; // cell not submitted for this service: unknown, neither counts nor breaks the run
      if (!run) run = { start: s, last: s, count: 1, dates: [s.service_date] };
      else { run.last = s; run.count++; run.dates.push(s.service_date); }
    }
    if (run) finish(run, null);
  }
  return out;
}

/** The items still to do (open), newest missed service first. */
export const openItems = (items: MissedItem[]) => items.filter((i) => i.state === "open");
