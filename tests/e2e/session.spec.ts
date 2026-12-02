import { expect, type Page, test } from "@playwright/test";

async function register(page: Page, prefix: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  const email = `${prefix}-${crypto.randomUUID()}@example.com`;
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("My very long password!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
  return email;
}

test("focus checks preserve drafts and share a single session request", async ({ page }) => {
  await register(page, "smooth-focus");
  await page.getByLabel("New task").fill("Keep my unfinished draft");
  await page.clock.install();
  await page.clock.fastForward(31000);
  let checks = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/auth/me", async (route) => {
    checks++;
    await held;
    await route.continue().catch(() => {});
  });
  try {
    await page.evaluate(() => {
      for (let i = 0; i < 5; i++) {
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    await expect.poll(() => checks).toBe(1);
    await expect(page.getByLabel("New task")).toHaveValue("Keep my unfinished draft");
  } finally {
    release();
  }
});

test("account changes across tabs replace identity and cannot write to a stale workspace", async ({
  page,
  context,
}) => {
  const alice = await register(page, "alice-tab");
  await page.getByLabel("New task").fill("Alice private task");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Alice private task" })).toBeVisible();
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
  await second.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(second.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  const bob = await register(second, "bob-tab");
  await expect(page.getByRole("checkbox", { name: "Alice private task" })).toHaveCount(0);
  await expect(page.getByLabel("New task")).toBeEnabled();
  const me = await page.request.get("/api/v1/auth/me");
  expect((await me.json()).user.email).toBe(bob);
  expect((await page.locator(".account-info strong").textContent()) ?? "").not.toBe(alice);
  await second.close();
});

test("failed logout stays locked across reload and can be retried", async ({ page }) => {
  await register(page, "logout");
  const workspace = (await (await page.request.get("/api/v1/auth/me")).json()).workspace.id;
  const guards: (string | undefined)[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/auth/logout")
      guards.push(request.headers()["x-workspace-id"]);
  });
  await page.route("**/api/v1/auth/logout", (route) => route.abort());
  const failedLogout = page.waitForEvent("requestfailed", {
    predicate: (request) => new URL(request.url()).pathname === "/api/v1/auth/logout",
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Finish signing out." })).toBeVisible();
  await failedLogout;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Finish signing out." })).toBeVisible();
  await page.unroute("**/api/v1/auth/logout");
  await page.getByRole("button", { name: "Retry sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(401);
  expect(guards).toEqual([workspace, workspace]);
});

test("stale logout does not revoke a newly switched account", async ({ page }) => {
  const alice = await register(page, "stale-logout");
  const bob = `switched-${crypto.randomUUID()}@example.com`;
  const registered = await page.request.post("/api/v1/auth/register", {
    headers: { Origin: new URL(page.url()).origin },
    data: { email: bob, password: "My very long password!" },
  });
  expect(registered.status()).toBe(201);
  await expect(page.locator(".account-info strong")).toHaveText(alice);
  const response = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/auth/logout",
  );
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  expect((await response).status()).toBe(409);
  await expect(page.locator(".account-info strong")).toHaveText(bob);
  expect((await (await page.request.get("/api/v1/auth/me")).json()).user.email).toBe(bob);
  expect(await page.evaluate(() => localStorage.getItem("daymark:logout-pending"))).toBeNull();
});

test("session expiry locks cached private data even while offline", async ({ page, context }) => {
  await page.clock.install();
  await register(page, "expiry");
  const response = await page.request.get("/api/v1/auth/me");
  const session = await response.json();
  await context.setOffline(true);
  await page.clock.pauseAt(new Date(Date.parse(session.expiresAt) + 1000));
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await expect(page.getByLabel("New task")).toHaveCount(0);
});

test("an offline tab locks expired data when resumed after its timers paused", async ({
  page,
  context,
}) => {
  await page.clock.install();
  await register(page, "paused-expiry");
  const session = await (await page.request.get("/api/v1/auth/me")).json();
  await context.setOffline(true);
  await page.clock.setSystemTime(new Date(Date.parse(session.expiresAt) + 1000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await expect(page.getByLabel("New task")).toHaveCount(0);
});

test("a stale private write recovers an expired switched session without replaying the write", async ({
  page,
  context,
}) => {
  const alice = await register(page, "stale-renewal");
  const aliceSession = await (await page.request.get("/api/v1/auth/me")).json();
  await page.getByLabel("New task").fill("Alice private task");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Alice private task" })).toBeVisible();
  const bob = `switched-expired-${crypto.randomUUID()}@example.com`;
  const registered = await context.request.post("/api/v1/auth/register", {
    headers: { Origin: new URL(page.url()).origin },
    data: { email: bob, password: "My very long password!" },
  });
  expect(registered.status()).toBe(201);
  await context.clearCookies({ name: "tracker_dev_session" });
  await expect(page.locator(".account-info strong")).toHaveText(alice);

  const refreshes: { workspace: string | undefined; status: number }[] = [];
  const writes: number[] = [];
  page.on("response", (response) => {
    const path = new URL(response.url()).pathname;
    if (path === "/api/v1/auth/refresh")
      refreshes.push({
        workspace: response.request().headers()["x-workspace-id"],
        status: response.status(),
      });
    if (path === "/api/v1/entries" && response.request().method() === "POST")
      writes.push(response.status());
  });
  await page.getByLabel("New task").fill("Stale private task");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.locator(".account-info strong")).toHaveText(bob);
  await expect(page.getByLabel("New task")).toBeEnabled();
  await expect(page.getByRole("checkbox", { name: "Alice private task" })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Stale private task" })).toHaveCount(0);
  expect(refreshes).toEqual([
    { workspace: aliceSession.workspace.id, status: 409 },
    { workspace: undefined, status: 200 },
  ]);
  expect(writes).toEqual([401]);
});

test("persistent session failure does not create an automatic request loop", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/v1/auth/me", (route) => {
    requests++;
    return route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ message: "Unavailable" }),
    });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Let's reconnect." })).toBeVisible();
  await page.clock.install();
  await page.clock.fastForward(30000);
  expect(requests).toBe(1);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => requests).toBe(2);
});

test("an expired access cookie renews once across tabs and rotates the protected refresh cookie", async ({
  page,
  context,
}) => {
  await register(page, "renewal");
  await page.getByLabel("New task").fill("Survives access renewal");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Survives access renewal" })).toBeVisible();
  const before = (await context.cookies()).find((cookie) => cookie.name === "tracker_dev_refresh");
  expect(before?.httpOnly).toBe(true);
  expect(before?.sameSite).toBe("Lax");
  const family = await (await page.request.get("/api/v1/auth/me")).json();
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.getByLabel("New task")).toBeVisible();
  let rotations = 0;
  context.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/auth/refresh") rotations++;
  });
  await context.clearCookies({ name: "tracker_dev_session" });
  await Promise.all([page.reload(), second.reload()]);
  await expect(page.getByRole("checkbox", { name: "Survives access renewal" })).toBeVisible();
  await expect(second.getByRole("checkbox", { name: "Survives access renewal" })).toBeVisible();
  expect(rotations).toBe(1);
  const after = (await context.cookies()).find((cookie) => cookie.name === "tracker_dev_refresh");
  expect(after?.value).toBeTruthy();
  expect(after?.value).not.toBe(before?.value);
  // Max-Age is relative to receipt time; browser fractional seconds can differ.
  expect(after?.expires).toBeLessThanOrEqual((before?.expires ?? 0) + 1.5);
  const renewed = await (await page.request.get("/api/v1/auth/me")).json();
  expect(renewed.refreshExpiresAt).toBe(family.refreshExpiresAt);
});

test("a device clock ahead of the server does not create a renewal loop", async ({ page }) => {
  await page.clock.install({ time: new Date(Date.now() + 3600000) });
  let renewals = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/auth/refresh") renewals++;
  });
  await register(page, "clock-skew");
  const before = renewals;
  await page.clock.fastForward(5000);
  await expect(page.getByLabel("New task")).toBeEnabled();
  expect(renewals).toBe(before);
});
