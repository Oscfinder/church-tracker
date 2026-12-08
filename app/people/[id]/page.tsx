import Link from "next/link";
import { getScope, requireUser } from "@/lib/auth";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Phone } from "lucide-react";
import { loadModel } from "@/lib/db";
import { assignCell, assignGroup, assignHomeCell, placeInDepartment, removeFromDepartment, setInterestDepartment } from "@/lib/actions";
import { CELL_SIZE, TOUCHPOINT_LABEL, isMemberStage } from "@/lib/compute";
import { fmtLong, fmtShort } from "@/lib/dates";
import type { HistoryRole } from "@/lib/types";
import { FollowUpActions } from "@/components/follow-up-actions";
import { RoleForm } from "@/components/role-form";
import { EditPersonModal } from "@/components/edit-person-modal";
import { EmailNotices } from "@/components/email-notices";
import { AGE_GROUP_LABEL, DECISION_LABEL, HOW_HEARD_LABEL, birthdayText, editablePerson } from "@/lib/person-info";
import { Card, StageBadge, StatusPill, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";

export default async function Profile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { id } = await params;
  const { notice } = await searchParams;
  await requireUser();
  const scope = await getScope(); // full access, or the people in the groups this leader leads
  const m = await loadModel();
  const p = m.personById.get(id);
  if (!p || !scope.canSeePerson(p)) notFound(); // out of scope looks like it does not exist
  const full = scope.full;

  // A leader sees only the follow-ups for the groups they lead (not Pastoral Care, nor other groups).
  const fus = (m.followUpsByPerson.get(p.id) ?? []).filter((f) => scope.canActOnFollowUp(f));
  const history = (m.visitsBy.get(p.id) ?? []).slice().sort().reverse();
  const cellCount = (cid: string) => m.people.filter((x) => x.cell_id === cid && x.id !== p.id).length;
  const isNewcomer = p.role === "attendee";
  const isMember = isMemberStage(p.stage);
  // Status history: logged role changes, plus the automatic "member on the 4th visit" step.
  const ROLE_TEXT: Record<HistoryRole, string> = { attendee: "an attendee", member: "a member", worker: "a worker", minister: "a minister", pastor: "the pastor" };
  const fmtWhen = (iso: string) => `${fmtShort(iso)}${iso.slice(0, 4) === m.today.slice(0, 4) ? "" : ` ${iso.slice(0, 4)}`}`;
  const roleLog = m.roleHistoryBy.get(p.id) ?? [];
  const attendDates = (m.visitsBy.get(p.id) ?? []).slice().sort();
  const statusEntries = roleLog.map((h) => ({ date: h.changed_at.slice(0, 10), text: `Became ${ROLE_TEXT[h.to_role]}`, note: h.from_role ? `was ${h.from_role}` : null }));
  // The 4th visit only counts as becoming a member if no logged role change (worker, direct add, etc.) came first.
  const firstStepUp = roleLog.filter((h) => h.to_role !== "attendee").map((h) => h.changed_at.slice(0, 10)).sort()[0];
  if (attendDates.length >= 4 && (!firstStepUp || attendDates[3] < firstStepUp)) statusEntries.push({ date: attendDates[3], text: "Became a member", note: "4th visit" });
  statusEntries.sort((a, b) => b.date.localeCompare(a.date));
  // Serving department: full access for anyone (not the pastor); a virtual cell leader only for a Member in their own cell (scope.canPlace).
  const showServing = p.role !== "pastor" && scope.canPlace(p);

  return (
    <>
      <Link href={full ? "/people" : "/my-people"} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> {full ? "People" : "My people"}</Link>
      {full && <EmailNotices batch={notice} />}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{p.full_name}</h1>
            {full && <EditPersonModal person={editablePerson(p)} />}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-ink-2">
            <StageBadge stage={p.stage} />
            {p.phone && <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1 hover:text-brand"><Phone size={13} aria-hidden />{p.phone}</a>}
            {p.email && <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1 hover:text-brand"><Mail size={13} aria-hidden />{p.email}</a>}
            {p.address && <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden />{p.address}</span>}
            <span className="capitalize">{p.gender}, {p.marital_status}</span>
            <span>First visit {fmtLong(p.first_visit_date)}</span>
          </div>
        </div>
        <div className="flex gap-6 text-right">
          <div><div className="num text-2xl font-semibold">{p.visits}</div><div className="text-xs text-ink-3">visits</div></div>
          <div><div className="num text-2xl font-semibold">{p.lastSeen ? fmtShort(p.lastSeen) : "–"}</div><div className="text-xs text-ink-3">last seen</div></div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title={!full ? "Follow-up for your group" : isNewcomer ? "Integration follow-up" : "Follow-up history"}>
            {fus.length === 0 ? <p className="text-sm text-ink-3">{full ? "No follow-ups for this person." : "No follow-up for your group."}</p> : (
              <ul className="space-y-4">
                {fus.map((f) => (
                  <li key={f.id} className="rounded-lg border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{TOUCHPOINT_LABEL[f.touchpoint]}</div>
                        <div className="text-xs text-ink-3">{f.label}{f.group?.leader_name ? ` · Leader: ${f.group.leader_name}` : ""} · since {fmtShort(f.created_at)}</div>
                      </div>
                      <StatusPill status={f.status} />
                    </div>
                    {f.logs.length > 0 && (
                      <ul className="mt-3 space-y-1 border-l-2 border-line pl-3 text-xs text-ink-2">
                        {f.logs.map((l) => (
                          <li key={l.id}><span className="font-medium capitalize">{l.method}</span> · {fmtShort(l.created_at)}{l.note ? ` · ${l.note}` : ""}</li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-3">
                      {f.unassigned
                        ? <p className="text-xs text-amber-800">Assign a {f.touchpoint === "cell" ? "cell" : "group"} on the right first.</p>
                        : <FollowUpActions id={f.id} status={f.status} who={p.full_name} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {full && (
            <Card title="First timer details">
              <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-sm">
                {([
                  ["Branch", p.branch],
                  ["Age group", p.ageGroup ? AGE_GROUP_LABEL[p.ageGroup] : null],
                  ["Birthday", p.birth_day && p.birth_month ? `${birthdayText(p.birth_day, p.birth_month)}${p.birth_year ? ` ${p.birth_year}` : ""}` : null],
                  ["Occupation", p.occupation],
                  ["How they heard", p.how_heard ? (p.how_heard === "others" && p.how_heard_other ? `Others: ${p.how_heard_other}` : HOW_HEARD_LABEL[p.how_heard]) : null],
                  ["Born again", p.born_again === null ? null : p.born_again ? "Yes" : "No"],
                  ["Decisions", p.decisions.length ? p.decisions.map((d) => DECISION_LABEL[d]).join(", ") : null],
                ] as [string, string | null][]).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-ink-3">{label}</dt>
                    <dd className={value ? "text-ink-2" : "text-ink-3"}>{value ?? "–"}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-ink-3">From the First Timers Form. Use Edit to add or change any of it. Decisions are for information only.</p>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {showServing && (
            <Card title="Serving department">
              <div className="space-y-3 text-sm">
                <p className="text-ink-2">
                  {p.deptName ? <>Serving in <span className="font-medium text-ink">{p.deptName}</span> ({p.role === "minister" ? "minister" : "worker"}).</> : "Not serving in a department, so a member."}
                </p>
                {!p.deptName && <p className="text-xs text-ink-3">Wants to join: <span className="font-medium text-ink-2">{p.interestDeptName ?? "not said"}</span></p>}
                {p.role === "minister" ? (
                  <p className="text-xs text-ink-3">A minister serves in the department chosen under Role.</p>
                ) : (
                  <>
                    <form action={placeInDepartment} className="space-y-2">
                      <input type="hidden" name="person_id" value={p.id} />
                      <select name="department_id" required defaultValue={p.department_id ?? p.interest_department_id ?? ""} aria-label="Serving department" className={field}>
                        <option value="" disabled>Choose a department…</option>
                        {m.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </select>
                      <SubmitButton className={btnGhost}>Place in department</SubmitButton>
                    </form>
                    {full && p.department_id && (
                      <form action={removeFromDepartment}>
                        <input type="hidden" name="person_id" value={p.id} />
                        <SubmitButton className={btnGhost}>Remove from department</SubmitButton>
                      </form>
                    )}
                  </>
                )}
              </div>
            </Card>
          )}
          {full && <>
          <Card title="Assignments">
            <div className="space-y-4">
              {isMember && (
                <form action={assignHomeCell} className="space-y-2">
                  <input type="hidden" name="person_id" value={p.id} />
                  <label className="text-xs font-medium text-ink-3">Home cell</label>
                  {!p.home_cell_id && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">Assign a home cell</p>}
                  <select name="home_cell_id" defaultValue={p.home_cell_id ?? ""} className={field}>
                    <option value="">Not assigned</option>
                    {m.homeCells.map((c) => <option key={c.id} value={c.id}>{c.name}{c.leader_name ? ` (${c.leader_name})` : ""}</option>)}
                  </select>
                  <SubmitButton className={btnGhost}>Save home cell</SubmitButton>
                </form>
              )}
              {!isMember && (
              <form action={assignCell} className="space-y-2">
                <input type="hidden" name="person_id" value={p.id} />
                <label className="text-xs font-medium text-ink-3">Virtual cell (max {CELL_SIZE})</label>
                <select name="cell_id" defaultValue={p.cell_id ?? ""} className={field}>
                  <option value="">Not assigned</option>
                  {m.cells.map((c) => {
                    const n = cellCount(c.id);
                    return <option key={c.id} value={c.id} disabled={n >= CELL_SIZE && c.id !== p.cell_id}>{c.name} ({n}/{CELL_SIZE}){n >= CELL_SIZE && c.id !== p.cell_id ? " full" : ""}</option>;
                  })}
                </select>
                <SubmitButton className={btnGhost}>Save cell</SubmitButton>
              </form>
              )}
              <form action={assignGroup} className="space-y-2">
                <input type="hidden" name="person_id" value={p.id} />
                <label className="text-xs font-medium text-ink-3">Homogeneous group</label>
                <select name="group_id" defaultValue={p.group_id ?? ""} className={field}>
                  <option value="">Not assigned</option>
                  {m.homogeneous.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <SubmitButton className={btnGhost}>Save group</SubmitButton>
              </form>
              {p.role !== "pastor" && p.role !== "minister" && (
                <form action={setInterestDepartment} className="space-y-2">
                  <input type="hidden" name="person_id" value={p.id} />
                  <label className="text-xs font-medium text-ink-3">Department they want to join</label>
                  <select name="department_id" defaultValue={p.interest_department_id ?? ""} className={field}>
                    <option value="">None yet</option>
                    {m.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <SubmitButton className={btnGhost}>Save</SubmitButton>
                </form>
              )}
            </div>
          </Card>

          <Card title="Role">
            <RoleForm personId={p.id} role={p.role} departmentId={p.department_id} departments={m.departments} />
            <p className="mt-3 text-xs text-ink-3">More than 3 visits makes an attendee a member automatically. A member in a serving department is a worker (place them from Serving department). A minister has a department; the pastor is general.</p>
          </Card>

          <Card title="Status history">
            {p.memberSince && <p className="mb-2 text-xs text-ink-3">Member since <span className="font-medium text-ink-2">{fmtWhen(p.memberSince)}</span></p>}
            {statusEntries.length === 0 ? <p className="text-sm text-ink-3">No status changes yet.</p> : (
              <ul className="space-y-1.5 text-sm text-ink-2">
                {statusEntries.map((e, i) => (
                  <li key={i}>{e.text}, <span className="num">{fmtWhen(e.date)}</span>{e.note && <span className="text-xs text-ink-3"> ({e.note})</span>}</li>
                ))}
              </ul>
            )}
          </Card>

          </>}

          <Card title={`Attendance (${history.length})`}>
            {history.length === 0 ? <p className="text-sm text-ink-3">Not checked in yet.</p> : (
              <ul className="num max-h-56 space-y-1 overflow-y-auto text-sm text-ink-2">
                {history.map((d) => <li key={d}>{fmtLong(d)}</li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
