import Link from "next/link";
import { getScope, requireUser } from "@/lib/auth";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Phone } from "lucide-react";
import { loadModel } from "@/lib/db";
import { assignCell, assignGroup, assignHomeCell, assignPastoralCare, placeInDepartment, removeFromDepartment, setFellowship, setGroupChatAdded, setInterestDepartment } from "@/lib/actions";
import { CELL_SIZE, TOUCHPOINT_LABEL, followUpScope, isMemberStage } from "@/lib/compute";
import { fmtLong, fmtShort } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { loadPastoralTeam } from "@/lib/users";
import { pastoralOptions } from "@/lib/pastoral";
import type { HistoryRole, IntegrationLog } from "@/lib/types";
import { UndoIntegratedButton } from "@/components/integration-actions";
import { FollowUpActions } from "@/components/follow-up-actions";
import { reopenRule } from "@/lib/reopen";
import { closeNeedsContact } from "@/lib/followup-rules";
import { ReopenedTag } from "@/components/reopened-tag";
import { RoleForm } from "@/components/role-form";
import { EditPersonModal } from "@/components/edit-person-modal";
import { DeleteButton } from "@/components/delete-button";
import { EmailNotices } from "@/components/email-notices";
import { AGE_GROUP_LABEL, DECISION_LABEL, HOW_HEARD_LABEL, birthdayText, editablePerson } from "@/lib/person-info";
import { Card, ClosedNotIntegratedBadge, IntegratedBadge, StageBadge, StatusPill, btnGhost, field } from "@/components/ui";
import { SubmitButton } from "@/components/spinner";

export default async function Profile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { id } = await params;
  const { notice } = await searchParams;
  const me = await requireUser();
  const isAdmin = me.role === "admin"; // only the Admin sees Delete (the server checks again)
  const scope = await getScope(); // full access, or the people in the groups this leader leads
  const m = await loadModel();
  const p = m.personById.get(id);
  if (!p || !scope.canSeePerson(p)) notFound(); // out of scope looks like it does not exist
  const full = scope.full;
  const canAssign = scope.canAssign; // full access or the Coordinator: the Pastoral Care member and virtual cell dropdowns

  // A leader sees only the follow-ups for the groups they lead; a Pastoral Care member only the Pastoral Care one of a person assigned to them.
  const fus = (m.followUpsByPerson.get(p.id) ?? []).filter((f) => scope.canSeeFollowUp(followUpScope(f)));
  const pcTeam = canAssign ? pastoralOptions(await loadPastoralTeam(), m.people) : [];
  // Someone who was removed from the Pastoral Care department keeps the people already assigned to them, so they must still show as the current choice here.
  if (canAssign && p.pastoralCare && !pcTeam.some((o) => o.id === p.pastoral_care_id)) {
    pcTeam.push({ id: p.pastoralCare.id, name: p.pastoralCare.name, isCoordinator: false, assigned: m.people.filter((x) => x.pastoral_care_id === p.pastoralCare!.id).length, label: `${p.pastoralCare.name} · ${m.people.filter((x) => x.pastoral_care_id === p.pastoralCare!.id).length} assigned (no longer in the Pastoral Care department)` });
  }
  const integrationLog = full ? (((await getDb().from("integration_log").select("*").eq("person_id", p.id)).data ?? []) as IntegrationLog[]).sort((a, b) => b.at.localeCompare(a.at)) : [];
  const VIA_TEXT = { department: "a serving department", home_cell: "a home cell", fellowship: "a fellowship" } as const;
  const showPastoralCare = canAssign && (p.role === "attendee" || !!p.pastoral_care_id || fus.some((f) => f.touchpoint === "pastoral_care"));
  const history = (m.visitsBy.get(p.id) ?? []).slice().sort().reverse();
  const cellCount = (cid: string) => m.people.filter((x) => x.cell_id === cid && x.id !== p.id).length;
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
      <Link href={full ? "/people" : canAssign ? "/first-timers" : "/my-people"} className="mb-4 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink"><ArrowLeft size={14} /> {full ? "People" : canAssign ? "First timers" : "My people"}</Link>
      {canAssign && <EmailNotices batch={notice} />}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{p.full_name}</h1>
            {full && <EditPersonModal person={editablePerson(p)} />}
            {isAdmin && <DeleteButton kind="person" ids={[p.id]} label="Delete person" afterDelete="/people" />}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-ink-2">
            <StageBadge stage={p.stage} />
            <IntegratedBadge integrated={p.integrated} title={p.integrated ? `Joined ${p.integrated_into} on ${fmtShort(p.integrated_at!)}` : undefined} />
            {p.closedNotIntegrated && <ClosedNotIntegratedBadge />}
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
          {/* A full-access login (a Minister, say) who has been given this person for Pastoral Care: their own follow-up, on top of the general view below. */}
          {full && scope.pastoral && p.pastoral_care_id === scope.pastoral.personId && (() => {
            const mineFu = fus.find((f) => f.touchpoint === "pastoral_care");
            return (
              <Card title="Your follow-up">
                {!mineFu ? <p className="text-sm text-ink-3">No Pastoral Care follow-up for this person.</p> : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold">Pastoral Care <span className="text-xs font-normal text-ink-3">· assigned to you</span></div>
                      <span className="flex flex-wrap items-center gap-1.5"><ReopenedTag reopens={mineFu.reopens} /><StatusPill status={mineFu.status} /></span>
                    </div>
                    <FollowUpActions id={mineFu.id} status={mineFu.status} who={p.full_name} kind="pastoral_care" needsContactToClose hasContact={mineFu.logs.length > 0} reopen={reopenRule(me, mineFu)} />
                  </div>
                )}
              </Card>
            );
          })()}
          <Card title={!full ? "Your follow-up" : "Follow-ups"}>
            {fus.length === 0 ? <p className="text-sm text-ink-3">{full ? "No follow-ups for this person." : "No follow-up for you to work on."}</p> : (
              <ul className="space-y-4">
                {fus.map((f) => (
                  <li key={f.id} className="rounded-lg border border-line p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{TOUCHPOINT_LABEL[f.touchpoint]}</div>
                        <div className="text-xs text-ink-3">
                          {f.touchpoint === "pastoral_care" ? `Responsible: ${f.responsible ?? "not assigned yet"}` : `${f.label}${f.responsible ? ` · Leader: ${f.responsible}` : ""}`} · since {fmtShort(f.created_at)}
                        </div>
                        {f.touchpoint === "cell" && <div className="mt-0.5 text-xs text-ink-2">Pastoral Care: {m.pastoralStatusBy.get(p.id)}</div>}
                        {f.status === "closed" && <div className="mt-0.5 text-xs text-ink-3">{f.autoClosed ? "Closed by itself after 6 months" : "Closed"}{f.closedAt ? ` on ${fmtShort(f.closedAt)}` : ""}</div>}
                      </div>
                      <span className="flex flex-wrap items-center justify-end gap-1.5"><ReopenedTag reopens={f.reopens} /><StatusPill status={f.status} /></span>
                    </div>
                    {f.reopens.length > 0 && (
                      <ul className="mt-3 space-y-1 border-l-2 border-violet-200 pl-3 text-xs text-ink-2">
                        {f.reopens.map((r) => (
                          <li key={r.id}>Reopened by {r.reopened_by_name} on {fmtShort(r.reopened_at)}: {r.reason}</li>
                        ))}
                      </ul>
                    )}
                    {f.logs.length > 0 && (
                      <ul className="mt-3 space-y-1 border-l-2 border-line pl-3 text-xs text-ink-2">
                        {f.logs.map((l) => (
                          <li key={l.id}><span className="font-medium capitalize">{l.method}</span> · {fmtShort(l.created_at)}{l.note ? ` · ${l.note}` : ""}</li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-3">
                      {f.unassigned
                        ? <p className="text-xs text-amber-800">{canAssign ? `Choose a ${f.touchpoint === "pastoral_care" ? "Pastoral Care member" : f.touchpoint === "cell" ? "virtual cell" : "homogeneous group"} on the right first.` : "Waiting to be assigned."}</p>
                        : (scope.canActOnFollowUp(followUpScope(f)) || f.status === "closed")
                          ? <FollowUpActions id={f.id} status={f.status} who={p.full_name} kind={f.touchpoint} needsContactToClose={closeNeedsContact(me.role, f.touchpoint)} hasContact={f.logs.length > 0} reopen={reopenRule(me, f)} />
                          : <p className="text-xs text-ink-3">Assigned to {f.responsible ?? "someone else"}.</p>}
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

          {/* Integrated: joined a serving department, a home cell or a fellowship. Home cell and Fellowship are set here by full access and by the leader of the person's virtual cell. */}
          <Card title="Integrated">
            <div className="space-y-4 text-sm">
              {p.integrated ? (
                <div>
                  <IntegratedBadge integrated title={undefined} />
                  <p className="mt-2 text-ink-2">
                    Joined <span className="font-medium text-ink">{p.integrated_into}</span> ({p.integrated_via ? VIA_TEXT[p.integrated_via] : "a place"}) on <span className="num">{fmtShort(p.integrated_at!)}</span>
                    {p.integrated_by_name ? <>, set by {p.integrated_by_name}</> : null}.
                  </p>
                  {full && <div className="mt-2"><UndoIntegratedButton personId={p.id} name={p.full_name} /></div>}
                </div>
              ) : (
                <div>
                  <IntegratedBadge integrated={false} />
                  <p className="mt-2 text-xs text-ink-3">A person is Integrated once they join a serving department, a home cell or a fellowship. A homogeneous group does not count, and closing a follow-up does not either.</p>
                </div>
              )}
              {scope.canSetHomeCell(p) && (isMember || !full) && ( // full access keeps the Member-only form it has now; a cell leader can set it at any stage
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
              {scope.canManageOwnCellPerson(p) && (
                <form action={setFellowship} className="space-y-2">
                  <input type="hidden" name="person_id" value={p.id} />
                  <label className="text-xs font-medium text-ink-3">Fellowship</label>
                  <select name="fellowship_id" defaultValue={p.fellowship_id ?? ""} className={field}>
                    <option value="">Not in a fellowship</option>
                    {m.fellowships.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <SubmitButton className={btnGhost}>Save fellowship</SubmitButton>
                </form>
              )}
              {!full && !isMember && scope.canManageOwnCellPerson(p) && (
                <div className="space-y-2">
                  <label htmlFor="dept_locked" className="text-xs font-medium text-ink-3">Department</label>
                  <select id="dept_locked" disabled aria-describedby="dept_locked_note" defaultValue="" className={`${field} cursor-not-allowed bg-background text-ink-3`}>
                    <option value="">Choose a department…</option>
                  </select>
                  <p id="dept_locked_note" className="text-xs text-ink-3">A department can be set only after they become a member (4 visits). Until then, they can join a home cell or a fellowship.</p>
                </div>
              )}
              {full && integrationLog.length > 0 && (
                <ul className="space-y-1 border-t border-line pt-3 text-xs text-ink-3">
                  {integrationLog.map((e) => (
                    <li key={e.id}>{e.action === "integrated" ? "Marked Integrated" : "Integrated undone"}{e.into_name ? ` (${e.into_name})` : ""}, <span className="num">{fmtShort(e.at)}</span> by {e.by_name}</li>
                  ))}
                </ul>
              )}
            </div>
          </Card>

          {/* The virtual cell leader's tick: it does not make anyone Integrated */}
          {p.cell_id && scope.canManageOwnCellPerson(p) && (
            <Card title="Virtual cell group chat">
              <form action={setGroupChatAdded} className="space-y-2 text-sm">
                <input type="hidden" name="person_id" value={p.id} />
                <input type="hidden" name="added" value={p.group_chat_added_at ? "0" : "1"} />
                <p className="text-ink-2">
                  {p.group_chat_added_at
                    ? <>Added to the group chat on <span className="num font-medium text-ink">{fmtShort(p.group_chat_added_at)}</span>{p.group_chat_added_by_name ? ` by ${p.group_chat_added_by_name}` : ""}.</>
                    : "Not added to the group chat yet."}
                </p>
                <SubmitButton className={btnGhost}>{p.group_chat_added_at ? "Not added after all" : "Added to the group chat"}</SubmitButton>
                <p className="text-xs text-ink-3">This is just a reminder for you. It does not make the person Integrated.</p>
              </form>
            </Card>
          )}

          {canAssign && (
          <Card title="Assignments">
            <div className="space-y-4">
              {showPastoralCare && (
                <form action={assignPastoralCare} className="space-y-2">
                  <input type="hidden" name="person_id" value={p.id} />
                  <label className="text-xs font-medium text-ink-3">Pastoral Care member</label>
                  {!p.pastoral_care_id && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">No one is looking after this person yet</p>}
                  <select name="pastoral_care_id" defaultValue={p.pastoral_care_id ?? ""} className={field}>
                    <option value="">Not assigned</option>
                    {p.pastoral_care_id && !pcTeam.some((o) => o.id === p.pastoral_care_id) && <option value={p.pastoral_care_id}>{p.pastoralCare?.name ?? "Unknown"} (no longer has a login)</option>}
                    {pcTeam.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                  <SubmitButton className={btnGhost}>Save Pastoral Care member</SubmitButton>
                </form>
              )}
              {!isMember && (
              <form action={assignCell} className="space-y-2">
                <input type="hidden" name="person_id" value={p.id} />
                <label className="text-xs font-medium text-ink-3">Virtual cell (max {CELL_SIZE})</label>
                {!p.cell_id && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">Not in a virtual cell yet</p>}
                <select name="cell_id" defaultValue={p.cell_id ?? ""} className={field}>
                  <option value="">Not assigned</option>
                  {m.cells.map((c) => {
                    const n = cellCount(c.id);
                    return <option key={c.id} value={c.id} disabled={n >= CELL_SIZE && c.id !== p.cell_id}>{c.name} ({n}/{CELL_SIZE}){n >= CELL_SIZE && c.id !== p.cell_id ? " full" : ""}</option>;
                  })}
                </select>
                <SubmitButton className={btnGhost}>Save virtual cell</SubmitButton>
              </form>
              )}
              {full && (
                <form action={assignGroup} className="space-y-2">
                  <input type="hidden" name="person_id" value={p.id} />
                  <label className="text-xs font-medium text-ink-3">Homogeneous group</label>
                  <select name="group_id" defaultValue={p.group_id ?? ""} className={field}>
                    <option value="">Not assigned</option>
                    {m.homogeneous.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                  <SubmitButton className={btnGhost}>Save homogeneous group</SubmitButton>
                </form>
              )}
              {full && p.role !== "pastor" && p.role !== "minister" && (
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
          )}

          {full && <>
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
