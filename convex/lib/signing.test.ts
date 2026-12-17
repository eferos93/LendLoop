import { describe, expect, test } from "vitest";
import { addDays, daysBetween, isIsoDate, rangeLengthInDays, rangesOverlap } from "./dates";
import { newNonce, signBody, verifyBody } from "./signing";

const secret = "s".repeat(64);

describe("HMAC signing", () => {
  test("round-trips and rejects any tampering", async () => {
    const body = JSON.stringify({ type: "overdue.query", asOf: "2026-12-16" });
    const header = await signBody(secret, body);
    expect(header).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(await verifyBody(secret, body, header)).toBe(true);
    expect(await verifyBody(secret, body.replace("16", "17"), header)).toBe(false);
    expect(await verifyBody("t".repeat(64), body, header)).toBe(false);
    expect(await verifyBody(secret, body, header.replace("sha256=", "sha1="))).toBe(false);
    expect(await verifyBody(secret, body, null)).toBe(false);
  });

  test("refuses weak keys", async () => {
    await expect(signBody("short", "{}")).rejects.toThrow(/at least 32/);
  });

  test("nonces are unique and URL-safe", () => {
    const values = new Set(Array.from({ length: 100 }, newNonce));
    expect(values.size).toBe(100);
    for (const value of values) expect(value).toMatch(/^[a-f0-9]{32}$/);
  });
});

describe("date-only helpers", () => {
  test("validate real calendar dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
  });

  test("do arithmetic across month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(rangeLengthInDays("2026-03-01", "2026-03-01")).toBe(1);
  });

  test("detect overlapping inclusive ranges", () => {
    const a = { startDate: "2026-05-01", endDate: "2026-05-03" };
    expect(rangesOverlap(a, { startDate: "2026-05-03", endDate: "2026-05-04" })).toBe(true);
    expect(rangesOverlap(a, { startDate: "2026-05-04", endDate: "2026-05-05" })).toBe(false);
  });
});
