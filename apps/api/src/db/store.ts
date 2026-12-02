import { type Entry, type Insight, type Session, shiftDay } from "@tracker/contracts";
import { and, asc, eq, exists, gt, gte, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { UnsafeRuntimeRoleError } from "../lib/errors.js";
import { createProductivityStore } from "./productivity.js";
import type * as schema from "./schema.js";
import { entries, refreshTokens, sessions, users, workspaces } from "./schema.js";

const sessionFields = {
  user: { id: users.id, email: users.email },
  workspace: { id: workspaces.id, timeZone: workspaces.timeZone },
  refreshExpiresAt: sessions.expiresAt,
};

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
type ExpectedWorkspace = string | string[] | undefined;

const entryFields = {
  id: entries.id,
  day: entries.day,
  kind: entries.kind,
  name: entries.name,
  completed: entries.completed,
  reminderAt: entries.reminderAt,
};
function serializeEntry(entry: Omit<Entry, "reminderAt"> & { reminderAt: Date | null }): Entry {
  return { ...entry, reminderAt: entry.reminderAt?.toISOString() ?? null };
}

async function getActiveSession(db: Database, id: string, userId: string, now: Date) {
  const [session] = await db
    .select(sessionFields)
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(workspaces, eq(workspaces.ownerId, users.id))
    .where(
      and(
        eq(sessions.id, id),
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
      ),
    );
  return session;
}

function matchRefreshToken(id: string, tokenHash: string) {
  return and(eq(refreshTokens.sessionId, id), eq(refreshTokens.tokenHash, tokenHash));
}

export function createStore(db: Database) {
  return {
    ...createProductivityStore(db),
    async assertRuntimeRole() {
      const [role] = await db
        .select({
          administrative: sql<boolean>`rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls`,
          canAssumeTableOwner: sql<boolean>`exists(select 1 from pg_catalog.pg_tables where schemaname = 'tracker' and pg_catalog.pg_has_role(current_user, tableowner, 'MEMBER'))`,
          inheritsAdministrativeRole: sql<boolean>`exists(select 1 from pg_catalog.pg_roles inherited where (inherited.rolsuper or inherited.rolcreatedb or inherited.rolcreaterole or inherited.rolreplication or inherited.rolbypassrls) and inherited.rolname <> current_user and pg_has_role(current_user, inherited.oid, 'MEMBER'))`,
        })
        .from(sql`pg_catalog.pg_roles`)
        .where(sql`rolname = current_user`)
        .limit(1);
      if (
        !role ||
        role.administrative ||
        role.canAssumeTableOwner ||
        role.inheritsAdministrativeRole
      )
        throw new UnsafeRuntimeRoleError();
    },
    async health() {
      await db.execute(
        sql`select u.id, w.id, w.routines, s.id, e.id, e.reminder_at, e.source_key, r.token_hash from ${users} u left join ${workspaces} w on false left join ${sessions} s on false left join ${entries} e on false left join ${refreshTokens} r on false limit 0`,
      );
    },
    async findUser(email: string) {
      return (await db.select().from(users).where(eq(users.email, email)).limit(1))[0];
    },
    async createAccount(
      email: string,
      passwordHash: string,
    ): Promise<Pick<Session, "user" | "workspace">> {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({ email, passwordHash })
          .returning({ id: users.id, email: users.email });
        if (!user) throw new Error("Account creation failed");
        const [workspace] = await tx
          .insert(workspaces)
          .values({ ownerId: user.id })
          .returning({ id: workspaces.id, timeZone: workspaces.timeZone });
        if (!workspace) throw new Error("Workspace creation failed");
        return { user, workspace };
      });
    },
    async createSession(id: string, userId: string, expiresAt: Date, tokenHash: string) {
      await db.transaction(async (tx) => {
        await tx.insert(sessions).values({ id, userId, expiresAt });
        await tx.insert(refreshTokens).values({ sessionId: id, tokenHash });
      });
    },
    getSession(id: string, userId: string, now: Date) {
      return getActiveSession(db, id, userId, now);
    },
    async rotateRefreshToken(
      id: string,
      tokenHash: string,
      nextHash: string,
      now: () => Date,
      expectedWorkspace: ExpectedWorkspace,
    ) {
      return db.transaction(async (tx) => {
        const token = matchRefreshToken(id, tokenHash);
        // Lock only recognized families, then read the token status after prior rotations commit.
        const [family] = await tx
          .select({ userId: sessions.userId })
          .from(sessions)
          .where(
            and(
              eq(sessions.id, id),
              isNull(sessions.revokedAt),
              exists(
                tx.select({ tokenHash: refreshTokens.tokenHash }).from(refreshTokens).where(token),
              ),
            ),
          )
          .for("update");
        if (!family) return;
        const time = now();
        const session = await getActiveSession(tx, id, family.userId, time);
        if (!session) return;
        if (expectedWorkspace && expectedWorkspace !== session.workspace.id)
          return "workspace-mismatch" as const;
        const [current] = await tx
          .select({ usedAt: refreshTokens.usedAt })
          .from(refreshTokens)
          .where(token);
        if (!current) return;
        if (current.usedAt) {
          await tx.update(sessions).set({ revokedAt: time }).where(eq(sessions.id, id));
          return;
        }
        await tx.update(refreshTokens).set({ usedAt: time }).where(token);
        await tx.insert(refreshTokens).values({ sessionId: id, tokenHash: nextHash });
        return session;
      });
    },
    async revokeSessions(
      access: { sid: string; sub: string } | undefined,
      refresh: { id: string; tokenHash: string } | undefined,
      now: Date,
      expectedWorkspace: ExpectedWorkspace,
    ) {
      if (!access && !refresh) return;
      return db.transaction(async (tx) => {
        const matchesAccess = access
          ? and(eq(sessions.id, access.sid), eq(sessions.userId, access.sub))
          : undefined;
        const matchesRefresh = refresh
          ? and(
              eq(sessions.id, refresh.id),
              exists(
                tx
                  .select({ tokenHash: refreshTokens.tokenHash })
                  .from(refreshTokens)
                  .where(matchRefreshToken(refresh.id, refresh.tokenHash)),
              ),
            )
          : undefined;
        if (expectedWorkspace && matchesRefresh) {
          const [recognized] = await tx
            .select({ workspaceId: workspaces.id })
            .from(sessions)
            .innerJoin(workspaces, eq(workspaces.ownerId, sessions.userId))
            .where(and(matchesRefresh, isNull(sessions.revokedAt), gt(sessions.expiresAt, now)));
          if (recognized && expectedWorkspace !== recognized.workspaceId)
            return "workspace-mismatch" as const;
        }
        await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(
            and(
              isNull(sessions.revokedAt),
              gt(sessions.expiresAt, now),
              or(matchesAccess, matchesRefresh),
            ),
          );
      });
    },
    async listEntries(workspaceId: string, day: string): Promise<Entry[]> {
      const rows = await db
        .select(entryFields)
        .from(entries)
        .where(and(eq(entries.workspaceId, workspaceId), eq(entries.day, day)))
        .orderBy(asc(entries.createdAt), asc(entries.id));
      return rows.map(serializeEntry);
    },
    async dueReminders(workspaceId: string, now: Date): Promise<Entry[]> {
      const rows = await db
        .select(entryFields)
        .from(entries)
        .where(
          and(
            eq(entries.workspaceId, workspaceId),
            eq(entries.kind, "task"),
            eq(entries.completed, false),
            isNotNull(entries.reminderAt),
            lte(entries.reminderAt, now),
          ),
        )
        .orderBy(asc(entries.reminderAt), asc(entries.id))
        .limit(100);
      return rows.map(serializeEntry);
    },
    async createEntry(workspaceId: string, input: Pick<Entry, "day" | "kind" | "name">) {
      const [entry] = await db
        .insert(entries)
        .values({ workspaceId, ...input })
        .returning(entryFields);
      if (!entry) throw new Error("Entry creation failed");
      return serializeEntry(entry);
    },
    async updateEntry(
      workspaceId: string,
      id: string,
      input: { name?: string; completed?: boolean; reminderAt?: string | null },
    ) {
      const { reminderAt, ...update } = input;
      const [entry] = await db
        .update(entries)
        .set({
          ...update,
          ...(reminderAt !== undefined
            ? { reminderAt: reminderAt === null ? null : new Date(reminderAt) }
            : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(entries.workspaceId, workspaceId),
            eq(entries.id, id),
            reminderAt ? eq(entries.kind, "task") : undefined,
          ),
        )
        .returning(entryFields);
      return entry ? serializeEntry(entry) : undefined;
    },
    async deleteEntry(workspaceId: string, id: string) {
      return (
        await db
          .delete(entries)
          .where(and(eq(entries.workspaceId, workspaceId), eq(entries.id, id)))
          .returning({ id: entries.id })
      )[0];
    },
    async insights(workspaceId: string, endDate: string): Promise<Insight[]> {
      const start = shiftDay(endDate, -6);
      const rows = await db
        .select({ day: entries.day, kind: entries.kind, completed: entries.completed })
        .from(entries)
        .where(
          and(
            eq(entries.workspaceId, workspaceId),
            gte(entries.day, start),
            lte(entries.day, endDate),
          ),
        );
      return Array.from({ length: 7 }, (_, offset) => {
        const day = shiftDay(start, offset);
        const count = (kind: Entry["kind"]) => {
          const items = rows.filter((row) => row.day === day && row.kind === kind);
          return { completed: items.filter((row) => row.completed).length, total: items.length };
        };
        return { day, task: count("task"), food: count("food") };
      });
    },
  };
}
export type Store = ReturnType<typeof createStore>;
