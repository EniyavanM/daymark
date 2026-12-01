import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../app.js";
import { testDatabase } from "./database.js";

let database: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  database = await testDatabase();
});
afterAll(async () => {
  await database.client.close();
});
const secret = "edge-test-secret-at-least-thirty-two-characters";
const origin = "https://daymark.pages.dev";

it("requires the private edge secret even on encoded API routes, before throttling", async () => {
  const app = await createApp({
    store: database.store,
    config: {
      origin,
      jwtSecret: secret,
      production: true,
      originProxySecret: secret,
      authRateLimitMax: 1,
    },
  });
  try {
    for (const url of ["/api/v1/auth/login", "/%61pi/v1/auth/login"])
      for (const supplied of [undefined, "forged"])
        expect(
          (
            await app.inject({
              method: "POST",
              url,
              headers: {
                origin,
                ...(supplied ? { "x-daymark-origin": supplied } : {}),
                "x-daymark-client-ip": "203.0.113.1",
                "x-forwarded-for": "203.0.113.1",
              },
              payload: {},
            })
          ).statusCode,
        ).toBe(403);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/auth/login",
          headers: {
            origin,
            "x-daymark-origin": secret,
            "x-daymark-client-ip": "not-an-ip",
          },
          payload: {},
        })
      ).statusCode,
    ).toBe(400);
    const login = (ip: string) =>
      app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: {
          origin,
          "x-daymark-origin": secret,
          "x-daymark-client-ip": ip,
        },
        payload: {},
      });
    expect((await login("203.0.113.1")).statusCode).toBe(400);
    expect((await login("203.0.113.1")).statusCode).toBe(429);
    expect((await login("203.0.113.2")).statusCode).toBe(400);
    expect((await app.inject("/ready")).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});
