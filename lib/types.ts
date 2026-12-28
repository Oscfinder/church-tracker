/** A person's role. "Worker" is not a role: a Worker is anyone with a serving department (the stage is computed). */
export type Role = "attendee" | "member" | "minister" | "pastor";
/** What role_history records: the roles above plus "worker" (someone placed in, or removed from, a department). */
export type HistoryRole = Role | "worker";
/**
 * Login roles (app_users.role). Admin, pastor and minister have full access (admin also stays out of the church lists).
 * pastoral_coordinator assigns people and follows up. pastoral_team is shown as "Pastoral Care member" (the stored value is unchanged): it only
 * sees the people assigned to it. A leader's scope comes from the groups they lead.
 */
export type AppRole = "admin" | "pastor" | "minister" | "pastoral_coordinator" | "pastoral_team" | "leader";
export type AppUser = { id: string; person_id: string; role: AppRole; active: boolean; must_change_password: boolean; created_at: string };
export type Touchpoint = "pastoral_care" | "cell" | "homogeneous" | "fellowship";
/** What the app works with: Needs first contact (pending), In progress (contacted) and Closed. */
export type FollowUpStatus = "pending" | "contacted" | "closed";
/** What the database may hold. Old rows say "integrated": the app reads them as "closed". */
export type StoredFollowUpStatus = FollowUpStatus | "integrated";
/** What a person joined to become Integrated. */
export type IntegrationVia = "department" | "home_cell" | "fellowship";
export type ContactMethod = "call" | "sms" | "visit" | "whatsapp";

import type { AgeGroup, Decision, HowHeard, Marital } from "./person-info";

export type Person = {
  id: string;
  /** Built by the app as "First Surname" from first_name and surname, so every screen that shows a name keeps working. */
  full_name: string;
  surname: string;
  first_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gender: "male" | "female";
  marital_status: Marital;
  // The First Timers Form answers (all optional)
  branch: string | null;
  age_group: AgeGroup | null;
  occupation: string | null;
  how_heard: HowHeard | null;
  how_heard_other: string | null;
  born_again: boolean | null;
  decisions: Decision[]; // information only: nothing is created from them
  // Birthday: day and month together, the year may be missing
  birth_day: number | null;
  birth_month: number | null;
  birth_year: number | null;
  role: Role;
  department_id: string | null; // the SERVING department (a worker's or a minister's)
  interest_department_id: string | null; // the department they want to join
  cell_id: string | null;
  group_id: string | null;
  home_cell_id: string | null;
  fellowship_id: string | null; // chosen by hand (never worked out from gender or marital status)
  /** The Pastoral Care member or Coordinator (a person with that login) responsible for this newcomer. */
  pastoral_care_id: string | null;
  /** When they were first put in a virtual cell. Set once, never reset by moving them. */
  virtual_cell_assigned_at: string | null;
  /** When the current Pastoral Care person was assigned. The Pastoral Care follow-up clock (3 days to first contact) starts here. */
  pastoral_care_assigned_at: string | null;
  // Integrated = joined a serving department, a home cell or a fellowship (see lib/actions.ts markIntegrated)
  integrated_at: string | null;
  integrated_via: IntegrationVia | null;
  integrated_into: string | null; // the name of what they joined, as it was then
  integrated_by_name: string | null;
  // Ticked by the virtual cell leader; it does not make anyone Integrated
  group_chat_added_at: string | null;
  group_chat_added_by_name: string | null;
  first_visit_date: string;
  created_at: string;
};
export type Group = {
  id: string;
  name: string;
  kind: "cell" | "home_cell" | "homogeneous" | "fellowship";
  leader_name: string | null;
  leader_id: string | null; // the person who leads it (drives a leader's scope); leader_name is kept for display
};
export type Department = { id: string; name: string };
export type Service = { id: string; service_date: string; type: string };
export type Attendance = { id: string; person_id: string; service_id: string };
export type FollowUp = {
  id: string;
  person_id: string;
  touchpoint: Touchpoint;
  group_id: string | null;
  status: StoredFollowUpStatus;
  created_at: string;
  integrated_at: string | null; // old rows (before Closed): treated as the closed date
  closed_at: string | null;
  closed_by: string | null; // app_users.id
};
/** One reopen of a closed follow-up: who, when and why. */
export type FollowUpReopen = { id: string; follow_up_id: string; reopened_by: string | null; reopened_by_name: string; reopened_at: string; reason: string };
export type ContactLog = {
  id: string;
  follow_up_id: string;
  method: ContactMethod;
  note: string | null;
  created_at: string;
  logged_by: string | null; // app_users.id of whoever logged it; null on older rows
};

export type RoleHistory = {
  id: string;
  person_id: string;
  from_role: HistoryRole | null; // null when the person was created with this role
  to_role: HistoryRole;
  changed_at: string;
};

/** A leader's (or full access's) contact with someone who missed a service. The item is (person, the first service of the run they missed). */
export type MissedServiceContact = {
  id: string;
  person_id: string;
  cell_id: string; // the virtual cell
  service_id: string; // the first missed service of the run this contact belongs to
  method: ContactMethod;
  note: string | null;
  created_at: string;
  logged_by: string | null; // app_users.id
};

/** Every time someone was marked Integrated, or had it undone. */
export type IntegrationLog = {
  id: string; person_id: string; action: "integrated" | "undone"; via: IntegrationVia | null; into_name: string | null;
  by_user: string | null; by_name: string; at: string;
};

export type Snapshot = {
  people: Person[];
  groups: Group[];
  departments: Department[];
  services: Service[];
  attendance: Attendance[];
  follow_ups: FollowUp[];
  contact_logs: ContactLog[];
  role_history: RoleHistory[];
  attendance_submissions: AttendanceSubmission[];
  attendance_reopens: AttendanceReopen[];
  follow_up_reopens?: FollowUpReopen[]; // missing until supabase/reopen.sql has been run
  missed_service_contacts: MissedServiceContact[];
  /** person ids that have a login (Pastor, Minister, Coordinator, Pastoral Care member, leader). Admins are left out of the snapshot altogether. Not a table. */
  login_person_ids?: string[];
};
/** A leader's "Submit attendance" for one cell (or home cell) and one service. Never edited: it stops counting when a re-open points at it. */
export type AttendanceSubmission = {
  id: string;
  cell_id: string; // the cell or home cell (groups.id)
  service_id: string;
  submitted_by: string | null; // app_users.id; null if that login was later removed
  submitted_by_name: string; // their name at the time, so "Submitted by ..." still reads right
  submitted_at: string;
  on_behalf: boolean; // true when full access submitted it for the cell's leader
  on_behalf_for_name: string | null; // the leader it was submitted for (their name at the time)
};
/** Full access re-opening a submitted cell. One row per re-open, with an optional reason. */
export type AttendanceReopen = {
  id: string;
  submission_id: string;
  cell_id: string;
  service_id: string;
  reopened_by: string | null;
  reopened_by_name: string;
  reopened_at: string;
  reason: string | null;
};
export type TableName = Exclude<keyof Snapshot, "login_person_ids">;
