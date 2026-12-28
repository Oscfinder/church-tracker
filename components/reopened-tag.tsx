import type { FollowUpReopen } from "@/lib/types";
import { fmtShort } from "@/lib/dates";

/** A small "Reopened" tag; the latest reason shows on hover. Nothing when the follow-up was never reopened. */
export function ReopenedTag({ reopens }: { reopens: FollowUpReopen[] }) {
  const last = reopens[0]; // newest first
  if (!last) return null;
  return (
    <span title={`Reopened by ${last.reopened_by_name} on ${fmtShort(last.reopened_at)}: ${last.reason}${reopens.length > 1 ? ` (reopened ${reopens.length} times)` : ""}`}
      className="inline-flex items-center whitespace-nowrap rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-900">Reopened</span>
  );
}
