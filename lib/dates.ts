import { differenceInCalendarDays, format, formatDistanceStrict, parseISO } from "date-fns";

/** Local calendar date as "YYYY-MM-DD" (what the user means by "today"). */
export function toIsoDate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/** Parses "YYYY-MM-DD" as a local date (not UTC midnight). */
export function fromIsoDate(value: string): Date {
  return parseISO(value);
}

export function formatDate(value: string): string {
  return format(fromIsoDate(value), "EEE d MMM");
}

export function formatRange(start: string, end: string): string {
  if (start === end) return formatDate(start);
  const a = fromIsoDate(start);
  const b = fromIsoDate(end);
  const sameYear = a.getFullYear() === b.getFullYear();
  return `${format(a, sameYear ? "d MMM" : "d MMM yyyy")} – ${format(b, "d MMM yyyy")}`;
}

/** "2 days ago" style label; `now` comes from useNow() so it is client-only. */
export function timeAgo(timestamp: number, now: number): string {
  if (now - timestamp < 60_000) return "just now";
  return formatDistanceStrict(timestamp, now, { addSuffix: true });
}

export function daysUntil(value: string, today: string): number {
  return differenceInCalendarDays(fromIsoDate(value), fromIsoDate(today));
}
