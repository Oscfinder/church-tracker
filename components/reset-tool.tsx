"use client";

import { useActionState, useState } from "react";
import { Download, Lock } from "lucide-react";
import { resetCheckinIntegrated } from "@/lib/admin-actions";
import { btn, btnGhost, field } from "@/components/ui";
import { Spinner, SubmitButton } from "@/components/spinner";

/** The three steps. Step 2 and 3 stay locked until the full Excel backup has actually been downloaded (the server checks that too). */
export function ResetTool({ attendance, integrated, backupDownloaded }: { attendance: number; integrated: number; backupDownloaded: boolean }) {
  const [downloaded, setDownloaded] = useState(backupDownloaded);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [typed, setTyped] = useState("");
  const [state, action] = useActionState(resetCheckinIntegrated, {});

  async function download() {
    setBusy(true); setProblem("");
    try {
      const res = await fetch("/admin/reset/backup", { cache: "no-store" });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "church-tracker-backup.xlsx";
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : "The download failed. Try again.");
    } finally { setBusy(false); }
  }

  const step = "rounded-xl border border-line bg-surface p-5";
  return (
    <div className="space-y-4">
      <section className={step} aria-labelledby="r1">
        <h2 id="r1" className="text-sm font-semibold text-ink">Step 1. Download the full backup</h2>
        <p className="mt-1 text-sm text-ink-2">An Excel file with every person, all attendance, all follow-ups and contact logs, and the Integrated fields. Keep it safe: it is the only way back.</p>
        <button type="button" onClick={download} disabled={busy} className={`${btn} mt-3`}>
          {busy ? <><Spinner /> Preparing…</> : <><Download size={15} aria-hidden /> {downloaded ? "Download again" : "Download backup (Excel)"}</>}
        </button>
        {downloaded && <p role="status" className="mt-2 text-sm font-medium text-green-800">Backup downloaded. Step 2 is open.</p>}
        {problem && <p role="alert" className="mt-2 text-sm text-red-800">{problem}</p>}
      </section>

      <section className={`${step} ${downloaded ? "" : "opacity-60"}`} aria-labelledby="r2">
        <h2 id="r2" className="flex items-center gap-2 text-sm font-semibold text-ink">Step 2. What will be cleared {!downloaded && <Lock size={14} aria-hidden />}</h2>
        {downloaded ? (
          <>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">
              <li><strong className="num">{attendance}</strong> attendance (Checked-in) {attendance === 1 ? "record" : "records"}</li>
              <li><strong className="num">{integrated}</strong> {integrated === 1 ? "person's" : "people's"} Integrated fields: the badge, who, when and what they joined</li>
            </ul>
            <p className="mt-2 text-sm text-ink-2">Nothing else changes: people, assignments, departments, home cells, fellowships, follow-ups and contact logs all stay. Visit counts and stages are worked out from attendance, so they go back to zero until people are checked in again.</p>
          </>
        ) : <p className="mt-1 text-sm text-ink-3">Locked until the backup in step 1 has been downloaded.</p>}
      </section>

      <section className={`${step} ${downloaded ? "" : "opacity-60"}`} aria-labelledby="r3">
        <h2 id="r3" className="flex items-center gap-2 text-sm font-semibold text-ink">Step 3. Type RESET to confirm {!downloaded && <Lock size={14} aria-hidden />}</h2>
        <form action={action} className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="reset_confirm" className="mb-1 block text-xs font-medium text-ink-3">Type RESET</label>
            <input id="reset_confirm" name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={!downloaded} autoComplete="off" className={`${field} !w-48`} />
          </div>
          <SubmitButton disabled={!downloaded || typed.trim() !== "RESET"} pendingLabel="Resetting…" className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">Reset check-in and Integrated records</SubmitButton>
          <button type="button" className={btnGhost} onClick={() => setTyped("")}>Clear</button>
        </form>
        {state.error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
        {state.ok && <p role="status" className="mt-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">{state.ok}</p>}
      </section>
    </div>
  );
}
