import { dateSchema, insightsSchema } from "@tracker/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Store } from "../../db/store.js";
import type { Auth } from "../auth/service.js";

export function insightRoutes(app: FastifyInstance, auth: Auth, store: Store) {
  app.get("/api/v1/insights", async (request) => {
    const { session } = await auth.require(request);
    const { endDate } = z.strictObject({ endDate: dateSchema }).parse(request.query);
    return insightsSchema.parse(await store.insights(session.workspace.id, endDate));
  });
}
