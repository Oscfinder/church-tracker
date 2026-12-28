import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { checkResetToken } from "@/lib/password-reset";
import { ResetPasswordForm } from "@/components/reset-password-form";

export const metadata = { title: "Choose a new password | Church Growth Tracker" };

// Public: it is in the proxy's public list. The link's token is checked here and again when the form is sent.
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role)); // already signed in
  const { token = "" } = await searchParams;
  const valid = await checkResetToken(token);

  return (
    <div className="grid min-h-[75vh] place-items-center">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Choose a new password</h1>
        </div>
        {valid ? <ResetPasswordForm token={token} /> : (
          <div className="space-y-3 rounded-xl border border-line bg-surface p-6 text-center">
            <p role="alert" className="text-sm text-red-800">This link is not valid any more. A link works once and expires after an hour.</p>
            <Link href="/forgot-password" className="inline-block text-sm font-medium text-brand underline">Ask for a new link</Link>
          </div>
        )}
        <p className="text-center text-sm"><Link href="/login" className="font-medium text-ink-3 hover:text-ink">Back to sign in</Link></p>
      </div>
    </div>
  );
}
