import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { entries as entryTable } from "../../db/schema.js";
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
      jwtSecret: "productivity-test-key-at-least-32-characters",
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
  return {
    origin,
    cookie: [result.headers["set-cookie"]].flat()[0]?.split(";")[0] ?? "",
    accept: "application/vnd.daymark.entries-v2+json",
  };
}
type Headers = Awaited<ReturnType<typeof account>>;
async function entry(headers: Headers, name: string, day = "2026-12-01", kind = "task") {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/entries",
    headers,
    payload: { name, day, kind },
  });
  expect(response.statusCode).toBe(201);
  return response.json();
}
const post = (headers: Headers, url: string, payload: object) =>
  app.inject({ method: "POST", url, headers, payload });
const get = (headers: Headers, url: string) => app.inject({ url, headers });

it("copies selected incomplete tasks atomically without changing history or repeating copies", async () => {
  const headers = await account();
  const task = await entry(headers, "Read");
  const body = { sourceDay: "2026-12-01", targetDay: "2026-12-02", ids: [task.id] };
  const results = await Promise.all([
    post(headers, "/api/v1/carry", body),
    post(headers, "/api/v1/carry", body),
  ]);
  expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
  const copies = (await get(headers, "/api/v1/entries?date=2026-12-02")).json();
  expect(copies).toHaveLength(1);
  expect(copies[0]).toMatchObject({ name: "Read", completed: false, reminderAt: null });
  expect(copies[0]).not.toHaveProperty("sourceKey");
  expect((await get(headers, "/api/v1/entries?date=2026-12-01")).json()).toEqual([task]);
  await app.inject({ method: "DELETE", url: `/api/v1/entries/${copies[0].id}`, headers });
  // Deleting the copy deliberately permits copying again; history is never modified.
  expect((await post(headers, "/api/v1/carry", body)).statusCode).toBe(200);
});

it("rejects foreign, completed, food, wrong-date and invalid carry requests without partial writes", async () => {
  const alice = await account(),
    bob = await account();
  const task = await entry(alice, "Private");
  const food = await entry(alice, "Breakfast", "2026-12-01", "food");
  for (const [headers, ids] of [
    [bob, [task.id]],
    [alice, [task.id, food.id]],
  ] as const) {
    expect(
      (
        await post(headers, "/api/v1/carry", {
          sourceDay: "2026-12-01",
          targetDay: "2026-12-02",
          ids,
        })
      ).statusCode,
    ).toBe(404);
    expect((await get(headers, "/api/v1/entries?date=2026-12-02")).json()).toEqual([]);
  }
  await app.inject({
    method: "PATCH",
    url: `/api/v1/entries/${task.id}`,
    headers: alice,
    payload: { completed: true },
  });
  expect(
    (
      await post(alice, "/api/v1/carry", {
        sourceDay: "2026-12-01",
        targetDay: "2026-12-02",
        ids: [task.id],
      })
    ).statusCode,
  ).toBe(404);
  for (const body of [
    { sourceDay: "2026-12-02", targetDay: "2026-12-01", ids: [task.id] },
    { sourceDay: "2026-12-01", targetDay: "2026-12-02", ids: [] },
  ])
    expect((await post(alice, "/api/v1/carry", body)).statusCode).toBe(400);
  expect((await app.inject("/api/v1/templates")).statusCode).toBe(401);
});

it("saves private templates, applies without duplicates, and supports deletion", async () => {
  const alice = await account(),
    bob = await account();
  const response = await post(alice, "/api/v1/templates", {
    name: "Morning",
    items: [
      { kind: "task", name: "Read" },
      { kind: "food", name: "Breakfast" },
    ],
  });
  expect(response.statusCode).toBe(201);
  const template = response.json();
  expect((await get(bob, "/api/v1/templates")).json()).toEqual([]);
  expect(
    (await post(bob, `/api/v1/templates/${template.id}/apply`, { day: "2026-12-02" })).statusCode,
  ).toBe(404);
  await entry(alice, "READ", "2026-12-02");
  await Promise.all([
    post(alice, `/api/v1/templates/${template.id}/apply`, { day: "2026-12-02" }),
    post(alice, `/api/v1/templates/${template.id}/apply`, { day: "2026-12-02" }),
  ]);
  expect((await get(alice, "/api/v1/entries?date=2026-12-02")).json()).toHaveLength(2);
  expect(
    (await app.inject({ method: "DELETE", url: `/api/v1/templates/${template.id}`, headers: bob }))
      .statusCode,
  ).toBe(404);
  expect(
    (
      await app.inject({
        method: "DELETE",
        url: `/api/v1/templates/${template.id}`,
        headers: alice,
      })
    ).statusCode,
  ).toBe(204);
  expect((await get(alice, "/api/v1/templates")).json()).toEqual([]);
  expect(
    (
      await post(alice, "/api/v1/templates", {
        name: "Too large",
        items: Array.from({ length: 31 }, () => ({ kind: "task", name: "Read" })),
      })
    ).statusCode,
  ).toBe(400);
});

it("returns accurate bounded progress and safe UTF-8 CSV only for the active workspace", async () => {
  const alice = await account(),
    bob = await account();
  const first = await entry(alice, '=HYPERLINK("evil")');
  await entry(alice, 'தமிழ், "meal"\nnext', "2026-12-02", "food");
  await app.inject({
    method: "PATCH",
    url: `/api/v1/entries/${first.id}`,
    headers: alice,
    payload: { completed: true },
  });
  const range = "start=2026-12-01&end=2026-12-03";
  const progress = await get(alice, `/api/v1/progress?${range}`);
  expect(progress.statusCode).toBe(200);
  expect(progress.json()).toEqual([
    { day: "2026-12-01", completed: 1, total: 1 },
    { day: "2026-12-02", completed: 0, total: 1 },
    { day: "2026-12-03", completed: 0, total: 0 },
  ]);
  const exported = await get(alice, `/api/v1/export?${range}`);
  expect(exported.statusCode).toBe(200);
  expect(exported.headers["cache-control"]).toBe("no-store");
  expect(exported.json().csv).toContain(`"'=HYPERLINK(""evil"")"`);
  expect(exported.json().csv).toContain('தமிழ், ""meal""\nnext');
  expect((await get(bob, `/api/v1/export?${range}`)).json().csv).not.toContain("தமிழ்");
  expect((await get(alice, "/api/v1/export?start=2025-01-01&end=2026-12-31")).statusCode).toBe(400);
  expect((await get(alice, "/api/v1/progress?start=2026-12-03&end=2026-12-01")).statusCode).toBe(
    400,
  );
});

it("enforces template, selection, export and workspace limits at trusted boundaries", async () => {
  const headers = await account();
  const me = (await get(headers, "/api/v1/auth/me")).json();
  for (let index = 0; index < 20; index++)
    expect(
      (
        await post(headers, "/api/v1/templates", {
          name: `Routine ${index}`,
          items: [{ name: "Read", kind: "task" }],
        })
      ).statusCode,
    ).toBe(201);
  expect(
    (
      await post(headers, "/api/v1/templates", {
        name: "Extra",
        items: [{ name: "Read", kind: "task" }],
      })
    ).statusCode,
  ).toBe(422);
  expect(
    (
      await post(headers, "/api/v1/carry", {
        sourceDay: "2026-12-01",
        targetDay: "2026-12-02",
        ids: Array.from({ length: 101 }, () => crypto.randomUUID()),
      })
    ).statusCode,
  ).toBe(400);
  const stale = await post(
    { ...headers, "x-workspace-id": "00000000-0000-4000-8000-000000000001" },
    "/api/v1/templates",
    { name: "Stale", items: [{ kind: "task", name: "Write" }] },
  );
  expect(stale.statusCode).toBe(409);
  expect(
    (
      await post({ ...headers, origin: "https://evil.example" }, "/api/v1/templates", {
        name: "Forged",
        items: [{ kind: "task", name: "Write" }],
      })
    ).statusCode,
  ).toBe(403);
  for (let offset = 0; offset < 10001; offset += 1000)
    await database.db.insert(entryTable).values(
      Array.from({ length: Math.min(1000, 10001 - offset) }, () => ({
        workspaceId: me.workspace.id,
        day: "2026-12-02",
        kind: "task" as const,
        name: "Export limit row",
      })),
    );
  const exported = await get(headers, "/api/v1/export?start=2026-12-02&end=2026-12-02");
  expect(exported.statusCode).toBe(422);
  expect(exported.json().code).toBe("EXPORT_LIMIT");
});

it("accepts the documented full Tamil template size and returns a non-session quota error", async () => {
  const headers = await account();
  for (const name of ["தமிழ்".repeat(40), "\u0001".repeat(200)]) {
    const result = await post(headers, "/api/v1/templates", {
      name: "Large routine",
      items: Array.from({ length: 30 }, () => ({ kind: "task", name })),
    });
    expect(result.statusCode).toBe(201);
  }
  for (let index = 2; index < 20; index++)
    await post(headers, "/api/v1/templates", {
      name: `Routine ${index}`,
      items: [{ name: "Read", kind: "task" }],
    });
  const full = await post(headers, "/api/v1/templates", {
    name: "Extra",
    items: [{ name: "Read", kind: "task" }],
  });
  expect(full.statusCode).toBe(422);
  expect(full.json().code).toBe("TEMPLATE_LIMIT");
});
