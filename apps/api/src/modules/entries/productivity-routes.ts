import {
  carrySchema,
  copyResultSchema,
  dateSchema,
  exportSchema,
  progressSchema,
  rangeSchema,
  templateInputSchema,
  templateSchema,
  templatesSchema,
} from "@tracker/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Store } from "../../db/store.js";
import type { Auth } from "../auth/service.js";
import { entriesCsv } from "./csv.js";

export function productivityRoutes(app: FastifyInstance, auth: Auth, store: Store) {
  app.post("/api/v1/carry", async (request) => {
    const { session } = await auth.require(request);
    return copyResultSchema.parse(
      await store.carry(session.workspace.id, carrySchema.parse(request.body)),
    );
  });
  app.get("/api/v1/templates", async (request) => {
    const { session } = await auth.require(request);
    return templatesSchema.parse(await store.templates(session.workspace.id));
  });
  app.post("/api/v1/templates", { bodyLimit: 64 * 1024 }, async (request, reply) => {
    const { session } = await auth.require(request);
    return reply
      .code(201)
      .send(
        templateSchema.parse(
          await store.saveTemplate(session.workspace.id, templateInputSchema.parse(request.body)),
        ),
      );
  });
  app.delete("/api/v1/templates/:id", async (request, reply) => {
    const { session } = await auth.require(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    await store.deleteTemplate(session.workspace.id, id);
    return reply.code(204).send();
  });
  app.post("/api/v1/templates/:id/apply", async (request) => {
    const { session } = await auth.require(request);
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    const { day } = z.strictObject({ day: dateSchema }).parse(request.body);
    return copyResultSchema.parse(await store.applyTemplate(session.workspace.id, id, day));
  });
  app.get("/api/v1/progress", async (request) => {
    const { session } = await auth.require(request);
    const { start, end } = rangeSchema.parse(request.query);
    return progressSchema.parse(await store.progress(session.workspace.id, start, end));
  });
  app.get("/api/v1/export", async (request) => {
    const { session } = await auth.require(request);
    const { start, end } = rangeSchema.parse(request.query);
    const rows = await store.exportEntries(session.workspace.id, start, end);
    return exportSchema.parse({ csv: entriesCsv(rows), rows: rows.length });
  });
}
