import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import type { AvailabilityStatus } from "./domain";

export type Availability = {
  status: AvailabilityStatus;
  /** End date of the current loan (on_loan / overdue). */
  until?: string;
  /** Start date of the next approved loan, if one is booked. */
  nextBookedFrom?: string;
};

/** Approved (= not yet returned) loans of a tool. Bounded: a tool has few at a time. */
export async function getApprovedLoans(
  ctx: QueryCtx,
  toolId: Id<"tools">,
): Promise<Doc<"loans">[]> {
  return await ctx.db
    .query("loans")
    .withIndex("by_toolId_and_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .take(50);
}

/**
 * Availability on `today` (a "YYYY-MM-DD" passed in by the caller: queries must
 * not read the clock). An approved loan that has started and is not returned
 * makes the tool unavailable; it is overdue once its end date has passed.
 */
export function computeAvailability(approvedLoans: Doc<"loans">[], today: string): Availability {
  const byStart = [...approvedLoans].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const current = byStart.find((loan) => loan.startDate <= today);
  const next = byStart.find((loan) => loan.startDate > today);
  if (current) {
    return {
      status: current.endDate < today ? "overdue" : "on_loan",
      until: current.endDate,
      nextBookedFrom: next?.startDate,
    };
  }
  return { status: "available", nextBookedFrom: next?.startDate };
}
