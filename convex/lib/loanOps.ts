import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { enqueueNotification } from "../automation/outbox";
import { audit } from "./audit";
import { rangesOverlap } from "./dates";

/**
 * Declines a tool's pending requests (optionally only those overlapping a date
 * range) and notifies each borrower. Used when a request is approved, when an
 * owner deletes a listing, and when an admin removes one.
 */
export async function autoDeclinePendingRequests(
  ctx: MutationCtx,
  args: {
    toolId: Id<"tools">;
    reason: string;
    actor: Doc<"users">;
    overlapping?: { startDate: string; endDate: string };
    exceptLoanId?: Id<"loans">;
  },
): Promise<number> {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_toolId_and_status", (q) => q.eq("toolId", args.toolId).eq("status", "pending"))
    .take(100);
  const now = Date.now();
  let declined = 0;
  for (const loan of pending) {
    if (loan._id === args.exceptLoanId) continue;
    if (args.overlapping && !rangesOverlap(loan, args.overlapping)) continue;
    await ctx.db.patch("loans", loan._id, {
      status: "declined",
      declineReason: args.reason,
      decidedAt: now,
    });
    await audit(ctx, args.actor, "loan.auto_declined", { table: "loans", id: loan._id }, args.reason);
    await enqueueNotification(ctx, {
      loanId: loan._id,
      type: "request.declined",
      recipientId: loan.borrowerId,
      detail: args.reason,
    });
    declined++;
  }
  return declined;
}
