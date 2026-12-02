// Environment, read in one place. Only the two NEXT_PUBLIC_ values may ever reach the browser.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
/** Server only. Never prefix this with NEXT_PUBLIC_ and never import it from a client component. */
export const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** No Supabase keys: the app runs on in-memory demo data with mock logins. */
export const isDemoMode = !(supabaseUrl && supabaseAnonKey);
