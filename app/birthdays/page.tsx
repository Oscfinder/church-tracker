import Link from "next/link";
import { Search } from "lucide-react";
import { requireFullAccess } from "@/lib/auth";
import { loadModel } from "@/lib/db";
import { BIRTHDAY_ROLES, BIRTHDAY_TABS, DEFAULT_BIRTHDAY_ROLE, DEFAULT_BIRTHDAY_TAB, birthdayRows, roleLabel, tabRange, toRole, toTab } from "@/lib/birthdays";
import { fmtShort } from "@/lib/dates";
import { ExportLinks } from "../reports/parts";
import { Card, Empty, PageHeader, PersonLink, btnGhost, field, td, tdSn, th } from "@/components/ui";
import { LinkSpinner } from "@/components/spinner";

export const metadata = { title: "Birthdays | Church Growth Tracker" };

type Params = { tab?: string; role?: string; dept?: string; q?: string };

export default async function Birthdays({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  await requireFullAccess(); // pastor, minister and pastoral team only; leaders are sent to their own page
  const m = await loadModel();
  const tab = toTab(sp.tab);
  const role = toRole(sp.role);
  const dept = m.departments.some((d) => d.id === sp.dept) ? sp.dept! : "";
  const q = (sp.q ?? "").trim();
  const filter = { role, dept, q };

  const rows = birthdayRows(m.people, tab, m.today, filter);
  const counts = Object.fromEntries(BIRTHDAY_TABS.map((t) => [t.key, birthdayRows(m.people, t.key, m.today, filter).length]));
  const { start, end } = tabRange(tab, m.today);
  const span = start === end ? fmtShort(start) : `${fmtShort(start)} to ${fmtShort(end)}`;

  // Links keep the other choices: only the tab changes.
  const query = (over: Partial<Params>) => {
    const p = new URLSearchParams();
    const v = { tab, role, dept, q, ...over };
    if (v.tab !== DEFAULT_BIRTHDAY_TAB) p.set("tab", v.tab);
    if (v.role !== DEFAULT_BIRTHDAY_ROLE) p.set("role", v.role);
    if (v.dept) p.set("dept", v.dept);
    if (v.q) p.set("q", v.q);
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const narrowed = role !== DEFAULT_BIRTHDAY_ROLE || !!dept || !!q;
  const exportQs = `&tab=${tab}&role=${role}${dept ? `&dept=${dept}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <>
      <PageHeader title="Birthdays" subtitle="Who to wish a happy birthday. This week runs Sunday to Saturday.">
        <span className="flex items-center gap-2 text-sm text-ink-3">Export this tab <ExportLinks table="birthdays" qs={exportQs} /></span>
      </PageHeader>

      <div role="tablist" aria-label="Birthdays" className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {BIRTHDAY_TABS.map((t) => {
          const on = t.key === tab;
          return (
            <Link key={t.key} href={`/birthdays${query({ tab: t.key })}`} role="tab" aria-selected={on}
              className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${on ? "border-brand text-brand" : "border-transparent text-ink-3 hover:text-ink"}`}>
              {t.label}<LinkSpinner />
              <span className="num rounded-full bg-background px-2 py-0.5 text-xs text-ink-2">{counts[t.key]}</span>
            </Link>
          );
        })}
      </div>

      <form className="mb-4 flex flex-wrap gap-2">
        {tab !== DEFAULT_BIRTHDAY_TAB && <input type="hidden" name="tab" value={tab} />}
        <div className="relative min-w-56 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input type="search" name="q" defaultValue={q} placeholder="Search name, phone or email" aria-label="Search" className={`${field} pl-9`} />
        </div>
        <select name="role" defaultValue={role} aria-label="Role" className={`${field} !w-40`}>
          {BIRTHDAY_ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}
        </select>
        <select name="dept" defaultValue={dept} aria-label="Department" className={`${field} !w-56`}>
          <option value="">All departments</option>
          {m.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button className={btnGhost}>Filter</button>
        {narrowed && <Link href={`/birthdays${query({ role: DEFAULT_BIRTHDAY_ROLE, dept: "", q: "" })}`} className={btnGhost}>Reset</Link>}
      </form>

      <p className="mb-3 text-sm text-ink-3">
        {BIRTHDAY_TABS.find((t) => t.key === tab)!.label}, {span}: <span className="font-medium text-ink-2">{rows.length}</span> {rows.length === 1 ? "birthday" : "birthdays"}
        {" "}({BIRTHDAY_ROLES.find((r) => r.v === role)!.l.toLowerCase()}{dept ? `, ${m.deptById.get(dept)?.name}` : ""}).
      </p>

      <Card className="!p-0">
        {rows.length === 0 ? <Empty>No birthdays in this tab.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line"><tr>
                <th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Role</th><th className={th}>Department</th>
                <th className={th}>Birthday</th><th className={th}>Turning</th><th className={th}>Phone</th><th className={th}>Email</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((r, i) => (
                  <tr key={r.person.id} className="hover:bg-background/60">
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={r.person.id} name={r.person.full_name} /></td>
                    <td className={`${td} text-ink-2`}>{roleLabel(r.person)}</td>
                    <td className={`${td} text-ink-2`}>{r.person.deptName ?? (r.person.role === "pastor" ? "General" : "–")}</td>
                    <td className={`${td} whitespace-nowrap font-medium`}>{r.birthday}{r.date === m.today && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Today</span>}</td>
                    <td className={`${td} num text-ink-2`}>{r.turning ?? ""}</td>
                    <td className={`${td} text-ink-2`}>{r.person.phone ?? "–"}</td>
                    <td className={`${td} text-ink-2`}>{r.person.email ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
