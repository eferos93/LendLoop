import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { addDays, utcDate } from "./lib/dates";
import type { ToolCategory, ToolCondition } from "./lib/domain";

/**
 * Demo data for local testing and reviewers (internal: CLI only):
 *
 *   npx convex run seed:demo '{"email":"you@example.com"}'
 *
 * Adds two fictional neighbours (Alex, a Trusted Lender, and Sam) with
 * listings, plus loans involving you:
 *  - an OVERDUE loan you borrowed (to demo the daily reminder workflow),
 *  - one of your tools currently lent out,
 *  - a pending request on one of your tools (approve/decline it to see emails),
 *  - a pending request you made, and a returned loan in your history.
 * Idempotent, and it writes no outbox events (no emails are sent).
 */
export const demo = internalMutation({
  args: { email: v.string() },
  returns: v.string(),
  handler: async (ctx, { email }) => {
    const me = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
      .first();
    if (me === null) throw new Error(`No user with email ${email}. Sign in once first.`);
    const already = await ctx.db
      .query("users")
      .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", "seed|alex"))
      .unique();
    if (already !== null) return "Demo data is already present.";

    const now = Date.now();
    const today = utcDate(now);
    const day = 24 * 60 * 60 * 1000;

    const alex = await ctx.db.insert("users", {
      tokenIdentifier: "seed|alex",
      clerkUserId: "seed_alex",
      email: "alex.rivera@example.com",
      name: "Alex Rivera",
      role: "user",
      isTrustedLender: true,
      trustedLenderSince: now - 30 * day,
    });
    const sam = await ctx.db.insert("users", {
      tokenIdentifier: "seed|sam",
      clerkUserId: "seed_sam",
      email: "sam.chen@example.com",
      name: "Sam Chen",
      role: "user",
      isTrustedLender: false,
    });

    const tool = (
      ownerId: Id<"users">,
      name: string,
      category: ToolCategory,
      condition: ToolCondition,
      description: string,
    ) =>
      ctx.db.insert("tools", {
        ownerId,
        name,
        category,
        condition,
        description,
        status: "active",
        updatedAt: now,
      });

    await tool(alex, "Cordless drill (18V)", "power_tools", "good", "Two batteries and a charger. Bits not included.");
    const washer = await tool(alex, "Pressure washer", "cleaning", "like_new", "Great for patios and bikes. 6 m hose.");
    const tent = await tool(alex, "4-person camping tent", "camping", "good", "Easy pitch. Pegs and footprint included.");
    const mixer = await tool(sam, "Stand mixer", "kitchen", "like_new", "5 L bowl with whisk, paddle and dough hook.");
    await tool(sam, "Hedge trimmer", "garden", "fair", "Electric; you'll need an extension cord.");
    await tool(sam, "Folding ladder", "other", "good", "Six steps, folds flat, fits in a car boot.");
    const saw = await tool(me._id, "Circular saw", "power_tools", "good", "Comes with a spare blade.");
    const pasta = await tool(me._id, "Pasta maker", "kitchen", "new", "Hand-crank, with ravioli attachment.");

    const loan = (
      toolId: Id<"tools">,
      ownerId: Id<"users">,
      borrowerId: Id<"users">,
      startOffset: number,
      endOffset: number,
      status: "pending" | "approved" | "returned",
      message?: string,
    ) =>
      ctx.db.insert("loans", {
        toolId,
        ownerId,
        borrowerId,
        startDate: addDays(today, startOffset),
        endDate: addDays(today, endOffset),
        message,
        status,
        decidedAt: status === "pending" ? undefined : now - Math.abs(startOffset + 1) * day,
        returnedAt: status === "returned" ? now - Math.abs(endOffset) * day : undefined,
      });

    await loan(tent, alex, me._id, -10, -3, "approved", "Weekend trip to the lake!");
    await loan(saw, me._id, sam, -1, 3, "approved", "Building a raised garden bed.");
    await loan(pasta, me._id, sam, 5, 7, "pending", "Making ravioli for a dinner party.");
    await loan(washer, alex, me._id, 2, 3, "pending", "Cleaning the patio before guests arrive.");
    await loan(mixer, sam, me._id, -40, -37, "returned", "Birthday cake baking.");

    return `Seeded demo data for ${me.email}: 2 neighbours, 8 tools, 5 loans (1 overdue).`;
  },
});
