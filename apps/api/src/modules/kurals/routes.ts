import { dateSchema, kuralSchema } from "@tracker/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { dailyKural } from "./service.js";

export function kuralRoutes(app: FastifyInstance) {
  app.get("/api/v1/kurals/daily", async (request) => {
    const { date } = z.strictObject({ date: dateSchema }).parse(request.query);
    return kuralSchema.parse(dailyKural(date));
  });
}
