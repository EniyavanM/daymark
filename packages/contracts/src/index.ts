import { z } from "zod";

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
  }, "Enter a valid calendar date");

export const MIN_TRACKING_DAY = "1900-01-01";
export const MAX_TRACKING_DAY = "2100-12-31";
export const dateSchema = isoDateSchema.refine(
  (day) => day >= MIN_TRACKING_DAY && day <= MAX_TRACKING_DAY,
  "Choose a date between 1900 and 2100",
);

export function shiftDay(day: string, delta: number): string {
  const date = new Date(`${isoDateSchema.parse(day)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return isoDateSchema.parse(date.toISOString().slice(0, 10));
}

export function todayInZone(zone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return dateSchema.parse(`${part("year")}-${part("month")}-${part("day")}`);
}

export function rolloverDay(selected: string, previousToday: string, nextToday: string) {
  return selected === previousToday ? nextToday : selected;
}

export const credentialsSchema = z.strictObject({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Enter a correct email address")
    .pipe(z.email({ error: "Enter a correct email address" })),
  password: z
    .string()
    .min(12, "Use at least 12 characters")
    .max(128, "Use no more than 128 characters"),
});
export const entryKindSchema = z.enum(["task", "food"]);
export const ENTRY_ACCEPT = "application/vnd.daymark.entries-v2+json";
const nameSchema = z.string().trim().min(1, "Enter a name").max(200);
const reminderTimeSchema = z.iso
  .datetime()
  .refine(
    (value) => value.slice(0, 10) >= MIN_TRACKING_DAY && value.slice(0, 10) <= MAX_TRACKING_DAY,
    "Choose a reminder between 1900 and 2100",
  );
export const createEntrySchema = z.strictObject({
  day: dateSchema,
  kind: entryKindSchema,
  name: nameSchema,
});
export const updateEntrySchema = z
  .strictObject({
    name: nameSchema.optional(),
    completed: z.boolean().optional(),
    reminderAt: reminderTimeSchema.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, "Provide an update");
export const entrySchema = createEntrySchema.extend({
  id: z.uuid(),
  completed: z.boolean(),
  reminderAt: z.iso.datetime().nullable(),
});
export const entriesSchema = z.array(entrySchema);
export const sessionSchema = z.strictObject({
  expiresAt: z.iso.datetime(),
  refreshExpiresAt: z.iso.datetime(),
  user: z.strictObject({ id: z.uuid(), email: z.email() }),
  workspace: z.strictObject({ id: z.uuid(), timeZone: z.string() }),
});
const countsSchema = z.strictObject({
  completed: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export const insightSchema = z.strictObject({
  day: isoDateSchema,
  task: countsSchema,
  food: countsSchema,
});
export const insightsSchema = z.array(insightSchema).length(7);
export const kuralSchema = z.strictObject({
  number: z.number().int().min(1).max(1330),
  line1: z.string(),
  line2: z.string(),
  meaning: z.string(),
  attribution: z.string(),
  source: z.url(),
});
export type Entry = z.infer<typeof entrySchema>;
export type EntryKind = z.infer<typeof entryKindSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Insight = z.infer<typeof insightSchema>;
export type Kural = z.infer<typeof kuralSchema>;

export const rangeSchema = z
  .strictObject({ start: dateSchema, end: dateSchema })
  .refine(
    ({ start, end }) => start <= end && (Date.parse(end) - Date.parse(start)) / 86400000 < 366,
    "Choose an ordered date range of at most 366 days",
  );
export const carrySchema = z
  .strictObject({
    sourceDay: dateSchema,
    targetDay: dateSchema,
    ids: z.array(z.uuid()).min(1).max(100),
  })
  .refine(
    ({ sourceDay, targetDay }) => sourceDay < targetDay,
    "Choose a source date before the destination",
  );
export const templateInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  items: z
    .array(z.strictObject({ kind: entryKindSchema, name: z.string().trim().min(1).max(200) }))
    .min(1)
    .max(30),
});
export const templateSchema = templateInputSchema.extend({ id: z.uuid() });
export const templatesSchema = z.array(templateSchema).max(20);
export const copyResultSchema = z.strictObject({
  created: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});
export const progressSchema = z
  .array(
    z.strictObject({
      day: dateSchema,
      completed: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    }),
  )
  .max(366);
export const exportSchema = z.strictObject({
  csv: z.string(),
  rows: z.number().int().min(0).max(10000),
});
export type Routine = z.infer<typeof templateSchema>;
export type TemplateInput = z.infer<typeof templateInputSchema>;
