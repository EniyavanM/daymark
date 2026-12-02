import { expect, type Page, test } from "@playwright/test";

test.use({ timezoneId: "Asia/Kolkata" });

async function register(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email address").fill(`checklist-${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("My very long password!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByLabel("New task")).toBeEnabled();
}

async function add(page: Page, kind: "task" | "food", name: string) {
  await page.getByLabel(`New ${kind}`).fill(name);
  await page.getByRole("button", { name: `Add ${kind}`, exact: true }).click();
  await expect(page.getByLabel(`New ${kind}`)).toHaveValue("");
  await expect(page.getByLabel(`New ${kind}`)).toBeEnabled();
}

test("search and status filters combine locally without changing totals or the food list", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Read a chapter");
  await add(page, "task", "Walk outside");
  await add(page, "food", "Breakfast");
  await page.getByRole("checkbox", { name: "Read a chapter", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Read a chapter", exact: true })).toBeChecked();
  await expect(page.getByLabel("New task")).toBeEnabled();
  const tasks = page.getByRole("region", { name: "Tasks", exact: true });
  const food = page.getByRole("region", { name: "Food", exact: true });
  let reads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/entries" && request.method() === "GET")
      reads++;
  });
  await page.getByLabel("New task").fill("Keep this draft");
  await tasks.getByLabel("Search tasks").fill("  READ  ");
  await expect(tasks.getByRole("checkbox", { name: "Read a chapter" })).toBeVisible();
  await expect(tasks.getByRole("checkbox", { name: "Walk outside" })).toHaveCount(0);
  await tasks.getByRole("button", { name: "To do", exact: true }).click();
  await expect(tasks.getByText("No matching tasks.", { exact: true })).toBeVisible();
  await expect(tasks.getByText("1 / 2 done", { exact: true })).toBeVisible();
  await expect(food.getByRole("checkbox", { name: "Breakfast" })).toBeVisible();
  await expect(page.getByLabel("New task")).toHaveValue("Keep this draft");
  await tasks.getByRole("button", { name: "Reset filters", exact: true }).click();
  await expect(tasks.getByLabel("Search tasks")).toHaveValue("");
  await expect(tasks.getByRole("button", { name: "All", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(tasks.getByRole("checkbox")).toHaveCount(2);
  await tasks.getByRole("button", { name: "Done", exact: true }).click();
  await expect(tasks.getByRole("checkbox")).toHaveCount(1);
  expect(reads).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("task reminder schedules persist as UTC and can be removed", async ({ page }, testInfo) => {
  await register(page);
  await add(page, "task", "Plan a trip");
  await add(page, "food", "Breakfast");
  await expect(page.getByRole("button", { name: "Set reminder for Breakfast" })).toHaveCount(0);
  await page.getByRole("button", { name: "Set reminder for Plan a trip", exact: true }).click();
  await page.getByLabel("Reminder date and time for Plan a trip").fill("2030-12-03T08:15");
  await page.screenshot({ path: testInfo.outputPath("reminder-editor.png"), fullPage: true });
  await page.getByRole("button", { name: "Save reminder", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit reminder for Plan a trip" })).toBeVisible();
  const day = await page.getByLabel("Selected date").inputValue();
  const response = await page.request.get(`/api/v1/entries?date=${day}`, {
    headers: { Accept: "application/vnd.daymark.entries-v2+json" },
  });
  expect(response.status()).toBe(200);
  const saved = (await response.json()).find(
    (entry: { name: string }) => entry.name === "Plan a trip",
  );
  expect(saved.reminderAt).toBe("2030-12-03T02:45:00.000Z");
  await page.reload();
  await page.getByRole("button", { name: "Edit reminder for Plan a trip", exact: true }).click();
  await expect(page.getByLabel("Reminder date and time for Plan a trip")).toHaveValue(
    "2030-12-03T08:15",
  );
  await page.getByRole("button", { name: "Remove reminder", exact: true }).click();
  await expect(page.getByRole("button", { name: "Set reminder for Plan a trip" })).toBeVisible();
});

test("due task reminders span selected dates, persist dismissal and support completing tasks", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Drink water");
  await add(page, "task", "Stretch");
  for (const name of ["Drink water", "Stretch"]) {
    await page.getByRole("button", { name: `Set reminder for ${name}`, exact: true }).click();
    await page.getByLabel(`Reminder date and time for ${name}`).fill("2026-01-01T08:15");
    await page.getByRole("button", { name: "Save reminder", exact: true }).click();
    await expect(page.getByRole("button", { name: `Edit reminder for ${name}` })).toBeVisible();
  }
  const panel = page.getByRole("region", { name: "Task reminders", exact: true });
  await expect(panel.getByText("Drink water", { exact: true })).toBeVisible();
  await expect(panel.getByText("Stretch", { exact: true })).toBeVisible();
  await expect(panel).toContainText("while Daymark is open");
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await panel
    .getByRole("button", { name: "Dismiss reminder for Drink water", exact: true })
    .click();
  await expect(panel.getByText("Drink water", { exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Complete Stretch", exact: true }).click();
  await expect(panel.getByText("Stretch", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(panel.getByText("No reminders due.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Previous day", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Stretch", exact: true })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("failed reminder saves retain the editor draft and can be retried", async ({ page }) => {
  await register(page);
  await add(page, "task", "Read later");
  await page.getByRole("button", { name: "Set reminder for Read later", exact: true }).click();
  const input = page.getByLabel("Reminder date and time for Read later");
  await input.fill("2030-12-03T08:15");
  await page.route("**/api/v1/entries/*", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "Reminder save unavailable" }),
        })
      : route.continue(),
  );
  await page.getByRole("button", { name: "Save reminder", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Reminder save unavailable");
  await expect(input).toHaveValue("2030-12-03T08:15");
  await page.unroute("**/api/v1/entries/*");
  await page.getByRole("button", { name: "Save reminder", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit reminder for Read later" })).toBeVisible();
});

test("minute polling discovers due reminders and sign-out clears the private panel", async ({
  page,
}) => {
  await page.clock.install();
  await register(page);
  await add(page, "task", "Private reminder");
  const panel = page.getByRole("region", { name: "Task reminders", exact: true });
  await expect(panel.getByText("No reminders due.", { exact: true })).toBeVisible();
  const day = await page.getByLabel("Selected date").inputValue();
  const entries = await (await page.request.get(`/api/v1/entries?date=${day}`)).json();
  const updated = await page.request.patch(`/api/v1/entries/${entries[0].id}`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { reminderAt: "2026-01-01T00:00:00.000Z" },
  });
  expect(updated.status()).toBe(200);
  await page.clock.fastForward(61000);
  await expect(panel.getByText("Private reminder", { exact: true })).toBeVisible();
  await page.clock.resume();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
  await expect(panel).toHaveCount(0);
  await register(page);
  await expect(panel.getByText("No reminders due.", { exact: true })).toBeVisible();
  await expect(page.getByText("Private reminder", { exact: true })).toHaveCount(0);
});

test("filters preserve rename drafts, explain hidden additions, and reset on date changes", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Read a chapter");
  await add(page, "task", "Walk outside");
  const tasks = page.getByRole("region", { name: "Tasks", exact: true });
  await tasks.getByRole("button", { name: "Rename Walk outside", exact: true }).click();
  await tasks.getByLabel("Rename task").fill("Walk by the lake");
  await tasks.getByLabel("Search tasks").fill("Read");
  await expect(tasks.getByLabel("Rename task")).toHaveCount(0);
  await tasks.getByLabel("Search tasks").fill("");
  await expect(tasks.getByLabel("Rename task")).toHaveValue("Walk by the lake");
  await tasks.getByRole("button", { name: "Cancel rename" }).click();
  await tasks.getByRole("button", { name: "Done", exact: true }).click();
  await add(page, "task", "New pending task");
  await expect(tasks.getByRole("checkbox", { name: "New pending task" })).toHaveCount(0);
  await expect(tasks.getByText("New items may be hidden by your filters.")).toBeVisible();
  await tasks.getByRole("button", { name: "Reset filters", exact: true }).click();
  await tasks.getByRole("button", { name: "To do", exact: true }).click();
  await tasks.getByRole("checkbox", { name: "New pending task" }).click();
  await expect(tasks.getByRole("checkbox", { name: "New pending task" })).toHaveCount(0);
  await expect(tasks.getByLabel("New task")).toBeEnabled();
  await expect(tasks.getByText("1 / 3 done", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(tasks.getByLabel("Search tasks")).toHaveValue("");
  await expect(tasks.getByRole("button", { name: "All", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("review regression: reminder drafts survive filters and clearing a saved time removes it", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Read");
  await add(page, "task", "Walk");
  await page.getByRole("button", { name: "Set reminder for Read", exact: true }).click();
  await page
    .getByLabel("Reminder date and time for Read", { exact: true })
    .fill("2030-12-03T08:15");
  await page.getByLabel("Search tasks").fill("Walk");
  await page.getByRole("checkbox", { name: "Walk", exact: true }).click();
  await expect(page.getByLabel("New task")).toBeEnabled();
  await page.getByLabel("Search tasks").fill("");
  await expect(page.getByLabel("Reminder date and time for Read", { exact: true })).toHaveValue(
    "2030-12-03T08:15",
  );
  await page.getByRole("button", { name: "Save reminder", exact: true }).click();
  await page.getByRole("button", { name: "Edit reminder for Read", exact: true }).click();
  await page.getByLabel("Reminder date and time for Read", { exact: true }).fill("");
  await page.getByRole("button", { name: "Save reminder", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Set reminder for Read", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Rename Read", exact: true }).click();
  await page.getByLabel("Rename task").fill("Read draft");
  await page.getByLabel("Search tasks").fill("Walk");
  await page.getByRole("checkbox", { name: "Walk", exact: true }).click();
  await expect(page.getByLabel("New task")).toBeEnabled();
  await page.getByLabel("Search tasks").fill("");
  await expect(page.getByLabel("Rename task")).toHaveValue("Read draft");
});

test("review regression: reminder actions recover a pending uncached day and fence checklist writes", async ({
  page,
}) => {
  await register(page);
  const target = "2030-12-03";
  const created = await page.request.post("/api/v1/entries", {
    headers: { Origin: new URL(page.url()).origin },
    data: { day: target, kind: "task", name: "Future date task" },
  });
  expect(created.status()).toBe(201);
  const entry = await created.json();
  await page.request.patch(`/api/v1/entries/${entry.id}`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { reminderAt: "2026-01-01T00:00:00.000Z" },
  });
  await page.reload();
  const panel = page.getByRole("region", { name: "Task reminders", exact: true });
  await expect(panel.getByText("Future date task", { exact: true })).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  await page.route("**/api/v1/entries?*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("date") === target && first) {
      first = false;
      await held;
    }
    await route.continue().catch(() => {});
  });
  try {
    await page.getByLabel("Selected date").fill(target);
    await expect(
      page.getByRole("region", { name: "Tasks", exact: true }).getByText("Loading your list…"),
    ).toBeVisible();
    await panel.getByRole("button", { name: "Complete Future date task", exact: true }).click();
    await expect(page.getByLabel("New task")).toBeEnabled();
    await expect(
      page.getByRole("checkbox", { name: "Future date task", exact: true }),
    ).toBeChecked();
  } finally {
    release();
  }
  await page.getByRole("checkbox", { name: "Future date task", exact: true }).click();
  await expect(panel.getByText("Future date task", { exact: true })).toBeVisible();
  let finish = () => {};
  const delayed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/v1/entries/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    const response = await route.fetch();
    await delayed;
    await route.fulfill({ response });
  });
  try {
    await panel
      .getByRole("button", { name: "Dismiss reminder for Future date task", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Delete Future date task", exact: true }),
    ).toBeDisabled();
  } finally {
    finish();
  }
  await expect(
    page.getByRole("button", { name: "Delete Future date task", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Delete Future date task", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Future date task", exact: true })).toHaveCount(
    0,
  );
});

test.describe("daylight-saving input", () => {
  test.use({ timezoneId: "America/New_York" });
  test("review regression: daylight-saving gaps are rejected instead of moving the reminder", async ({
    page,
  }) => {
    await register(page);
    await add(page, "task", "DST task");
    await page.getByRole("button", { name: "Set reminder for DST task", exact: true }).click();
    await page
      .getByLabel("Reminder date and time for DST task", { exact: true })
      .fill("2027-03-14T02:30");
    await page.getByRole("button", { name: "Save reminder", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("does not exist");
    await expect(
      page.getByLabel("Reminder date and time for DST task", { exact: true }),
    ).toHaveValue("2027-03-14T02:30");
  });
});
