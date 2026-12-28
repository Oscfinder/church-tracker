"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound } from "lucide-react";
import { isPublicPath } from "@/lib/public-paths";
import { Brand } from "@/components/brand";
import { LogoutButton } from "@/components/logout-button";
import { BottomBar } from "@/components/bottom-bar";
import { badgeFor, badgeWord, isActive, navLinks, type NavUser } from "@/components/nav-items";

export type { NavUser };

/**
 * Large screens (768px and up): the sidebar. Small screens: just the brand strip at the top, with the bottom tab bar (BottomBar) for navigation
 * and its More sheet for the account. A user on a temporary password has no bar, so the account links stay visible for them on every screen size.
 */
export function Nav({ user }: { user: NavUser }) {
  const path = usePathname();
  if (isPublicPath(path)) return null; // never on the sign-in pages, even from a stale cached screen
  const links = user.locked ? [] : navLinks(user); // on a temporary password: no pages until a new one is chosen
  return (
    <>
    <aside className="flex shrink-0 flex-col border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:overflow-y-auto md:border-b-0 md:border-r">
      <div className="px-5 pt-5 pb-3 md:pb-6">
        <div className="mb-2"><Brand /></div>
        <div className="text-lg font-semibold text-ink">Growth Tracker</div>
      </div>
      <nav className="hidden gap-1 px-3 md:flex md:flex-col md:overflow-visible md:pb-0">
        {links.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          const badge = badgeFor(user, href);
          return (
            <Link
              key={href}
              href={href}
              aria-label={badge > 0 ? `${label}, ${badge} ${badgeWord(href)}` : undefined}
              className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-brand text-white" : "text-ink-2 hover:bg-background"
              }`}
            >
              <Icon size={17} aria-hidden />
              {label}
              {badge > 0 && <span aria-hidden className="num ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1.5 text-[11px] font-semibold leading-none text-white">{badge > 99 ? "99+" : badge}</span>}
            </Link>
          );
        })}
      </nav>

      <div className={`${user.locked ? "" : "hidden md:block"} mt-auto border-t border-line bg-surface px-4 py-3 md:sticky md:bottom-0 md:py-4`}>
        <div className="truncate text-sm font-medium text-ink">{user.name}</div>
        <div className="text-xs text-ink-3">{user.roleLabel}</div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/change-password" className={`inline-flex items-center gap-1 text-xs font-medium hover:text-brand ${path === "/change-password" ? "text-brand" : "text-ink-2"}`}>
            <KeyRound size={12} aria-hidden /> Change password
          </Link>
          <LogoutButton />
        </div>
      </div>
    </aside>
    {!user.locked && <BottomBar user={user} />}
    </>
  );
}
