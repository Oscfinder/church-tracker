const DAY = 86400000;
const parse = (iso: string) => new Date(iso.slice(0, 10) + "T00:00:00Z");

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
}
export function addDays(iso: string, n: number): string {
  return new Date(parse(iso).getTime() + n * DAY).toISOString().slice(0, 10);
}
/** The date n calendar months later (YYYY-MM-DD). A day that does not exist there (31 Aug + 6 months) becomes the last day of that month. */
export function addMonths(iso: string, n: number): string {
  const d = parse(iso);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
}
export function diffDays(a: string, b: string): number {
  return Math.round((parse(a).getTime() - parse(b).getTime()) / DAY);
}
export function lastSundayOnOrBefore(iso: string): string {
  return addDays(iso, -parse(iso).getUTCDay());
}
export function fmtShort(iso: string): string {
  return parse(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
/** "25 Nov 2026, 14:05" in Lagos time, for a full timestamp. */
export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Lagos" });
}
export function fmtLong(iso: string): string {
  return parse(iso).toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}
