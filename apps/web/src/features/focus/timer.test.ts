import { expect, it } from "vitest";
import { remainingTime, timerLabel } from "./timer";

it("uses a wall-clock deadline across suspended tabs and clamps expired/backwards clocks", () => {
  expect(remainingTime(160000, 100000, 1500000)).toBe(60000);
  expect(remainingTime(160000, 200000, 1500000)).toBe(0);
  expect(remainingTime(160000, -2000000, 1500000)).toBe(1500000);
  expect(timerLabel(59999)).toBe("01:00");
  expect(timerLabel(0)).toBe("00:00");
});
