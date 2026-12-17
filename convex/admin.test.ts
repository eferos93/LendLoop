import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { createTool, createUser, inDays, setupTest, today } from "./test.setup";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("admin role is enforced in Convex", () => {
  test("regular users cannot call any admin function", async () => {
    const t = setupTest();
    const user = await createUser(t, { name: "Sam", email: "sam@example.com" });
    const toolId = await createTool(t, user.id);
    const page = { paginationOpts: { numItems: 10, cursor: null } };

    await expect(user.as.query(api.admin.loans, { ...page, today: today() })).rejects.toThrow(/admins/);
    await expect(user.as.query(api.admin.users, page)).rejects.toThrow(/admins/);
    await expect(user.as.query(api.admin.automationOverview, {})).rejects.toThrow(/admins/);
    await expect(user.as.mutation(api.admin.removeListing, { toolId, reason: "spam" })).rejects.toThrow(/admins/);
    await expect(user.as.mutation(api.admin.setTrustedLender, { userId: user.id, trusted: true })).rejects.toThrow(
      /admins/,
    );
  });

  test("admins can remove any listing; pending requests are declined and it is audited", async () => {
    const t = setupTest();
    const admin = await createUser(t, { name: "Ada", email: "ada@example.com", role: "admin" });
    const owner = await createUser(t, { name: "Alex", email: "alex@example.com" });
    const borrower = await createUser(t, { name: "Sam", email: "sam@example.com" });
    const toolId = await createTool(t, owner.id);
    const loanId = await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(1), endDate: inDays(2) });

    await admin.as.mutation(api.admin.removeListing, { toolId, reason: "Prohibited item" });

    const [tool, loan, audit] = await t.run(async (ctx) => [
      await ctx.db.get("tools", toolId),
      await ctx.db.get("loans", loanId),
      await ctx.db.query("auditLog").withIndex("by_targetId", (q) => q.eq("targetId", toolId)).collect(),
    ] as const);
    expect(tool).toMatchObject({ status: "removed", removedBy: admin.id, removedReason: "Prohibited item" });
    expect(loan?.status).toBe("declined");
    expect(audit.map((entry) => entry.action)).toContain("tool.removed_by_admin");
  });

  test("admins can mark a lender as trusted, and it shows on their listings", async () => {
    const t = setupTest();
    const admin = await createUser(t, { name: "Ada", email: "ada@example.com", role: "admin" });
    const owner = await createUser(t, { name: "Alex", email: "alex@example.com" });
    await createTool(t, owner.id);

    await admin.as.mutation(api.admin.setTrustedLender, { userId: owner.id, trusted: true });

    const [tool] = await admin.as.query(api.tools.browse, { today: today() });
    expect(tool.owner.isTrustedLender).toBe(true);
  });

  test("the first admin is granted from the CLI (internal mutation only)", async () => {
    const t = setupTest();
    const user = await createUser(t, { name: "Sam", email: "sam@example.com" });
    await t.mutation(internal.admin.setRole, { email: "SAM@example.com ", role: "admin" });
    expect((await t.run((ctx) => ctx.db.get("users", user.id)))?.role).toBe("admin");
  });
});

describe("user sync", () => {
  test("store creates a plain user from the verified identity and never escalates", async () => {
    const t = setupTest();
    const as = t.withIdentity({
      tokenIdentifier: "https://test.clerk.accounts.dev|user_1",
      subject: "user_1",
      issuer: "https://test.clerk.accounts.dev",
      email: "New@Example.com",
      name: "New Neighbour",
    });
    const id = await as.mutation(api.users.store, {});
    const again = await as.mutation(api.users.store, {});
    expect(again).toBe(id);
    const me = await as.query(api.users.me, {});
    expect(me).toMatchObject({ email: "new@example.com", role: "user", isTrustedLender: false });
  });
});
