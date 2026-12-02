// Environment, read in one place. Only the NEXT_PUBLIC_ values may ever reach the browser.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
/** Server only. Never prefix this with NEXT_PUBLIC_ and never import it from a client component. */
export const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

/**
 * This branch (main) is for real use: there is no demo mode. The in-memory demo data and demo logins live on the `demo` branch.
 * The flag stays (always false) so the shared code paths that check it keep compiling; nothing seeds or uses demo data.
 */
export const isDemoMode: boolean = false;

/**
 * The public address of the app, used for the links in emails (password reset, follow-up links). NEXT_PUBLIC_APP_URL, or on Vercel
 * the production domain Vercel sets itself. Never guessed in production: localhost is only the fallback for local development.
 */
const fromEnv = (process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "")).trim().replace(/\/+$/, "");
export const appUrl = fromEnv || (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");

/** Names of the required variables that are not set. The proxy refuses to serve anything until this is empty. */
export const missingEnv = [
  !supabaseUrl && "NEXT_PUBLIC_SUPABASE_URL",
  !supabaseAnonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
  !appUrl && "NEXT_PUBLIC_APP_URL",
].filter((x): x is string => !!x);
