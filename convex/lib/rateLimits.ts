import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { appError } from "./errors";

/**
 * Per-user throttles on write paths that notify other people, so a single
 * account cannot spam neighbours' inboxes through the automation pipeline.
 */
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  borrowRequest: { kind: "token bucket", rate: 20, period: HOUR, capacity: 5 },
  listTool: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },
});

export async function enforceRateLimit(
  ctx: MutationCtx,
  name: "borrowRequest" | "listTool",
  key: string,
): Promise<void> {
  const { ok, retryAfter } = await rateLimiter.limit(ctx, name, { key });
  if (!ok) {
    const minutes = Math.max(1, Math.ceil(retryAfter / 60_000));
    throw appError("RATE_LIMITED", `You're doing that too often. Try again in ${minutes} min.`);
  }
}
