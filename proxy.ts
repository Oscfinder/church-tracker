import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isDemoMode, missingEnv, supabaseAnonKey, supabaseUrl } from "@/lib/env";
import { DEMO_COOKIE, verifyDemoSession } from "@/lib/demo-session";
import { PUBLIC_PATHS } from "@/lib/public-paths";

// Proxy (the renamed middleware): a quick, optimistic gate. Anyone without a session is sent to /login before a page renders.
// It is NOT the security boundary: every page, server action and route handler checks the session and role again in lib/auth.ts.

const PUBLIC = PUBLIC_PATHS;

export async function proxy(request: NextRequest) {
  // A half-configured server must not limp on (or fall back to anything fake): say exactly what is missing.
  if (missingEnv.length) {
    return new NextResponse(`Church Growth Tracker is not configured. Set these environment variables and redeploy: ${missingEnv.join(", ")}`, { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC.includes(pathname);
  // The layout cannot see the address, so the proxy passes the path on (the layout uses it to keep the sidebar off the sign-in pages).
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);
  const toLogin = () => NextResponse.redirect(new URL("/login", request.url));

  if (isDemoMode) {
    const signedIn = !!verifyDemoSession(request.cookies.get(DEMO_COOKIE)?.value);
    return signedIn || isPublic ? NextResponse.next({ request: { headers: requestHeaders } }) : toLogin();
  }

  // Supabase: read the session from the cookies and refresh it when it is close to expiring.
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  const supabase = createServerClient(supabaseUrl!, supabaseAnonKey!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: requestHeaders } });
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
