import Link from "next/link";
import { Check, CheckCheck, Clock, Phone } from "lucide-react";
import { STAGE_LABEL, type FollowUpView, type Stage } from "@/lib/compute";
import type { FollowUpStatus, Touchpoint } from "@/lib/types";

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-3">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-line bg-surface ${className}`}>
      {title && (
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {action}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "warn" }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-5 py-4">
      <div className="text-xs font-medium text-ink-3">{label}</div>
      <div className="num mt-1 text-3xl font-semibold tracking-tight text-ink">{value}</div>
      {hint && <div className={`mt-1 text-xs ${tone === "warn" ? "font-medium text-red-700" : "text-ink-3"}`}>{hint}</div>}
    </div>
  );
}

const STAGE_STYLE: Record<Stage, string> = {
  first_timer: "bg-amber-100 text-amber-900",
  second_timer: "bg-sky-100 text-sky-900",
  third_timer: "bg-violet-100 text-violet-900",
  member: "bg-emerald-100 text-emerald-900",
  worker: "bg-blue-100 text-blue-900",
  minister: "bg-indigo-100 text-indigo-900",
  pastor: "bg-rose-100 text-rose-900",
};
export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${STAGE_STYLE[stage]}`}>{STAGE_LABEL[stage]}</span>;
}

/** The three follow-up statuses, worded like the tabs on the Follow-ups page. */
export const STATUS_LABEL: Record<FollowUpStatus, string> = { pending: "Needs first contact", contacted: "In progress", closed: "Closed" };
const STATUS_STYLE: Record<FollowUpStatus, { cls: string; label: string; Icon: typeof Check }> = {
  closed: { cls: "bg-stone-200 text-stone-800", label: STATUS_LABEL.closed, Icon: Check },
  contacted: { cls: "bg-sky-100 text-sky-900", label: STATUS_LABEL.contacted, Icon: Phone },
  pending: { cls: "bg-amber-50 text-amber-900", label: STATUS_LABEL.pending, Icon: Clock },
};
/** `overdue` turns the pill red and says so (the follow-up is overdue, whatever its status). */
export function StatusPill({ status, short, overdue }: { status: FollowUpStatus; short?: string; overdue?: boolean }) {
  const { cls, label, Icon } = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${overdue ? "bg-red-100 text-red-800" : cls}`}>
      <Icon size={12} aria-hidden />
      {overdue ? "Overdue" : short ?? label}
    </span>
  );
}

const TP: { key: Touchpoint; short: string }[] = [
  { key: "pastoral_care", short: "Pastoral Care" },
  { key: "cell", short: "Virtual cell" },
  { key: "homogeneous", short: "Homogeneous group" },
  { key: "fellowship", short: "Fellowship" },
];
function tpStatus(fus: FollowUpView[], tp: Touchpoint): FollowUpStatus | null {
  const list = fus.filter((f) => f.touchpoint === tp);
  if (!list.length) return null;
  if (list.every((f) => f.status === "closed")) return "closed";
  if (list.some((f) => f.status !== "pending")) return "contacted";
  return "pending";
}
/** Where a newcomer's follow-ups stand: Pastoral Care and Virtual cell (older records may also have a group or fellowship one). */
export function Progress({ fus }: { fus: FollowUpView[] }) {
  if (!fus.length) return <span className="text-xs text-ink-3">No follow-up yet</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {TP.map(({ key, short }) => {
        const s = tpStatus(fus, key);
        return s ? <StatusPill key={key} status={s} short={short} /> : null;
      })}
    </div>
  );
}

/** The person is Integrated: they joined a serving department, a home cell or a fellowship. This is not a follow-up status. */
export function IntegratedBadge({ integrated, title, into }: { integrated: boolean; title?: string; into?: string | null }) {
  return integrated
    ? <span title={title} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-900"><CheckCheck size={12} aria-hidden />Integrated{into ? `: ${into}` : ""}</span>
    : <span className="inline-flex items-center whitespace-nowrap rounded-full border border-amber-400 bg-transparent px-2 py-0.5 text-xs font-medium text-amber-800">Not integrated</span>;
}

/** "Closed, not integrated": every follow-up is closed and the person has not joined a department, home cell or fellowship. */
export function ClosedNotIntegratedBadge() {
  return <span className="inline-flex items-center whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Closed, not integrated</span>;
}

export function PersonLink({ id, name, sub }: { id: string; name: string; sub?: string | null }) {
  return (
    <Link href={`/people/${id}`} className="font-medium text-ink hover:text-brand hover:underline">
      {name}
      {sub && <span className="ml-2 text-xs font-normal text-ink-3">{sub}</span>}
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-ink-3">{children}</p>;
}

export const th = "px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-3";
export const tdSn = "w-12 px-4 py-3 align-middle text-ink-3 num";
export const td = "px-4 py-3 align-middle";
export const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50";
export const btnGhost = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-ink-2 hover:bg-background disabled:opacity-50";
export const field = "w-full rounded-lg border border-line px-3 py-2 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
