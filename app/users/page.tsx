import Link from "next/link";
import { requireFullAccess, ROLE_LABEL, ROLES, canManageLogin, isFullAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { STAGE_LABEL } from "@/lib/compute";
import { listLogins, type LoginRow } from "@/lib/users";
import { recentEmails, type EmailLogRow } from "@/lib/notices";
import { ActiveToggle, CreateLoginModal, ResetPasswordModal, RoleChanger } from "@/components/users-admin";
import { Card, Empty, PageHeader, th } from "@/components/ui";
import { StructureTabs } from "@/components/structure-tabs";
import { LoginFilters } from "@/components/login-filters";
import { EmailLogFilters } from "@/components/email-log-filters";
import { PagedTable } from "@/components/paged-table";
import { DeleteButton } from "@/components/delete-button";

const lagos = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", ...o });
/** "27 Dec, 14:05"; the year is added only when it is not this year. */
const when = (iso: string | null) => {
  if (!iso) return "Never";
  const sameYear = lagos(iso, { year: "numeric" }) === lagos(new Date().toISOString(), { year: "numeric" });
  return lagos(iso, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), hour: "2-digit", minute: "2-digit" });
};

const EMAIL_TYPE: Record<string, string> = { leader_assignment: "Virtual cell leader", pastoral_assignment: "Pastoral Care assigned", pastoral_care: "Pastoral Care", welcome: "Welcome", password_reset: "Password reset", other: "Other" };
const EMAIL_STATUS: Record<string, { label: string; cls: string }> = {
  sent: { label: "Sent", cls: "bg-green-100 text-green-900" },
  failed: { label: "Failed", cls: "bg-red-100 text-red-800" },
  skipped: { label: "Skipped", cls: "bg-amber-100 text-amber-900" },
  preview: { label: "Not sent (preview)", cls: "bg-sky-100 text-sky-900" },
};
const EMAIL_REASON: Record<string, string> = {
  no_email: "Leader has no email", no_leader: "Virtual cell or group has no leader set", unchanged: "Already in this virtual cell or group", demo: "Demo mode: not sent",
  no_key: "RESEND_API_KEY is not set", invalid_email: "Email address was not valid", not_configured: "PASTORAL_CARE_EMAIL is not set", duplicate: "Same address already emailed in this save",
};

const EMAIL_CAP = 500;

export default async function Users({ searchParams }: { searchParams: Promise<{ tab?: string; type?: string; status?: string; q?: string; role?: string }> }) {
  const sp = await searchParams;
  const me = await requireFullAccess(); // admin, pastor and minister only

  let logins: LoginRow[] = [];
  let problem: string | null = null;
  try {
    logins = await listLogins();
  } catch (e) {
    problem = e instanceof Error ? e.message : "Could not load the logins.";
  }

  let emails: EmailLogRow[] = [];
  try { emails = await recentEmails(EMAIL_CAP); } catch { /* the email log is optional on this screen */ }

  const allowed = ROLES.filter((r) => canManageLogin(me.role, r)); // the roles this user may give out
  const m = await loadModel();
  const hasLogin = new Set(logins.map((l) => l.personId));
  const people = m.people.filter((p) => !hasLogin.has(p.id)).map((p) => ({ id: p.id, label: `${p.full_name} (${STAGE_LABEL[p.stage]})` }));

  const tab = sp.tab === "emails" ? "emails" : "logins";
  const type = sp.type && sp.type in EMAIL_TYPE ? sp.type : "";
  const status = sp.status && sp.status in EMAIL_STATUS ? sp.status : "";
  const q = (sp.q ?? "").trim().toLowerCase();
  const shownEmails = emails.filter((e) => (!type || e.type === type) && (!status || e.status === status)
    && (!q || (e.to_email ?? "").toLowerCase().includes(q) || (e.recipient_name ?? "").toLowerCase().includes(q)));
  // Logins filters (the Role dropdown and a search for name or email), kept in the address.
  const role = sp.role && sp.role in ROLE_LABEL ? sp.role : "";
  const loginQ = tab === "logins" ? (sp.q ?? "").trim() : "";
  const shownLogins = logins.filter((u) => (!role || u.role === role)
    && (!loginQ || u.name.toLowerCase().includes(loginQ.toLowerCase()) || (u.email ?? "").toLowerCase().includes(loginQ.toLowerCase())));
  const emailsNarrowed = !!(type || status || q);

  // The Logins table is built to fit a laptop without sideways scrolling: Name and Email wrap, the actions are icon buttons, and on a phone each row is a card.
  const lbl = "mb-0.5 block text-xs font-semibold uppercase tracking-wide text-ink-3 md:hidden";
  const cellCls = "block px-4 py-1.5 align-middle md:table-cell md:py-3";

  return (
    <>
      <PageHeader title="Users" subtitle="Who can log in, and what they can do. The Admin, Pastors and Ministers see everything. Pastoral Care Coordinators and Pastoral Care members see only the first timers they work with; leaders see their own groups.">
        <div className="flex flex-wrap items-center gap-2">
          {me.role === "admin" && <Link href="/admin" className="text-sm font-medium text-brand hover:underline">Admin settings</Link>}
          {!problem && <CreateLoginModal people={people} allowed={allowed} />}
        </div>
      </PageHeader>

      <StructureTabs basePath="/users" label="Users" tab={tab} tabs={[
        { key: "logins", label: "Logins", n: logins.length },
        { key: "emails", label: "Email log", n: emails.length },
      ]} />

      {tab === "logins" ? (problem ? (
        <Card><p role="alert" className="text-sm text-red-800">{problem}</p></Card>
      ) : (
        <>
        {logins.length > 0 && <LoginFilters params={{ role, q: loginQ }} roles={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />}
        {logins.length > 0 && <p className="mb-3 text-sm text-ink-3">Showing <span className="font-medium text-ink-2">{shownLogins.length}</span> of {logins.length}</p>}
        <Card className="!p-0">
          {logins.length === 0 ? <Empty>No logins yet.</Empty> : shownLogins.length === 0 ? <Empty>No logins match these filters.</Empty> : (
            <PagedTable label="logins" tableClassName="block w-full text-sm md:table" bodyClassName="block divide-y divide-line md:table-row-group"
              head={<thead className="hidden border-b border-line md:table-header-group"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Email</th><th className={th}>Role</th><th className={th}>Status</th><th className={th}>Last login</th><th className={th}>Actions</th>
              </tr></thead>} rows={shownLogins.map((u, i) => (
                <tr key={u.id} className={`block py-2 hover:bg-background/60 md:table-row md:py-0 ${u.active ? "" : "bg-stone-50"}`}>
                  <td className={`hidden w-12 px-4 py-3 align-middle text-ink-3 num md:table-cell`}>{i + 1}</td>
                  <td className={`${cellCls} min-w-0 md:max-w-[12rem]`}>
                    {u.role === "admin" ? <span className="break-words font-medium text-ink">{u.name}</span> : <Link href={`/people/${u.personId}`} className="break-words font-medium text-ink hover:text-brand hover:underline">{u.name}</Link>}
                    {u.id === me.id && <span className="ml-2 text-xs text-ink-3">(you)</span>}
                  </td>
                  <td className={`${cellCls} min-w-0 break-all text-ink-2 md:max-w-[15rem]`}><span className={lbl}>Email</span>{u.email || "–"}</td>
                  <td className={cellCls}>
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${isFullAccess(u.role) ? "bg-indigo-100 text-indigo-900" : "bg-sky-100 text-sky-900"}`}>{ROLE_LABEL[u.role]}</span>
                  </td>
                  <td className={cellCls}>
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${u.active ? "bg-green-100 text-green-900" : "bg-stone-200 text-stone-700"}`}>{u.active ? "Active" : "Deactivated"}</span>
                    {u.mustChange && <div className="mt-1 text-xs text-amber-800">Must change password</div>}
                  </td>
                  <td className={`${cellCls} num whitespace-nowrap text-ink-2`}><span className={lbl}>Last login</span>{when(u.lastLogin)}</td>
                  <td className={cellCls}>
                    {!canManageLogin(me.role, u.role) ? <span className="text-xs text-ink-3" title={u.role === "admin" ? "Only an admin can change this login" : "Only an admin or pastor can change this login"}>{u.role === "admin" ? "Admin only" : "Admin or pastor only"}</span> : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {u.id !== me.id && <RoleChanger userId={u.id} name={u.name} role={u.role} allowed={allowed} />}
                      <ResetPasswordModal userId={u.id} name={u.name} />
                      <ActiveToggle userId={u.id} name={u.name} active={u.active} isSelf={u.id === me.id} />
                      {me.role === "admin" && u.id !== me.id && <DeleteButton kind="login" ids={[u.id]} label="Delete login" iconOnly />}
                    </div>)}
                  </td>
                </tr>
              ))} />
          )}
        </Card>
        </>
      )) : (
        <>
          <EmailLogFilters params={{ type, status, q: sp.q ?? "" }}
            types={Object.entries(EMAIL_TYPE).map(([value, label]) => ({ value, label }))}
            statuses={Object.entries(EMAIL_STATUS).map(([value, v]) => ({ value, label: v.label }))} />
          <Card className="!p-0">
            {shownEmails.length === 0 ? <Empty>{emailsNarrowed ? "No emails match these filters." : "No emails yet. They are written here when someone is assigned to a leader's group or a first timer is registered."}</Empty> : (
              <PagedTable label="emails" tableClassName="block w-full text-sm md:table" bodyClassName="block divide-y divide-line md:table-row-group"
                head={<thead className="hidden border-b border-line md:table-header-group"><tr>
                  <th className={th}>S/N</th><th className={th}>When</th><th className={th}>To</th><th className={th}>Subject</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Note</th>
                </tr></thead>} rows={shownEmails.map((e, i) => (
                  <tr key={e.id} className="block py-2 hover:bg-background/60 md:table-row md:py-0">
                    <td className="hidden w-12 px-4 py-3 align-middle text-ink-3 num md:table-cell">{i + 1}</td>
                    <td className={`${cellCls} num whitespace-nowrap text-ink-2`}><span className={lbl}>When</span>{when(e.created_at)}</td>
                    <td className={`${cellCls} break-all`}><span className={lbl}>To</span>{e.to_email ?? <span className="text-ink-3">{"\u2013"}</span>}{e.recipient_name && <div className="text-xs text-ink-3">{e.recipient_name}</div>}</td>
                    <td className={`${cellCls} text-ink-2`}><span className={lbl}>Subject</span>{e.subject}</td>
                    <td className={`${cellCls} text-ink-2 md:whitespace-nowrap`}><span className={lbl}>Type</span>{EMAIL_TYPE[e.type] ?? e.type}</td>
                    <td className={cellCls}><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${EMAIL_STATUS[e.status].cls}`}>{EMAIL_STATUS[e.status].label}</span></td>
                    <td className={`${cellCls} text-xs ${e.status === "failed" ? "text-red-800" : e.status === "skipped" ? "text-amber-900" : "text-ink-3"}`}>{e.error ?? (e.reason ? EMAIL_REASON[e.reason] ?? e.reason : "")}</td>
                  </tr>
                ))} />
            )}
          </Card>
          {emails.length >= EMAIL_CAP && <p className="mt-3 text-xs text-ink-3">Showing the {EMAIL_CAP} most recent emails.</p>}
        </>
      )}
      {tab === "logins" && <p className="mt-3 text-xs text-ink-3">A deactivated person cannot log in, and a session that is already open stops working on its next request.</p>}
    </>
  );
}
