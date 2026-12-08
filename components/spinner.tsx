"use client";

import { useTransition, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { useLinkStatus } from "next/link";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";

/** A small spinning ring. Decorative: the words next to it say what is happening. */
export function Spinner({ size = 14, className = "" }: { size?: number; className?: string }) {
  return <Loader2 size={size} aria-hidden className={`animate-spin ${className}`} />;
}

/**
 * The submit button of a form that saves. While the form is being saved it is disabled (so it cannot be pressed twice), shows a
 * spinner and, when given, `pendingLabel` instead of its usual content. Use it inside a <form action={...}>.
 */
export function SubmitButton({ children, pendingLabel = "Saving…", className = "", disabled, ...props }: ComponentProps<"button"> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <button {...props} type={props.type ?? "submit"} disabled={disabled || pending} aria-busy={pending}
      className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}>
      {pending ? <><Spinner /> {pendingLabel}</> : children}
    </button>
  );
}

/** router.push / replace wrapped so the page knows a navigation is on its way: show a Spinner while `pending` (filters, dropdowns that change the page). */
export function useNav() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return {
    pending,
    push: (href: string) => start(() => router.push(href)),
    replace: (href: string) => start(() => router.replace(href)),
  };
}

/** Put inside a <Link>: a spinner shows while that link's page is loading (for links that only change the filter or tab of the same page). */
export function LinkSpinner({ size = 12 }: { size?: number }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size={size} /> : null;
}
