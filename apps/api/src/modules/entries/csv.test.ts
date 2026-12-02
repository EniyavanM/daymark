import { expect, it } from "vitest";
import { entriesCsv } from "./csv.js";

it("quotes separators, embedded quotes and newlines while neutralizing spreadsheet formulas", () => {
  const names = [
    "=1+1",
    "+SUM(A1)",
    "-1+2",
    "@evil",
    "  =1+1",
    "\ttext",
    "\rtext",
    "\ntext",
    'தமிழ், "food"\nnext',
  ];
  const rows = names.map((name, index) => ({
    id: `id-${index}`,
    day: "2026-12-01",
    kind: "task" as const,
    name,
    completed: false,
    reminderAt: null,
  }));
  const csv = entriesCsv(rows);
  expect(csv.startsWith('\uFEFF"Day","Kind","Name","Completed","Reminder (UTC)"\r\n')).toBe(true);
  for (const name of names.slice(0, -1)) expect(csv).toContain(`"'${name}"`);
  expect(csv).toContain('"தமிழ், ""food""\nnext"');
});
