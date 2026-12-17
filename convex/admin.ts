import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { adminMutation, adminQuery } from "./lib/auth";
import { LIMITS } from "./lib/domain";
import { appError } from "./lib/errors";
import { assertIsoDate, cleanText } from "./lib/input";
import { autoDeclinePendingRequests } from "./lib/loanOps";
import {
  vAuditAction,
  vAutomationKind,
  vAutomationStatus,
  vLoanStatus,
  vToolCategory,
  vUserRole,
} from "./lib/validators";

/**
 * Admin capabilities: view all loans, remove any listing, grant/revoke the
 * Trusted Lender badge, and see automation health + the audit trail.
 * Every function here goes through adminQuery/adminMutation (role check).
 */

const vPerson = v.object({ _id: v.id("users"), name: v.string(), email: v.string() });

async function person(ctx: QueryCtx, id: Id<"users">) {
  const user = await ctx.db.get("users", id);
  return user ? { _id: user._id, name: user.name, email: user.email } : null;
}

// --- loans ----------------------------------------------------------------

const vAdminLoan = v.object({
  _id: v.id("loans"),
  _creationTime: v.number(),
  status: vLoanStatus,
  startDate: v.string(),
  endDate: v.string(),
  isOverdue: v.boolean(),
  toolName: v.string(),
  owner: v.union(vPerson, v.null()),
  borrower: v.union(vPerson, v.null()),
  lastAutomation: v.union(
    v.null(),
    v.object({ kind: vAutomationKind, type: v.string(), status: vAutomationStatus, updatedAt: v.number() }),
  ),
});

export const loans = adminQuery({
  args: {
    paginationOpts: paginationOptsValidator,
    status: v.optional(vLoanStatus),
    today: v.string(),
  },
  returns: paginationResultValidator(vAdminLoan),
  handler: async (ctx, { paginationOpts, status, today }) => {
    assertIsoDate(today, "today");
    const results =
      status === undefined
        ? await ctx.db.query("loans").order("desc").paginate(paginationOpts)
        : await ctx.db
            .query("loans")
            .withIndex("by_status_and_endDate", (q) => q.eq("status", status))
            .order("desc")
            .paginate(paginationOpts);
    const page = await Promise.all(
      results.page.map(async (loan) => {
        const [tool, owner, borrower, lastEvent] = await Promise.all([
          ctx.db.get("tools", loan.toolId),
          person(ctx, loan.ownerId),
          person(ctx, loan.borrowerId),
          ctx.db
            .query("automationEvents")
            .withIndex("by_loanId", (q) => q.eq("loanId", loan._id))
            .order("desc")
            .first(),
        ]);
        return {
          _id: loan._id,
          _creationTime: loan._creationTime,
          status: loan.status,
          startDate: loan.startDate,
          endDate: loan.endDate,
          isOverdue: loan.status === "approved" && loan.endDate < today,
          toolName: tool?.name ?? "(deleted tool)",
          owner,
          borrower,
          lastAutomation: lastEvent
            ? {
                kind: lastEvent.kind,
                type: lastEvent.type,
                status: lastEvent.status,
                updatedAt: lastEvent.updatedAt,
              }
            : null,
        };
      }),
    );
    return { ...results, page };
  },
});

// --- listings -------------------------------------------------------------

export const listings = adminQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("tools"),
      _creationTime: v.number(),
      name: v.string(),
      category: vToolCategory,
      owner: v.union(v.null(), v.object({ _id: v.id("users"), name: v.string(), email: v.string(), isTrustedLender: v.boolean() })),
    }),
  ),
  handler: async (ctx, { paginationOpts }) => {
    const results = await ctx.db
      .query("tools")
      .withIndex("by_status_and_category", (q) => q.eq("status", "active"))
      .paginate(paginationOpts);
    const page = await Promise.all(
      results.page.map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          _id: tool._id,
          _creationTime: tool._creationTime,
          name: tool.name,
          category: tool.category,
          owner: owner
            ? { _id: owner._id, name: owner.name, email: owner.email, isTrustedLender: owner.isTrustedLender }
            : null,
        };
      }),
    );
    return { ...results, page };
  },
});

/** Moderation: hides a listing for everyone and declines its pending requests. */
export const removeListing = adminMutation({
  args: { toolId: v.id("tools"), reason: v.string() },
  returns: v.null(),
  handler: async (ctx, { toolId, reason }) => {
    const tool = await ctx.db.get("tools", toolId);
    if (tool === null || tool.status !== "active") {
      throw appError("NOT_FOUND", "This listing is not active.");
    }
    const cleanReason = cleanText(reason, "Reason", { min: 3, max: LIMITS.removalReasonMax });
    await ctx.db.patch("tools", toolId, {
      status: "removed",
      removedBy: ctx.user._id,
      removedReason: cleanReason,
      removedAt: Date.now(),
      updatedAt: Date.now(),
    });
    // Approved loans continue (the tool is physically lent out); open requests end here.
    await autoDeclinePendingRequests(ctx, {
      toolId,
      reason: "This listing was removed by a moderator.",
      actor: ctx.user,
    });
    await audit(ctx, ctx.user, "tool.removed_by_admin", { table: "tools", id: toolId }, cleanReason);
    return null;
  },
});

// --- users ----------------------------------------------------------------

export const users = adminQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      name: v.string(),
      email: v.string(),
      role: vUserRole,
      isTrustedLender: v.boolean(),
      trustedLenderSince: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, { paginationOpts }) => {
    const results = await ctx.db.query("users").order("desc").paginate(paginationOpts);
    return {
      ...results,
      page: results.page.map((user) => ({
        _id: user._id,
        _creationTime: user._creationTime,
        name: user.name,
        email: user.email,
        role: user.role,
        isTrustedLender: user.isTrustedLender,
        trustedLenderSince: user.trustedLenderSince,
      })),
    };
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    const user = await ctx.db.get("users", userId);
    if (user === null) throw appError("NOT_FOUND", "User not found.");
    if (user.isTrustedLender === trusted) return null;
    await ctx.db.patch("users", userId, {
      isTrustedLender: trusted,
      trustedLenderSince: trusted ? Date.now() : undefined,
    });
    await audit(
      ctx,
      ctx.user,
      trusted ? "user.trusted_lender_granted" : "user.trusted_lender_revoked",
      { table: "users", id: userId },
    );
    return null;
  },
});

// --- automation health ----------------------------------------------------

const vEventSummary = v.object({
  _id: v.id("automationEvents"),
  kind: vAutomationKind,
  type: v.string(),
  status: vAutomationStatus,
  attempts: v.number(),
  lastError: v.optional(v.string()),
  workflowName: v.optional(v.string()),
  n8nExecutionUrl: v.optional(v.string()),
  detail: v.optional(v.string()),
  toolName: v.optional(v.string()),
  updatedAt: v.number(),
});

/** Counts are capped so this stays a bounded read on any table size. */
const COUNT_CAP = 500;

export const automationOverview = adminQuery({
  args: {},
  returns: v.object({
    counts: v.object({ queued: v.number(), dispatched: v.number(), failed: v.number() }),
    countCap: v.number(),
    recentFailures: v.array(vEventSummary),
    recentEvents: v.array(vEventSummary),
  }),
  handler: async (ctx) => {
    const countStatus = async (status: "queued" | "dispatched" | "failed") =>
      (
        await ctx.db
          .query("automationEvents")
          .withIndex("by_status", (q) => q.eq("status", status))
          .take(COUNT_CAP)
      ).length;
    const summarize = async (event: Doc<"automationEvents">) => {
      const loan = event.loanId ? await ctx.db.get("loans", event.loanId) : null;
      const tool = loan ? await ctx.db.get("tools", loan.toolId) : null;
      return {
        _id: event._id,
        kind: event.kind,
        type: event.type,
        status: event.status,
        attempts: event.attempts,
        lastError: event.lastError,
        workflowName: event.workflowName,
        n8nExecutionUrl: event.n8nExecutionUrl,
        detail: event.detail,
        toolName: tool?.name,
        updatedAt: event.updatedAt,
      };
    };
    const [queued, dispatched, failed, failures, recent] = await Promise.all([
      countStatus("queued"),
      countStatus("dispatched"),
      countStatus("failed"),
      ctx.db
        .query("automationEvents")
        .withIndex("by_status", (q) => q.eq("status", "failed"))
        .order("desc")
        .take(20),
      ctx.db.query("automationEvents").order("desc").take(20),
    ]);
    return {
      counts: { queued, dispatched, failed },
      countCap: COUNT_CAP,
      recentFailures: await Promise.all(failures.map(summarize)),
      recentEvents: await Promise.all(recent.map(summarize)),
    };
  },
});

export const auditTrail = adminQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("auditLog"),
      _creationTime: v.number(),
      actorLabel: v.string(),
      action: vAuditAction,
      targetTable: v.string(),
      targetId: v.string(),
      detail: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, { paginationOpts }) => {
    const results = await ctx.db.query("auditLog").order("desc").paginate(paginationOpts);
    return {
      ...results,
      page: results.page.map((entry) => ({
        _id: entry._id,
        _creationTime: entry._creationTime,
        actorLabel: entry.actorLabel,
        action: entry.action,
        targetTable: entry.targetTable,
        targetId: entry.targetId,
        detail: entry.detail,
      })),
    };
  },
});

// --- bootstrap (CLI only) -------------------------------------------------

/**
 * Grants the admin role. Internal: callable only from the Convex CLI/dashboard,
 * never from a browser:  npx convex run admin:setRole '{"email":"you@example.com","role":"admin"}'
 * The user must have signed in once so their row exists.
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: vUserRole },
  returns: v.string(),
  handler: async (ctx, { email, role }) => {
    const normalized = email.trim().toLowerCase();
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", normalized))
      .first();
    if (user === null) {
      throw new Error(`No user with email ${normalized}. Sign in once first, then retry.`);
    }
    if (user.role !== role) {
      await ctx.db.patch("users", user._id, { role });
      await audit(ctx, { system: "cli" }, "user.role_changed", { table: "users", id: user._id }, `role=${role}`);
    }
    return `${user.name} <${user.email}> is now ${role}.`;
  },
});
