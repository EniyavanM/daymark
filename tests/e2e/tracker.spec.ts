import { expect, type Page, test } from "@playwright/test";

async function createAccount(page: Page, prefix: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  const email = `${prefix}-${crypto.randomUUID()}@example.com`;
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("My very long password!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
  return email;
}

test("midnight starts an empty day and preserves intentionally selected history", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-01T18:29:59Z") });
  await page.clock.setFixedTime(new Date("2026-12-01T18:29:59Z"));
  await createAccount(page, "midnight");
  await expect(page.getByLabel("Selected date")).toHaveValue("2026-12-01");
  await page.clock.setFixedTime(new Date("2026-12-01T18:30:01Z"));
  await page.clock.fastForward(1000);
  await expect(page.getByLabel("Selected date")).toHaveValue("2026-12-02");
});

test("checkbox feedback is immediate and rolls back when saving fails", async ({ page }) => {
  await createAccount(page, "pending-toggle");
  await page.getByLabel("New task").fill("Instant feedback");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  const checkbox = page.getByRole("checkbox", { name: "Instant feedback", exact: true });
  await expect(checkbox).toBeEnabled();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/entries/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    await held;
    await route.abort();
  });
  try {
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await expect(page.getByRole("status").filter({ hasText: "Saving" })).toBeVisible();
    release();
    await expect(checkbox).not.toBeChecked();
    await expect(page.getByRole("alert")).toContainText("connect");
  } finally {
    release();
  }
});

test("creating an entry shows pending feedback and uses the confirmed result without refetching entries", async ({
  page,
}) => {
  await createAccount(page, "pending-create");
  await expect(page.getByLabel("New task")).toBeEnabled();
  let reads = 0;
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/entries" && request.method() === "GET")
      reads++;
  });
  await page.route("**/api/v1/entries", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  try {
    await page.getByLabel("New task").fill("Visible while saving");
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await expect(
      page.getByRole("checkbox", { name: "Visible while saving", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Saving" })).toBeVisible();
    release();
    await expect(page.getByLabel("New task")).toBeEnabled();
    await expect(page.getByLabel("New task")).toHaveValue("");
    expect(reads).toBe(0);
    await page.reload();
    await expect(
      page.getByRole("checkbox", { name: "Visible while saving", exact: true }),
    ).toBeVisible();
  } finally {
    release();
  }
});

test("history stays selected across midnight and the calendar returns to the new today", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-01T18:29:59Z") });
  await page.clock.setFixedTime(new Date("2026-12-01T18:29:59Z"));
  await createAccount(page, "history");
  await page.getByLabel("Selected date").fill("2026-11-20");
  await page.clock.setFixedTime(new Date("2026-12-01T18:30:01Z"));
  await page.clock.fastForward(1000);
  await expect(page.getByLabel("Selected date")).toHaveValue("2026-11-20");
  await page.getByRole("button", { name: "Open calendar" }).click();
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page.getByLabel("Selected date")).toHaveValue("2026-12-02");
  await page.getByRole("button", { name: "Open calendar" }).click();
  await page.getByRole("button", { name: "Thursday, December 3rd, 2026", exact: true }).click();
  await expect(page.getByLabel("Selected date")).toHaveValue("2026-12-03");
});

test("delete feedback restores the item when the server rejects the save", async ({ page }) => {
  await createAccount(page, "pending-delete");
  await page.getByLabel("New task").fill("Restore on failure");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete Restore on failure" })).toBeEnabled();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/entries/*", async (route) => {
    if (route.request().method() !== "DELETE") return route.continue();
    await held;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ message: "Save unavailable" }),
    });
  });
  try {
    await page.getByRole("button", { name: "Delete Restore on failure" }).click();
    await expect(
      page.getByRole("checkbox", { name: "Restore on failure", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Saving" })).toBeVisible();
    release();
    await expect(
      page.getByRole("checkbox", { name: "Restore on failure", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("Save unavailable");
  } finally {
    release();
  }
});

test("private dated checklists persist, calendar history works, and logout isolates accounts", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  const email = `tracker-${crypto.randomUUID()}@example.com`;
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("My very long password!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
  await page.getByLabel("Selected date").fill("2026-12-01");
  await page.getByLabel("New task").fill("Read a chapter");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Read a chapter", exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Read a chapter", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Read a chapter", exact: true })).toBeChecked();
  await page.getByLabel("New food").fill("Breakfast");
  await page.getByRole("button", { name: "Add food", exact: true }).click();
  await page.getByRole("checkbox", { name: "Breakfast", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Breakfast", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Rename Read a chapter" }).click();
  await page.getByLabel("Rename task").fill("Read two chapters");
  await page.getByRole("button", { name: "Save name", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Read two chapters", exact: true }),
  ).toBeChecked();
  await page.reload();
  await expect(
    page.getByRole("checkbox", { name: "Read two chapters", exact: true }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page.getByRole("checkbox", { name: "Read two chapters", exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Read two chapters", exact: true }),
  ).toBeChecked();
  await expect(page.getByText("Tasks: 1 of 1 completed this week", { exact: true })).toBeVisible();
  await expect(page.getByText("Food: 1 of 1 completed this week", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("dashboard.png"), fullPage: true });
  await page.getByRole("button", { name: "Delete Read two chapters" }).click();
  await expect(page.getByRole("checkbox", { name: "Read two chapters", exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("My very long password!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Breakfast", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email address").fill(`second-${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("Another long password!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Selected date").fill("2026-12-01");
  await expect(page.getByRole("checkbox", { name: "Breakfast", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("PWA serves a static offline shell and never caches private API data", async ({
  page,
  context,
  request,
}) => {
  const manifestResponse = await request.get("/manifest.webmanifest");
  expect(manifestResponse.ok()).toBe(true);
  const manifest = await manifestResponse.json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.some((icon: { sizes: string }) => icon.sizes === "512x512")).toBe(true);
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await createAccount(page, "pwa");
  await expect(page.getByLabel("New task")).toBeEnabled();
  const apiCacheControl = await page.evaluate(async () =>
    (await fetch("/api/v1/entries?date=2026-12-01", { credentials: "same-origin" })).headers.get(
      "cache-control",
    ),
  );
  expect(apiCacheControl).toBe("no-store");
  const cachedApi = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = (
      await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))
    ).flat();
    return requests.some((item) => new URL(item.url).pathname.startsWith("/api/"));
  });
  expect(cachedApi).toBe(false);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("offline");
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
});

test("failed saves show an error and offline mode disables new entries", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email address").fill(`failure-${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("My very long password!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByLabel("New task")).toBeVisible();
  await page.route("**/api/v1/entries", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByLabel("New task").fill("This must not disappear");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("connect");
  await expect(page.getByLabel("New task")).toHaveValue("This must not disappear");
  await context.setOffline(true);
  await expect(page.getByLabel("New task")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Add task", exact: true })).toBeDisabled();
});
