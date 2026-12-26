import Link from "next/link";
import { requireFullAccess } from "@/lib/auth";
import { CheckCircle2, Search } from "lucide-react";
import { loadModel } from "@/lib/db";
import { fmtLong, fmtShort } from "@/lib/dates";
import { STAGES, isMemberStage } from "@/lib/compute";
import { AddFirstTimerModal } from "@/components/add-first-timer-modal";
import { AddMemberModal } from "@/components/add-member-modal";
import { EditPersonModal } from "@/components/edit-person-modal";
import { EmailNotices } from "@/components/email-notices";
import { filterPeople } from "@/lib/people-list";
import { AGE_GROUPS, HOW_HEARD, editablePerson } from "@/lib/person-info";
import { ExportLinks } from "../reports/parts";
import { Card, ClosedNotIntegratedBadge, Empty, IntegratedBadge, PageHeader, PersonLink, StageBadge, btnGhost, field, td, tdSn, th } from "@/components/ui";
import { PagedTable } from "@/components/paged-table";
import { BulkBar, RowCheck, SelectionProvider } from "@/components/bulk-select";

export default async function People({ searchParams }: { searchParams: Promise<{ system?: string; q?: string; stage?: string; added?: string; nohome?: string; notice?: string; branch?: string; age?: string; heard?: string; integrated?: string }> }) {
  const { system = "", q = "", stage = "", added: addedId, nohome = "", notice, branch = "", age = "", heard = "", integrated = "" } = await searchParams;
  const me = await requireFullAccess(); // login + role check on the server (the proxy is only a first gate)
  const isAdmin = me.role === "admin"; // only the Admin sees the delete buttons (the server checks again)
  const m = await loadModel();
  // The congregation by default. Leaders and other people with a login are managed on the Users screen; this filter brings them into the list.
  const pool = system ? m.people : m.congregation;
  const added = addedId ? m.personById.get(addedId) : null;
  const serviceOptions = [...m.services].reverse().slice(0, 6).map((s) => ({ id: s.id, label: `${fmtLong(s.service_date)}${s.type !== "Sunday Service" ? ` \u00b7 ${s.type}` : ""}` }));
  const rows = filterPeople(pool, { q, stage, nohome: !!nohome, branch, age, heard, integrated });
  // Branch is typed by hand, so list each one once (spelling and case ignored).
  const branches = [...new Map(pool.filter((p) => p.branch?.trim()).map((p) => [p.branch!.trim().toLowerCase(), p.branch!.trim()] as const)).values()].sort((a, b) => a.localeCompare(b));
  // The export carries the same filters as the page.
  const exportQs = (() => {
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (stage) p.set("stage", stage);
    if (nohome) p.set("nohome", "1");
    if (branch) p.set("branch", branch);
    if (age) p.set("age", age);
    if (heard) p.set("heard", heard);
    if (integrated) p.set("integrated", integrated);
    if (system) p.set("system", "1");
    const t = p.toString();
    return t ? `&${t}` : "";
  })();

  return (
    <>
      <PageHeader title="People" subtitle={`${pool.length} on record${system ? "" : ` (leaders and other logins are on the Users screen; tick "Include leaders and system users" to see them)`}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-2 text-sm text-ink-3">Export <ExportLinks table="people" qs={exportQs} /></span>
          <AddMemberModal departments={m.departments} groups={m.homogeneous} homeCells={m.homeCells} fellowships={m.fellowships} />
          <AddFirstTimerModal services={serviceOptions} defaultServiceId={m.latestService?.id ?? ""} returnTo="people" />
        </div>
      </PageHeader>
      <EmailNotices batch={notice} />
      {added && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <CheckCircle2 size={16} aria-hidden />
          <span><strong>{added.full_name}</strong> added{added.role === "member" ? " as a member" : ". Pastoral Care and Virtual cell follow-ups were created. Choose their Pastoral Care member and virtual cell from Unassigned"}.</span>
          <Link href={`/people/${added.id}`} className="ml-auto font-medium underline">Open profile</Link>
        </div>
      )}
      <form className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input type="search" name="q" defaultValue={q} placeholder="Search name, phone or address" className={`${field} pl-9`} />
        </div>
        <select name="stage" defaultValue={stage} className={`${field} !w-48`}>
          <option value="">All stages</option>
          {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select name="branch" defaultValue={branch} aria-label="Branch" className={`${field} !w-44`}>
          <option value="">All branches</option>
          {branches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select name="age" defaultValue={age} aria-label="Age group" className={`${field} !w-40`}>
          <option value="">All ages</option>
          {AGE_GROUPS.map((a) => <option key={a.v} value={a.v}>{a.l}</option>)}
        </select>
        <select name="heard" defaultValue={heard} aria-label="How heard" className={`${field} !w-48`}>
          <option value="">How they heard: any</option>
          {HOW_HEARD.map((h) => <option key={h.v} value={h.v}>{h.l}</option>)}
        </select>
        <select name="integrated" defaultValue={integrated} aria-label="Integrated" className={`${field} !w-52`}>
          <option value="">Integrated: any</option>
          <option value="yes">Integrated</option>
          <option value="no">Not integrated</option>
          <option value="closed">Closed, not integrated</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" name="nohome" value="1" defaultChecked={!!nohome} /> No home cell</label>
        <label className="flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" name="system" value="1" defaultChecked={!!system} /> Include leaders and system users</label>
        <button className={btnGhost}>Filter</button>
        {(q || stage || nohome || branch || age || heard || integrated || system) && <Link href="/people" className={btnGhost}>Clear</Link>}
      </form>
      <SelectionProvider>
      {isAdmin && rows.length > 0 && <BulkBar allIds={rows.map((r) => r.id)} />}
      <Card className="!p-0">
        {rows.length === 0 ? <Empty>No one matches.</Empty> : (
          <div className="overflow-x-auto">
            <PagedTable tableClassName="w-full text-sm" bodyClassName="divide-y divide-line" head={<thead className="border-b border-line"><tr>
                {isAdmin && <th className={th}><span className="sr-only">Select</span></th>}<th className={th}>S/N</th><th className={th}>Name</th><th className={th}>Stage</th><th className={th}>Integrated</th><th className={th}>Address</th><th className={th}>Department</th>
                <th className={th}>Virtual cell or home cell</th><th className={th}>Homogeneous group</th><th className={th}>Fellowship</th><th className={th}>Visits</th><th className={th}>Last seen</th><th className={th}>Actions</th>
              </tr></thead>} rows={rows.map((p, i) => (
                  <tr key={p.id} className="hover:bg-background/60">
                    {isAdmin && <td className={td}><RowCheck id={p.id} name={p.full_name} /></td>}
                    <td className={tdSn}>{i + 1}</td>
                    <td className={td}><PersonLink id={p.id} name={p.full_name} sub={p.phone} />{p.systemUser && <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">Login</span>}</td>
                    <td className={td}><StageBadge stage={p.stage} /></td>
                    <td className={td}><IntegratedBadge integrated={p.integrated} />{p.closedNotIntegrated && <div className="mt-1"><ClosedNotIntegratedBadge /></div>}</td>
                    <td className={`${td} text-ink-2`}>{p.address ?? "–"}</td>
                    <td className={`${td} text-ink-2`}>{p.deptName ?? (p.role === "pastor" ? "General" : "–")}</td>
                    <td className={`${td} text-ink-2`}>{isMemberStage(p.stage)
                      ? (p.homeCell?.name ?? <span className="font-medium text-amber-800">No home cell</span>)
                      : (p.cell?.name ?? "–")}</td>
                    <td className={`${td} text-ink-2`}>{p.group?.name ?? "–"}</td>
                    <td className={`${td} text-ink-2`}>{p.fellowship?.name ?? "–"}</td>
                    <td className={`${td} num`}>{p.visits}</td>
                    <td className={`${td} num text-ink-2`}>{p.lastSeen ? fmtShort(p.lastSeen) : "–"}</td>
                    <td className={td}><EditPersonModal compact person={editablePerson(p)} /></td>
                  </tr>
                ))} />
          </div>
        )}
      </Card>
      </SelectionProvider>
    </>
  );
}
