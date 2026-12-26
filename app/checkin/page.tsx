import Link from "next/link";
import { requireAttendanceAccess } from "@/lib/auth";
import { CheckCircle2 } from "lucide-react";
import { loadModel } from "@/lib/db";
import { STAGE_LABEL, inCellWindow } from "@/lib/compute";
import { HOME_CELL_ATTENDANCE_ENABLED } from "@/lib/features";
import { fmtDateTime, fmtLong, fmtShort } from "@/lib/dates";
import { loadActiveSubmissions, loadLatestReopens } from "@/lib/attendance-lock";
import { LeaderBars, SubmissionPanel, type PanelRow } from "@/components/submission-panel";
import { CheckInList } from "@/components/checkin-list";
import { AddFirstTimerModal } from "@/components/add-first-timer-modal";
import { EmailNotices } from "@/components/email-notices";
import { ServicePicker } from "@/components/service-picker";
import { NewServiceMenu } from "@/components/new-service-menu";
import { Card, PageHeader } from "@/components/ui";

export default async function CheckIn({ searchParams }: { searchParams: Promise<{ service?: string; added?: string; notice?: string }> }) {
  const sp = await searchParams;
  // Full access, or a leader of a virtual cell. Everyone else is sent to their own page. (Home cells do not take attendance for now: lib/features.ts.)
  const { user, scope } = await requireAttendanceAccess();
  const full = scope.full;
  const m = await loadModel();
  const allServices = [...m.services].reverse(); // newest first

  // A leader sees and marks only the people in their own virtual cells.
  const people = full ? m.people : m.people.filter((p) => scope.canMarkAttendance(p));

  // Full access keeps its default (the latest service). A leader opens the latest Sunday service.
  const latestSunday = [...m.services].reverse().find((s) => s.type === "Sunday Service");
  const service = m.services.find((s) => s.id === sp.service) ?? (full ? m.latestService : latestSunday ?? m.latestService);
  const added = full && sp.added ? m.personById.get(sp.added) : null;

  const svcLabel = (s: { service_date: string; type: string }) => `${fmtLong(s.service_date)}${s.type !== "Sunday Service" ? ` · ${s.type}` : ""}`;
  // "N present" next to each service: everyone for full access, only the leader's own people for a leader.
  const presentOn = new Map<string, number>();
  for (const p of people) if (!p.systemUser) for (const d of m.visitsBy.get(p.id) ?? []) presentOn.set(d, (presentOn.get(d) ?? 0) + 1);
  const serviceOptions = allServices.map((s) => ({ id: s.id, label: svcLabel(s) }));
  const pickerOptions = allServices.map((s) => ({ id: s.id, label: svcLabel(s), present: presentOn.get(s.service_date) ?? 0 }));

  // Submitted cells for this service: cell id -> who submitted and when. A leader's people in a submitted cell are read-only.
  const submissions = service ? await loadActiveSubmissions(service.id) : new Map();
  const reopens = service && full ? await loadLatestReopens(service.id) : new Map(); // who re-opened a cell, when and why: full access only
  const ledCells = full ? [] : scope.groups.filter((g) => g.kind === "cell" || (HOME_CELL_ATTENDANCE_ENABLED && g.kind === "home_cell"));
  const cellsForPanel = full ? [...m.cells, ...(HOME_CELL_ATTENDANCE_ENABLED ? m.homeCells : [])] : ledCells; // full access sees every cell; a leader only their own
  const lockedFor = (p: { cell_id: string | null; home_cell_id: string | null }) => !full && [p.cell_id, HOME_CELL_ATTENDANCE_ENABLED ? p.home_cell_id : null].some((id) => !!id && submissions.has(id));
  const panelRows = cellsForPanel.map((g) => {
    // Counts are for the congregation (leaders and other logins are left out). A virtual cell counts its people for 6 months from when each was put in it, Members included.
    const members = m.congregation.filter((p) => (g.kind === "cell" ? p.cell_id === g.id && inCellWindow(p.virtual_cell_assigned_at, m.today) : p.home_cell_id === g.id));
    const here = service ? members.filter((p) => (m.visitsBy.get(p.id) ?? []).includes(service.service_date)).length : 0;
    return { g, total: members.length, here, sub: submissions.get(g.id) as { submitted_by_name: string; submitted_at: string; on_behalf?: boolean; on_behalf_for_name?: string | null } | undefined, reopen: reopens.get(g.id) as { reopened_by_name: string; reopened_at: string; reason: string | null } | undefined };
  });

  // The panel's rows, ready for the browser (dates already formatted)
  const panelData: PanelRow[] = panelRows.map(({ g, total, here, sub, reopen }) => ({
    id: g.id, name: g.name, kind: g.kind as "cell" | "home_cell", leader: g.leader_name, here, total,
    sub: sub ? { by: sub.submitted_by_name, at: fmtDateTime(sub.submitted_at), onBehalf: !!sub.on_behalf, forName: sub.on_behalf_for_name ?? null } : null,
    reopen: reopen ? { by: reopen.reopened_by_name, at: fmtDateTime(reopen.reopened_at), reason: reopen.reason } : null,
  }));

  const present = new Set<string>();
  if (service) for (const p of people) if ((m.visitsBy.get(p.id) ?? []).includes(service.service_date)) present.add(p.id);
  const rows = people.map((p) => ({ id: p.id, name: p.full_name, phone: p.phone, stageLabel: STAGE_LABEL[p.stage], present: present.has(p.id),
    stage: p.stage, gender: p.gender, marital: p.marital_status, locked: lockedFor(p),
    dept: p.deptName ?? "",
    cell: p.cell?.name ?? "",
    group: p.group?.name ?? "",
    address: p.address ?? "", visits: p.visits, lastSeen: p.lastSeen ? fmtShort(p.lastSeen) : "–",
  }));

  return (
    <>
      <PageHeader
        title="Check-in"
        subtitle={service ? `${service.type} · ${fmtLong(service.service_date)}` : full ? "Create a service to begin" : "No services have been created yet"}
      >
        {full && <AddFirstTimerModal services={serviceOptions} defaultServiceId={service?.id ?? ""} returnTo="checkin" />}
      </PageHeader>

      {full && <EmailNotices batch={sp.notice} />}
      {added && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <CheckCircle2 size={16} aria-hidden />
          <span><strong>{added.full_name}</strong> registered. Two follow-ups were created: Pastoral Care and Virtual cell. Assign a Pastoral Care member and a virtual cell from Unassigned.</span>
          <Link href={`/people/${added.id}`} className="ml-auto font-medium underline">Open profile</Link>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <ServicePicker services={pickerOptions} currentId={service?.id ?? ""} canManage={full} />
        {full && (
          <NewServiceMenu defaultDate={m.today} />
        )}
      </div>

      {!full && (
        <p className="mb-4 text-sm text-ink-3">You can mark attendance for the people in your cells ({people.length}). People stay on your virtual cell list for 6 months from the day they were put in it, even after they become Members (the Stage column shows who already is one). When you have finished a cell, press Submit attendance: it is final, and only a pastor, minister or the pastoral team can re-open it (they can also submit for you). Only they can create or change services.</p>
      )}

      {service && panelRows.length > 0 && (
        // Full access, or a leader of more than two cells: the collapsed panel with its filter. A leader of one or two cells: a slim bar for each.
        full || panelRows.length > 2
          ? <SubmissionPanel rows={panelData} serviceId={service.id} mode={full ? "full" : "leader"} userKey={user.id} title={full ? "Attendance submitted by cell leaders" : "Submit attendance"} />
          : <LeaderBars rows={panelData} serviceId={service.id} />
      )}

      <Card title={full ? "Who is here?" : "Who is here? (your people)"}>
        {service
          ? (rows.length === 0 ? <p className="text-sm text-ink-3">There is no one in your cells yet.</p> : <CheckInList key={service.id} serviceId={service.id} rows={rows} />)
          : <p className="text-sm text-ink-3">{full ? "Create a service first." : "Ask a pastor to create a service first."}</p>}
      </Card>
    </>
  );
}
