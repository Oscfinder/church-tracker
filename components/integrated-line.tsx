import type { PersonView } from "@/lib/compute";
import { IntegratedBadge } from "@/components/ui";

/** The Integrated badge for a Follow-ups row: green "Integrated: [name]" or amber "Not integrated". It is only shown here; Integrated is set from the person's profile. */
export function IntegratedLine({ p }: { p: PersonView }) {
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <IntegratedBadge integrated={p.integrated} into={p.integrated ? p.integrated_into : null} />
    </div>
  );
}
