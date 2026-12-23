const SRI_LANKA_TIME_ZONE = "Asia/Colombo";

/**
 * Formats an ISO timestamp in Sri Lanka Standard Time (Asia/Colombo, UTC+5:30).
 * Always sets `timeZone` explicitly so Vercel (UTC) Server Components never
 * display shifted timestamps.
 */
export function formatSLDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat("en-LK", {
    timeZone: SRI_LANKA_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Formats an ISO timestamp as a date in Sri Lanka Standard Time (Asia/Colombo).
 */
export function formatSLDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  return new Intl.DateTimeFormat("en-LK", {
    timeZone: SRI_LANKA_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Sri Lanka Standard Time
 * (Asia/Colombo, UTC+5:30) for HTML `<input type="date">` defaults.
 */
export function getTodaySLDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SRI_LANKA_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}
