import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mockClient } from "./mock-client";
import { isDemoMode, serviceRoleKey, supabaseAnonKey, supabaseUrl } from "./env";

/** The logged-in browser's own Supabase session (cookies). Real mode only. */
export async function createSessionClient() {
  const store = await cookies();
  return createServerClient(supabaseUrl!, supabaseAnonKey!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* called from a Server Component: the proxy refreshes the session instead */ }
      },
    },
  });
}

let admin: SupabaseClient | null = null;

/**
 * Server-only client with the service role key: it bypasses row-level security. Since the database was locked down, this is the
 * client for ALL data (lib/db.ts returns it) as well as logins and the Supabase Auth admin API. The role and scope checks in
 * lib/auth.ts and lib/scope.ts decide who may do what before any query runs. In demo mode it is the in-memory store.
 */
export function getAdminDb(): SupabaseClient {
  if (isDemoMode) return mockClient;
  if (!serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set on the server. Add it to .env.local (never expose it to the browser).");
  return (admin ??= createClient(supabaseUrl!, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } }));
}
