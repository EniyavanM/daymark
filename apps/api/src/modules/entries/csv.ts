import type { Entry } from "@tracker/contracts";

function field(value: string): string {
  // CSV quoting alone does not stop spreadsheet formula execution.
  const safe = /^[=+\-@]/.test(value.trimStart()) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function entriesCsv(entries: Entry[]): string {
  const rows = [
    ["Day", "Kind", "Name", "Completed", "Reminder (UTC)"],
    ...entries.map((entry) => [
      entry.day,
      entry.kind,
      entry.name,
      entry.completed ? "Yes" : "No",
      entry.reminderAt ?? "",
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.map(field).join(",")).join("\r\n")}\r\n`;
}
