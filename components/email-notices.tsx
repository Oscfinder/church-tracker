import { AlertTriangle, CheckCircle2, Info, Mail } from "lucide-react";
import { emailNotices } from "@/lib/notices";

const TONE = {
  ok: { cls: "border-green-200 bg-green-50 text-green-900", Icon: CheckCircle2 },
  info: { cls: "border-sky-200 bg-sky-50 text-sky-900", Icon: Mail },
  warn: { cls: "border-amber-200 bg-amber-50 text-amber-900", Icon: AlertTriangle },
  muted: { cls: "border-line bg-background text-ink-2", Icon: Info },
} as const;

/** What happened with each email after a save (read back from the email log by the save's batch id in the address). */
export async function EmailNotices({ batch }: { batch?: string }) {
  const notices = await emailNotices(batch);
  if (!notices.length) return null;
  return (
    <ul className="mb-5 space-y-2" aria-label="Email notifications">
      {notices.map((n, i) => {
        const { cls, Icon } = TONE[n.tone];
        return (
          <li key={i} className={`flex items-start gap-2 rounded-lg border px-4 py-2.5 text-sm ${cls}`}>
            <Icon size={16} aria-hidden className="mt-0.5 shrink-0" />
            <span>{n.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
