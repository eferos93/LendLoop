import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { createTool, createUser, inDays, setupTest, today, type TestConvex } from "./test.setup";

afterEach(() => {
  vi.unstubAllEnvs();
});

async function scenario(t: TestConvex) {
  const owner = await createUser(t, { name: "Alex Rivera", email: "alex@example.com" });
  const borrower = await createUser(t, { name: "Sam Chen", email: "sam@example.com" });
  const other = await createUser(t, { name: "Kim Lee", email: "kim@example.com" });
  const toolId = await createTool(t, owner.id);
  return { owner, borrower, other, toolId };
}

describe("requesting", () => {
  test("validates dates and ownership", async () => {
    const t = setupTest();
    const { owner, borrower, toolId } = await scenario(t);

    await expect(
      owner.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) }),
    ).rejects.toThrow(/your own tool/);
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(3), endDate: inDays(1) }),
    ).rejects.toThrow(/end date/);
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(40) }),
    ).rejects.toThrow(/at most 30 days/);
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(-5), endDate: inDays(1) }),
    ).rejects.toThrow(/past/);
    await expect(
      borrower.as.mutation(api.loans.request, { toolId, startDate: "tomorrow", endDate: inDays(1) }),
    ).rejects.toThrow(/valid date/);
  });

  test("writes the request and a queued notification for the owner in one transaction", async () => {
    const t = setupTest();
    const { owner, borrower, toolId } = await scenario(t);
    const loanId = await borrower.as.mutation(api.loans.request, {
      toolId,
      startDate: inDays(1),
      endDate: inDays(2),
      message: "For a shelf",
    });

    const events = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_loanId", (q) => q.eq("loanId", loanId)).collect(),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "notification",
      type: "request.created",
      recipientId: owner.id,
      status: "queued",
    });
    expect(events[0].idempotencyKey).toMatch(/^evt_[a-f0-9]{32}$/);
  });

  test("rejects dates overlapping an approved loan", async () => {
    const t = setupTest();
    const { owner, borrower, other, toolId } = await scenario(t);
    const first = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(3) });
    await owner.as.mutation(api.loans.approve, { loanId: first });
    await expect(
      other.as.mutation(api.loans.request, { toolId, startDate: inDays(3), endDate: inDays(5) }),
    ).rejects.toThrow(/already booked/);
    // Adjacent dates are fine.
    await other.as.mutation(api.loans.request, { toolId, startDate: inDays(4), endDate: inDays(5) });
  });
});

describe("deciding (owner only)", () => {
  test("only the owner can approve, decline or mark returned", async () => {
    const t = setupTest();
    const { owner, borrower, other, toolId } = await scenario(t);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) });

    await expect(borrower.as.mutation(api.loans.approve, { loanId })).rejects.toThrow(/owner/);
    await expect(other.as.mutation(api.loans.approve, { loanId })).rejects.toThrow(/owner/);
    await expect(other.as.mutation(api.loans.decline, { loanId })).rejects.toThrow(/owner/);

    await owner.as.mutation(api.loans.approve, { loanId });
    await expect(borrower.as.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(/owner/);
    await owner.as.mutation(api.loans.markReturned, { loanId });

    const loan = await t.run((ctx) => ctx.db.get("loans", loanId));
    expect(loan?.status).toBe("returned");
    await expect(owner.as.mutation(api.loans.approve, { loanId })).rejects.toThrow(/no longer pending/);
  });

  test("approving auto-declines overlapping pending requests and notifies everyone", async () => {
    const t = setupTest();
    const { owner, borrower, other, toolId } = await scenario(t);
    const winner = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(3) });
    const overlapping = await other.as.mutation(api.loans.request, { toolId, startDate: inDays(2), endDate: inDays(4) });
    const later = await other.as.mutation(api.loans.request, { toolId, startDate: inDays(10), endDate: inDays(11) });

    await owner.as.mutation(api.loans.approve, { loanId: winner });

    const statuses = await t.run(async (ctx) =>
      Promise.all([winner, overlapping, later].map(async (id) => (await ctx.db.get("loans", id))?.status)),
    );
    expect(statuses).toEqual(["approved", "declined", "pending"]);

    const declinedNotice = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_loanId", (q) => q.eq("loanId", overlapping)).collect(),
    );
    expect(declinedNotice.map((e) => e.type)).toContain("request.declined");
    expect(declinedNotice.find((e) => e.type === "request.declined")?.recipientId).toBe(other.id);
  });

  test("decline reasons reach the borrower's notification", async () => {
    const t = setupTest();
    const { owner, borrower, toolId } = await scenario(t);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) });
    await owner.as.mutation(api.loans.decline, { loanId, reason: "I need it that weekend." });
    const events = await t.run((ctx) =>
      ctx.db.query("automationEvents").withIndex("by_loanId", (q) => q.eq("loanId", loanId)).collect(),
    );
    expect(events.find((e) => e.type === "request.declined")?.detail).toBe("I need it that weekend.");
  });
});

describe("cancelling (borrower only)", () => {
  test("borrowers can cancel pending or upcoming loans, owners cannot", async () => {
    const t = setupTest();
    const { owner, borrower, toolId } = await scenario(t);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(5), endDate: inDays(6) });
    await expect(owner.as.mutation(api.loans.cancel, { loanId })).rejects.toThrow(/borrower/);
    await owner.as.mutation(api.loans.approve, { loanId });
    await borrower.as.mutation(api.loans.cancel, { loanId });
    expect((await t.run((ctx) => ctx.db.get("loans", loanId)))?.status).toBe("cancelled");
  });
});

describe("views and privacy", () => {
  test("contact details are shared only while a loan is approved", async () => {
    const t = setupTest();
    const { owner, borrower, toolId } = await scenario(t);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) });

    const [pendingView] = await borrower.as.query(api.loans.myRequests, { today: today() });
    expect(pendingView.counterpart).toEqual({ firstName: "Alex", isTrustedLender: false });

    await owner.as.mutation(api.loans.approve, { loanId });
    const [approvedView] = await borrower.as.query(api.loans.myRequests, { today: today() });
    expect(approvedView.counterpart.email).toBe("alex@example.com");
    const [ownerView] = await owner.as.query(api.loans.incoming, { today: today() });
    expect(ownerView.counterpart.email).toBe("sam@example.com");
  });

  test("users only see their own requests", async () => {
    const t = setupTest();
    const { borrower, other, toolId } = await scenario(t);
    await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) });
    expect(await other.as.query(api.loans.myRequests, { today: today() })).toEqual([]);
    expect(await other.as.query(api.loans.incoming, { today: today() })).toEqual([]);
  });

  test("an approved loan past its end date is overdue", async () => {
    const t = setupTest();
    const { owner, borrower, toolId } = await scenario(t);
    await t.run((ctx) =>
      ctx.db.insert("loans", {
        toolId,
        ownerId: owner.id,
        borrowerId: borrower.id,
        startDate: inDays(-5),
        endDate: inDays(-2),
        status: "approved",
      }),
    );
    const [view] = await owner.as.query(api.loans.incoming, { today: today() });
    expect(view.isOverdue).toBe(true);
  });
});
