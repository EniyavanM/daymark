import type { Routine } from "@tracker/contracts";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgSchema,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const tracker = pgSchema("tracker");
const timestamps = () => ({
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});
export const users = tracker.table(
  "users",
  {
    id: uuid().defaultRandom().primaryKey(),
    email: text().notNull(),
    passwordHash: text("password_hash").notNull(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);
export const workspaces = tracker.table(
  "workspaces",
  {
    id: uuid().defaultRandom().primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    timeZone: text("time_zone").default("Asia/Kolkata").notNull(),
    routines: jsonb("routines").$type<Routine[]>().default([]).notNull(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("workspaces_owner_unique").on(table.ownerId)],
);
export const sessions = tracker.table(
  "sessions",
  {
    id: uuid().defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("sessions_user_expiry").on(table.userId, table.expiresAt)],
);
export const refreshTokens = tracker.table(
  "refresh_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [
    index("refresh_tokens_session").on(table.sessionId),
    uniqueIndex("refresh_tokens_active_session")
      .on(table.sessionId)
      .where(sql`${table.usedAt} is null`),
  ],
);
export const entries = tracker.table(
  "entries",
  {
    id: uuid().defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    day: date().notNull(),
    kind: text({ enum: ["task", "food"] }).notNull(),
    name: text().notNull(),
    completed: boolean().default(false).notNull(),
    reminderAt: timestamp("reminder_at", { withTimezone: true }),
    sourceKey: text("source_key"),
    ...timestamps(),
  },
  (table) => [
    index("entries_workspace_day_kind").on(table.workspaceId, table.day, table.kind),
    uniqueIndex("entries_copy_source_unique").on(table.workspaceId, table.day, table.sourceKey),
    index("entries_workspace_due_reminder")
      .on(table.workspaceId, table.reminderAt)
      .where(sql`${table.completed} = false and ${table.reminderAt} is not null`),
    check("entries_task_reminder_only", sql`${table.kind} = 'task' or ${table.reminderAt} is null`),
    check("entries_kind_valid", sql`${table.kind} in ('task', 'food')`),
    check("entries_name_valid", sql`char_length(trim(${table.name})) between 1 and 200`),
  ],
);
