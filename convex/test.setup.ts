/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import workpool from "@convex-dev/workpool/test";
import { convexTest } from "convex-test";
import { vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { addDays, utcDate } from "./lib/dates";
import schema from "./schema";

/** All Convex modules (including _generated) except tests and this helper. */
export const modules = import.meta.glob([
  "./**/*.ts",
  "./**/*.js",
  "!./**/*.test.ts",
  "!./test.setup.ts",
]);

export const TEST_ENV = {
  CLERK_JWT_ISSUER_DOMAIN: "https://test.clerk.accounts.dev",
  APP_URL: "http://localhost:3000",
  N8N_NOTIFY_WEBHOOK_URL: "http://n8n.test/webhook/lendloop/request-events",
  CONVEX_TO_N8N_SIGNING_SECRET: "c".repeat(64),
  N8N_TO_CONVEX_SIGNING_SECRET: "n".repeat(64),
};

export function setupTest() {
  for (const [key, value] of Object.entries(TEST_ENV)) vi.stubEnv(key, value);
  const t = convexTest(schema, modules);
  workpool.register(t, "notificationWorkpool");
  rateLimiter.register(t, "rateLimiter");
  return t;
}

export type TestConvex = ReturnType<typeof setupTest>;

/** Creates a user row and returns a client acting as that user. */
export async function createUser(
  t: TestConvex,
  { name, email, role = "user" }: { name: string; email: string; role?: "user" | "admin" },
) {
  const tokenIdentifier = `${TEST_ENV.CLERK_JWT_ISSUER_DOMAIN}|${email}`;
  const id = await t.run((ctx) =>
    ctx.db.insert("users", {
      tokenIdentifier,
      clerkUserId: `user_${email}`,
      email,
      name,
      role,
      isTrustedLender: false,
    }),
  );
  const as = t.withIdentity({
    tokenIdentifier,
    subject: `user_${email}`,
    issuer: TEST_ENV.CLERK_JWT_ISSUER_DOMAIN,
    email,
    name,
  });
  return { id, as };
}

export async function createTool(t: TestConvex, ownerId: Id<"users">, name = "Cordless drill") {
  return await t.run((ctx) =>
    ctx.db.insert("tools", {
      ownerId,
      name,
      category: "power_tools",
      condition: "good",
      description: "Two batteries included.",
      status: "active",
      updatedAt: Date.now(),
    }),
  );
}

/** Calendar dates relative to "today" in UTC, as the backend computes them. */
export const today = () => utcDate(Date.now());
export const inDays = (n: number) => addDays(today(), n);
