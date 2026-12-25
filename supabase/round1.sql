-- Church Growth Tracker: round 1 of the pastor/minister feedback.
-- Paste this whole block into the Supabase SQL editor and run it once. It is safe to run again.
-- It adds columns and one table, widens two checks, and sets one date (virtual_cell_assigned_at) for people already in a virtual cell. Nothing else in existing rows changes.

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

-- Locked down like every other table: no policies, the anon key cannot touch it.
revoke all on table integration_log from anon, authenticated;
-- Widen the login role check (adds the Coordinator).
alter table app_users drop constraint if exists app_users_role_check;
alter table app_users add constraint app_users_role_check check (role in ('admin','pastor','minister','pastoral_coordinator','pastoral_team','leader'));
