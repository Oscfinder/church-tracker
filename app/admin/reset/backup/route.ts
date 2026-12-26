import ExcelJS from "exceljs";
import { getCurrentUser } from "@/lib/auth";
import { allRows, writeAudit } from "@/lib/admin-data";

// GET /admin/reset/backup: the full Excel backup that the reset tool forces before it unlocks. Admin only. Downloading it writes "reset_backup"
// to the audit log, which is what lets the reset run (for 2 hours). It contains everything the reset could clear, and more.

type Row = Record<string, unknown>;

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  if (user.mustChangePassword) return new Response("Choose a new password first.", { status: 403 });
  if (user.role !== "admin") return new Response("Only an Admin can do this.", { status: 403 });

  const [people, services, attendance, followUps, logs, groups, departments, integLog] = await Promise.all([
    allRows<Row>("people"), allRows<Row>("services"), allRows<Row>("attendance"), allRows<Row>("follow_ups"), allRows<Row>("contact_logs"),
    allRows<Row>("groups"), allRows<Row>("departments"), allRows<Row>("integration_log"),
  ]);
  const byId = <T extends Row>(rows: T[]) => new Map(rows.map((r) => [String(r.id), r]));
  const person = byId(people), service = byId(services), group = byId(groups), dept = byId(departments), fu = byId(followUps);
  const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const nameOf = (id: unknown) => s(person.get(s(id))?.full_name);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Church Growth Tracker";
  wb.created = new Date();
  const sheet = (title: string, columns: string[], rows: unknown[][]) => {
    const ws = wb.addWorksheet(title);
    const head = ws.addRow(columns);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3B3F9E" } }; });
    for (const r of rows) ws.addRow(r.map((v) => (v === null || v === undefined ? "" : v)));
    columns.forEach((c, i) => { ws.getColumn(i + 1).width = Math.min(40, Math.max(12, c.length + 2)); });
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };

  sheet("People", ["ID", "Name", "Phone", "Email", "Address", "Gender", "Marital status", "Role", "First visit", "Serving department", "Wants to join", "Virtual cell", "Home cell", "Homogeneous group", "Fellowship",
    "Pastoral Care member", "Virtual cell since", "Pastoral Care since", "Added to group chat", "Integrated at", "Integrated how", "Integrated into", "Integrated by", "Created"],
    people.map((p) => [p.id, p.full_name, p.phone, p.email, p.address, p.gender, p.marital_status, p.role, p.first_visit_date, s(dept.get(s(p.department_id))?.name), s(dept.get(s(p.interest_department_id))?.name),
      s(group.get(s(p.cell_id))?.name), s(group.get(s(p.home_cell_id))?.name), s(group.get(s(p.group_id))?.name), s(group.get(s(p.fellowship_id))?.name),
      nameOf(p.pastoral_care_id), p.virtual_cell_assigned_at, p.pastoral_care_assigned_at, p.group_chat_added_at, p.integrated_at, p.integrated_via, p.integrated_into, p.integrated_by_name, p.created_at]));
  sheet("Attendance (Checked-in)", ["Person ID", "Person", "Service date", "Service type"],
    attendance.map((a) => [a.person_id, nameOf(a.person_id), s(service.get(s(a.service_id))?.service_date), s(service.get(s(a.service_id))?.type)]));
  sheet("Follow-ups", ["Person ID", "Person", "Kind", "Virtual cell or group", "Status", "Created", "Closed at"],
    followUps.map((f) => [f.person_id, nameOf(f.person_id), f.touchpoint, s(group.get(s(f.group_id))?.name), f.status, f.created_at, f.closed_at ?? f.integrated_at]));
  sheet("Contact logs", ["Person", "Follow-up kind", "Method", "Note", "When"],
    logs.map((l) => [nameOf(fu.get(s(l.follow_up_id))?.person_id), s(fu.get(s(l.follow_up_id))?.touchpoint), l.method, l.note, l.created_at]));
  sheet("Integrated history", ["Person", "Action", "How", "Into", "By", "When"],
    integLog.map((l) => [nameOf(l.person_id), l.action, l.via, l.into_name, l.by_name, l.at]));

  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  await writeAudit({ by: user.id, byName: user.name, action: "reset_backup", targetType: "system", targetName: "Full backup before reset", detail: { people: people.length, attendance: attendance.length, follow_ups: followUps.length } });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="church-tracker-backup-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
