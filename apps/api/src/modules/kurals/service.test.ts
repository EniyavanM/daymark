import { describe, expect, it } from "vitest";
import { dailyKural } from "./service.js";

describe("daily Thirukkural", () => {
  it("selects a stable attributed couplet from the full collection", () => {
    const first = dailyKural("1970-01-01");
    expect(first.number).toBe(1);
    expect(first.line1).toBe("அகர முதல எழுத்தெல்லாம் ஆதி");
    expect(first.meaning.length).toBeGreaterThan(20);
    expect(first.attribution).toContain("G. U. Pope");
    expect(first.source).toMatch(/^https:/);
    expect(dailyKural("1970-01-02").number).toBe(2);
    expect(dailyKural("1973-08-23").number).toBe(1);
    expect(dailyKural("2026-12-01")).toEqual(dailyKural("2026-12-01"));
  });
  it("handles pre-epoch days without negative indexes and rejects invalid dates", () => {
    expect(dailyKural("1969-12-31").number).toBe(1330);
    expect(() => dailyKural("2026-02-30")).toThrow();
  });
});
