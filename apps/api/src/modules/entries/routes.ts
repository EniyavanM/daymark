import {
  createEntrySchema,
  dateSchema,
  ENTRY_ACCEPT,
  type Entry,
  entriesSchema,
  entrySchema,
  updateEntrySchema,
} from "@tracker/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Store } from "../../db/store.js";
import { HttpError } from "../../lib/errors.js";
import type { Auth } from "../auth/service.js";

export function entryRoutes(app: FastifyInstance, auth: Auth, store: Store, now: () => Date) {
  const responseEntry = (entry: Entry, accept: string | undefined) => {
    const parsed = entrySchema.parse(entry);
    if (accept === ENTRY_ACCEPT) return parsed;
    // Previously installed PWAs use strict entry schemas without reminder metadata.
    const { reminderAt: _reminderAt, ...legacy } = parsed;
    return legacy;
  };
  const missing = () => new HttpError(404, "NOT_FOUND", "Entry not found");
  app.get("/api/v1/reminders", async (request) => {
    const { session } = await auth.require(request);
    return entriesSchema.parse(await store.dueReminders(session.workspace.id, now()));
  });
  app.get("/api/v1/entries", async (request) => {
    const { session } = await auth.require(request);
    const { date } = z.strictObject({ date: dateSchema }).parse(request.query);
    const entries = await store.listEntries(session.workspace.id, date);
    return entries.map((entry) => responseEntry(entry, request.headers.accept));
  });
  app.post("/api/v1/entries", async (request, reply) => {
    const { session } = await auth.require(request);
    const input = createEntrySchema.parse(request.body);
    return reply
      .code(201)
      .send(
        responseEntry(await store.createEntry(session.workspace.id, input), request.headers.accept),
      );
  });
  app.patch("/api/v1/entries/:id", async (request) => {
    const { session } = await auth.require(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    const updated = await store.updateEntry(
      session.workspace.id,
      id,
      updateEntrySchema.parse(request.body),
    );
    if (!updated) throw missing();
    return responseEntry(updated, request.headers.accept);
  });
  app.delete("/api/v1/entries/:id", async (request, reply) => {
    const { session } = await auth.require(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    if (!(await store.deleteEntry(session.workspace.id, id))) throw missing();
    return reply.code(204).send();
  });
}
