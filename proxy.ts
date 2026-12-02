import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isDemoMode, supabaseAnonKey, supabaseUrl } from "@/lib/env";
import { DEMO_COOKIE, verifyDemoSession } from "@/lib/demo-session";

// Proxy (the renamed middleware): a quick, optimistic gate. Anyone without a session is sent to /login before a page renders.
// It is NOT the security boundary: every page, server action and route handler checks the session and role again in lib/auth.ts.

const PUBLIC = ["/login", "/forgot-password", "/reset-password"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC.includes(pathname);
  const toLogin = () => NextResponse.redirect(new URL("/login", request.url));

  if (isDemoMode) {
    const signedIn = !!verifyDemoSession(request.cookies.get(DEMO_COOKIE)?.value);
    return signedIn || isPublic ? NextResponse.next() : toLogin();
  }

  // Supabase: read the session from the cookies and refresh it when it is close to expiring.
  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl!, supabaseAnonKey!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  return data?.claims || isPublic ? response : toLogin();
}

export const config = {
  // Everything except Next internals and static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
