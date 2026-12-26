import type { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { loadModel } from "@/lib/db";
import { getCurrentUser, isFullAccess } from "@/lib/auth";
import { buildReport, resolvePeriod } from "@/lib/reports";
import { buildOversight, KIND_LABEL } from "@/lib/oversight";
import { loadAuthors, loadPastoralTeam } from "@/lib/users";
import { filterPeople } from "@/lib/people-list";
import { BIRTHDAY_ROLES, BIRTHDAY_TABS, birthdayRows, tabRange, toRole, toTab } from "@/lib/birthdays";
import { AGE_GROUP_LABEL, HOW_HEARD_LABEL, type AgeGroup, type HowHeard } from "@/lib/person-info";
import { TABLE_TITLES, birthdaysTable, oversightTable, peopleTable, periodText, reportTables, type Cell, type ExportTable } from "@/lib/report-tables";

// GET /reports/export?format=xlsx|pdf&table=<id>|all&range=...&from=...&to=...
// Builds the same report the page shows (same range parameters) and returns it as a file.

const BRAND = [59, 63, 158] as const; // matches --brand
const EMPTY_MESSAGE = "No data in this period.";

function sheetName(title: string, used: Set<string>) {
  let name = title.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Sheet";
  let n = 2;
  while (used.has(name.toLowerCase())) name = `${name.slice(0, 28)} ${n++}`;
  used.add(name.toLowerCase());
  return name;
}

async function toExcel(tables: ExportTable[], heading: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Church Growth Tracker";
  wb.created = new Date();
  const used = new Set<string>();
  for (const t of tables) {
    const ws = wb.addWorksheet(sheetName(t.title, used));
    ws.addRow([t.title]).font = { bold: true, size: 14 };
    ws.addRow([heading]).font = { color: { argb: "FF6F6E69" } };
    const note = ws.addRow([t.note]);
    note.font = { italic: true, color: { argb: "FF6F6E69" } };
    ws.addRow([]);
    const head = ws.addRow(t.columns);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3B3F9E" } }; });
    if (t.rows.length === 0) ws.addRow([EMPTY_MESSAGE]).font = { italic: true };
    for (const r of t.rows) ws.addRow(r.map((v) => (v === null ? "" : v)));
    t.columns.forEach((c, i) => {
      const widest = Math.max(c.length, ...t.rows.map((r) => String(r[i] ?? "").length));
      ws.getColumn(i + 1).width = Math.min(48, Math.max(12, widest + 2));
    });
    ws.views = [{ state: "frozen", ySplit: 5 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// jsPDF's built-in fonts only cover Latin-1, so swap typographic dashes and dots for plain ones.
const pdfText = (v: Cell) => (v === null ? "-" : String(v).replace(/[–—]/g, "-").replace(/·/g, "-"));

function toPdf(tables: ExportTable[], heading: string) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = margin;

  doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...BRAND);
  doc.text("Church Growth Tracker: Reports", margin, y);
  y += 20;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(111, 110, 105);
  doc.text(pdfText(heading), margin, y);
  y += 26;

  tables.forEach((t, i) => {
    const noteLines = doc.setFontSize(9).splitTextToSize(pdfText(t.note), pageW - margin * 2) as string[];
    const needed = 18 + noteLines.length * 11 + 60;
    if (i > 0 && y + needed > pageH - margin) { doc.addPage(); y = margin; }

    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(28, 27, 25);
    doc.text(pdfText(t.title), margin, y);
    y += 14;
    doc.setFont("helvetica", "italic").setFontSize(9).setTextColor(111, 110, 105);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 11 + 6;

    if (t.rows.length === 0) {
      doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(111, 110, 105);
      doc.text(EMPTY_MESSAGE, margin, y + 10);
      y += 34;
      return;
    }
    autoTable(doc, {
      startY: y,
      head: [t.columns.map(pdfText)],
      body: t.rows.map((r) => r.map(pdfText)),
      margin: { left: margin, right: margin, bottom: margin },
      // The People list has 16 columns: a smaller type keeps each email and name on one line.
      styles: { fontSize: t.columns.length > 12 ? 7 : 9, cellPadding: t.columns.length > 12 ? 3 : 4, textColor: [28, 27, 25] },
      headStyles: { fillColor: [...BRAND], textColor: 255 },
      alternateRowStyles: { fillColor: [247, 246, 243] },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 28;
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p).setFont("helvetica", "normal").setFontSize(8).setTextColor(150);
    doc.text(`Page ${p} of ${pages}`, pageW - margin, pageH - 18, { align: "right" });
  }
  return Buffer.from(doc.output("arraybuffer"));
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  if (user.mustChangePassword) return new Response("Choose a new password first.", { status: 403 });
  if (!isFullAccess(user.role)) return new Response("You do not have access to reports.", { status: 403 });

  const q = req.nextUrl.searchParams;
  const format = q.get("format");
  const tableId = q.get("table") ?? "all";
  if (format !== "xlsx" && format !== "pdf") return new Response("format must be xlsx or pdf", { status: 400 });
  if (tableId !== "all" && !(tableId in TABLE_TITLES)) return new Response("unknown table", { status: 400 });

  const m = await loadModel();
  let tables: ExportTable[];
  let period: { start: string; end: string; days: number };
  let heading: string;
  if (tableId === "people") {
    // The People list, with the filters the page had (q, stage, nohome). No period: it is everyone on record today.
    const stage = q.get("stage") ?? "";
    const search = (q.get("q") ?? "").trim();
    const noHome = q.get("nohome") === "1";
    const branch = (q.get("branch") ?? "").trim();
    const age = q.get("age") ?? "";
    const heard = q.get("heard") ?? "";
    const integrated = q.get("integrated") ?? "";
    const list = filterPeople(q.get("system") ? m.people : m.congregation, { q: search, stage, nohome: noHome, branch, age, heard, integrated });
    const describe = [stage && `stage: ${stage.replace("_", " ")}`, search && `search: "${search}"`, noHome && "members without a home cell",
      branch && `branch: ${branch}`, age && `age group: ${AGE_GROUP_LABEL[age as AgeGroup] ?? age}`, heard && `how heard: ${HOW_HEARD_LABEL[heard as HowHeard] ?? heard}`,
      integrated && (integrated === "yes" ? "Integrated" : integrated === "no" ? "not integrated" : "closed, not integrated")].filter(Boolean).join(", ");
    tables = [peopleTable(list, describe)];
    period = { start: m.today, end: m.today, days: 1 };
    heading = `Everyone on record on ${m.today}. Exported ${m.today}.`;
  } else if (tableId === "birthdays") {
    // The Birthdays page: the tab and filters it had. No period: the dates come from the tab.
    const tab = toTab(q.get("tab") ?? undefined);
    const role = toRole(q.get("role") ?? undefined);
    const dept = m.departments.some((d) => d.id === q.get("dept")) ? q.get("dept")! : "";
    const search = (q.get("q") ?? "").trim();
    const rows = birthdayRows(m.people, tab, m.today, { role, dept, q: search });
    const describe = [`${BIRTHDAY_ROLES.find((r) => r.v === role)!.l.toLowerCase()}`, dept && m.deptById.get(dept)?.name, search && `search: "${search}"`].filter(Boolean).join(", ");
    const range = tabRange(tab, m.today);
    tables = [birthdaysTable(rows, tab, describe)];
    period = { ...range, days: 1 };
    heading = `${BIRTHDAY_TABS.find((t) => t.key === tab)!.label}: ${periodText(range.start, range.end)}. Exported ${m.today}.`;
  } else if (tableId === "oversight") {
    // The Oversight leader table, with the same period and filters as the page.
    const r = resolvePeriod(m.today, q.get("range") ?? undefined, q.get("from") ?? undefined, q.get("to") ?? undefined);
    const typeParam = q.get("type") ?? "";
    tables = [oversightTable(buildOversight(m, r.period, { type: typeParam in KIND_LABEL ? typeParam : "", q: q.get("q") ?? "" }, await loadAuthors(), await loadPastoralTeam()))];
    period = r.period;
    heading = `Period: ${periodText(period.start, period.end)} (${period.days} days). Exported ${m.today}.`;
  } else {
    const R = buildReport(m, q.get("range") ?? undefined, q.get("from") ?? undefined, q.get("to") ?? undefined);
    const all = reportTables(R);
    tables = tableId === "all" ? all : all.filter((t) => t.id === tableId);
    period = R.period;
    heading = `Period: ${periodText(R.period.start, R.period.end)} (${R.period.days} days). Previous period: ${periodText(R.prev.start, R.prev.end)}. Exported ${m.today}.`;
  }

  const body = format === "xlsx" ? await toExcel(tables, heading) : toPdf(tables, heading);
  const type = format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf";
  const file = tableId === "people" ? `church-people-${m.today}.${format}` : tableId === "birthdays" ? `church-birthdays-${period.start}-to-${period.end}.${format}` : `church-report-${tableId}-${period.start}-to-${period.end}.${format}`;
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" },
  });
}
