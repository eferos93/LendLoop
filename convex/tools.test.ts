import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { createTool, createUser, inDays, setupTest, today } from "./test.setup";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("public listing (data minimisation)", () => {
  test("returns only name and category of tools available today", async () => {
    const t = setupTest();
    const owner = await createUser(t, { name: "Alex Rivera", email: "alex@example.com" });
    const borrower = await createUser(t, { name: "Sam Chen", email: "sam@example.com" });
    await createTool(t, owner.id, "Cordless drill");
    const tent = await createTool(t, owner.id, "Camping tent");
    // The tent is lent out today, so it is not "available".
    await t.run((ctx) =>
      ctx.db.insert("loans", {
        toolId: tent,
        ownerId: owner.id,
        borrowerId: borrower.id,
        startDate: inDays(-1),
        endDate: inDays(2),
        status: "approved",
      }),
    );

    const list = await t.query(api.tools.listPublic, { today: today() });

    expect(list).toEqual([{ name: "Cordless drill", category: "power_tools" }]);
    // No ids, owners or descriptions leak to anonymous visitors.
    expect(Object.keys(list[0]).sort()).toEqual(["category", "name"]);
  });

  test("hides deleted and removed listings", async () => {
    const t = setupTest();
    const owner = await createUser(t, { name: "Alex", email: "alex@example.com" });
    const tool = await createTool(t, owner.id);
    await t.run((ctx) => ctx.db.patch("tools", tool, { status: "removed" }));
    expect(await t.query(api.tools.listPublic, { today: today() })).toEqual([]);
  });

  test("rejects malformed dates", async () => {
    const t = setupTest();
    await expect(t.query(api.tools.listPublic, { today: "2026-13-45" })).rejects.toThrow();
  });
});

describe("listing ownership", () => {
  test("signed-out callers cannot browse or create", async () => {
    const t = setupTest();
    await expect(t.query(api.tools.browse, { today: today() })).rejects.toThrow(/sign in/i);
    await expect(
      t.mutation(api.tools.create, { name: "Drill", category: "power_tools", condition: "good", description: "" }),
    ).rejects.toThrow(/sign in/i);
  });

  test("only the owner can edit or delete a listing", async () => {
    const t = setupTest();
    const owner = await createUser(t, { name: "Alex", email: "alex@example.com" });
    const other = await createUser(t, { name: "Sam", email: "sam@example.com" });
    const toolId = await owner.as.mutation(api.tools.create, {
      name: "  Hedge   trimmer ",
      category: "garden",
      condition: "fair",
      description: "Electric.",
    });

    const update = { toolId, name: "Mine now", category: "garden" as const, condition: "good" as const, description: "" };
    await expect(other.as.mutation(api.tools.update, update)).rejects.toThrow(/your own listings/);
    await expect(other.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(/your own listings/);

    const tool = await t.run((ctx) => ctx.db.get("tools", toolId));
    expect(tool?.name).toBe("Hedge trimmer"); // input was normalised, and unchanged by the attempts

    await owner.as.mutation(api.tools.remove, { toolId });
    expect((await t.run((ctx) => ctx.db.get("tools", toolId)))?.status).toBe("deleted");
  });

  test("validates input lengths server-side", async () => {
    const t = setupTest();
    const owner = await createUser(t, { name: "Alex", email: "alex@example.com" });
    await expect(
      owner.as.mutation(api.tools.create, { name: "x", category: "garden", condition: "good", description: "" }),
    ).rejects.toThrow(/too short/);
    await expect(
      owner.as.mutation(api.tools.create, {
        name: "Ladder",
        category: "other",
        condition: "good",
        description: "a".repeat(501),
      }),
    ).rejects.toThrow(/at most 500/);
  });

  test("a tool that is lent out cannot be deleted", async () => {
    const t = setupTest();
    const owner = await createUser(t, { name: "Alex", email: "alex@example.com" });
    const borrower = await createUser(t, { name: "Sam", email: "sam@example.com" });
    const toolId = await createTool(t, owner.id);
    await t.run((ctx) =>
      ctx.db.insert("loans", {
        toolId,
        ownerId: owner.id,
        borrowerId: borrower.id,
        startDate: inDays(0),
        endDate: inDays(3),
        status: "approved",
      }),
    );
    await expect(owner.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(/lent out or booked/);
  });

  test("browse shows availability and the caller's own open request", async () => {
    const t = setupTest();
    const owner = await createUser(t, { name: "Alex Rivera", email: "alex@example.com" });
    const borrower = await createUser(t, { name: "Sam Chen", email: "sam@example.com" });
    const toolId = await createTool(t, owner.id);
    await borrower.as.mutation(api.loans.request, { toolId, startDate: inDays(2), endDate: inDays(3) });

    const [tool] = await borrower.as.query(api.tools.browse, { today: today() });
    expect(tool.owner).toEqual({ firstName: "Alex", isTrustedLender: false });
    expect(tool.availability.status).toBe("available");
    expect(tool.myOpenRequest?.status).toBe("pending");
    expect(tool.isMine).toBe(false);
  });
});
