import { BarChart3, Cake, ClipboardCheck, Eye, HeartHandshake, Home, LayoutDashboard, ShieldCheck, Sprout, UserRound, Users, UsersRound, type LucideIcon } from "lucide-react";

// Where each role can go. The sidebar (large screens) and the bottom tab bar (small screens) both read from here.

export type NavLink = { href: string; label: string; icon: LucideIcon };
export type NavUser = {
  name: string; roleLabel: string; full: boolean; canCheckIn: boolean; canFollowUp: boolean;
  locked: boolean; // still on a temporary password: no pages until a new one is chosen
  overdue: number; // overdue items for this user (follow-ups and missed-service), for the badge on Follow-ups
};

export const fullLinks: NavLink[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/first-timers", label: "First Timers", icon: Sprout },
  { href: "/people", label: "People", icon: Users },
  { href: "/checkin", label: "Check-in", icon: ClipboardCheck },
  { href: "/follow-ups", label: "Follow-ups", icon: HeartHandshake },
  { href: "/groups", label: "Cells & Groups", icon: UsersRound },
  { href: "/birthdays", label: "Birthdays", icon: Cake },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/oversight", label: "Oversight", icon: Eye },
  { href: "/users", label: "Users", icon: ShieldCheck },
];

// A leader sees My people, plus Check-in (cell and home cell leaders) and Follow-ups (cell, group and fellowship leaders). Their group pages open from My people.
export const leaderLinks = (u: NavUser): NavLink[] => [
  { href: "/my-people", label: "My people", icon: UserRound },
  ...(u.canCheckIn ? [{ href: "/checkin", label: "Check-in", icon: ClipboardCheck }] : []),
  ...(u.canFollowUp ? [{ href: "/follow-ups", label: "Follow-ups", icon: HeartHandshake }] : []),
];

/** The bottom bar's tabs (the last one, "More", is added by the bar). Full access: Home, First timers, Check-in, Follow-ups. A leader: only what they can open. */
export const barTabs = (u: NavUser): NavLink[] =>
  u.full
    ? [
        { href: "/", label: "Home", icon: Home },
        { href: "/first-timers", label: "First timers", icon: Sprout },
        { href: "/checkin", label: "Check-in", icon: ClipboardCheck },
        { href: "/follow-ups", label: "Follow-ups", icon: HeartHandshake },
      ]
    : leaderLinks(u);

/** The pages that live under "More" (the rest of the sidebar for full access; nothing for a leader, whose More holds just the account items). */
export const moreLinks = (u: NavUser): NavLink[] => {
  if (!u.full) return [];
  const inBar = new Set(barTabs(u).map((t) => t.href));
  return fullLinks.filter((l) => !inBar.has(l.href));
};

export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));
