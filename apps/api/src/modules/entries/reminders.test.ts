import { ENTRY_ACCEPT } from "@tracker/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { testDatabase } from "../../test/database.js";

const origin = "http://localhost:5173";
const now = new Date("2026-12-02T10:00:00Z");
let database: Awaited<ReturnType<typeof testDatabase>>;
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  database = await testDatabase();
  app = await createApp({
    store: database.store,
    now: () => now,
    config: {
      origin,
      jwtSecret: "test-only-key-that-is-at-least-32-characters",
      production: false,
      authRateLimitMax: 1000,
    },
  });
});
afterAll(async () => {
  await app?.close();
  await database?.client.close();
});

async function account() {
  const result = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    headers: { origin },
    payload: { email: `${crypto.randomUUID()}@example.com`, password: "My very long password!" },
  });
  expect(result.statusCode).toBe(201);
  const cookie = [result.headers["set-cookie"]].flat()[0]?.split(";")[0] ?? "";
  return { origin, cookie, accept: ENTRY_ACCEPT };
}
async function create(headers: { origin: string; cookie: string }, kind = "task") {
  const result = await app.inject({
    method: "POST",
    url: "/api/v1/entries",
    headers,
    payload: { day: "2026-12-01", kind, name: `Entry ${crypto.randomUUID()}` },
  });
  expect(result.statusCode).toBe(201);
  return result.json();
}
function update(headers: { origin: string; cookie: string }, id: string, payload: object) {
  return app.inject({ method: "PATCH", url: `/api/v1/entries/${id}`, headers, payload });
}

it("persists a UTC reminder and returns only due incomplete tasks across dates", async () => {
  const headers = await account();
  const due = await create(headers);
  const future = await create(headers);
  const completed = await create(headers);
  expect(due.reminderAt).toBeNull();
  const reminderAt = "2026-12-02T09:59:00.000Z";
  const saved = await update(headers, due.id, { reminderAt });
  expect(saved.statusCode).toBe(200);
  expect(saved.json().reminderAt).toBe(reminderAt);
  await update(headers, future.id, { reminderAt: "2026-12-02T10:00:01.000Z" });
  await update(headers, completed.id, { reminderAt, completed: true });
  const stored = await app.inject({ url: "/api/v1/entries?date=2026-12-01", headers });
  expect(stored.json().find((entry: { id: string }) => entry.id === due.id).reminderAt).toBe(
    reminderAt,
  );
  const response = await app.inject({ url: "/api/v1/reminders", headers });
  expect(response.statusCode).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.json()).toEqual([saved.json()]);
});

it("protects reminder reads and writes with authenticated workspace authorization", async () => {
  const alice = await account();
  const bob = await account();
  const entry = await create(alice);
  const reminderAt = "2026-12-02T09:00:00.000Z";
  await update(alice, entry.id, { reminderAt });
  expect((await app.inject("/api/v1/reminders")).statusCode).toBe(401);
  expect((await app.inject({ url: "/api/v1/reminders", headers: bob })).json()).toEqual([]);
  expect((await update(bob, entry.id, { reminderAt: null })).statusCode).toBe(404);
  expect(
    (await app.inject({ url: "/api/v1/reminders", headers: alice })).json()[0].reminderAt,
  ).toBe(reminderAt);
  expect(
    (await update({ ...alice, origin: "https://evil.example" }, entry.id, { reminderAt: null }))
      .statusCode,
  ).toBe(403);
});

it("clears dismissed schedules and excludes completed and deleted tasks", async () => {
  const headers = await account();
  for (const action of ["dismiss", "complete", "delete"]) {
    const entry = await create(headers);
    await update(headers, entry.id, { reminderAt: "2026-12-02T09:00:00.000Z" });
    if (action === "delete")
      expect(
        (await app.inject({ method: "DELETE", url: `/api/v1/entries/${entry.id}`, headers }))
          .statusCode,
      ).toBe(204);
    else {
      const response = await update(
        headers,
        entry.id,
        action === "dismiss" ? { reminderAt: null } : { completed: true },
      );
      expect(response.statusCode).toBe(200);
      if (action === "dismiss") expect(response.json().reminderAt).toBeNull();
    }
    expect((await app.inject({ url: "/api/v1/reminders", headers })).json()).toEqual([]);
  }
});

it("rejects malformed reminder timestamps and schedules on food entries", async () => {
  const headers = await account();
  const task = await create(headers);
  const food = await create(headers, "food");
  for (const reminderAt of [
    "tomorrow",
    "2026-02-30T10:00:00Z",
    "0000-01-01T00:00:00Z",
    "2101-01-01T00:00:00Z",
    "",
    123,
  ])
    expect((await update(headers, task.id, { reminderAt })).statusCode).toBe(400);
  expect(
    (await update(headers, food.id, { reminderAt: "2026-12-02T09:00:00.000Z" })).statusCode,
  ).toBe(404);
  expect((await app.inject({ url: "/api/v1/reminders", headers })).json()).toEqual([]);
});

it("keeps legacy entry response shapes compatible with already installed PWA clients", async () => {
  const headers = await account();
  const legacy = { origin: headers.origin, cookie: headers.cookie };
  const created = await create(legacy);
  expect(created).not.toHaveProperty("reminderAt");
  const updated = await update(legacy, created.id, { name: "Legacy rename" });
  expect(updated.statusCode).toBe(200);
  expect(updated.json()).not.toHaveProperty("reminderAt");
  const list = await app.inject({ url: "/api/v1/entries?date=2026-12-01", headers: legacy });
  expect(list.json()[0]).not.toHaveProperty("reminderAt");
});
