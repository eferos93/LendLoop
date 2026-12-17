import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import type { Doc } from "../_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import { appError } from "./errors";

/**
 * Authorization is enforced here, in the backend, for every public function.
 * The UI only hides controls a user cannot use; it is never the security boundary.
 */

export async function getCurrentUser(ctx: QueryCtx | MutationCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Doc<"users">> {
  const user = await getCurrentUser(ctx);
  if (user === null) {
    throw appError("UNAUTHENTICATED", "Please sign in to continue.");
  }
  return user;
}

export function assertAdmin(user: Doc<"users">): void {
  if (user.role !== "admin") {
    throw appError("FORBIDDEN", "Only admins can do that.");
  }
}

/** Query that requires a signed-in, registered user (`ctx.user`). */
export const userQuery = customQuery(
  query,
  customCtx(async (ctx) => ({ user: await requireUser(ctx) })),
);

/** Mutation that requires a signed-in, registered user (`ctx.user`). */
export const userMutation = customMutation(
  mutation,
  customCtx(async (ctx) => ({ user: await requireUser(ctx) })),
);

/** Query restricted to admins. */
export const adminQuery = customQuery(
  query,
  customCtx(async (ctx) => {
    const user = await requireUser(ctx);
    assertAdmin(user);
    return { user };
  }),
);

/** Mutation restricted to admins. */
export const adminMutation = customMutation(
  mutation,
  customCtx(async (ctx) => {
    const user = await requireUser(ctx);
    assertAdmin(user);
    return { user };
  }),
);

/** First name only: enough for friendly UI and emails, minimal personal data. */
export function firstName(user: Pick<Doc<"users">, "name">): string {
  return user.name.trim().split(/\s+/)[0] || "Neighbor";
}
