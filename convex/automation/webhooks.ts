import { validate } from "convex-helpers/validators";
import { v, type Infer, type Validator } from "convex/values";
import { internal } from "../_generated/api";
import { env, httpAction, type ActionCtx } from "../_generated/server";
import { daysBetween, isIsoDate, utcDate } from "../lib/dates";
import { SIGNATURE_HEADER, SIGNATURE_TOLERANCE_MS } from "../lib/domain";
import { verifyBody } from "../lib/signing";

/**
 * Signed endpoints called by n8n. Each request must:
 *  1. carry a valid HMAC of the raw body (checked before the body is parsed),
 *  2. have a `type` matching the endpoint (a body signed for one endpoint
 *     cannot be replayed against another),
 *  3. be fresh (`sentAt` within ±5 minutes).
 * Write-backs are idempotent by business key (eventId, reminderKey, execution
 * id), so a replay inside the window converges to the same state and n8n's
 * node-level retries (which resend the identical signed body) succeed. The one
 * read, the overdue-loans query, additionally requires a never-seen `nonce`,
 * because replaying it would return personal data.
 * Responses never echo internal details.
 */

const MAX_BODY_BYTES = 64 * 1024;
const NONCE_RE = /^[A-Za-z0-9_-]{16,128}$/;

const vOptionalText = v.optional(v.union(v.string(), v.null()));
const vResultStatus = v.union(v.literal("sent"), v.literal("failed"));

const vNotificationResultBody = v.object({
  type: v.literal("notification.result"),
  sentAt: v.number(),
  nonce: v.string(),
  eventId: v.string(),
  status: vResultStatus,
  error: vOptionalText,
  executionId: vOptionalText,
});

const vOverdueQueryBody = v.object({
  type: v.literal("overdue.query"),
  sentAt: v.number(),
  nonce: v.string(),
  asOf: v.string(),
});

const vReminderResultBody = v.object({
  type: v.literal("reminder.result"),
  sentAt: v.number(),
  nonce: v.string(),
  reminderKey: v.string(),
  loanId: v.string(),
  status: vResultStatus,
  error: vOptionalText,
  executionId: vOptionalText,
});

const vFailureBody = v.object({
  type: v.literal("automation.failure"),
  sentAt: v.number(),
  nonce: v.string(),
  workflowName: v.string(),
  workflowId: vOptionalText,
  executionId: vOptionalText,
  executionUrl: vOptionalText,
  lastNode: vOptionalText,
  message: v.string(),
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const orUndefined = (value: string | null | undefined) => value ?? undefined;

type SignedResult<T> = { ok: true; body: T } | { ok: false; response: Response };

async function readSignedRequest<V extends Validator<Record<string, unknown>, "required", string>>(
  ctx: ActionCtx,
  request: Request,
  validator: V,
  { singleUseNonce }: { singleUseNonce: boolean },
): Promise<SignedResult<Infer<V>>> {
  const fail = (status: number, error: string) => ({
    ok: false as const,
    response: json(status, { error }),
  });

  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) return fail(413, "payload_too_large");
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return fail(413, "payload_too_large");

  const signatureOk = await verifyBody(
    env.N8N_TO_CONVEX_SIGNING_SECRET,
    raw,
    request.headers.get(SIGNATURE_HEADER),
  );
  if (!signatureOk) return fail(401, "invalid_signature");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail(400, "invalid_json");
  }
  if (!validate(validator, parsed)) return fail(400, "invalid_payload");
  const body = parsed as Infer<V> & { sentAt: number; nonce: string };

  if (Math.abs(Date.now() - body.sentAt) > SIGNATURE_TOLERANCE_MS) return fail(401, "stale_request");
  if (!NONCE_RE.test(body.nonce)) return fail(400, "invalid_nonce");
  if (singleUseNonce) {
    const fresh = await ctx.runMutation(internal.automation.records.consumeNonce, {
      nonce: body.nonce,
      expiresAt: body.sentAt + 2 * SIGNATURE_TOLERANCE_MS,
    });
    if (!fresh) return fail(409, "replayed_request");
  }

  return { ok: true, body };
}

/** Workflow A reports whether the notification email went out. */
export const notificationResult = httpAction(async (ctx, request) => {
  const parsed = await readSignedRequest(ctx, request, vNotificationResultBody, { singleUseNonce: false });
  if (!parsed.ok) return parsed.response;
  const { eventId, status, error, executionId } = parsed.body;
  const result = await ctx.runMutation(internal.automation.records.recordNotificationResult, {
    eventId,
    status,
    error: orUndefined(error),
    executionId: orUndefined(executionId),
  });
  if (!result.found) return json(404, { error: "unknown_event" });
  return json(200, { ok: true, duplicate: result.duplicate });
});

/** Workflow B fetches the loans that need a reminder today. */
export const overdueLoans = httpAction(async (ctx, request) => {
  const parsed = await readSignedRequest(ctx, request, vOverdueQueryBody, { singleUseNonce: true });
  if (!parsed.ok) return parsed.response;
  const { asOf } = parsed.body;
  // n8n sends its local date; allow ±1 day of skew against UTC, nothing more.
  if (!isIsoDate(asOf) || Math.abs(daysBetween(utcDate(Date.now()), asOf)) > 1) {
    return json(400, { error: "invalid_as_of" });
  }
  const loans = await ctx.runQuery(internal.automation.records.listOverdueForReminders, { asOf });
  return json(200, { asOf, count: loans.length, loans });
});

/** Workflow B writes back each reminder outcome (idempotent per loan per day). */
export const reminderResult = httpAction(async (ctx, request) => {
  const parsed = await readSignedRequest(ctx, request, vReminderResultBody, { singleUseNonce: false });
  if (!parsed.ok) return parsed.response;
  const { reminderKey, loanId, status, error, executionId } = parsed.body;
  const result = await ctx.runMutation(internal.automation.records.recordReminderResult, {
    reminderKey,
    loanId,
    status,
    error: orUndefined(error),
    executionId: orUndefined(executionId),
  });
  if (!result.ok) return json(400, { error: "unknown_reminder" });
  return json(200, { ok: true, duplicate: result.duplicate });
});

/** Workflow C (error workflow) records failed executions so they are visible in the app. */
export const automationFailure = httpAction(async (ctx, request) => {
  const parsed = await readSignedRequest(ctx, request, vFailureBody, { singleUseNonce: false });
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  const result = await ctx.runMutation(internal.automation.records.recordAutomationFailure, {
    workflowName: body.workflowName,
    workflowId: orUndefined(body.workflowId),
    executionId: orUndefined(body.executionId),
    executionUrl: orUndefined(body.executionUrl),
    lastNode: orUndefined(body.lastNode),
    message: body.message,
    occurredAt: body.sentAt,
  });
  return json(200, { ok: true, duplicate: result.duplicate });
});

/** Unauthenticated liveness probe for setup troubleshooting. Reveals nothing. */
export const health = httpAction(async () => json(200, { ok: true }));
