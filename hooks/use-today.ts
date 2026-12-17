"use client";

import { useSyncExternalStore } from "react";
import { toIsoDate } from "@/lib/dates";

/*
 * The current date/time is read only in the browser. During server rendering
 * these hooks return null, so prerendered HTML never bakes in a clock value
 * (and Next.js Cache Components can prerender the static shell).
 */

const MINUTE = 60_000;

function subscribeMinute(onChange: () => void) {
  const id = setInterval(onChange, MINUTE);
  return () => clearInterval(id);
}

const getServerSnapshot = () => null;

/** Today's local date as "YYYY-MM-DD", or null while server rendering. */
export function useToday(): string | null {
  return useSyncExternalStore(subscribeMinute, () => toIsoDate(new Date()), getServerSnapshot);
}

/** Current time rounded to the minute, or null while server rendering. */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / MINUTE) * MINUTE,
    getServerSnapshot,
  );
}
