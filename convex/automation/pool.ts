import { Workpool } from "@convex-dev/workpool";
import { components } from "../_generated/api";

/**
 * Delivers outbox events to n8n. Actions are retried with exponential backoff
 * (2s, 4s, 8s, 16s, 32s) before the event is marked failed, and at most five
 * deliveries run at once so an n8n outage cannot starve other work.
 */
export const notificationPool = new Workpool(components.notificationWorkpool, {
  maxParallelism: 5,
  retryActionsByDefault: true,
  defaultRetryBehavior: { maxAttempts: 6, initialBackoffMs: 2_000, base: 2 },
});
