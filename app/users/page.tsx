import Link from "next/link";
import { requireFullAccess, ROLE_LABEL, ROLES, canManageLogin, isFullAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { STAGE_LABEL } from "@/lib/compute";
import { listLogins, type LoginRow } from "@/lib/users";
import { recentEmails, type EmailLogRow } from "@/lib/notices";
import { ActiveToggle, CreateLoginModal, ResetPasswordModal, RoleChanger } from "@/components/users-admin";
import { Card, Empty, PageHeader, td, tdSn, th } from "@/components/ui";
import { PagedTable } from "@/components/paged-table";
import { DeleteButton } from "@/components/delete-button";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never";

const EMAIL_TYPE: Record<string, string> = { leader_assignment: "Virtual cell leader", pastoral_assignment: "Pastoral Care assigned", pastoral_care: "Pastoral Care", welcome: "Welcome", password_reset: "Password reset", other: "Other" };
const EMAIL_STATUS: Record<string, { label: string; cls: string }> = {
  sent: { label: "Sent", cls: "bg-green-100 text-green-900" },
  failed: { label: "Failed", cls: "bg-red-100 text-red-800" },
  skipped: { label: "Skipped", cls: "bg-stone-200 text-stone-700" },
  preview: { label: "Not sent (preview)", cls: "bg-sky-100 text-sky-900" },
};
const EMAIL_REASON: Record<string, string> = {
  no_email: "Leader has no email", no_leader: "Virtual cell or group has no leader set", unchanged: "Already in this virtual cell or group", demo: "Demo mode: not sent",
  no_key: "RESEND_API_KEY is not set", invalid_email: "Email address was not valid", not_configured: "PASTORAL_CARE_EMAIL is not set", duplicate: "Same address already emailed in this save",
};

export default async function Users() {
  const me = await requireFullAccess(); // admin, pastor and minister only

  let logins: LoginRow[] = [];
  let problem: string | null = null;
  try {
    logins = await listLogins();
  } catch (e) {
    problem = e instanceof Error ? e.message : "Could not load the logins.";
  }

  let emails: EmailLogRow[] = [];
  try { emails = await recentEmails(20); } catch { /* the email log is optional on this screen */ }

  const allowed = ROLES.filter((r) => canManageLogin(me.role, r)); // the roles this user may give out
  const m = await loadModel();
  const hasLogin = new Set(logins.map((l) => l.personId));
  const people = m.people.filter((p) => !hasLogin.has(p.id)).map((p) => ({ id: p.id, label: `${p.full_name} (${STAGE_LABEL[p.stage]})` }));

  return (
    <>
      <PageHeader title="Users" subtitle="Who can log in, and what they can do. The Admin, Pastors and Ministers see everything. Pastoral Care Coordinators and Pastoral Care members see only the first timers they work with; leaders see their own groups.">
        <div className="flex flex-wrap items-center gap-2">
          {me.role === "admin" && <Link href="/admin" className="text-sm font-medium text-brand hover:underline">Admin settings</Link>}
          {!problem && <CreateLoginModal people={people} allowed={allowed} />}
        </div>
      </PageHeader>

      {problem ? (
        <Card><p role="alert" className="text-sm text-red-800">{problem}</p></Card>
      ) : (
        <Card className="!p-0">
          {logins.length === 0 ? <Empty>No logins yet.</Empty> : (
            <div className="overflow-x-auto">
              <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                  <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Email</th><th className={th}>Role</th><th className={th}>Status</th><th className={th}>Last login</th><th className={th}>Actions</th>
                </tr></thead>} rows={logins.map((u, i) => (
                    <tr key={u.id} className={`hover:bg-background/60 ${u.active ? "" : "bg-stone-50"}`}>
                      <td className={tdSn}>{i + 1}</td>
                      <td className={td}>
                        {u.role === "admin" ? <span className="font-medium text-ink">{u.name}</span> : <Link href={`/people/${u.personId}`} className="font-medium text-ink hover:text-brand hover:underline">{u.name}</Link>}
                        {u.id === me.id && <span className="ml-2 text-xs text-ink-3">(you)</span>}
                      </td>
                      <td className={`${td} text-ink-2`}>{u.email || "–"}</td>
                      <td className={td}>
                        <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${isFullAccess(u.role) ? "bg-indigo-100 text-indigo-900" : "bg-sky-100 text-sky-900"}`}>{ROLE_LABEL[u.role]}</span>
                      </td>
                      <td className={td}>
                        <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${u.active ? "bg-green-100 text-green-900" : "bg-stone-200 text-stone-700"}`}>{u.active ? "Active" : "Deactivated"}</span>
                        {u.mustChange && <div className="mt-1 text-xs text-amber-800">Must change password</div>}
                      </td>
                      <td className={`${td} num whitespace-nowrap text-ink-2`}>{when(u.lastLogin)}</td>
                      <td className={td}>
                        {!canManageLogin(me.role, u.role) ? <span className="text-xs text-ink-3">{u.role === "admin" ? "Only an admin can change this login" : "Only an admin or pastor can change this login"}</span> : (
                        <div className="flex flex-wrap items-center gap-2">
                          {u.id !== me.id && <RoleChanger userId={u.id} name={u.name} role={u.role} allowed={allowed} />}
                          <ResetPasswordModal userId={u.id} name={u.name} />
                          <ActiveToggle userId={u.id} name={u.name} active={u.active} isSelf={u.id === me.id} />
                          {me.role === "admin" && u.id !== me.id && <DeleteButton kind="login" ids={[u.id]} label="Delete login" compact />}
                        </div>)}
                      </td>
                    </tr>
                  ))} />
            </div>
          )}
        </Card>
      )}
      <h2 className="mb-3 mt-10 text-sm font-semibold text-ink">Recent emails</h2>
      <Card className="!p-0">
        {emails.length === 0 ? <Empty>No emails yet. They are written here when someone is assigned to a leader&apos;s group or a first timer is registered.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>When</th><th className={th}>To</th><th className={th}>Subject</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Note</th>
              </tr></thead>} rows={emails.map((e, i) => (
                  <tr key={e.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={`${td} num whitespace-nowrap text-ink-2`}>{when(e.created_at)}</td>
                    <td className={td}>{e.to_email ?? <span className="text-ink-3">{"\u2013"}</span>}{e.recipient_name && <div className="text-xs text-ink-3">{e.recipient_name}</div>}</td>
                    <td className={`${td} text-ink-2`}>{e.subject}</td>
                    <td className={`${td} whitespace-nowrap text-ink-2`}>{EMAIL_TYPE[e.type] ?? e.type}</td>
                    <td className={td}><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${EMAIL_STATUS[e.status].cls}`}>{EMAIL_STATUS[e.status].label}</span></td>
                    <td className={`${td} text-xs text-ink-3`}>{e.error ?? (e.reason ? EMAIL_REASON[e.reason] ?? e.reason : "")}</td>
                  </tr>
                ))} />
          </div>
        )}
      </Card>
      <p className="mt-3 text-xs text-ink-3">A deactivated person cannot log in, and a session that is already open stops working on its next request.</p>
    </>
  );
}
