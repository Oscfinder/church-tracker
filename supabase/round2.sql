-- Church Growth Tracker: rounds 1, 1b and 2. ONE block for the live database: paste it all into the Supabase SQL editor and run it.
-- It is safe to run again (and safe if you already ran round1.sql: that part is repeated and changes nothing the second time).
-- What it does:
--   * adds columns, the audit_log table and five server-only functions (merge, deletes, reset);
--   * fills in two dates for existing rows: virtual_cell_assigned_at (people already in a virtual cell) and pastoral_care_assigned_at (existing assignments), both today;
--   * at the very end, DELETES only the old homogeneous group / fellowship follow-ups that are still "pending" with no contact logged
--     (it counts them first and prints the number; if it finds more than 12 it deletes nothing and stops).
-- Nothing else is deleted. The reset tool and the Admin delete buttons only exist as functions here; nothing calls them until the Admin presses them in the app.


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

-- The audit log is server-only like every other table (RLS on, no policy, revoked above).

-- ---------------------------------------------------------------------------------------------------------------------------
-- ONE-OFF CLEAN-UP: the old homogeneous group / fellowship follow-ups (the ones Round 1 stopped creating).
-- Only follow-ups that are still "pending" AND have no contact logged are deleted. It prints how many it found before it deletes (see the Messages /
-- Notices of the SQL editor), and stops without deleting anything if there are more than 12. Running it again finds none.
-- ---------------------------------------------------------------------------------------------------------------------------
do $$
declare n int;
begin
  select count(*) into n from follow_ups f
    where f.touchpoint in ('homogeneous','fellowship') and f.status = 'pending'
      and not exists (select 1 from contact_logs c where c.follow_up_id = f.id);
  raise notice 'Old homogeneous group / fellowship follow-ups found: %', n;
  if n > 12 then
    raise exception 'Found % old follow-ups, more than the 12 expected. Nothing was deleted.', n;
  end if;
  delete from follow_ups f
    where f.touchpoint in ('homogeneous','fellowship') and f.status = 'pending'
      and not exists (select 1 from contact_logs c where c.follow_up_id = f.id);
  raise notice 'Deleted: %', n;
end $$;
