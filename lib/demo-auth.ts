import type { AppUser, Snapshot } from "./types";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, uid } from "./seed";

// Demo mode only (no Supabase keys): logins live in memory next to the demo data and reset when the server restarts.

export type DemoCred = { id: string; email: string; password: string; lastLogin: string | null };
const g = globalThis as unknown as { __demoCreds?: Map<string, DemoCred> };

export const demoUserId = (i: number) => uid("au", i + 1);

/** Email and password of every demo login, keyed by lower-case email. */
export function demoCreds(): Map<string, DemoCred> {
  g.__demoCreds ??= new Map(DEMO_ACCOUNTS.map((a, i) => [a.email, { id: demoUserId(i), email: a.email, password: DEMO_PASSWORD, lastLogin: null }]));
  return g.__demoCreds;
}

export const demoCredById = (id: string) => [...demoCreds().values()].find((c) => c.id === id) ?? null;

/** app_users rows for the demo accounts, linked to the seeded people through their email. */
export function demoAppUsers(s: Snapshot): AppUser[] {
  return DEMO_ACCOUNTS.flatMap((a, i) => {
    const person = s.people.find((p) => p.email === a.email);
    return person ? [{ id: demoUserId(i), person_id: person.id, role: a.role, active: true, must_change_password: false, created_at: new Date().toISOString() }] : [];
  });
}
