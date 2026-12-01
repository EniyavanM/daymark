import { expect, it } from "vitest";
import { createApp } from "../app.js";
import { testDatabase } from "./database.js";

it("withholds readiness until the application migration exists and can be read", async () => {
  const database = await testDatabase(false);
  const app = await createApp({
    store: database.store,
    config: {
      origin: "http://localhost:5173",
      jwtSecret: "readiness-only-secret-at-least-32-characters",
      production: false,
    },
  });
  try {
    expect((await app.inject("/health")).statusCode).toBe(200);
    expect((await app.inject("/ready")).statusCode).toBe(503);
    await database.applyMigrations();
    expect((await app.inject("/ready")).statusCode).toBe(200);
  } finally {
    await app.close();
    await database.client.close();
  }
});

it("rate limits API requests without blocking the application shell or health checks", async () => {
  const database = await testDatabase(false);
  const app = await createApp({
    store: database.store,
    config: {
      origin: "http://localhost:5173",
      jwtSecret: "rate-limit-only-secret-at-least-32-characters",
      production: false,
      rateLimitMax: 2,
    },
  });
  try {
    expect((await app.inject("/api/v1/kurals/daily?date=2026-12-01")).statusCode).toBe(200);
    expect((await app.inject("/api/v1/kurals/daily?date=2026-12-01")).statusCode).toBe(200);
    expect((await app.inject("/api/v1/kurals/daily?date=2026-12-01")).statusCode).toBe(429);
    for (let count = 0; count < 4; count++)
      expect((await app.inject("/health")).statusCode).toBe(200);
  } finally {
    await app.close();
    await database.client.close();
  }
});
