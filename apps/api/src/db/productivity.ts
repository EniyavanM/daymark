import { randomUUID } from "node:crypto";
import { type Entry, shiftDay, type TemplateInput, templatesSchema } from "@tracker/contracts";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { HttpError } from "../lib/errors.js";
import { entries, workspaces } from "./schema.js";
import type { Database } from "./store.js";

const missing = () =>
  new HttpError(404, "NOT_FOUND", "The selected items were not found or are no longer available");
const key = (entry: { kind: string; name: string }) =>
  `${entry.kind}:${entry.name.trim().toLowerCase()}`;
export function createProductivityStore(db: Database) {
  async function copy(
    workspaceId: string,
    day: string,
    source: { name: string; kind: Entry["kind"]; sourceKey: string }[],
    tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  ) {
    const existing = await tx
      .select({ name: entries.name, kind: entries.kind, sourceKey: entries.sourceKey })
      .from(entries)
      .where(and(eq(entries.workspaceId, workspaceId), eq(entries.day, day)));
    const names = new Set(existing.map(key));
    const sources = new Set(existing.map((item) => item.sourceKey));
    const values = source
      .filter((item) => {
        if (names.has(key(item)) || sources.has(item.sourceKey)) return false;
        names.add(key(item));
        sources.add(item.sourceKey);
        return true;
      })
      .map((item) => ({ ...item, workspaceId, day }));
    const inserted = values.length
      ? await tx.insert(entries).values(values).onConflictDoNothing().returning({ id: entries.id })
      : [];
    return { created: inserted.length, skipped: source.length - inserted.length };
  }
  async function lock(
    tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
    workspaceId: string,
  ) {
    const [workspace] = await tx
      .select({ routines: workspaces.routines })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for("update");
    if (!workspace) throw missing();
    return templatesSchema.parse(workspace.routines);
  }
  return {
    async carry(
      workspaceId: string,
      input: { sourceDay: string; targetDay: string; ids: string[] },
    ) {
      return db.transaction(async (tx) => {
        await lock(tx, workspaceId);
        const ids = [...new Set(input.ids)];
        const selected = await tx
          .select({ id: entries.id, name: entries.name, kind: entries.kind })
          .from(entries)
          .where(
            and(
              eq(entries.workspaceId, workspaceId),
              eq(entries.day, input.sourceDay),
              eq(entries.kind, "task"),
              eq(entries.completed, false),
              inArray(entries.id, ids),
            ),
          )
          .for("update");
        if (selected.length !== ids.length) throw missing();
        return copy(
          workspaceId,
          input.targetDay,
          selected.map((item) => ({
            name: item.name,
            kind: item.kind,
            sourceKey: `carry:${item.id}`,
          })),
          tx,
        );
      });
    },
    async templates(workspaceId: string) {
      const [workspace] = await db
        .select({ routines: workspaces.routines })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      if (!workspace) throw missing();
      return templatesSchema.parse(workspace.routines);
    },
    async saveTemplate(workspaceId: string, input: TemplateInput) {
      return db.transaction(async (tx) => {
        const routines = await lock(tx, workspaceId);
        if (routines.length >= 20)
          throw new HttpError(
            422,
            "TEMPLATE_LIMIT",
            "You can save up to 20 templates. Delete one before adding another.",
          );
        const routine = { ...input, id: randomUUID() };
        await tx
          .update(workspaces)
          .set({ routines: [...routines, routine] })
          .where(eq(workspaces.id, workspaceId));
        return routine;
      });
    },
    async deleteTemplate(workspaceId: string, id: string) {
      await db.transaction(async (tx) => {
        const routines = await lock(tx, workspaceId);
        if (!routines.some((item) => item.id === id)) throw missing();
        await tx
          .update(workspaces)
          .set({ routines: routines.filter((item) => item.id !== id) })
          .where(eq(workspaces.id, workspaceId));
      });
    },
    async applyTemplate(workspaceId: string, id: string, day: string) {
      return db.transaction(async (tx) => {
        const routine = (await lock(tx, workspaceId)).find((item) => item.id === id);
        if (!routine) throw missing();
        return copy(
          workspaceId,
          day,
          routine.items.map((item, index) => ({ ...item, sourceKey: `template:${id}:${index}` })),
          tx,
        );
      });
    },
    async progress(workspaceId: string, start: string, end: string) {
      const rows = await db
        .select({ day: entries.day, completed: entries.completed })
        .from(entries)
        .where(
          and(eq(entries.workspaceId, workspaceId), gte(entries.day, start), lte(entries.day, end)),
        );
      const counts = new Map<string, { completed: number; total: number }>();
      for (const row of rows) {
        const count = counts.get(row.day) ?? { completed: 0, total: 0 };
        count.total++;
        if (row.completed) count.completed++;
        counts.set(row.day, count);
      }
      const length = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
      return Array.from({ length }, (_, offset) => {
        const day = shiftDay(start, offset);
        return { day, ...(counts.get(day) ?? { completed: 0, total: 0 }) };
      });
    },
    async exportEntries(workspaceId: string, start: string, end: string): Promise<Entry[]> {
      const rows = await db
        .select({
          id: entries.id,
          name: entries.name,
          kind: entries.kind,
          day: entries.day,
          completed: entries.completed,
          reminderAt: entries.reminderAt,
        })
        .from(entries)
        .where(
          and(eq(entries.workspaceId, workspaceId), gte(entries.day, start), lte(entries.day, end)),
        )
        .orderBy(asc(entries.day), asc(entries.createdAt), asc(entries.id))
        .limit(10001);
      if (rows.length > 10000)
        throw new HttpError(
          422,
          "EXPORT_LIMIT",
          "This range has more than 10,000 entries. Choose a smaller date range.",
        );
      return rows.map((row) => ({ ...row, reminderAt: row.reminderAt?.toISOString() ?? null }));
    },
  };
}
