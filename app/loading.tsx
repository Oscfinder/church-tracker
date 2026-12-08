import { Spinner } from "@/components/spinner";

/** Shown while a page is being fetched after a click on a link, so the screen never just sits there. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2 py-24 text-sm text-ink-3 justify-center">
      <Spinner size={18} /> Loading…
    </div>
  );
}
