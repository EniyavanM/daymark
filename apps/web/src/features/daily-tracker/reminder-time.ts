import { MAX_TRACKING_DAY, MIN_TRACKING_DAY } from "@tracker/contracts";

export function reminderInput(value: string, roundUp = false): string {
  const date = new Date(value);
  // Historical time zones can include seconds; ceil the minimum to a selectable minute.
  if (roundUp && (date.getSeconds() !== 0 || date.getMilliseconds() !== 0))
    date.setMinutes(date.getMinutes() + 1);
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function reminderTimestamp(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ||
    !Number.isFinite(date.getTime()) ||
    reminderInput(date.toISOString()) !== value
  )
    throw new Error("This local time does not exist. Choose another date or time.");
  const timestamp = date.toISOString();
  if (timestamp.slice(0, 10) < MIN_TRACKING_DAY || timestamp.slice(0, 10) > MAX_TRACKING_DAY)
    throw new Error("Choose a reminder between 1900 and 2100.");
  return timestamp;
}

export const reminderInputLimits = () => ({
  min: reminderInput(`${MIN_TRACKING_DAY}T00:00:00.000Z`, true),
  max: reminderInput(`${MAX_TRACKING_DAY}T23:59:59.999Z`),
});
