import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { Nav } from "@/components/nav";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ROLE_LABEL, getCurrentUser, getPastoralMembership, getScope, homeFor } from "@/lib/auth";
import { isPublicPath } from "@/lib/public-paths";
import type { NavKind } from "@/components/nav-items";
import { loadModel } from "@/lib/db";
import { openItems } from "@/lib/missed-service";
import { followUpScope } from "@/lib/compute";

export const metadata: Metadata = {
  title: "Church Growth Tracker",
  description: "Track first timers, members and church growth",
};

// viewport-fit=cover lets the bottom bar use the phone's safe area (the home indicator)
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Always render with live data.
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Only for the sidebar. The layout is not a security check (it does not re-run on every navigation): pages and actions check again.
  const rawUser = await getCurrentUser();
  // The sign-in pages are always the plain centered layout: no sidebar, no name. Someone already signed in is sent to their landing page.
  const onPublic = isPublicPath((await headers()).get("x-pathname"));
  if (rawUser && onPublic) redirect(homeFor(rawUser.role));
  const user = onPublic ? null : rawUser;
  const scope = user ? await getScope() : null;
  const showBar = !!user && !!scope && !user.mustChangePassword; // the login page and the forced change-password page have no bar
  // The red badges: this user's overdue follow-ups plus their overdue missed-service items (a leader: only their own groups and virtual cells),
  // and (for people who can assign) how many newcomers are still unassigned.
  let overdue = 0, unassigned = 0;
  if (showBar && scope && (scope.canFollowUp || scope.canAssign)) {
    const m = await loadModel();
    const ownCells = new Set(scope.groups.filter((g) => g.kind === "cell").map((g) => g.id));
    if (scope.canFollowUp) {
      overdue = m.followUps.filter((f) => f.overdue && scope.canSeeFollowUp(followUpScope(f))).length
        + openItems(m.missed).filter((i) => i.overdue && (scope.full || ownCells.has(i.cellId))).length;
    }
    if (scope.canAssign) unassigned = m.unassignedPeople.length;
  }
  // A full-access login (a Minister, say) gets a My people menu item when people are assigned to them, or always when they serve in the Pastoral Care department.
  const pm = user && scope?.full ? await getPastoralMembership() : null;
  const myPeopleForFull = !!pm && (pm.assigned || pm.inDept);
  const kind: NavKind = !user ? "leader" : scope?.full ? "full" : user.role === "pastoral_coordinator" ? "coordinator" : user.role === "pastoral_team" ? "member" : "leader";
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full md:flex">
        {user && scope && <Nav user={{ name: user.name, roleLabel: ROLE_LABEL[user.role], kind, canCheckIn: scope.canTakeAttendance, canFollowUp: scope.canFollowUp, locked: user.mustChangePassword, overdue, unassigned, hasAssigned: myPeopleForFull }} />}
        <div className="min-w-0 flex-1">
          <main className={`mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8 ${showBar ? "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-8" : ""}`}>{children}</main>
        </div>
      </body>
    </html>
  );
}
