import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { audit } from "./lib/audit";
import { firstName, userMutation, userQuery } from "./lib/auth";
import { computeAvailability, getApprovedLoans } from "./lib/availability";
import { LIMITS } from "./lib/domain";
import { appError } from "./lib/errors";
import { assertIsoDate, cleanMultiline, cleanText } from "./lib/input";
import { autoDeclinePendingRequests } from "./lib/loanOps";
import { enforceRateLimit } from "./lib/rateLimits";
import { vLoanStatus, vToolCategory, vToolCondition } from "./lib/validators";

const PUBLIC_LIST_LIMIT = 100;
const BROWSE_LIMIT = 200;

export const vAvailability = v.object({
  status: v.union(v.literal("available"), v.literal("on_loan"), v.literal("overdue")),
  until: v.optional(v.string()),
  nextBookedFrom: v.optional(v.string()),
});

// --- public ---------------------------------------------------------------

/**
 * Landing page list. Unauthenticated, so it returns ONLY name and category of
 * tools that are available today: no owner, no description, no ids. The
 * return validator enforces that shape at runtime.
 */
export const listPublic = query({
  args: { today: v.string() },
  returns: v.array(v.object({ name: v.string(), category: vToolCategory })),
  handler: async (ctx, { today }) => {
    assertIsoDate(today, "today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_and_category", (q) => q.eq("status", "active"))
      .take(PUBLIC_LIST_LIMIT);
    const available = [];
    for (const tool of tools) {
      const availability = computeAvailability(await getApprovedLoans(ctx, tool._id), today);
      if (availability.status === "available") {
        available.push({ name: tool.name, category: tool.category });
      }
    }
    return available.sort((a, b) => a.name.localeCompare(b.name));
  },
});

// --- signed-in ------------------------------------------------------------

const vMyRequest = v.object({
  loanId: v.id("loans"),
  status: vLoanStatus,
  startDate: v.string(),
  endDate: v.string(),
});

const vBrowseTool = v.object({
  _id: v.id("tools"),
  name: v.string(),
  category: vToolCategory,
  condition: vToolCondition,
  description: v.string(),
  isMine: v.boolean(),
  owner: v.object({ firstName: v.string(), isTrustedLender: v.boolean() }),
  availability: vAvailability,
  /** Current and upcoming approved loans (dates only) so the UI can grey them out. */
  bookedRanges: v.array(v.object({ startDate: v.string(), endDate: v.string() })),
  /** The caller's open (pending/approved) request for this tool, if any. */
  myOpenRequest: v.optional(vMyRequest),
});

async function getOpenRequestOf(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  borrowerId: Id<"users">,
  approved: Doc<"loans">[],
) {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_toolId_and_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
    .take(100);
  const mine = [...approved, ...pending]
    .filter((loan) => loan.borrowerId === borrowerId)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return mine
    ? { loanId: mine._id, status: mine.status, startDate: mine.startDate, endDate: mine.endDate }
    : undefined;
}

/** All active listings with availability, optionally filtered by category. */
export const browse = userQuery({
  args: { today: v.string(), category: v.optional(vToolCategory) },
  returns: v.array(vBrowseTool),
  handler: async (ctx, { today, category }) => {
    assertIsoDate(today, "today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_and_category", (q) =>
        category === undefined
          ? q.eq("status", "active")
          : q.eq("status", "active").eq("category", category),
      )
      .take(BROWSE_LIMIT);

    const owners = new Map<Id<"users">, Doc<"users"> | null>();
    const result = [];
    for (const tool of tools) {
      if (!owners.has(tool.ownerId)) owners.set(tool.ownerId, await ctx.db.get("users", tool.ownerId));
      const owner = owners.get(tool.ownerId);
      if (!owner) continue;
      const approved = await getApprovedLoans(ctx, tool._id);
      const isMine = tool.ownerId === ctx.user._id;
      result.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        isMine,
        owner: { firstName: firstName(owner), isTrustedLender: owner.isTrustedLender },
        availability: computeAvailability(approved, today),
        // Approved = not yet returned, so every approved loan still blocks its dates.
        bookedRanges: approved
          .map((loan) => ({ startDate: loan.startDate, endDate: loan.endDate }))
          .sort((a, b) => a.startDate.localeCompare(b.startDate)),
        myOpenRequest: isMine ? undefined : await getOpenRequestOf(ctx, tool._id, ctx.user._id, approved),
      });
    }
    return result.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** The caller's own active listings. */
export const mine = userQuery({
  args: { today: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("tools"),
      name: v.string(),
      category: vToolCategory,
      condition: vToolCondition,
      description: v.string(),
      availability: vAvailability,
      pendingRequests: v.number(),
      updatedAt: v.number(),
    }),
  ),
  handler: async (ctx, { today }) => {
    assertIsoDate(today, "today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_ownerId_and_status", (q) => q.eq("ownerId", ctx.user._id).eq("status", "active"))
      .order("desc")
      .take(BROWSE_LIMIT);
    const result = [];
    for (const tool of tools) {
      const pending = await ctx.db
        .query("loans")
        .withIndex("by_toolId_and_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
        .take(100);
      result.push({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        availability: computeAvailability(await getApprovedLoans(ctx, tool._id), today),
        pendingRequests: pending.length,
        updatedAt: tool.updatedAt,
      });
    }
    return result;
  },
});

const toolFields = {
  name: v.string(),
  category: vToolCategory,
  condition: vToolCondition,
  description: v.string(),
};

function cleanToolFields(args: { name: string; description: string }) {
  return {
    name: cleanText(args.name, "Name", { min: 2, max: LIMITS.toolNameMax }),
    description: cleanMultiline(args.description, "Description", LIMITS.toolDescriptionMax),
  };
}

export const create = userMutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const { name, description } = cleanToolFields(args);
    await enforceRateLimit(ctx, "listTool", ctx.user._id);
    const toolId = await ctx.db.insert("tools", {
      ownerId: ctx.user._id,
      name,
      category: args.category,
      condition: args.condition,
      description,
      status: "active",
      updatedAt: Date.now(),
    });
    await audit(ctx, ctx.user, "tool.created", { table: "tools", id: toolId });
    return toolId;
  },
});

/** Loads a tool the caller owns, or throws. Ownership is checked here, not in the UI. */
async function getOwnActiveTool(ctx: QueryCtx, toolId: Id<"tools">, userId: Id<"users">) {
  const tool = await ctx.db.get("tools", toolId);
  if (tool === null || tool.status !== "active") {
    throw appError("NOT_FOUND", "This listing no longer exists.");
  }
  if (tool.ownerId !== userId) {
    throw appError("FORBIDDEN", "You can only change your own listings.");
  }
  return tool;
}

export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolFields },
  returns: v.null(),
  handler: async (ctx, { toolId, ...args }) => {
    await getOwnActiveTool(ctx, toolId, ctx.user._id);
    const { name, description } = cleanToolFields(args);
    await ctx.db.patch("tools", toolId, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      updatedAt: Date.now(),
    });
    await audit(ctx, ctx.user, "tool.updated", { table: "tools", id: toolId });
    return null;
  },
});

/**
 * Owner deletes a listing. Blocked while the tool is lent out or booked (the
 * loan must be returned first); pending requests are declined and their
 * borrowers notified. The row is kept (status "deleted") for loan history.
 */
export const remove = userMutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    await getOwnActiveTool(ctx, toolId, ctx.user._id);
    const approved = await getApprovedLoans(ctx, toolId);
    if (approved.length > 0) {
      throw appError(
        "CONFLICT",
        "This tool is lent out or booked. Mark the loan returned before deleting it.",
      );
    }
    await autoDeclinePendingRequests(ctx, {
      toolId,
      reason: "The owner removed this listing.",
      actor: ctx.user,
    });
    await ctx.db.patch("tools", toolId, { status: "deleted", updatedAt: Date.now() });
    await audit(ctx, ctx.user, "tool.deleted", { table: "tools", id: toolId });
    return null;
  },
});
