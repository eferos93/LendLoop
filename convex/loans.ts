import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { enqueueNotification } from "./automation/outbox";
import { audit } from "./lib/audit";
import { firstName, userMutation, userQuery } from "./lib/auth";
import { getApprovedLoans } from "./lib/availability";
import { addDays, rangeLengthInDays, rangesOverlap, utcDate } from "./lib/dates";
import { LIMITS } from "./lib/domain";
import { appError } from "./lib/errors";
import { assertIsoDate, cleanMultiline } from "./lib/input";
import { autoDeclinePendingRequests } from "./lib/loanOps";
import { enforceRateLimit } from "./lib/rateLimits";
import {
  vAutomationKind,
  vAutomationStatus,
  vLoanStatus,
  vToolCategory,
  vToolStatus,
} from "./lib/validators";

/**
 * Loan lifecycle (one row per borrow request):
 *
 *   pending --approve--> approved --markReturned--> returned
 *      |                    |
 *      +--decline--> declined     (owner only)
 *      +--cancel---> cancelled    (borrower: while pending, or approved before it starts)
 *
 * Only the tool owner may approve/decline/mark returned; only the borrower may
 * cancel. Every transition is audited and notifies the other party via n8n.
 */

// --- shared ---------------------------------------------------------------

/** Server "today" with one day of slack so users in any time zone can pick their local today. */
function earliestAllowedStart(): string {
  return addDays(utcDate(Date.now()), -1);
}

function validateRange(startDate: string, endDate: string): void {
  assertIsoDate(startDate, "Start date");
  assertIsoDate(endDate, "End date");
  if (endDate < startDate) throw appError("INVALID_INPUT", "The end date must be after the start date.");
  if (rangeLengthInDays(startDate, endDate) > LIMITS.maxLoanDays) {
    throw appError("INVALID_INPUT", `Loans can last at most ${LIMITS.maxLoanDays} days.`);
  }
  if (startDate < earliestAllowedStart()) {
    throw appError("INVALID_INPUT", "The start date can't be in the past.");
  }
  if (startDate > addDays(utcDate(Date.now()), LIMITS.maxAdvanceDays)) {
    throw appError("INVALID_INPUT", `You can book at most ${LIMITS.maxAdvanceDays} days ahead.`);
  }
}

async function getLoan(ctx: QueryCtx, loanId: Id<"loans">): Promise<Doc<"loans">> {
  const loan = await ctx.db.get("loans", loanId);
  if (loan === null) throw appError("NOT_FOUND", "This request no longer exists.");
  return loan;
}

function assertOwner(loan: Doc<"loans">, user: Doc<"users">): void {
  if (loan.ownerId !== user._id) {
    throw appError("FORBIDDEN", "Only the tool's owner can do that.");
  }
}

function assertBorrower(loan: Doc<"loans">, user: Doc<"users">): void {
  if (loan.borrowerId !== user._id) {
    throw appError("FORBIDDEN", "Only the borrower can do that.");
  }
}

async function transition(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  patch: Partial<Doc<"loans">> & { status: Doc<"loans">["status"] },
): Promise<void> {
  await ctx.db.patch("loans", loan._id, patch);
}

// --- mutations ------------------------------------------------------------

export const request = userMutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  returns: v.id("loans"),
  handler: async (ctx, args) => {
    validateRange(args.startDate, args.endDate);
    const message =
      args.message === undefined
        ? undefined
        : cleanMultiline(args.message, "Message", LIMITS.requestMessageMax) || undefined;

    const tool = await ctx.db.get("tools", args.toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("NOT_FOUND", "This tool is no longer listed.");
    }
    if (tool.ownerId === ctx.user._id) {
      throw appError("INVALID_INPUT", "You can't borrow your own tool.");
    }
    const range = { startDate: args.startDate, endDate: args.endDate };
    const approved = await getApprovedLoans(ctx, tool._id);
    if (approved.some((loan) => rangesOverlap(loan, range))) {
      throw appError("CONFLICT", "Those dates are already booked. Please pick other dates.");
    }
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_toolId_and_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
      .take(100);
    if (pending.some((loan) => loan.borrowerId === ctx.user._id && rangesOverlap(loan, range))) {
      throw appError("CONFLICT", "You already have a pending request for these dates.");
    }

    await enforceRateLimit(ctx, "borrowRequest", ctx.user._id);
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      ownerId: tool.ownerId,
      borrowerId: ctx.user._id,
      startDate: args.startDate,
      endDate: args.endDate,
      message,
      status: "pending",
    });
    await audit(ctx, ctx.user, "loan.requested", { table: "loans", id: loanId });
    await enqueueNotification(ctx, {
      loanId,
      type: "request.created",
      recipientId: tool.ownerId,
    });
    return loanId;
  },
});

export const approve = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertOwner(loan, ctx.user);
    if (loan.status !== "pending") throw appError("CONFLICT", "This request is no longer pending.");
    if (loan.endDate < earliestAllowedStart()) {
      throw appError("CONFLICT", "The requested dates have already passed.");
    }
    const tool = await ctx.db.get("tools", loan.toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("CONFLICT", "This listing is no longer active.");
    }
    const approved = await getApprovedLoans(ctx, loan.toolId);
    if (approved.some((other) => rangesOverlap(other, loan))) {
      throw appError("CONFLICT", "These dates overlap a loan you already approved.");
    }

    await transition(ctx, loan, { status: "approved", decidedAt: Date.now() });
    await audit(ctx, ctx.user, "loan.approved", { table: "loans", id: loanId });
    await enqueueNotification(ctx, {
      loanId,
      type: "request.approved",
      recipientId: loan.borrowerId,
    });
    // Requests for the same days can no longer be satisfied: tell them right away.
    await autoDeclinePendingRequests(ctx, {
      toolId: loan.toolId,
      reason: "Those dates were booked by another neighbour.",
      actor: ctx.user,
      overlapping: loan,
      exceptLoanId: loanId,
    });
    return null;
  },
});

export const decline = userMutation({
  args: { loanId: v.id("loans"), reason: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { loanId, reason }) => {
    const loan = await getLoan(ctx, loanId);
    assertOwner(loan, ctx.user);
    if (loan.status !== "pending") throw appError("CONFLICT", "This request is no longer pending.");
    const cleanReason =
      reason === undefined
        ? undefined
        : cleanMultiline(reason, "Reason", LIMITS.declineReasonMax) || undefined;
    await transition(ctx, loan, {
      status: "declined",
      declineReason: cleanReason,
      decidedAt: Date.now(),
    });
    await audit(ctx, ctx.user, "loan.declined", { table: "loans", id: loanId });
    await enqueueNotification(ctx, {
      loanId,
      type: "request.declined",
      recipientId: loan.borrowerId,
      detail: cleanReason,
    });
    return null;
  },
});

export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertBorrower(loan, ctx.user);
    const today = utcDate(Date.now());
    const cancellable =
      loan.status === "pending" || (loan.status === "approved" && loan.startDate > today);
    if (!cancellable) {
      throw appError("CONFLICT", "Only pending or upcoming loans can be cancelled.");
    }
    await transition(ctx, loan, { status: "cancelled", cancelledAt: Date.now() });
    await audit(ctx, ctx.user, "loan.cancelled", { table: "loans", id: loanId });
    await enqueueNotification(ctx, {
      loanId,
      type: "request.cancelled",
      recipientId: loan.ownerId,
    });
    return null;
  },
});

export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertOwner(loan, ctx.user);
    if (loan.status !== "approved") throw appError("CONFLICT", "Only active loans can be marked returned.");
    await transition(ctx, loan, { status: "returned", returnedAt: Date.now() });
    await audit(ctx, ctx.user, "loan.returned", { table: "loans", id: loanId });
    await enqueueNotification(ctx, {
      loanId,
      type: "loan.returned",
      recipientId: loan.borrowerId,
    });
    return null;
  },
});

// --- queries --------------------------------------------------------------

const vActivity = v.object({
  _id: v.id("automationEvents"),
  kind: vAutomationKind,
  type: v.string(),
  status: vAutomationStatus,
  updatedAt: v.number(),
});

const vLoanView = v.object({
  _id: v.id("loans"),
  _creationTime: v.number(),
  status: vLoanStatus,
  startDate: v.string(),
  endDate: v.string(),
  message: v.optional(v.string()),
  declineReason: v.optional(v.string()),
  decidedAt: v.optional(v.number()),
  returnedAt: v.optional(v.number()),
  isOverdue: v.boolean(),
  tool: v.object({ name: v.string(), category: vToolCategory, status: vToolStatus }),
  counterpart: v.object({
    firstName: v.string(),
    isTrustedLender: v.boolean(),
    /** Shared only while a loan is approved, to arrange pickup and return. */
    email: v.optional(v.string()),
  }),
  /** Automation activity: notifications and reminders about this loan. */
  activity: v.array(vActivity),
});

async function toLoanView(
  ctx: QueryCtx,
  loan: Doc<"loans">,
  viewer: "owner" | "borrower",
  today: string,
) {
  const [tool, counterpart, events] = await Promise.all([
    ctx.db.get("tools", loan.toolId),
    ctx.db.get("users", viewer === "owner" ? loan.borrowerId : loan.ownerId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loanId", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(10),
  ]);
  if (tool === null || counterpart === null) return null;
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    message: loan.message,
    declineReason: loan.declineReason,
    decidedAt: loan.decidedAt,
    returnedAt: loan.returnedAt,
    isOverdue: loan.status === "approved" && loan.endDate < today,
    tool: { name: tool.name, category: tool.category, status: tool.status },
    counterpart: {
      firstName: firstName(counterpart),
      isTrustedLender: counterpart.isTrustedLender,
      email: loan.status === "approved" ? counterpart.email : undefined,
    },
    // Only notifications addressed to the viewer, plus reminders (borrower-facing).
    activity: events
      .filter((event) => {
        if (event.kind === "reminder") return true;
        const recipientId = viewer === "owner" ? loan.ownerId : loan.borrowerId;
        return event.recipientId === recipientId;
      })
      .map((event) => ({
        _id: event._id,
        kind: event.kind,
        type: event.type,
        status: event.status,
        updatedAt: event.updatedAt,
      })),
  };
}

/** Requests the caller made as a borrower, newest first. */
export const myRequests = userQuery({
  args: { today: v.string() },
  returns: v.array(vLoanView),
  handler: async (ctx, { today }) => {
    assertIsoDate(today, "today");
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrowerId", (q) => q.eq("borrowerId", ctx.user._id))
      .order("desc")
      .take(100);
    const views = await Promise.all(loans.map((loan) => toLoanView(ctx, loan, "borrower", today)));
    return views.filter((view) => view !== null);
  },
});

/** Requests for the caller's tools, newest first. */
export const incoming = userQuery({
  args: { today: v.string() },
  returns: v.array(vLoanView),
  handler: async (ctx, { today }) => {
    assertIsoDate(today, "today");
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(100);
    const views = await Promise.all(loans.map((loan) => toLoanView(ctx, loan, "owner", today)));
    return views.filter((view) => view !== null);
  },
});

/** Number of pending requests on the caller's tools (nav badge). Bounded. */
export const pendingIncomingCount = userQuery({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_ownerId", (q) => q.eq("ownerId", ctx.user._id))
      .order("desc")
      .take(200);
    return loans.filter((loan) => loan.status === "pending").length;
  },
});
