import { afterEach, expect, it, vi } from "vitest";
import { reminderInput, reminderInputLimits, reminderTimestamp } from "./reminder-time";

afterEach(() => vi.unstubAllEnvs());

it("converts device-local minutes to UTC and treats a cleared schedule as null", () => {
  vi.stubEnv("TZ", "Asia/Kolkata");
  expect(reminderTimestamp("2030-12-03T08:15")).toBe("2030-12-03T02:45:00.000Z");
  expect(reminderTimestamp("")).toBeNull();
});

it("rejects impossible local dates and daylight-saving gaps without silently shifting time", () => {
  vi.stubEnv("TZ", "America/New_York");
  expect(() => reminderTimestamp("2027-03-14T02:30")).toThrow("does not exist");
  expect(() => reminderTimestamp("2027-02-30T08:15")).toThrow();
  expect(reminderTimestamp("2027-03-14T01:30")).toBe("2027-03-14T06:30:00.000Z");
  expect(reminderTimestamp("2027-03-14T03:30")).toBe("2027-03-14T07:30:00.000Z");
});

it.each(["Asia/Kolkata", "America/New_York"])(
  "aligns local input limits with UTC API limits in %s",
  (zone) => {
    vi.stubEnv("TZ", zone);
    const { min, max } = reminderInputLimits();
    const first = reminderTimestamp(min);
    const last = reminderTimestamp(max);
    if (first === null || last === null) throw new Error("Input limits must be valid times");
    expect(first >= "1900-01-01T00:00:00.000Z").toBe(true);
    expect(last <= "2100-12-31T23:59:59.999Z").toBe(true);
    expect(() => reminderTimestamp(reminderInput("2101-01-01T00:00:00.000Z"))).toThrow();
  },
);
