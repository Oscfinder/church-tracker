-- Church Growth Tracker schema. Run in Supabase SQL editor.
create extension if not exists pgcrypto;

create table if not exists departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

-- cells (5 people, for newcomers), home cells (members, no size limit), homogeneous groups and fellowships (Singles/Married/Men/Women)
create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('cell','home_cell','homogeneous','fellowship')),
  leader_name text
);

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  full_name text not null, -- built by the app as "First Surname"
  surname text not null default '',
  first_name text not null default '',
  phone text,
  email text,
  address text,
  gender text not null check (gender in ('male','female')),
  marital_status text not null check (marital_status in ('single','married','widowed','divorced')),
  -- attendee stage (first/second/third timer, member) is computed from attendance;
  -- worker / minister / pastor are set manually
  -- 'worker' is not a role any more: a Worker is anyone with a serving department (the stage is computed). Stage order: pastor,
  -- minister (by role); else has a serving department = Worker; else 4+ visits or role 'member' = Member; else First/Second/Third timer.
  role text not null default 'attendee' check (role in ('attendee','member','minister','pastor')),
  -- the SERVING department (a minister's department, or a worker's); null for the pastor and for people who are not serving
  department_id uuid references departments(id) on delete set null,
  cell_id uuid references groups(id) on delete set null,
  group_id uuid references groups(id) on delete set null,
  -- members belong to a home cell (no size limit); newcomers use cell_id (virtual cell, max 5)
  home_cell_id uuid references groups(id) on delete set null,
  first_visit_date date not null default current_date,
  created_at timestamptz not null default now()
);

-- For projects created before addresses, the member role and home cells existed (safe to re-run):
alter table people add column if not exists address text;
alter table people add column if not exists email text; -- optional; used for email notifications
-- the person who leads a group; a leader's scope comes from the groups where leader_id is their person id
alter table groups add column if not exists leader_id uuid references people(id) on delete set null;
alter table people add column if not exists home_cell_id uuid references groups(id) on delete set null;
alter table groups drop constraint if exists groups_kind_check;
alter table groups add constraint groups_kind_check check (kind in ('cell','home_cell','homogeneous','fellowship'));
-- Member / Worker definitions: department_id is now ONLY the serving department; the department a person wants to join is
-- interest_department_id. This block runs once (when the column does not exist yet), so re-running the file never moves a
-- worker's department by mistake:
--   * people who are not workers or ministers: the old department_id (what they wanted to join) moves to interest_department_id;
--   * people whose role was 'worker' become role 'member' and keep their department, so they stay workers (the stage is computed).
-- role_history keeps 'worker' (it records when someone became a worker, for the reports).
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'people' and column_name = 'interest_department_id') then
    alter table people add column interest_department_id uuid references departments(id) on delete set null;
    update people set interest_department_id = department_id, department_id = null where role not in ('worker','minister') and department_id is not null;
    update people set role = 'member' where role = 'worker';
  end if;
end $$;
alter table people drop constraint if exists people_role_check;
alter table people add constraint people_role_check check (role in ('attendee','member','minister','pastor'));

-- First Timers Form details, names split into surname and first name, four marital statuses, and birthdays (safe to re-run).
alter table people add column if not exists surname text not null default '';
alter table people add column if not exists first_name text not null default '';
-- Existing rows: the last word of the old full name is the surname, the rest is the first name. Rows that already have a
-- surname are left alone, so this does nothing on a second run. full_name stays as it is.
update people set
  surname = substring(btrim(full_name) from '(\S+)$'),
  first_name = btrim(regexp_replace(btrim(full_name), '\s*\S+$', ''))
where surname = '' and first_name = '' and btrim(full_name) <> '';
create index if not exists people_surname_idx on people(surname, first_name);

alter table people drop constraint if exists people_marital_status_check;
alter table people add constraint people_marital_status_check check (marital_status in ('single','married','widowed','divorced'));

alter table people add column if not exists branch text;            -- the TCN branch they attended
alter table people add column if not exists age_group text;
alter table people drop constraint if exists people_age_group_check;
alter table people add constraint people_age_group_check check (age_group is null or age_group in ('under_18','18_24','25_34','35_44','45_59','60_plus'));
alter table people add column if not exists occupation text;
alter table people add column if not exists how_heard text;
alter table people drop constraint if exists people_how_heard_check;
alter table people add constraint people_how_heard_check check (how_heard is null or how_heard in ('tv','online','family_friends','others'));
alter table people add column if not exists how_heard_other text;   -- the text box when how_heard is 'others'
alter table people add column if not exists born_again boolean;
-- tick boxes: member, renewing, water, spirit. Information only: no follow-ups are created from them.
alter table people add column if not exists decisions text[] not null default '{}';
alter table people add column if not exists birth_day smallint check (birth_day between 1 and 31);
alter table people add column if not exists birth_month smallint check (birth_month between 1 and 12);
alter table people add column if not exists birth_year smallint check (birth_year >= 1900); -- optional

-- Logins (Supabase Auth users). The row id is the auth user id. Roles: admin, pastor and minister have full access;
-- pastoral_coordinator can assign people and follow up; pastoral_team (shown as "Pastoral Care member") only sees the people
-- assigned to them; leader is scoped to the groups they lead. Only the server (service role key) reads or writes this table.
create table if not exists app_users (
  id uuid primary key references auth.users(id) on delete cascade,
  person_id uuid not null unique references people(id) on delete cascade,
  role text not null check (role in ('admin','pastor','minister','pastoral_coordinator','pastoral_team','leader')),
  active boolean not null default true,
  -- true while the person is on a temporary password: they must choose a new one before using the app
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);
alter table app_users add column if not exists must_change_password boolean not null default false;
-- The Admin role (added later): widen the check on an existing table. Safe to re-run.
alter table app_users drop constraint if exists app_users_role_check;
-- Round 1 (pastor/minister feedback): 'pastoral_coordinator' is new; 'pastoral_team' is kept as the stored value and now shown as "Pastoral Care member".
alter table app_users add constraint app_users_role_check check (role in ('admin','pastor','minister','pastoral_coordinator','pastoral_team','leader'));
alter table app_users enable row level security; -- no policies on purpose: the anon key cannot touch logins or roles
create index if not exists app_users_person_idx on app_users(person_id);

create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  type text not null default 'Sunday Service',
  unique (service_date, type)
);

create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  unique (person_id, service_id)
);

create table if not exists follow_ups (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  touchpoint text not null check (touchpoint in ('pastoral_care','cell','homogeneous','fellowship')),
  group_id uuid references groups(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','contacted','closed','integrated')),
  created_at timestamptz not null default now(),
  integrated_at timestamptz
);

create table if not exists contact_logs (
  id uuid primary key default gen_random_uuid(),
  follow_up_id uuid not null references follow_ups(id) on delete cascade,
  method text not null check (method in ('call','sms','visit','whatsapp')),
  note text,
  created_at timestamptz not null default now()
);

-- One row each time a person's role changes (never rewritten). Lets reports measure conversions.
-- Attendees becoming members on their 4th visit is NOT a role change; that date comes from attendance.
create table if not exists role_history (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  from_role text check (from_role in ('attendee','member','worker','minister','pastor')),
  to_role text not null check (to_role in ('attendee','member','worker','minister','pastor')),
  changed_at timestamptz not null default now()
);
create index if not exists role_history_person_idx on role_history(person_id);
create index if not exists role_history_changed_idx on role_history(changed_at);

create index if not exists attendance_person_idx on attendance(person_id);
create index if not exists attendance_service_idx on attendance(service_id);
create index if not exists follow_ups_person_idx on follow_ups(person_id);
create index if not exists contact_logs_fu_idx on contact_logs(follow_up_id);

-- Who logged each contact (the signed-in user). Older rows have no value; Oversight credits those to the group's leader.
alter table contact_logs add column if not exists logged_by uuid references app_users(id) on delete set null;
create index if not exists contact_logs_logged_by_idx on contact_logs(logged_by);

-- Every email the app sent or decided not to send (email notifications). Contains addresses, so like app_users it has
-- row-level security on and NO policy: only the server (service role key) reads or writes it.
-- "to" is a reserved word in SQL, so the address column is to_email.
create table if not exists email_log (
  id uuid primary key default gen_random_uuid(),
  to_email text,                       -- null when there was no address to send to
  recipient_name text,
  subject text not null,
  type text not null check (type in ('leader_assignment','pastoral_care','welcome','password_reset','other')),
  status text not null check (status in ('sent','failed','skipped','preview')),
  reason text,                         -- why it was skipped or only previewed: no_email, no_leader, unchanged, demo, no_key, invalid_email, not_configured, duplicate
  error text,                          -- the provider's message when status is failed
  person_id uuid references people(id) on delete set null,
  group_id uuid references groups(id) on delete set null,
  batch text,                          -- one id per save, so the screen can show what happened
  created_at timestamptz not null default now()
);
alter table email_log drop constraint if exists email_log_type_check;
alter table email_log add constraint email_log_type_check check (type in ('leader_assignment','pastoral_care','welcome','password_reset','other'));
alter table email_log enable row level security;
create index if not exists email_log_created_idx on email_log(created_at);
create index if not exists email_log_batch_idx on email_log(batch);

-- "Forgot password" links. Only a hash of the token is stored (never the token itself); a link works once and expires.
-- Server-only like app_users: row-level security on, no policy.
create table if not exists password_resets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table password_resets enable row level security;
create index if not exists password_resets_user_idx on password_resets(user_id);

-- "Submit attendance": a virtual cell or home cell leader submits a cell's attendance for a service and then cannot change it; only
-- pastor, minister and pastoral team can re-open it. Rows are never edited: a submission stops counting when a re-open points at it.
create table if not exists attendance_submissions (
  id uuid primary key default gen_random_uuid(),
  cell_id uuid not null references groups(id) on delete cascade,        -- the cell or home cell
  service_id uuid not null references services(id) on delete cascade,
  submitted_by uuid references app_users(id) on delete set null,
  submitted_by_name text not null,                                        -- their name at the time
  submitted_at timestamptz not null default now(),
  on_behalf boolean not null default false,                               -- full access submitted it for the cell's leader
  on_behalf_for_name text                                                 -- the leader it was for
);
alter table attendance_submissions add column if not exists on_behalf boolean not null default false;
alter table attendance_submissions add column if not exists on_behalf_for_name text;
create index if not exists attendance_submissions_service_idx on attendance_submissions(service_id, cell_id);
create table if not exists attendance_reopens (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references attendance_submissions(id) on delete cascade,
  cell_id uuid not null references groups(id) on delete cascade,
  service_id uuid not null references services(id) on delete cascade,
  reopened_by uuid references app_users(id) on delete set null,
  reopened_by_name text not null,
  reopened_at timestamptz not null default now(),
  reason text                                                             -- optional
);
create index if not exists attendance_reopens_submission_idx on attendance_reopens(submission_id);
create index if not exists attendance_reopens_service_idx on attendance_reopens(service_id, cell_id);

-- Reopening a closed follow-up (with a required reason): one row per reopen. (supabase/reopen.sql is this block on its own.)
create table if not exists follow_up_reopens (
  id uuid primary key default gen_random_uuid(),
  follow_up_id uuid not null references follow_ups(id) on delete cascade,
  reopened_by uuid references app_users(id) on delete set null,
  reopened_by_name text not null,
  reopened_at timestamptz not null default now(),
  reason text not null
);
create index if not exists follow_up_reopens_follow_up_idx on follow_up_reopens(follow_up_id);

-- Missed service: a first, second or third timer in a virtual cell who was not marked present at a service whose cell attendance was
-- submitted. The items themselves are worked out from attendance and the submissions (nothing is stored until someone logs a contact).
-- A contact belongs to an item = (person, the first service of the run of missed services). logged_by is the login that logged it.
create table if not exists missed_service_contacts (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  cell_id uuid not null references groups(id) on delete cascade,        -- the virtual cell
  service_id uuid not null references services(id) on delete cascade,   -- the first missed service of the run
  method text not null check (method in ('call','sms','visit','whatsapp')),
  note text,
  created_at timestamptz not null default now(),
  logged_by uuid references app_users(id) on delete set null
);
create index if not exists missed_service_contacts_person_idx on missed_service_contacts(person_id, service_id);

-- ---------------------------------------------------------------------------------------------------------------------------
-- Round 1 of the pastor/minister feedback (safe to re-run; supabase/round1.sql is this same block on its own).
-- ---------------------------------------------------------------------------------------------------------------------------
-- Follow-up statuses are now pending / contacted / closed. 'integrated' stays allowed only so old rows keep working: the app reads it as 'closed'.
alter table follow_ups drop constraint if exists follow_ups_status_check;
alter table follow_ups add constraint follow_ups_status_check check (status in ('pending','contacted','closed','integrated'));
alter table follow_ups add column if not exists closed_at timestamptz;
alter table follow_ups add column if not exists closed_by uuid references app_users(id) on delete set null;

-- Who is responsible for a newcomer's Pastoral Care follow-up (a Pastoral Care member or a Coordinator: a person who has that login).
alter table people add column if not exists pastoral_care_id uuid references people(id) on delete set null;
-- When the person was first put in a virtual cell. Set once; moving them to another virtual cell does not reset it. The virtual cell follow-up closes 6 months after it.
alter table people add column if not exists virtual_cell_assigned_at timestamptz;
-- The Fellowship, chosen by hand (no longer worked out from gender or marital status).
alter table people add column if not exists fellowship_id uuid references groups(id) on delete set null;
-- Integrated = joined a serving department, a home cell or a fellowship. Who, when and what they joined are stored.
alter table people add column if not exists integrated_at timestamptz;
alter table people add column if not exists integrated_via text;
alter table people drop constraint if exists people_integrated_via_check;
alter table people add constraint people_integrated_via_check check (integrated_via is null or integrated_via in ('department','home_cell','fellowship'));
alter table people add column if not exists integrated_into text;       -- the name of what they joined, as it was then
alter table people add column if not exists integrated_by uuid references app_users(id) on delete set null;
alter table people add column if not exists integrated_by_name text;
-- "Added to the virtual cell group chat", ticked by the cell leader. It does not make anyone Integrated.
alter table people add column if not exists group_chat_added_at timestamptz;
alter table people add column if not exists group_chat_added_by_name text;
create index if not exists people_pastoral_care_idx on people(pastoral_care_id);
create index if not exists people_fellowship_idx on people(fellowship_id);

-- Every time someone was marked Integrated or had it undone (undo is for the Admin, Pastor and Minister).
create table if not exists integration_log (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  action text not null check (action in ('integrated','undone')),
  via text,
  into_name text,
  by_user uuid references app_users(id) on delete set null,
  by_name text not null,
  at timestamptz not null default now()
);
create index if not exists integration_log_person_idx on integration_log(person_id);
alter table integration_log enable row level security;

-- The only change to existing rows: people already in a virtual cell get today's date as the day they were assigned.
-- (Nobody can have a cell and no date once the app is updated, so re-running this changes nothing.)
update people set virtual_cell_assigned_at = now() where cell_id is not null and virtual_cell_assigned_at is null;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Round 1b + 2 (safe to re-run; supabase/round2.sql is this block with round 1 in front and the one-off delete at the end).
-- ---------------------------------------------------------------------------------------------------------------------------
-- When the current Pastoral Care person was assigned. The Pastoral Care follow-up clock (3 days to the first contact) starts here.
alter table people add column if not exists pastoral_care_assigned_at timestamptz;
-- Existing assignments get today's date (it only fills blanks, so re-running changes nothing).
update people set pastoral_care_assigned_at = now() where pastoral_care_id is not null and pastoral_care_assigned_at is null;

-- The new assignment email is logged with its own type.
alter table email_log drop constraint if exists email_log_type_check;
alter table email_log add constraint email_log_type_check check (type in ('leader_assignment','pastoral_care','pastoral_assignment','welcome','password_reset','other'));

-- A record of admin actions that cannot be undone (merges, deletes, the reset tool, the backup download). Server-only like email_log.
create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  by_user uuid references app_users(id) on delete set null,
  by_name text not null,
  action text not null,        -- merge_people, delete_person, delete_login, delete_group, delete_department, reset_backup, reset_checkin_integrated
  target_type text,            -- person, login, group, department, system
  target_id uuid,
  target_name text,
  detail jsonb
);
create index if not exists audit_log_at_idx on audit_log(at desc);
alter table audit_log enable row level security;

-- Merge two records of the same person into one. Keeps p_keep and moves everything of p_drop onto it, then deletes p_drop, all in one step
-- (if anything fails nothing changes). Blank fields on the kept record are filled from the other one; filled fields are never overwritten.
-- Called only by the server (the Admin's Possible duplicates screen), which shows a preview first.
create or replace function merge_people(p_keep uuid, p_drop uuid, p_by uuid, p_by_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k people%rowtype; d people%rowtype; fu follow_ups%rowtype; kfu uuid;
  n_att int := 0; n_dup_att int := 0; n_fu int := 0; n_logs int := 0; n_assign int := 0; n_led int := 0; n_other int := 0; rc int;
begin
  if p_keep = p_drop then raise exception 'Choose two different records.'; end if;
  select * into k from people where id = p_keep for update;
  if not found then raise exception 'The record to keep was not found.'; end if;
  select * into d from people where id = p_drop for update;
  if not found then raise exception 'The record to merge was not found.'; end if;
  if exists (select 1 from app_users where person_id = p_keep) and exists (select 1 from app_users where person_id = p_drop) then
    raise exception 'Both records have a login. Delete one of the logins first.';
  end if;

  select count(*) into n_logs from contact_logs where follow_up_id in (select id from follow_ups where person_id = p_drop);

  -- attendance: a service both records were ticked for counts once
  delete from attendance a using attendance b where a.person_id = p_drop and b.person_id = p_keep and a.service_id = b.service_id;
  get diagnostics n_dup_att = row_count;
  update attendance set person_id = p_keep where person_id = p_drop;
  get diagnostics n_att = row_count;

  -- follow-ups: one Pastoral Care and one virtual cell follow-up per person. If the kept record already has that kind, the contacts move onto it
  -- and the more advanced status wins; otherwise the whole follow-up moves.
  for fu in select * from follow_ups where person_id = p_drop loop
    select f2.id into kfu from follow_ups f2
      where f2.person_id = p_keep and f2.touchpoint = fu.touchpoint and (fu.touchpoint in ('pastoral_care','cell') or f2.group_id is not distinct from fu.group_id) limit 1;
    if kfu is null then
      update follow_ups set person_id = p_keep where id = fu.id;
    else
      update contact_logs set follow_up_id = kfu where follow_up_id = fu.id;
      update follow_ups f3 set status = fu.status, closed_at = fu.closed_at, closed_by = fu.closed_by, integrated_at = fu.integrated_at
        where f3.id = kfu and (case f3.status when 'pending' then 0 when 'contacted' then 1 else 2 end) < (case fu.status when 'pending' then 0 when 'contacted' then 1 else 2 end);
      delete from follow_ups where id = fu.id;
    end if;
    n_fu := n_fu + 1;
  end loop;

  update missed_service_contacts set person_id = p_keep where person_id = p_drop; get diagnostics rc = row_count; n_other := n_other + rc;
  update role_history set person_id = p_keep where person_id = p_drop; get diagnostics rc = row_count; n_other := n_other + rc;
  update integration_log set person_id = p_keep where person_id = p_drop; get diagnostics rc = row_count; n_other := n_other + rc;
  update email_log set person_id = p_keep where person_id = p_drop; get diagnostics rc = row_count; n_other := n_other + rc;
  update app_users set person_id = p_keep where person_id = p_drop;

  -- assignments: people who had the dropped record as their Pastoral Care person, and groups it led
  update people set pastoral_care_id = null, pastoral_care_assigned_at = null where id = p_keep and pastoral_care_id = p_drop;
  update people set pastoral_care_id = p_keep where pastoral_care_id = p_drop and id <> p_drop; get diagnostics n_assign = row_count;
  update groups set leader_id = p_keep, leader_name = k.full_name where leader_id = p_drop; get diagnostics n_led = row_count;

  -- blanks on the kept record are filled from the other one
  update people set
    phone = coalesce(phone, d.phone), email = coalesce(email, d.email), address = coalesce(address, d.address),
    department_id = coalesce(department_id, d.department_id), interest_department_id = coalesce(interest_department_id, d.interest_department_id),
    cell_id = coalesce(cell_id, d.cell_id), group_id = coalesce(group_id, d.group_id), home_cell_id = coalesce(home_cell_id, d.home_cell_id),
    fellowship_id = coalesce(fellowship_id, d.fellowship_id),
    pastoral_care_id = coalesce(pastoral_care_id, case when d.pastoral_care_id = p_keep then null else d.pastoral_care_id end),
    pastoral_care_assigned_at = coalesce(pastoral_care_assigned_at, case when d.pastoral_care_id = p_keep then null else d.pastoral_care_assigned_at end),
    virtual_cell_assigned_at = coalesce(virtual_cell_assigned_at, d.virtual_cell_assigned_at),
    group_chat_added_at = coalesce(group_chat_added_at, d.group_chat_added_at), group_chat_added_by_name = coalesce(group_chat_added_by_name, d.group_chat_added_by_name),
    branch = coalesce(branch, d.branch), age_group = coalesce(age_group, d.age_group), occupation = coalesce(occupation, d.occupation),
    how_heard = coalesce(how_heard, d.how_heard), how_heard_other = coalesce(how_heard_other, d.how_heard_other), born_again = coalesce(born_again, d.born_again),
    birth_day = coalesce(birth_day, d.birth_day), birth_month = coalesce(birth_month, d.birth_month), birth_year = coalesce(birth_year, d.birth_year),
    first_visit_date = least(first_visit_date, d.first_visit_date),
    role = case when role = 'attendee' and d.role <> 'attendee' then d.role else role end
  where id = p_keep;
  -- Integrated (when, who, what they joined) comes across only when the kept record is not Integrated yet
  if k.integrated_at is null and d.integrated_at is not null then
    update people set integrated_at = d.integrated_at, integrated_via = d.integrated_via, integrated_into = d.integrated_into,
      integrated_by = d.integrated_by, integrated_by_name = d.integrated_by_name where id = p_keep;
  end if;

  delete from people where id = p_drop;
  insert into audit_log (by_user, by_name, action, target_type, target_id, target_name, detail) values (
    p_by, p_by_name, 'merge_people', 'person', p_keep, k.full_name,
    jsonb_build_object('merged_name', d.full_name, 'merged_id', p_drop, 'attendance_moved', n_att, 'attendance_already_on_kept', n_dup_att,
      'follow_ups', n_fu, 'contact_logs', n_logs, 'people_assigned', n_assign, 'groups_led', n_led, 'other_records', n_other));
  return jsonb_build_object('kept', p_keep, 'merged', p_drop, 'attendance_moved', n_att, 'attendance_already_on_kept', n_dup_att,
    'follow_ups', n_fu, 'contact_logs', n_logs, 'people_assigned', n_assign, 'groups_led', n_led);
end $$;

-- Admin delete of a person (for testing): removes their attendance, follow-ups, contact logs, email_log rows, assignments and login row, so no orphans are left.
-- The server deletes their Supabase Auth account afterwards. Written to audit_log.
create or replace function delete_person(p_person uuid, p_by uuid, p_by_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pn people%rowtype; c jsonb;
begin
  select * into pn from people where id = p_person for update;
  if not found then raise exception 'That person was not found.'; end if;
  c := jsonb_build_object(
    'attendance', (select count(*) from attendance where person_id = p_person),
    'follow_ups', (select count(*) from follow_ups where person_id = p_person),
    'contact_logs', (select count(*) from contact_logs where follow_up_id in (select id from follow_ups where person_id = p_person)),
    'emails', (select count(*) from email_log where person_id = p_person),
    'people_assigned_to_them', (select count(*) from people where pastoral_care_id = p_person),
    'groups_led', (select count(*) from groups where leader_id = p_person),
    'had_login', exists (select 1 from app_users where person_id = p_person));
  update people set pastoral_care_id = null, pastoral_care_assigned_at = null where pastoral_care_id = p_person;
  update groups set leader_id = null, leader_name = null where leader_id = p_person;
  delete from email_log where person_id = p_person;
  delete from people where id = p_person; -- attendance, follow-ups, contact logs, role history, login row and the rest go with it
  insert into audit_log (by_user, by_name, action, target_type, target_id, target_name, detail) values (p_by, p_by_name, 'delete_person', 'person', p_person, pn.full_name, c);
  return c;
end $$;

-- Admin delete of a virtual cell, home cell or homogeneous group: the people in it are cleared from it, not deleted. (Fellowships are fixed.)
create or replace function delete_group(p_group uuid, p_by uuid, p_by_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare g groups%rowtype; c jsonb;
begin
  select * into g from groups where id = p_group for update;
  if not found then raise exception 'That group was not found.'; end if;
  if g.kind = 'fellowship' then raise exception 'The four fellowships are fixed and cannot be deleted.'; end if;
  c := jsonb_build_object('kind', g.kind,
    'people', (select count(*) from people where (g.kind = 'cell' and cell_id = p_group) or (g.kind = 'home_cell' and home_cell_id = p_group) or (g.kind = 'homogeneous' and group_id = p_group)),
    'follow_ups', (select count(*) from follow_ups where group_id = p_group),
    'attendance_submissions', (select count(*) from attendance_submissions where cell_id = p_group));
  if g.kind = 'cell' then update people set cell_id = null, virtual_cell_assigned_at = null where cell_id = p_group;
  elsif g.kind = 'home_cell' then update people set home_cell_id = null where home_cell_id = p_group;
  else update people set group_id = null where group_id = p_group; end if;
  delete from groups where id = p_group;
  insert into audit_log (by_user, by_name, action, target_type, target_id, target_name, detail) values (p_by, p_by_name, 'delete_group', 'group', p_group, g.name, c);
  return c;
end $$;

-- Admin delete of a department: people serving in it or wanting to join it are cleared from it, not deleted.
create or replace function delete_department(p_dept uuid, p_by uuid, p_by_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare dp departments%rowtype; c jsonb;
begin
  select * into dp from departments where id = p_dept for update;
  if not found then raise exception 'That department was not found.'; end if;
  c := jsonb_build_object('serving', (select count(*) from people where department_id = p_dept), 'wanting_to_join', (select count(*) from people where interest_department_id = p_dept));
  update people set department_id = null where department_id = p_dept;
  update people set interest_department_id = null where interest_department_id = p_dept;
  delete from departments where id = p_dept;
  insert into audit_log (by_user, by_name, action, target_type, target_id, target_name, detail) values (p_by, p_by_name, 'delete_department', 'department', p_dept, dp.name, c);
  return c;
end $$;

-- The reset tool (Admin settings; NOT run by anything automatically). Clears attendance (Checked-in) records and the Integrated fields
-- (the badge, who, when and what they joined). Nothing else: people, assignments, departments, home cells, fellowships, follow-ups and contact logs stay.
create or replace function reset_checkin_integrated(p_by uuid, p_by_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_att int; n_int int; c jsonb;
begin
  select count(*) into n_att from attendance;
  select count(*) into n_int from people where integrated_at is not null;
  delete from attendance where true;
  update people set integrated_at = null, integrated_via = null, integrated_into = null, integrated_by = null, integrated_by_name = null where integrated_at is not null;
  c := jsonb_build_object('attendance_cleared', n_att, 'integrated_cleared', n_int);
  insert into audit_log (by_user, by_name, action, target_type, target_name, detail) values (p_by, p_by_name, 'reset_checkin_integrated', 'system', 'Check-in and Integrated records', c);
  return c;
end $$;

-- These functions change or delete data: only the server (service role) may call them.
revoke all on function merge_people(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function delete_person(uuid, uuid, text) from public, anon, authenticated;
revoke all on function delete_group(uuid, uuid, text) from public, anon, authenticated;
revoke all on function delete_department(uuid, uuid, text) from public, anon, authenticated;
revoke all on function reset_checkin_integrated(uuid, text) from public, anon, authenticated;
revoke all on table audit_log from anon, authenticated;

-- LOCKED DOWN. Row-level security is on for every table and there are NO policies, so the public (anon) key and any
-- signed-in user's own key cannot read or write anything. Only the server, using SUPABASE_SERVICE_ROLE_KEY (which bypasses
-- row-level security), reads and writes data, and it checks who the user is and what they may do before it does.
-- Safe to re-run: it also removes the old open_access policies from projects that already ran an earlier schema.
do $$
declare t text;
begin
  foreach t in array array[
    'departments','groups','people','services','attendance','follow_ups','contact_logs','role_history',
    'app_users','email_log','password_resets','attendance_submissions','attendance_reopens','follow_up_reopens','missed_service_contacts','integration_log','audit_log'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "open_access" on %I', t);
    execute format('revoke all on table %I from anon, authenticated', t); -- belt and braces on top of "no policies"
  end loop;
end $$;

-- The four fellowships are fixed (a first timer's follow-ups look them up by these exact names), so every project needs them.
-- They cannot be added from the app; set each one's leader from Cells & Groups. Safe to re-run: only missing ones are added.
insert into groups (name, kind)
select v.name, 'fellowship' from (values ('Singles Fellowship'), ('Married Fellowship'), ('Men''s Fellowship'), ('Women''s Fellowship')) as v(name)
where not exists (select 1 from groups g where g.kind = 'fellowship' and g.name = v.name);
