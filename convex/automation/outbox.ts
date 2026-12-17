import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { NotificationEventType } from "../lib/domain";
import { newNonce } from "../lib/signing";
import { notificationPool } from "./pool";

/**
 * Transactional outbox: called from inside the mutation that changes a loan.
 * The event row and the delivery job are written in the same transaction as
 * the state change, so a notification is scheduled if and only if the change
 * commits. Delivery itself happens asynchronously (see ./delivery.ts).
 */
export async function enqueueNotification(
  ctx: MutationCtx,
  args: {
    loanId: Id<"loans">;
    type: NotificationEventType;
    recipientId: Id<"users">;
    /** Optional non-personal context shown to the recipient, e.g. a decline reason. */
    detail?: string;
  },
): Promise<Id<"automationEvents">> {
  const eventId = await ctx.db.insert("automationEvents", {
    kind: "notification",
    type: args.type,
    // Opaque public identifier sent to n8n; n8n dedupes and reports back on it.
    idempotencyKey: `evt_${newNonce()}`,
    loanId: args.loanId,
    recipientId: args.recipientId,
    status: "queued",
    attempts: 0,
    detail: args.detail,
    updatedAt: Date.now(),
  });
  await notificationPool.enqueueAction(
    ctx,
    internal.automation.delivery.deliver,
    { eventId },
    {
      onComplete: internal.automation.delivery.onDeliveryComplete,
      context: { eventId },
    },
  );
  return eventId;
}
