import { describe, expect, it } from "vitest";
import {
  createEntrySchema,
  credentialsSchema,
  dateSchema,
  rolloverDay,
  shiftDay,
  todayInZone,
  updateEntrySchema,
} from "./index.js";

describe("shared input contracts", () => {
  it("gives an actionable message for malformed email addresses", () => {
    for (const email of ["wrong-email", "person@", "@example.com", "person@@example.com"]) {
      const result = credentialsSchema.safeParse({ email, password: "ValidPass123" });
      expect(result.success).toBe(false);
      if (result.success) throw new Error("Invalid email unexpectedly accepted");
      expect(result.error.issues.find((issue) => issue.path[0] === "email")?.message).toBe(
        "Enter a correct email address",
      );
    }
  });
  it("rejects impossible dates without silently normalizing them", () => {
    expect(dateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(dateSchema.safeParse("2026-02-29").success).toBe(false);
    expect(dateSchema.parse("2028-02-29")).toBe("2028-02-29");
    expect(dateSchema.safeParse("2026-1-1").success).toBe(false);
  });
  it("trims entry names and rejects empty or unexpected input", () => {
    expect(
      createEntrySchema.parse({ day: "2026-12-01", kind: "task", name: "  Read  " }).name,
    ).toBe("Read");
    expect(
      createEntrySchema.safeParse({ day: "2026-12-01", kind: "food", name: " " }).success,
    ).toBe(false);
    expect(updateEntrySchema.safeParse({}).success).toBe(false);
    expect(updateEntrySchema.safeParse({ completed: true, workspaceId: "other" }).success).toBe(
      false,
    );
    expect(updateEntrySchema.parse({ completed: false })).toEqual({ completed: false });
  });
  it("normalizes email without modifying the password", () => {
    expect(
      credentialsSchema.parse({ email: " Person@Example.com ", password: " My long password " }),
    ).toEqual({ email: "person@example.com", password: " My long password " });
    expect(credentialsSchema.safeParse({ email: "x@y.com", password: "short" }).success).toBe(
      false,
    );
  });
});

describe("calendar days", () => {
  it("limits selectable dates consistently while allowing seven-day boundary lookbacks", () => {
    expect(dateSchema.safeParse("0000-01-01").success).toBe(false);
    expect(dateSchema.safeParse("1899-12-31").success).toBe(false);
    expect(dateSchema.safeParse("2101-01-01").success).toBe(false);
    expect(dateSchema.parse("1900-01-01")).toBe("1900-01-01");
    expect(shiftDay("1900-01-01", -6)).toBe("1899-12-26");
  });
  it("shifts dates over leap days and year boundaries", () => {
    expect(shiftDay("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31");
  });
  it("uses the workspace time zone rather than UTC for today", () => {
    expect(todayInZone("Asia/Kolkata", new Date("2026-11-30T20:00:00Z"))).toBe("2026-12-01");
  });
  it("rolls forward today while preserving an intentionally historical day", () => {
    expect(rolloverDay("2026-12-01", "2026-12-01", "2026-12-02")).toBe("2026-12-02");
    expect(rolloverDay("2026-11-20", "2026-12-01", "2026-12-02")).toBe("2026-11-20");
  });
});
