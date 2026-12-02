import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { testDatabase } from "../../test/database.js";

const origin = "http://localhost:5173";
let database: Awaited<ReturnType<typeof testDatabase>>;
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  database = await testDatabase();
  app = await createApp({
    store: database.store,
    config: {
      origin,
      jwtSecret: "disposable-validation-test-secret-at-least-32-chars",
      production: false,
      authRateLimitMax: 1000,
    },
  });
});
afterAll(async () => {
  await app?.close();
  await database?.client.close();
});

it("rejects short and overlong signup passwords without creating accounts, and accepts twelve characters", async () => {
  for (const password of ["", "short-pass!", "x".repeat(129)]) {
    const email = `${crypto.randomUUID()}@example.com`;
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      headers: { origin },
      payload: { email, password },
    });
    expect(response.statusCode).toBe(400);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(await database.store.findUser(email)).toBeUndefined();
  }
  const email = `${crypto.randomUUID()}@example.com`;
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    headers: { origin },
    payload: { email, password: "ValidPass123" },
  });
  expect(response.statusCode).toBe(201);
  const stored = await database.store.findUser(email);
  expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
  expect(stored?.passwordHash).not.toBe("ValidPass123");
});

it("returns the correct-email validation message before creating an account", async () => {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    headers: { origin },
    payload: { email: "wrong-email", password: "ValidPass123" },
  });
  expect(response.statusCode).toBe(400);
  expect(response.json().issues).toContainEqual({
    path: "email",
    message: "Enter a correct email address",
  });
  expect(await database.store.findUser("wrong-email")).toBeUndefined();
});
