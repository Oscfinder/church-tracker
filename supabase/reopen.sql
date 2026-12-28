-- Reopen a closed follow-up, with a reason. Safe to re-run. Run it in the Supabase SQL editor BEFORE using the Reopen button.
-- One row per reopen: who, when and why. A follow-up that is closed and reopened several times has several rows.
create table if not exists follow_up_reopens (
  id uuid primary key default gen_random_uuid(),
  follow_up_id uuid not null references follow_ups(id) on delete cascade,
  reopened_by uuid references app_users(id) on delete set null,
  reopened_by_name text not null,
  reopened_at timestamptz not null default now(),
  reason text not null
);
create index if not exists follow_up_reopens_follow_up_idx on follow_up_reopens(follow_up_id);
-- Server-only like every other table: row-level security on, no policy, nothing for the public keys.
alter table follow_up_reopens enable row level security;
drop policy if exists "open_access" on follow_up_reopens;
revoke all on table follow_up_reopens from anon, authenticated;
