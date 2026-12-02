# Church Growth Tracker

Next.js + Supabase. Tracks first/second/third timers, members, workers, ministers and the pastor, plus the
first-timer integration flow (Pastoral Care → Virtual Cell + Homogeneous Group → Fellowships). Everyone logs in with an email and password.

## Rules built in
- **Stage from attendance:** 1 visit = first timer, 2 = second, 3 = third, **more than 3 = member**.
- **Worker / minister / pastor** are set manually. Workers and ministers must have a department; the pastor is general (no department).
- **First-timer flow:** registering someone creates follow-ups for Pastoral Care, Virtual Cell, Homogeneous Group and the matching
  Fellowships (Singles/Married + Men/Women). Each touchpoint logs calls/SMS/visits and is marked **Integrated**.
- **Virtual cells hold 5 people** and record the department a newcomer wants to join.

## Run it
```bash
npm install
npm run dev
```
With no Supabase keys it runs in **demo mode** with sample data held in memory (resets on restart).

## Connect Supabase
1. Create a project at supabase.com.
2. SQL editor: run `supabase/schema.sql`, then (optional sample data) `supabase/seed.sql`.
3. Copy `.env.example` to `.env.local` and fill in the project URL and anon/publishable key.
4. Restart `npm run dev`.

## Deploy on Vercel
Import the repo, add the same two env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`), deploy.

## Login and roles
- **Roles:** pastor, minister and pastoral team have full access (including the Users screen). A **leader** is scoped to the groups they lead (`groups.leader_id`): virtual cell and home cell leaders take attendance for the people in their own cells (Check-in); cell, homogeneous group and fellowship leaders log contacts and integrate people in their own groups (Follow-ups). They see only **My people**, Check-in, Follow-ups and the pages of their own groups and people, all read-only. Dashboard, People, Reports, Oversight, Users and Cells & Groups stay full-access only. **Oversight** (pastor, minister, pastoral team) shows how each leader is following up their people, with Excel and PDF export of the leader table.
- **Demo mode** (no Supabase keys): the login page lists five demo accounts (pastor, minister, pastoral team, cell leader, home cell leader). All use the password shown there.
- **Real Supabase:** run `supabase/schema.sql` (safe to re-run; it adds `app_users`, `people.email` and `groups.leader_id`), then put `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` (server only) and create the first pastor:
  ```bash
  npx tsx scripts/create-first-admin.ts
  ```
  It reads `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PASSWORD` and `FIRST_ADMIN_NAME` from `.env.local`. After that, add people from **Users**.
- Logins are checked on every page, server action and download, not only in the menu. `proxy.ts` is just a quick first gate.

## Submit attendance
- On Check-in, a **virtual cell or home cell leader** presses **Submit attendance** for each cell they lead. It is final for them: they can no longer mark or unmark anyone in that cell for that service (the server refuses it, including direct calls). The cell shows read-only with "Submitted by NAME on DATE and TIME".
- **Pastor, minister and pastoral team** can still mark attendance for any cell, can **submit a cell's attendance on behalf of its leader** (recorded as on behalf), and can **Re-open** a submitted cell (with an optional reason). Who submitted and who re-opened, when, and why, are stored in `attendance_submissions` and `attendance_reopens` (re-run `supabase/schema.sql`).

## Missed service
- A first, second or third timer in a **virtual cell** who was not marked present at a service whose attendance the cell has **submitted** becomes a missed-service item for that cell's leader. It clears when they attend a later service or become a member. Home cells never create items.
- It appears on **Follow-ups, Missed service** (full access sees every cell, a leader only their own virtual cells) and on a cell leader's **My people**, with Log contact. Needs contact, then Contacted; if they miss another service after the last contact it goes back to Needs contact (earlier contacts stay visible); overdue = still Needs contact 3 days after the service (after the newest missed service once contacted). Oversight shows each leader's missed, contacted, overdue and returned numbers, and its attendance check now reads the submission records.

## Members, workers and departments
- **Definitions:** a **Member** attends church and is in no department; a **Worker** attends church and is in a (serving) department; a **Minister** is set manually and has a department; the **Pastor** is set manually and has none. The stage is computed in this order: pastor, minister (by role); else a serving department = Worker; else 4+ visits (or added directly as a member) = Member; else First, Second or Third timer. There is no Worker role: the Role form offers Attendee, Member, Minister and Pastor.
- **Two department fields:** `people.department_id` is the **serving** department; `people.interest_department_id` is the department they **want to join**. Re-running `supabase/schema.sql` migrates an existing project once: for people who are not workers or ministers the old department moves to the wish field, and people whose role was Worker become role Member and keep their department (so they stay workers).
- **Placing people:** the profile has a **Serving department** box with Place in department and Remove from department (full access, for anyone except the pastor; a minister's department is set under Role). A **virtual cell leader** can place a Member (4+ visits) from their own cell, from the profile or from the **New members to place** list on My people; other leaders cannot. This is enforced in the server action. Becoming a worker, and going back to member, are written to the role history, so the member-to-worker report keeps working.

## People details and birthdays
- **Names:** every person has a **Surname** and a **First name** (both required). The app builds `full_name` as "First Surname" for every screen, and People is sorted by surname. Re-running `supabase/schema.sql` splits existing names (the last word is the surname).
- **First Timers Form:** Add first timer and Edit person ask for branch, age group, birthday, occupation, how they heard about us, born again and four decisions (all optional). Decisions are information only: they never create follow-ups. Marital status is Single, Married, Widowed or Divorced; the Singles and Married fellowships are only for Single and Married people. Changing the status moves or removes that follow-up unless it already has a logged contact.
- **Where it shows:** a "First timer details" card on the profile, People filters (branch, age group, how heard) and their Excel/PDF columns, and Reports → People breakdown → First timer details (counts for the people who first visited in the chosen period). Full-access roles only: leaders never see these answers or birthdays.
- **Birthdays:** `/birthdays` (pastor, minister, pastoral team) has the tabs Today, This week (Sunday to Saturday), This month and Next month; filters for role (default Workers), department and search; Excel and PDF export of the current tab; and the Dashboard has a "Birthdays this week" card. Day and month go together; the year is optional and, when given, sets the age group.

## Email notifications (Resend)
- **Who is emailed:** when someone is assigned to a virtual cell, home cell or homogeneous group (profile forms and Add member), that group's leader gets an email with the person's name, phone and email, the group, and a link to their Follow-ups page. When a first timer is registered, the two fellowship leaders and `PASTORAL_CARE_EMAIL` (if set) are told too, and the newcomer gets a short welcome if they gave an email. A leader with no email is skipped with a warning; saving the same group again does not email again.
- **Set up:** put `RESEND_API_KEY`, `EMAIL_FROM` (a sender on a domain verified in Resend), `PASTORAL_CARE_EMAIL` (optional) and `NEXT_PUBLIC_APP_URL` in `.env.local` (see `.env.example`), and run `supabase/schema.sql` again. Keep open and click tracking off in the Resend dashboard: the app adds no tracking.
- **Demo mode, or no `RESEND_API_KEY`:** nothing is sent; the screen says "Email would be sent to ...".
- A failed send never undoes a save: it shows "Saved, but the email failed". Every send or skipped send is written to `email_log` (see **Users**, Recent emails).

## Database lock-down
Every table has row-level security on and **no policy**, and `anon` / `authenticated` are revoked, so the public (anon) key cannot read or write anything. The server reads and writes all data with `SUPABASE_SERVICE_ROLE_KEY` (`lib/db.ts`, server only), after the role and scope checks in `lib/auth.ts` / `lib/scope.ts`. **`SUPABASE_SERVICE_ROLE_KEY` is therefore required for the app to show any data.** Re-run `supabase/schema.sql` on an existing project: it drops the old `open_access` policies. Never prefix the service key with `NEXT_PUBLIC_`.

## Passwords
- A login created from **Users** (or by the first-admin script) has a **temporary password**: at first sign-in the person must choose their own before they can use anything (pages, actions and downloads are refused until they do). An admin password reset puts them back on a temporary password.
- **Forgot your password?** is on the login page. It emails a single-use link (valid 60 minutes, at most 3 requests an hour per login, same answer for unknown emails) through the email setup above; in demo mode the link is shown on screen. Without `RESEND_API_KEY` on a real server the page says it is not set up, and a pastor can reset the password from Users.
- **Change role:** on Users, full-access users can change anyone else's role (not their own). It applies from the person's next request.

Regenerate sample data: `npx tsx scripts/gen-seed.ts`
