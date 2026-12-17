import { NonRetryableError, vOnCompleteArgs } from "@convex-dev/workpool";
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { env, internalAction, internalMutation } from "../_generated/server";
import { firstName } from "../lib/auth";
import { SIGNATURE_HEADER } from "../lib/domain";
import { newNonce, signBody } from "../lib/signing";
import { vNotificationEventType } from "../lib/validators";

/**
 * The contract between Convex and n8n workflow A. Data minimisation: only what
 * the email needs (recipient address + first names, tool name, dates). No
 * internal IDs besides the opaque event id, no phone numbers, no last names.
 */
export const vNotificationPayload = v.object({
  type: v.literal("lendloop.notification"),
  version: v.literal(1),
  eventId: v.string(),
  eventType: vNotificationEventType,
  recipient: v.object({ email: v.string(), firstName: v.string() }),
  counterpart: v.object({ firstName: v.string() }),
  tool: v.object({ name: v.string() }),
  loan: v.object({ startDate: v.string(), endDate: v.string() }),
  reason: v.optional(v.string()),
  actionUrl: v.string(),
});
export type NotificationPayload = Infer<typeof vNotificationPayload>;

/**
 * Counts the attempt and assembles the payload from current data in a single
 * transaction. Returns null when the event (or what it refers to) is gone.
 */
export const beginDeliveryAttempt = internalMutation({
  args: { eventId: v.id("automationEvents") },
  returns: v.union(v.null(), vNotificationPayload),
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get("automationEvents", eventId);
    if (event === null || event.kind !== "notification" || !event.loanId || !event.recipientId) {
      return null;
    }
    if (event.type === "loan.overdue" || event.type === "workflow.error") return null;
    const loan = await ctx.db.get("loans", event.loanId);
    if (loan === null) return null;
    const [tool, recipient] = await Promise.all([
      ctx.db.get("tools", loan.toolId),
      ctx.db.get("users", event.recipientId),
    ]);
    const recipientIsOwner = event.recipientId === loan.ownerId;
    const counterpart = await ctx.db.get("users", recipientIsOwner ? loan.borrowerId : loan.ownerId);
    if (tool === null || recipient === null || counterpart === null) return null;

    await ctx.db.patch("automationEvents", eventId, {
      attempts: event.attempts + 1,
      updatedAt: Date.now(),
    });

    const appUrl = env.APP_URL.replace(/\/+$/, "");
    return {
      type: "lendloop.notification" as const,
      version: 1 as const,
      eventId: event.idempotencyKey,
      eventType: event.type,
      recipient: { email: recipient.email, firstName: firstName(recipient) },
      counterpart: { firstName: firstName(counterpart) },
      tool: { name: tool.name },
      loan: { startDate: loan.startDate, endDate: loan.endDate },
      reason: event.detail,
      actionUrl: `${appUrl}${recipientIsOwner ? "/incoming" : "/my/requests"}`,
    };
  },
});

/** 4xx responses that retrying cannot fix (bad signature, invalid payload, …). */
function isPermanentFailure(status: number): boolean {
  // 404: webhook not published yet; 408/425/429: transient. All retried.
  return status >= 400 && status < 500 && ![404, 408, 425, 429].includes(status);
}

async function postSigned(url: string, body: string, signature: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    return await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [SIGNATURE_HEADER]: signature,
        "user-agent": "LendLoop-Convex/1.0",
      },
      body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Signs the event and POSTs it to n8n. Throwing makes the workpool retry with
 * backoff; NonRetryableError fails the event immediately. Each attempt gets a
 * fresh `sentAt`/`nonce` so retries stay within the receiver's replay window,
 * while the eventId stays the same so n8n can drop duplicates.
 */
export const deliver = internalAction({
  args: { eventId: v.id("automationEvents") },
  returns: v.object({ httpStatus: v.number() }),
  handler: async (ctx, { eventId }) => {
    const payload = await ctx.runMutation(internal.automation.delivery.beginDeliveryAttempt, {
      eventId,
    });
    if (payload === null) {
      throw new NonRetryableError("The event or its loan no longer exists.");
    }
    const body = JSON.stringify({ ...payload, sentAt: Date.now(), nonce: newNonce() });
    const signature = await signBody(env.CONVEX_TO_N8N_SIGNING_SECRET, body);

    let response: Response;
    try {
      response = await postSigned(env.N8N_NOTIFY_WEBHOOK_URL, body, signature);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not reach n8n: ${reason}`);
    }
    if (response.ok) return { httpStatus: response.status };
    if (isPermanentFailure(response.status)) {
      throw new NonRetryableError(`n8n rejected the event (HTTP ${response.status}).`);
    }
    throw new Error(`n8n responded with HTTP ${response.status}.`);
  },
});

/** Called by the workpool once delivery succeeded or finally failed. */
export const onDeliveryComplete = internalMutation({
  args: vOnCompleteArgs(v.object({ eventId: v.id("automationEvents") })),
  returns: v.null(),
  handler: async (ctx, { context, result }) => {
    const event = await ctx.db.get("automationEvents", context.eventId);
    if (event === null) return null;
    const now = Date.now();
    if (result.kind === "success") {
      // n8n may already have reported "sent" (it acknowledges before emailing);
      // never move an event backwards.
      if (event.status === "queued") {
        await ctx.db.patch("automationEvents", event._id, {
          status: "dispatched",
          lastError: undefined,
          updatedAt: now,
        });
      }
      return null;
    }
    if (event.status !== "sent") {
      await ctx.db.patch("automationEvents", event._id, {
        status: "failed",
        lastError: result.kind === "failed" ? result.error.slice(0, 500) : "Delivery was canceled.",
        updatedAt: now,
      });
    }
    return null;
  },
});
