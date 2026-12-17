import { v } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalMutation, internalQuery } from "../_generated/server";
import { firstName } from "../lib/auth";
import { daysBetween, isIsoDate, utcDate } from "../lib/dates";

/**
 * Internal functions behind the signed n8n -> Convex HTTP endpoints
 * (see ./webhooks.ts). Every write is idempotent: n8n retries, re-runs and
 * replays converge to the same stored state.
 */

const vResultStatus = v.union(v.literal("sent"), v.literal("failed"));
const MAX_ERROR_LENGTH = 500;

// --- replay protection -----------------------------------------------------

/** Records a request nonce; returns false if it was seen before (replay). */
export const consumeNonce = internalMutation({
  args: { nonce: v.string(), expiresAt: v.number() },
  returns: v.boolean(),
  handler: async (ctx, { nonce, expiresAt }) => {
    const seen = await ctx.db
      .query("requestNonces")
      .withIndex("by_nonce", (q) => q.eq("nonce", nonce))
      .unique();
    if (seen !== null) return false;
    await ctx.db.insert("requestNonces", { nonce, expiresAt });
    return true;
  },
});

/** Hourly cron: deletes nonces past the replay window, in bounded batches. */
export const purgeExpiredNonces = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const BATCH = 500;
    const expired = await ctx.db
      .query("requestNonces")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", Date.now()))
      .take(BATCH);
    for (const row of expired) await ctx.db.delete("requestNonces", row._id);
    if (expired.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.automation.records.purgeExpiredNonces, {});
    }
    return null;
  },
});

// --- workflow A: notification results -------------------------------------

export const recordNotificationResult = internalMutation({
  args: {
    eventId: v.string(),
    status: vResultStatus,
    error: v.optional(v.string()),
    executionId: v.optional(v.string()),
  },
  returns: v.object({ found: v.boolean(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", args.eventId))
      .unique();
    if (event === null || event.kind !== "notification") return { found: false, duplicate: false };
    // "sent" is terminal: a late or repeated report never downgrades it.
    if (event.status === "sent") return { found: true, duplicate: true };
    if (
      event.status === args.status &&
      event.n8nExecutionId !== undefined &&
      event.n8nExecutionId === args.executionId
    ) {
      return { found: true, duplicate: true };
    }
    await ctx.db.patch("automationEvents", event._id, {
      status: args.status,
      lastError:
        args.status === "failed"
          ? (args.error ?? "Sending failed.").slice(0, MAX_ERROR_LENGTH)
          : undefined,
      n8nExecutionId: args.executionId,
      updatedAt: Date.now(),
    });
    return { found: true, duplicate: false };
  },
});

// --- workflow B: overdue reminders ----------------------------------------

export function reminderKeyFor(loanId: string, asOf: string): string {
  return `reminder:${loanId}:${asOf}`;
}

const vOverdueLoan = v.object({
  loanId: v.id("loans"),
  reminderKey: v.string(),
  recipient: v.object({ email: v.string(), firstName: v.string() }),
  lender: v.object({ firstName: v.string() }),
  tool: v.object({ name: v.string() }),
  dueDate: v.string(),
  daysOverdue: v.number(),
  actionUrl: v.string(),
});

/**
 * Approved, unreturned loans whose end date is before `asOf`, minus those
 * already reminded successfully for `asOf`, so re-running the daily workflow
 * never emails anyone twice. Returns only what the reminder email needs.
 */
export const listOverdueForReminders = internalQuery({
  args: { asOf: v.string() },
  returns: v.array(vOverdueLoan),
  handler: async (ctx, { asOf }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_and_endDate", (q) => q.eq("status", "approved").lt("endDate", asOf))
      .take(100);
    const appUrl = env.APP_URL.replace(/\/+$/, "");
    const result = [];
    for (const loan of loans) {
      const reminderKey = reminderKeyFor(loan._id, asOf);
      const existing = await ctx.db
        .query("automationEvents")
        .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", reminderKey))
        .unique();
      if (existing?.status === "sent") continue;
      const [borrower, owner, tool] = await Promise.all([
        ctx.db.get("users", loan.borrowerId),
        ctx.db.get("users", loan.ownerId),
        ctx.db.get("tools", loan.toolId),
      ]);
      if (borrower === null || owner === null || tool === null) continue;
      result.push({
        loanId: loan._id,
        reminderKey,
        recipient: { email: borrower.email, firstName: firstName(borrower) },
        lender: { firstName: firstName(owner) },
        tool: { name: tool.name },
        dueDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, asOf),
        actionUrl: `${appUrl}/my/requests`,
      });
    }
    return result;
  },
});

/** Upserts the reminder outcome keyed by reminderKey (one per loan per day). */
export const recordReminderResult = internalMutation({
  args: {
    reminderKey: v.string(),
    loanId: v.string(),
    status: vResultStatus,
    error: v.optional(v.string()),
    executionId: v.optional(v.string()),
  },
  returns: v.object({ ok: v.boolean(), duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const asOf = args.reminderKey.split(":")[2] ?? "";
    if (loanId === null || !isIsoDate(asOf) || args.reminderKey !== reminderKeyFor(loanId, asOf)) {
      return { ok: false, duplicate: false };
    }
    // Only plausible reminders are recorded: for a recent date (±1 day of skew,
    // like the overdue query) and for a loan that was actually overdue then.
    if (Math.abs(daysBetween(utcDate(Date.now()), asOf)) > 1) return { ok: false, duplicate: false };
    const loan = await ctx.db.get("loans", loanId);
    if (loan === null || loan.endDate >= asOf) return { ok: false, duplicate: false };

    const now = Date.now();
    const lastError =
      args.status === "failed"
        ? (args.error ?? "Sending failed.").slice(0, MAX_ERROR_LENGTH)
        : undefined;
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", args.reminderKey))
      .unique();
    if (existing !== null) {
      if (existing.status === "sent") return { ok: true, duplicate: true };
      await ctx.db.patch("automationEvents", existing._id, {
        status: args.status,
        attempts: existing.attempts + 1,
        lastError,
        n8nExecutionId: args.executionId,
        updatedAt: now,
      });
      return { ok: true, duplicate: false };
    }
    await ctx.db.insert("automationEvents", {
      kind: "reminder",
      type: "loan.overdue",
      idempotencyKey: args.reminderKey,
      loanId,
      recipientId: loan.borrowerId,
      status: args.status,
      attempts: 1,
      lastError,
      n8nExecutionId: args.executionId,
      updatedAt: now,
    });
    return { ok: true, duplicate: false };
  },
});

// --- workflow C: error workflow -------------------------------------------

export const recordAutomationFailure = internalMutation({
  args: {
    workflowName: v.string(),
    workflowId: v.optional(v.string()),
    executionId: v.optional(v.string()),
    executionUrl: v.optional(v.string()),
    lastNode: v.optional(v.string()),
    message: v.string(),
    occurredAt: v.number(),
  },
  returns: v.object({ duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    const idempotencyKey = args.executionId
      ? `failure:${args.executionId}`
      : `failure:${args.workflowId ?? "unknown"}:${args.occurredAt}`;
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing !== null) return { duplicate: true };
    await ctx.db.insert("automationEvents", {
      kind: "failure",
      type: "workflow.error",
      idempotencyKey,
      status: "failed",
      attempts: 1,
      lastError: args.message.slice(0, MAX_ERROR_LENGTH),
      n8nExecutionId: args.executionId,
      n8nExecutionUrl: args.executionUrl,
      workflowName: args.workflowName.slice(0, 120),
      detail: args.lastNode ? `Failed at node "${args.lastNode.slice(0, 120)}"` : undefined,
      updatedAt: Date.now(),
    });
    return { duplicate: false };
  },
});
