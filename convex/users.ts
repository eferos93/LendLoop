import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getCurrentUser } from "./lib/auth";
import { appError } from "./lib/errors";
import { vUserRole } from "./lib/validators";

/**
 * Creates or refreshes the caller's user row from their verified Clerk
 * identity. The client calls it once after sign-in (see useStoreUser).
 * Role and trust flags are never taken from the client: new users are plain
 * "user"s, and only admins/CLI can change that.
 */
export const store = mutation({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw appError("UNAUTHENTICATED", "Please sign in to continue.");
    const email = identity.email?.trim().toLowerCase();
    if (!email) throw appError("INVALID_INPUT", "Your account needs an email address.");
    const name =
      identity.name?.trim() ||
      [identity.givenName, identity.familyName].filter(Boolean).join(" ").trim() ||
      email.split("@")[0];

    const existing = await ctx.db
      .query("users")
      .withIndex("by_tokenIdentifier", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();
    if (existing !== null) {
      if (
        existing.email !== email ||
        existing.name !== name ||
        existing.imageUrl !== identity.pictureUrl
      ) {
        await ctx.db.patch("users", existing._id, { email, name, imageUrl: identity.pictureUrl });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      clerkUserId: identity.subject,
      email,
      name,
      imageUrl: identity.pictureUrl,
      role: "user",
      isTrustedLender: false,
    });
  },
});

/** The signed-in user's own profile, or null before `store` has run. */
export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      _id: v.id("users"),
      name: v.string(),
      email: v.string(),
      imageUrl: v.optional(v.string()),
      role: vUserRole,
      isTrustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (user === null) return null;
    return {
      _id: user._id,
      name: user.name,
      email: user.email,
      imageUrl: user.imageUrl,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});
