import { defineApp } from "convex/server";
import { v } from "convex/values";
import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import workpool from "@convex-dev/workpool/convex.config.js";

/**
 * Declared environment variables are type-checked (import `env` from
 * ./_generated/server) and validated at deploy time, so a misconfigured
 * deployment fails fast instead of failing at runtime.
 * Set them with `npm run convex:env` (see README).
 */
const app = defineApp({
  env: {
    /** Clerk Frontend API URL, e.g. https://verb-noun-00.clerk.accounts.dev */
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    /** Public URL of the Next.js app, used for links in emails. */
    APP_URL: v.string(),
    /** n8n production webhook URL of the "Request notification" workflow. */
    N8N_NOTIFY_WEBHOOK_URL: v.string(),
    /** HMAC key for Convex -> n8n requests. */
    CONVEX_TO_N8N_SIGNING_SECRET: v.string(),
    /** HMAC key for n8n -> Convex requests (separate key per direction). */
    N8N_TO_CONVEX_SIGNING_SECRET: v.string(),
  },
});

/** Delivers outbox events to n8n with bounded parallelism, retries and backoff. */
app.use(workpool, { name: "notificationWorkpool" });
app.use(rateLimiter);

export default app;
