import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { signBody, verifyBody } from "./lib/signing";
import { TEST_ENV, createTool, createUser, inDays, setupTest, today, type TestConvex } from "./test.setup";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const nonce = () => crypto.randomUUID().replaceAll("-", "");

/** POSTs a body signed like n8n does (HMAC of the exact raw bytes). */
async function signedPost(
  t: TestConvex,
  path: string,
  body: Record<string, unknown>,
  opts: { secret?: string; signature?: string } = {},
) {
  const raw = JSON.stringify(body);
  const signature = opts.signature ?? (await signBody(opts.secret ?? TEST_ENV.N8N_TO_CONVEX_SIGNING_SECRET, raw));
  return await t.fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-lendloop-signature": signature },
    body: raw,
  });
}

async function overdueLoan(t: TestConvex) {
  const owner = await createUser(t, { name: "Alex Rivera", email: "alex@example.com" });
  const borrower = await createUser(t, { name: "Sam Chen", email: "sam@example.com" });
  const toolId = await createTool(t, owner.id, "Camping tent");
  const loanId = await t.run((ctx) =>
    ctx.db.insert("loans", {
      toolId,
      ownerId: owner.id,
      borrowerId: borrower.id,
      startDate: inDays(-6),
      endDate: inDays(-2),
      status: "approved",
    }),
  );
  return { owner, borrower, toolId, loanId };
}

describe("signed n8n -> Convex endpoints", () => {
  test("reject a bad signature, a stale request, a replay and a body signed for another endpoint", async () => {
    const t = setupTest();
    const body = { type: "overdue.query", sentAt: Date.now(), nonce: nonce(), asOf: today() };

    const forged = await signedPost(t, "/automation/overdue-loans", body, { secret: "x".repeat(64) });
    expect(forged.status).toBe(401);
    const malformed = await signedPost(t, "/automation/overdue-loans", body, { signature: "sha256=abc" });
    expect(malformed.status).toBe(401);

    const stale = await signedPost(t, "/automation/overdue-loans", {
      ...body,
      nonce: nonce(),
      sentAt: Date.now() - 10 * 60 * 1000,
    });
    expect(stale.status).toBe(401);
    expect(await stale.json()).toEqual({ error: "stale_request" });

    const fresh = { ...body, nonce: nonce() };
    expect((await signedPost(t, "/automation/overdue-loans", fresh)).status).toBe(200);
    const replay = await signedPost(t, "/automation/overdue-loans", fresh);
    expect(replay.status).toBe(409);

    // Correctly signed, but meant for a different endpoint.
    const wrongType = await signedPost(t, "/automation/reminders", { ...body, nonce: nonce() });
    expect(wrongType.status).toBe(400);
  });

  test("overdue query returns only what the reminder needs", async () => {
    const t = setupTest();
    const { loanId } = await overdueLoan(t);
    const res = await signedPost(t, "/automation/overdue-loans", {
      type: "overdue.query",
      sentAt: Date.now(),
      nonce: nonce(),
      asOf: today(),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.count).toBe(1);
    expect(data.loans[0]).toEqual({
      loanId,
      reminderKey: `reminder:${loanId}:${today()}`,
      recipient: { email: "sam@example.com", firstName: "Sam" },
      lender: { firstName: "Alex" },
      tool: { name: "Camping tent" },
      dueDate: inDays(-2),
      daysOverdue: 2,
      actionUrl: "http://localhost:3000/my/requests",
    });
  });

  test("reminder write-backs are idempotent and stop same-day re-sends", async () => {
    const t = setupTest();
    const { loanId } = await overdueLoan(t);
    const reminderKey = `reminder:${loanId}:${today()}`;
    const result = () => ({
      type: "reminder.result",
      sentAt: Date.now(),
      nonce: nonce(),
      reminderKey,
      loanId,
      status: "sent",
      error: null,
      executionId: "42",
    });

    const first = await signedPost(t, "/automation/reminders", result());
    expect(await first.json()).toEqual({ ok: true, duplicate: false });
    const retry = await signedPost(t, "/automation/reminders", result());
    expect(await retry.json()).toEqual({ ok: true, duplicate: true });

    const events = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", reminderKey)).collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "reminder", status: "sent" });

    // Running the daily workflow again today finds nothing left to send.
    const again = await signedPost(t, "/automation/overdue-loans", {
      type: "overdue.query",
      sentAt: Date.now(),
      nonce: nonce(),
      asOf: today(),
    });
    expect((await again.json()).count).toBe(0);
  });

  test("n8n retries of an identical signed write-back succeed (idempotent, no nonce burn)", async () => {
    const t = setupTest();
    const { loanId } = await overdueLoan(t);
    const body = {
      type: "reminder.result",
      sentAt: Date.now(),
      nonce: nonce(),
      reminderKey: `reminder:${loanId}:${today()}`,
      loanId,
      status: "sent",
      error: null,
      executionId: "5",
    };
    // n8n's retryOnFail resends the exact same bytes (same nonce, same signature).
    expect(await (await signedPost(t, "/automation/reminders", body)).json()).toEqual({ ok: true, duplicate: false });
    expect(await (await signedPost(t, "/automation/reminders", body)).json()).toEqual({ ok: true, duplicate: true });
  });

  test("a failed reminder can later succeed, and mismatched keys are refused", async () => {
    const t = setupTest();
    const { loanId } = await overdueLoan(t);
    const reminderKey = `reminder:${loanId}:${today()}`;
    const post = (status: string, key = reminderKey) =>
      signedPost(t, "/automation/reminders", {
        type: "reminder.result",
        sentAt: Date.now(),
        nonce: nonce(),
        reminderKey: key,
        loanId,
        status,
        error: status === "failed" ? "SMTP timeout" : null,
        executionId: null,
      });
    await post("failed");
    await post("sent");
    const event = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", reminderKey)).unique(),
    );
    expect(event).toMatchObject({ status: "sent", attempts: 2 });

    const mismatched = await post("sent", `reminder:${loanId}:2001-01-01`);
    expect(mismatched.status).toBe(400);
  });

  test("failures reported by the error workflow are recorded once", async () => {
    const t = setupTest();
    const failure = () => ({
      type: "automation.failure",
      sentAt: Date.now(),
      nonce: nonce(),
      workflowName: "LendLoop – Overdue reminders",
      workflowId: "lendloopRemind01",
      executionId: "77",
      executionUrl: "http://localhost:5678/workflow/lendloopRemind01/executions/77",
      lastNode: "Fetch overdue loans",
      message: "connect ECONNREFUSED",
    });
    expect(await (await signedPost(t, "/automation/failures", failure())).json()).toEqual({ ok: true, duplicate: false });
    expect(await (await signedPost(t, "/automation/failures", failure())).json()).toEqual({ ok: true, duplicate: true });
    const failures = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_kind_and_status", (q) => q.eq("kind", "failure")).collect(),
    );
    expect(failures).toHaveLength(1);
    expect(failures[0].detail).toBe('Failed at node "Fetch overdue loans"');
  });
});

describe("Convex -> n8n delivery (transactional outbox)", () => {
  async function requestLoan(t: TestConvex) {
    const owner = await createUser(t, { name: "Alex Rivera", email: "alex@example.com" });
    const borrower = await createUser(t, { name: "Sam Chen", email: "sam@example.com" });
    const toolId = await createTool(t, owner.id);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) });
    const event = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_loanId", (q) => q.eq("loanId", loanId)).unique(),
    );
    return { loanId, eventId: event!._id as Id<"automationEvents">, idempotencyKey: event!.idempotencyKey };
  }

  test("signs the minimal payload and marks the event dispatched on 202", async () => {
    vi.useFakeTimers();
    const t = setupTest();
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response("{}", { status: 202 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { eventId, idempotencyKey } = await requestLoan(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(TEST_ENV.N8N_NOTIFY_WEBHOOK_URL);
    const raw = init.body as string;
    const headers = init.headers as Record<string, string>;
    expect(await verifyBody(TEST_ENV.CONVEX_TO_N8N_SIGNING_SECRET, raw, headers["x-lendloop-signature"])).toBe(true);

    const payload = JSON.parse(raw);
    expect(Object.keys(payload).sort()).toEqual(
      ["actionUrl", "counterpart", "eventId", "eventType", "loan", "nonce", "recipient", "sentAt", "tool", "type", "version"].sort(),
    );
    expect(payload).toMatchObject({
      type: "lendloop.notification",
      eventId: idempotencyKey,
      eventType: "request.created",
      recipient: { email: "alex@example.com", firstName: "Alex" },
      counterpart: { firstName: "Sam" },
      tool: { name: "Cordless drill" },
      actionUrl: "http://localhost:3000/incoming",
    });

    const event = await t.run((ctx) => ctx.db.get("automationEvents", eventId));
    expect(event).toMatchObject({ status: "dispatched", attempts: 1 });
  });

  test("retries transient failures with backoff", async () => {
    vi.useFakeTimers();
    const t = setupTest();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response("{}", { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    const { eventId } = await requestLoan(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await t.run((ctx) => ctx.db.get("automationEvents", eventId))).toMatchObject({
      status: "dispatched",
      attempts: 2,
    });
  });

  test("a rejected signature fails the event visibly, without retry storms", async () => {
    vi.useFakeTimers();
    const t = setupTest();
    const fetchMock = vi.fn(async () => new Response('{"error":"invalid_signature"}', { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    const { eventId } = await requestLoan(t);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const event = await t.run((ctx) => ctx.db.get("automationEvents", eventId));
    expect(event?.status).toBe("failed");
    expect(event?.lastError).toMatch(/HTTP 401/);
  });

  test("n8n reports the email outcome back; 'sent' is never downgraded", async () => {
    const t = setupTest();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 202 })));
    const { eventId, idempotencyKey } = await requestLoan(t);
    const report = (status: string) =>
      signedPost(t, "/automation/notifications/result", {
        type: "notification.result",
        sentAt: Date.now(),
        nonce: nonce(),
        eventId: idempotencyKey,
        status,
        error: status === "failed" ? "SMTP down" : null,
        executionId: "9",
      });

    expect((await report("sent")).status).toBe(200);
    expect(await (await report("failed")).json()).toEqual({ ok: true, duplicate: true });
    expect((await t.run((ctx) => ctx.db.get("automationEvents", eventId)))?.status).toBe("sent");

    const unknown = await signedPost(t, "/automation/notifications/result", {
      type: "notification.result",
      sentAt: Date.now(),
      nonce: nonce(),
      eventId: "evt_unknown",
      status: "sent",
      error: null,
      executionId: null,
    });
    expect(unknown.status).toBe(404);
  });
});

describe("activity shown on loans", () => {
  test("reminders appear in both parties' loan activity", async () => {
    const t = setupTest();
    const { owner, borrower, loanId } = await overdueLoan(t);
    await signedPost(t, "/automation/reminders", {
      type: "reminder.result",
      sentAt: Date.now(),
      nonce: nonce(),
      reminderKey: `reminder:${loanId}:${today()}`,
      loanId,
      status: "sent",
      error: null,
      executionId: "1",
    });
    const [borrowerView] = await borrower.as.query(api.loans.myRequests, { today: today() });
    const [ownerView] = await owner.as.query(api.loans.incoming, { today: today() });
    for (const view of [borrowerView, ownerView]) {
      expect(view.activity).toEqual([expect.objectContaining({ kind: "reminder", status: "sent" })]);
    }
  });
});
