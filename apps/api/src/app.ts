import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import serveStatic from "@fastify/static";
import Fastify, { type FastifyRequest } from "fastify";
import { ZodError } from "zod";
import type { Store } from "./db/store.js";
import { HttpError } from "./lib/errors.js";
import { authRoutes } from "./modules/auth/routes.js";
import { createAuth } from "./modules/auth/service.js";
import { productivityRoutes } from "./modules/entries/productivity-routes.js";
import { entryRoutes } from "./modules/entries/routes.js";
import { insightRoutes } from "./modules/insights/routes.js";
import { kuralRoutes } from "./modules/kurals/routes.js";
import type { AppConfig } from "./plugins/config.js";

function isApiRoute(request: FastifyRequest) {
  return request.routeOptions.url?.startsWith("/api/") === true;
}

export async function createApp({
  store,
  config,
  now = () => new Date(),
}: {
  store: Store;
  config: AppConfig;
  now?: () => Date;
}) {
  const app = Fastify({
    bodyLimit: 16 * 1024,
    logger: {
      level: config.production ? "info" : "warn",
      redact: [
        "req.headers.cookie",
        "req.headers.authorization",
        "req.headers.x-daymark-origin",
        "res.headers.set-cookie",
      ],
    },
    trustProxy: false,
  });
  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: config.production ? [] : null,
      },
    },
  });
  const digest = (value: string) => createHash("sha256").update(value).digest();
  // Only the Pages Function knows this secret; forwarded IP headers alone are untrusted.
  app.addHook("onRequest", async (request) => {
    if (!config.originProxySecret || !isApiRoute(request)) return;
    const supplied = request.headers["x-daymark-origin"];
    if (
      typeof supplied !== "string" ||
      !timingSafeEqual(digest(supplied), digest(config.originProxySecret))
    )
      throw new HttpError(403, "PROXY_REQUIRED", "Request must use the application origin");
    const address = request.headers["x-daymark-client-ip"];
    if (typeof address !== "string" || !isIP(address))
      throw new HttpError(400, "INVALID_CLIENT", "Request could not be processed");
  });
  await app.register(rateLimit, {
    max: config.rateLimitMax ?? 300,
    timeWindow: "1 minute",
    allowList: (request) => !isApiRoute(request),
    keyGenerator: (request) =>
      config.originProxySecret && isApiRoute(request)
        ? String(request.headers["x-daymark-client-ip"])
        : request.ip,
  });
  app.addHook("onSend", async (request, reply, payload) => {
    if (isApiRoute(request)) reply.header("Cache-Control", "no-store");
    return payload;
  });
  app.addHook("onRequest", async (request) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      request.headers.origin !== config.origin
    )
      throw new HttpError(403, "ORIGIN_REJECTED", "Request origin is not allowed");
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError)
      return reply.code(400).send({
        code: "INVALID_INPUT",
        message: "Please check your input",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      });
    if (error instanceof HttpError)
      return reply.code(error.statusCode).send({ code: error.code, message: error.message });
    const status =
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      typeof error.statusCode === "number"
        ? error.statusCode
        : 500;
    if (status < 500)
      return reply.code(status).send({
        code: status === 429 ? "RATE_LIMITED" : "REQUEST_FAILED",
        message:
          status === 429
            ? "Too many requests. Please try again shortly."
            : "Request could not be processed",
      });
    request.log.error({ requestId: request.id }, "Request failed");
    return reply
      .code(500)
      .send({ code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." });
  });
  const auth = createAuth(store, config, now);
  authRoutes(app, auth, config.authRateLimitMax);
  entryRoutes(app, auth, store, now);
  productivityRoutes(app, auth, store);
  insightRoutes(app, auth, store);
  kuralRoutes(app);
  app.get("/health", async () => ({ status: "ok" }));
  app.get("/ready", async (_request, reply) => {
    try {
      await store.health();
      return { status: "ok" };
    } catch {
      return reply.code(503).send({ status: "unavailable" });
    }
  });
  if (config.staticDirectory)
    await app.register(serveStatic, { root: config.staticDirectory, wildcard: false });
  app.setNotFoundHandler((request, reply) => {
    let path: string;
    try {
      path = decodeURIComponent(request.url.split("?")[0] ?? "");
    } catch {
      return reply.code(400).send({ code: "INVALID_PATH", message: "Invalid request path" });
    }
    if (
      config.staticDirectory &&
      request.method === "GET" &&
      !/^\/(api(?:\/|$)|health|ready)/.test(path) &&
      !path.includes(".")
    )
      return reply.type("text/html").sendFile("index.html");
    return reply.code(404).send({ code: "NOT_FOUND", message: "Not found" });
  });
  return app;
}
