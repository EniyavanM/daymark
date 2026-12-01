import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { users } from "../db/schema.js";
import { testDatabase } from "./database.js";

const origin = "http://localhost:5173";
const password = "My very long password!";
let clock = new Date("2026-12-01T10:00:00Z");
let database: Awaited<ReturnType<typeof testDatabase>>;
let app: Awaited<ReturnType<typeof createApp>>;
let aliceCookie = "";
let bobCookie = "";
let entryId = "";

async function register(email: string) {
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    headers: { origin },
    payload: { email, password },
  });
}
function cookieFrom(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.split(";")[0] ?? "";
}
function headers(cookie = aliceCookie) {
  return { origin, cookie };
}

beforeAll(async () => {
  database = await testDatabase();
  app = await createApp({
    store: database.store,
    config: { origin, jwtSecret: "test-only-key-that-is-at-least-32-characters", production: true },
    now: () => clock,
  });
});
afterAll(async () => {
  await app?.close();
  await database?.client.close();
});

describe("authenticated daily tracker against PostgreSQL", () => {
  it("uses the migration journal and permits repeat migration application", async () => {
    await database.applyMigrations();
    expect((await app.inject("/ready")).statusCode).toBe(200);
  });
  it("rejects untrusted and absent origins before registration", async () => {
    for (const requestHeaders of [{}, { origin: "https://evil.example" }]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        headers: requestHeaders,
        payload: { email: "x@example.com", password },
      });
      expect(response.statusCode).toBe(403);
    }
  });
  it("registers with a private workspace and a secure cookie, storing only a hash", async () => {
    const response = await register(" ALICE@example.com ");
    expect(response.statusCode).toBe(201);
    expect(response.json().user.email).toBe("alice@example.com");
    expect(response.json().workspace.timeZone).toBe("Asia/Kolkata");
    const cookies = [response.headers["set-cookie"]].flat();
    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) {
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("Secure");
      expect(cookie).toContain("SameSite=Lax");
    }
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).not.toContain("password");
    const [stored] = await database.db.select().from(users);
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored?.passwordHash).not.toBe(password);
    aliceCookie = cookieFrom(response.headers["set-cookie"]);
    const bob = await register("bob@example.com");
    bobCookie = cookieFrom(bob.headers["set-cookie"]);
    expect(bob.json().workspace.id).not.toBe(response.json().workspace.id);
  });
  it("rejects duplicate email and malformed registration", async () => {
    expect((await register("alice@example.com")).statusCode).toBe(409);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      headers: { origin },
      payload: { email: "bad", password: "short" },
    });
    expect(response.statusCode).toBe(400);
  });
  it("rejects invalid credentials without exposing which field was wrong", async () => {
    const replies = [];
    for (const email of ["alice@example.com", "nobody@example.com"]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin },
        payload: { email, password: "a wrong long password" },
      });
      expect(response.statusCode).toBe(401);
      replies.push(response.json());
    }
    expect(replies[0]).toEqual(replies[1]);
  });
  it("requires an authenticated session for private data", async () => {
    expect((await app.inject("/api/v1/entries?date=2026-12-01")).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          url: "/api/v1/auth/me",
          headers: { cookie: "__Host-tracker_session=bad" },
        })
      ).statusCode,
    ).toBe(401);
  });
  it("rejects stale workspace identity instead of writing under a newly switched cookie", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/entries",
      headers: { ...headers(), "x-workspace-id": "00000000-0000-4000-8000-000000000000" },
      payload: { day: "2026-12-01", kind: "task", name: "Stale tab" },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().code).toBe("SESSION_CHANGED");
  });
  it("creates and updates a dated task without moving or duplicating it", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/entries",
      headers: headers(),
      payload: { day: "2026-12-01", kind: "task", name: " Read " },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      day: "2026-12-01",
      kind: "task",
      name: "Read",
      completed: false,
    });
    entryId = created.json().id;
    const updated = await app.inject({
      method: "PATCH",
      url: `/api/v1/entries/${entryId}`,
      headers: headers(),
      payload: { completed: true, name: "Read a chapter" },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ id: entryId, name: "Read a chapter", completed: true });
    const list = await app.inject({ url: "/api/v1/entries?date=2026-12-01", headers: headers() });
    expect(list.json()).toHaveLength(1);
    expect(
      (await app.inject({ url: "/api/v1/entries?date=2026-12-02", headers: headers() })).json(),
    ).toEqual([]);
  });
  it("rejects empty updates, invalid dates and forged workspace fields", async () => {
    const update = await app.inject({
      method: "PATCH",
      url: `/api/v1/entries/${entryId}`,
      headers: headers(),
      payload: {},
    });
    expect(update.statusCode).toBe(400);
    expect(
      (await app.inject({ url: "/api/v1/entries?date=2026-02-30", headers: headers() })).statusCode,
    ).toBe(400);
    const create = await app.inject({
      method: "POST",
      url: "/api/v1/entries",
      headers: headers(),
      payload: { day: "2026-12-01", name: "Bad", kind: "task", workspaceId: "other" },
    });
    expect(create.statusCode).toBe(400);
  });
  it("prevents guessed entry IDs from crossing workspace boundaries", async () => {
    for (const method of ["PATCH", "DELETE"] as const) {
      const response = await app.inject({
        method,
        url: `/api/v1/entries/${entryId}`,
        headers: headers(bobCookie),
        ...(method === "PATCH" ? { payload: { completed: false } } : {}),
      });
      expect(response.statusCode).toBe(404);
    }
    expect(
      (
        await app.inject({ url: "/api/v1/entries?date=2026-12-01", headers: headers(bobCookie) })
      ).json(),
    ).toEqual([]);
  });
  it("aggregates seven private days and includes empty days as zero totals", async () => {
    await app.inject({
      method: "POST",
      url: "/api/v1/entries",
      headers: headers(),
      payload: { day: "2026-12-01", kind: "food", name: "Fruit" },
    });
    const response = await app.inject({
      url: "/api/v1/insights?endDate=2026-12-01",
      headers: headers(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toHaveLength(7);
    expect(response.json()[0]).toEqual({
      day: "2026-11-25",
      task: { completed: 0, total: 0 },
      food: { completed: 0, total: 0 },
    });
    expect(response.json()[6]).toEqual({
      day: "2026-12-01",
      task: { completed: 1, total: 1 },
      food: { completed: 0, total: 1 },
    });
    const bob = await app.inject({
      url: "/api/v1/insights?endDate=2026-12-01",
      headers: headers(bobCookie),
    });
    expect(bob.json()[6].task.total).toBe(0);
  });
  it("deletes only the requested private entry", async () => {
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/entries/${entryId}`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(204);
    expect(
      (
        await app.inject({
          method: "DELETE",
          url: `/api/v1/entries/${entryId}`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
  });
  it("revokes logged-out tokens and expires access credentials", async () => {
    expect(
      (await app.inject({ method: "POST", url: "/api/v1/auth/logout", headers: headers() }))
        .statusCode,
    ).toBe(204);
    expect((await app.inject({ url: "/api/v1/auth/me", headers: headers() })).statusCode).toBe(401);
    const login = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      headers: { origin },
      payload: { email: "alice@example.com", password },
    });
    expect(login.statusCode).toBe(200);
    const cookie = cookieFrom(login.headers["set-cookie"]);
    expect(
      (await app.inject({ url: "/api/v1/auth/me", headers: headers(cookie) })).statusCode,
    ).toBe(200);
    clock = new Date("2026-12-01T10:15:00Z");
    expect(
      (await app.inject({ url: "/api/v1/auth/me", headers: headers(cookie) })).statusCode,
    ).toBe(401);
  });
  it("returns API errors rather than SPA HTML for unknown API routes", async () => {
    const response = await app.inject("/api/v1/missing");
    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain("application/json");
  });
});
