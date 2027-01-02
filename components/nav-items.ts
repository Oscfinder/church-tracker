import { BarChart3, Cake, ClipboardCheck, Eye, HeartHandshake, Home, LayoutDashboard, ListChecks, ShieldCheck, Sprout, UserRound, UserRoundX, Users, UsersRound, type LucideIcon } from "lucide-react";

// Where each role can go. The sidebar (large screens) and the bottom tab bar (small screens) both read from here.

export type NavLink = { href: string; label: string; icon: LucideIcon };
/** full = admin, pastor, minister. coordinator = Pastoral Care Coordinator. member = Pastoral Care member. leader = a group leader. */
export type NavKind = "full" | "coordinator" | "member" | "leader";
export type NavUser = {
  name: string; roleLabel: string; kind: NavKind; canCheckIn: boolean; canFollowUp: boolean;
  locked: boolean; // still on a temporary password: no pages until a new one is chosen
  overdue: number; // overdue items for this user (follow-ups and missed-service), for the badge on Follow-ups
  hasAssigned?: boolean; // a full-access login (Minister, say) who has been given people for Pastoral Care: they get a My people link
  unassigned: number; // newcomers still missing a Pastoral Care person or a virtual cell (only counted for people who can assign)
};

/** The name of the page that holds virtual cells, home cells, homogeneous groups, fellowships and departments. */
export const STRUCTURE_LABEL = "Church structure";

const todo: NavLink = { href: "/my-todo", label: "My to-do", icon: ListChecks };
const myPeople: NavLink = { href: "/my-people", label: "My people", icon: UserRound };
const unassigned: NavLink = { href: "/unassigned", label: "Unassigned", icon: UserRoundX };
const firstTimers: NavLink = { href: "/first-timers", label: "First timers", icon: Sprout };
const followUps: NavLink = { href: "/follow-ups", label: "Follow-ups", icon: HeartHandshake };
const checkIn: NavLink = { href: "/checkin", label: "Check-in", icon: ClipboardCheck };

/** Every page this user can open, in menu order. */
export const navLinks = (u: NavUser): NavLink[] => {
  if (u.kind === "full") {
    return [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      firstTimers,
      { href: "/people", label: "People", icon: Users },
      unassigned,
      checkIn,
      followUps,
      { href: "/groups", label: STRUCTURE_LABEL, icon: UsersRound },
      { href: "/birthdays", label: "Birthdays", icon: Cake },
      { href: "/reports", label: "Reports", icon: BarChart3 },
      { href: "/oversight", label: "Oversight", icon: Eye },
      { href: "/users", label: "Users", icon: ShieldCheck },
      ...(u.hasAssigned ? [myPeople] : []),
    ];
  }
  if (u.kind === "coordinator") return [todo, unassigned, firstTimers, followUps, myPeople];
  if (u.kind === "member") return [todo, myPeople, followUps];
  // A leader: Check-in (cell and home cell leaders) and Follow-ups (cell, group and fellowship leaders). Their group pages open from My people.
  return [todo, myPeople, ...(u.canCheckIn ? [checkIn] : []), ...(u.canFollowUp ? [followUps] : [])];
};

/** The bottom bar's tabs (the last one, "More", is added by the bar): the four that matter most; the rest go under More. */
export const barTabs = (u: NavUser): NavLink[] => {
  if (u.kind === "full") return [{ href: "/", label: "Home", icon: Home }, unassigned, checkIn, followUps];
  return navLinks(u).slice(0, 4);
};

/** The pages that live under "More" (the rest of the menu; for a leader or Pastoral Care member usually nothing, so More holds just the account items). */
export const moreLinks = (u: NavUser): NavLink[] => {
  const inBar = new Set(barTabs(u).map((t) => t.href));
  return navLinks(u).filter((l) => !inBar.has(l.href));
};

/** The red count on a menu item, or 0. */
export const badgeFor = (u: NavUser, href: string): number => (href === "/follow-ups" ? u.overdue : href === "/unassigned" ? u.unassigned : 0);
/** What the badge means, for screen readers. */
export const badgeWord = (href: string) => (href === "/unassigned" ? "unassigned" : "overdue");

export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));
