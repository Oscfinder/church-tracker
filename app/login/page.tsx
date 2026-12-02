import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";

export const metadata = { title: "Sign in | Church Growth Tracker" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(homeFor(user.role)); // already signed in

  return (
    <div className="grid min-h-[75vh] place-items-center">
      <LoginForm notice={reset === "1" ? "Your password has been changed. Sign in with the new one." : undefined} />
    </div>
  );
}
