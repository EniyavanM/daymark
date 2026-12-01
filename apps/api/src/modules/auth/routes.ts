import { credentialsSchema, sessionSchema } from "@tracker/contracts";
import type { FastifyInstance } from "fastify";
import type { Auth } from "./service.js";

export function authRoutes(app: FastifyInstance, auth: Auth, max = 10) {
  const rateLimit = { max, timeWindow: "1 minute" };
  app.post("/api/v1/auth/register", { config: { rateLimit } }, async (request, reply) => {
    const input = credentialsSchema.parse(request.body);
    const account = await auth.register(input.email, input.password);
    const session = await auth.issue(account.user.id, reply);
    return reply.code(201).send(sessionSchema.parse(session));
  });
  app.post("/api/v1/auth/login", { config: { rateLimit } }, async (request, reply) => {
    const input = credentialsSchema.parse(request.body);
    const user = await auth.login(input.email, input.password);
    return sessionSchema.parse(await auth.issue(user.id, reply));
  });
  app.get("/api/v1/auth/me", async (request) =>
    sessionSchema.parse((await auth.require(request)).session),
  );
  app.post("/api/v1/auth/refresh", { config: { rateLimit } }, async (request, reply) =>
    sessionSchema.parse(await auth.refresh(request, reply)),
  );
  app.post("/api/v1/auth/logout", async (request, reply) => {
    await auth.logout(request, reply);
    return reply.code(204).send();
  });
}
