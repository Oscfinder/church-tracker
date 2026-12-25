"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound, MoreHorizontal, X } from "lucide-react";
import { LogoutButton } from "@/components/logout-button";
import { badgeFor, badgeWord, barTabs, isActive, moreLinks, type NavUser } from "@/components/nav-items";

/**
 * Navigation for small screens (below 768px): a tab bar fixed to the bottom, and a "More" bottom sheet with the other pages and the account.
 * The sidebar takes over from 768px up. The active tab is a filled blue pill (aria-current="page"); Follow-ups and Unassigned carry a small red badge.
 */
export function BottomBar({ user }: { user: NavUser }) {
  const path = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const tabs = barTabs(user);
  const more = moreLinks(user);
  const moreActive = more.some((l) => isActive(path, l.href)) || path === "/change-password";

  // Going to another page (from a link in the sheet) closes the sheet.
  useEffect(() => { sheet.current?.close(); }, [path]);

  const pill = (active: boolean) =>
    `relative mx-1 my-1 flex min-h-12 min-w-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium leading-tight outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand ${
      active ? "bg-brand text-white" : "text-ink-2 active:bg-background"
    }`;
  const row = (active: boolean) =>
    `flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand ${active ? "bg-brand text-white" : "text-ink hover:bg-background"}`;

  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="flex">
          {tabs.map(({ href, label, icon: Icon }) => {
            const active = isActive(path, href);
            const badge = badgeFor(user, href);
            return (
              <li key={href} className="min-w-0 flex-1">
                <Link href={href} aria-current={active ? "page" : undefined} aria-label={badge > 0 ? `${label}, ${badge} ${badgeWord(href)}` : undefined} className={pill(active)}>
                  <span className="relative">
                    <Icon size={20} aria-hidden />
                    {badge > 0 && (
                      <span aria-hidden className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-surface">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    )}
                  </span>
                  <span className="max-w-full truncate">{label}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0 flex-1">
            <button type="button" onClick={() => sheet.current?.showModal()} aria-haspopup="dialog" aria-current={moreActive ? "true" : undefined} className={`${pill(moreActive)} w-[calc(100%-0.5rem)]`}>
              <MoreHorizontal size={20} aria-hidden />
              <span>More</span>
            </button>
          </li>
        </ul>
      </nav>

      {/* The More sheet: a modal dialog stuck to the bottom of the screen. Escape and a tap on the dimmed area close it. */}
      <dialog
        ref={sheet}
        aria-labelledby="more-title"
        onClick={(e) => { if (e.target === sheet.current) sheet.current?.close(); }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85vh] w-full max-w-none overflow-y-auto rounded-t-2xl border border-b-0 border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between px-4 pt-3">
          <h2 id="more-title" className="text-base font-semibold text-ink">More</h2>
          <button type="button" onClick={() => sheet.current?.close()} aria-label="Close" className="grid size-11 place-items-center rounded-full text-ink-3 hover:bg-background"><X size={18} aria-hidden /></button>
        </div>

        {more.length > 0 && (
          <ul className="px-2 pb-2">
            {more.map(({ href, label, icon: Icon }) => {
              const active = isActive(path, href);
              return (
                <li key={href}>
                  <Link href={href} aria-current={active ? "page" : undefined} onClick={() => sheet.current?.close()} className={row(active)}>
                    <Icon size={18} aria-hidden /> {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t border-line px-2 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="px-3 pb-1">
            <div className="truncate text-sm font-medium text-ink">{user.name}</div>
            <div className="text-xs text-ink-3">{user.roleLabel}</div>
          </div>
          <Link href="/change-password" aria-current={path === "/change-password" ? "page" : undefined} onClick={() => sheet.current?.close()} className={row(path === "/change-password")}>
            <KeyRound size={18} aria-hidden /> Change password
          </Link>
          {/* Log out keeps its confirmation: the confirmation dialog opens on top of this sheet, and Cancel brings you back to it */}
          <LogoutButton triggerClassName="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-ink outline-offset-2 hover:bg-background focus-visible:outline-2 focus-visible:outline-brand" iconSize={18} />
        </div>
      </dialog>
    </>
  );
}
