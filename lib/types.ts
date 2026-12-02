/** A person's role. "Worker" is not a role: a Worker is anyone with a serving department (the stage is computed). */
export type Role = "attendee" | "member" | "minister" | "pastor";
/** What role_history records: the roles above plus "worker" (someone placed in, or removed from, a department). */
export type HistoryRole = Role | "worker";
/** Login roles (app_users.role). Admin, pastor, minister and pastoral_team have full access (admin also stays out of the church lists); a leader's scope comes from the groups they lead. */
export type AppRole = "admin" | "pastor" | "minister" | "pastoral_team" | "leader";
export type AppUser = { id: string; person_id: string; role: AppRole; active: boolean; must_change_password: boolean; created_at: string };
export type Touchpoint = "pastoral_care" | "cell" | "homogeneous" | "fellowship";
export type FollowUpStatus = "pending" | "contacted" | "integrated";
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
  status: FollowUpStatus;
  created_at: string;
  integrated_at: string | null;
};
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
  missed_service_contacts: MissedServiceContact[];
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
export type TableName = keyof Snapshot;
