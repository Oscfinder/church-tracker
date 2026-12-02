import { requireUser } from "@/lib/auth";
import { ChangePasswordForm } from "@/components/change-password-form";
import { PageHeader } from "@/components/ui";

export default async function ChangePassword() {
  const user = await requireUser({ allowTemporaryPassword: true }); // any logged-in user, including one on a temporary password
  return (
    <>
      <PageHeader title="Change password" subtitle={`Signed in as ${user.email}`} />
      {user.mustChangePassword && (
        <div role="alert" className="mb-5 max-w-md rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Choose a new password to continue.</p>
          <p className="mt-0.5 text-xs">You signed in with a temporary password. Enter it as the current password, then pick your own. You cannot use the rest of the app until you do.</p>
        </div>
      )}
      <ChangePasswordForm />
    </>
  );
}
