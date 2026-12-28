import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { ForgotPasswordForm } from "@/components/forgot-password-form";

export const metadata = { title: "Forgot password | Church Growth Tracker" };

// Public: it is in the proxy's public list. Nothing here reveals whether an email has an account.
export default async function ForgotPasswordPage() {
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role)); // already signed in
  return (
    <div className="grid min-h-[75vh] place-items-center">
      <ForgotPasswordForm />
    </div>
  );
}
