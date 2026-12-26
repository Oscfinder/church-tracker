import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { resetPreview } from "@/lib/admin-actions";
import { PageHeader } from "@/components/ui";
import { ResetTool } from "@/components/reset-tool";

export default async function ResetPage() {
  await requireAdmin();
  const p = await resetPreview();
  return (
    <>
      <Link href="/admin" className="mb-4 inline-block text-sm text-ink-3 hover:text-ink">&larr; Admin settings</Link>
      <PageHeader title="Reset check-in and Integrated records" subtitle="Use this once, when the Pastor confirms, to start counting afresh. It cannot be undone, which is why a full backup comes first." />
      <ResetTool attendance={p.attendance} integrated={p.integrated} backupDownloaded={p.backupDownloaded} />
    </>
  );
}
