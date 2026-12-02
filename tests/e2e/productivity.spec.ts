import { expect, type Page, test } from "@playwright/test";

async function register(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page
    .getByLabel("Email address", { exact: true })
    .fill(`productivity-${crypto.randomUUID()}@example.com`);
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
test("carry and saved templates preserve history and avoid duplicates after reload", async ({
  page,
}) => {
  await register(page);
  await page.getByLabel("Selected date").fill("2026-12-01");
  await add(page, "task", "Read");
  await add(page, "task", "Finished task");
  await add(page, "food", "Breakfast");
  await page.getByRole("checkbox", { name: "Finished task", exact: true }).click();
  await expect(page.getByLabel("New task")).toBeEnabled();
  await page.getByText("Daily planning tools", { exact: true }).click();
  await page.getByLabel("Template name", { exact: true }).fill("Morning routine");
  await page.getByRole("button", { name: "Save day as template", exact: true }).click();
  await expect(page.getByText("Morning routine", { exact: true })).toBeVisible();
  await page.getByLabel("Selected date").fill("2026-12-02");
  await page.getByText("Daily planning tools", { exact: true }).click();
  await page.getByLabel("Carry source date").fill("2026-12-01");
  await page.getByRole("checkbox", { name: "Carry Read", exact: true }).check();
  await expect(
    page.getByRole("checkbox", { name: "Carry Finished task", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Copy selected tasks", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Read", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Apply Morning routine", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Breakfast", exact: true })).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Finished task", exact: true }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Apply Morning routine", exact: true }).click();
  await expect(page.getByText("0 added", { exact: false })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Read", exact: true })).toHaveCount(1);
  await page.reload();
  await page.getByText("Daily planning tools", { exact: true }).click();
  await expect(page.getByText("Morning routine", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete template Morning routine", exact: true }).click();
  await expect(page.getByText("Morning routine", { exact: true })).toHaveCount(0);
  await page.getByLabel("Selected date").fill("2026-12-01");
  await expect(page.getByRole("checkbox", { name: "Finished task", exact: true })).toBeChecked();
});
test("focus timer pauses, resumes, finishes, offers a break and resets on date change", async ({
  page,
}) => {
  await page.clock.install();
  await register(page);
  await add(page, "task", "Focused reading");
  const timer = page.getByRole("region", { name: "Focus timer", exact: true });
  await timer.getByLabel("Focus task", { exact: true }).selectOption({ label: "Focused reading" });
  await timer.getByRole("button", { name: "Start focus", exact: true }).click();
  await page.clock.fastForward(60000);
  await expect(timer.getByRole("timer")).toHaveText("24:00");
  await timer.getByRole("button", { name: "Pause timer", exact: true }).click();
  await page.clock.fastForward(60000);
  await expect(timer.getByRole("timer")).toHaveText("24:00");
  await timer.getByRole("button", { name: "Resume timer", exact: true }).click();
  await page.clock.fastForward(24 * 60000);
  await expect(timer.getByText("Focus session complete.", { exact: true })).toBeVisible();
  await timer.getByRole("button", { name: "Start 5-minute break", exact: true }).click();
  await expect(timer.getByRole("timer")).toHaveText("05:00");
  await timer.getByRole("button", { name: "Reset timer", exact: true }).click();
  await expect(timer.getByRole("timer")).toHaveText("25:00");
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(timer.getByLabel("Focus task")).toHaveValue("");
});
test("progress calendar shows completion counts and opens a dated checklist", async ({ page }) => {
  await register(page);
  await page.getByLabel("Selected date").fill("2026-12-01");
  await add(page, "task", "Calendar task");
  await page.getByRole("checkbox", { name: "Calendar task", exact: true }).click();
  await expect(page.getByLabel("New task")).toBeEnabled();
  const calendar = page.getByRole("region", { name: "Progress calendar", exact: true });
  await calendar.getByLabel("Progress month", { exact: true }).fill("2026-12");
  const day = calendar.getByRole("button", {
    name: "2026-12-01: 1 of 1 completed (100%)",
    exact: true,
  });
  await expect(day).toBeVisible();
  await day.click();
  await expect(page.getByLabel("Selected date")).toHaveValue("2026-12-01");
  await expect(
    calendar.getByRole("button", { name: "2026-12-02: no entries", exact: true }),
  ).toBeVisible();
});
test("theme follows system and persists an explicit choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByLabel("Colour theme", { exact: true }).selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.getByLabel("Colour theme", { exact: true })).toHaveValue("light");
  await page.getByLabel("Colour theme", { exact: true }).selectOption("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
test("CSV download preserves Tamil and quotes formulas safely without changing entries", async ({
  page,
}) => {
  await register(page);
  await page.getByLabel("Selected date").fill("2026-12-01");
  await add(page, "task", "=1+1");
  await add(page, "food", "தமிழ், உணவு");
  const panel = page.getByRole("region", { name: "Export history", exact: true });
  await panel.getByLabel("Export start date", { exact: true }).fill("2026-12-01");
  await panel.getByLabel("Export end date", { exact: true }).fill("2026-12-02");
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Download CSV", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("daymark-2026-12-01-to-2026-12-02.csv");
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const csv = Buffer.concat(chunks).toString("utf8");
  expect(csv).toContain("தமிழ், உணவு");
  expect(csv).toContain("'=1+1");
  await expect(page.getByRole("checkbox", { name: "=1+1", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("planning failures preserve drafts and offline mode prevents writes", async ({
  page,
  context,
}) => {
  await register(page);
  await add(page, "task", "Save this routine");
  await page.getByText("Daily planning tools", { exact: true }).click();
  await page.getByLabel("Template name", { exact: true }).fill("Keep my draft");
  await page.route("**/api/v1/templates", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ message: "Template save unavailable" }),
        })
      : route.continue(),
  );
  await page.getByRole("button", { name: "Save day as template", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Template save unavailable" }),
  ).toBeVisible();
  await expect(page.getByLabel("Template name", { exact: true })).toHaveValue("Keep my draft");
  await context.setOffline(true);
  await expect(
    page.getByRole("button", { name: "Save day as template", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Download CSV", exact: true })).toBeDisabled();
  await context.setOffline(false);
  await page.unroute("**/api/v1/templates");
  await page.getByRole("button", { name: "Save day as template", exact: true }).click();
  await expect(page.getByText("Keep my draft", { exact: true })).toBeVisible();
});

test("private templates, focus selections and pending exports are cleared on sign-out", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Private focus");
  await page.getByText("Daily planning tools", { exact: true }).click();
  await page.getByLabel("Template name", { exact: true }).fill("Private routine");
  await page.getByRole("button", { name: "Save day as template", exact: true }).click();
  await expect(page.getByText("Private routine", { exact: true })).toBeVisible();
  await page.getByLabel("Focus task", { exact: true }).selectOption({ label: "Private focus" });
  await page.getByRole("button", { name: "Start focus", exact: true }).click();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let exports = 0;
  await page.route("**/api/v1/export?*", async (route) => {
    exports++;
    const response = await route.fetch();
    await held;
    await route.fulfill({ response }).catch(() => {});
  });
  let downloads = 0;
  page.on("download", () => downloads++);
  await page.getByRole("button", { name: "Download CSV", exact: true }).click();
  await expect.poll(() => exports).toBe(1);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
  release();
  await register(page);
  await page.getByText("Daily planning tools", { exact: true }).click();
  await expect(page.getByText("No saved templates yet.", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Focus task", { exact: true })).toHaveValue("");
  await expect(page.getByRole("timer")).toHaveText("25:00");
  expect(downloads).toBe(0);
});

test("dark dashboard and calendar remain usable without horizontal overflow", async ({
  page,
}, testInfo) => {
  await register(page);
  await add(page, "task", "A long task name that remains readable in the dark theme");
  await page.getByLabel("Colour theme", { exact: true }).selectOption("dark");
  await page.getByText("Daily planning tools", { exact: true }).click();
  await page.getByRole("button", { name: "Open calendar", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("dark-dashboard.png"), fullPage: true });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  if (testInfo.project.name === "mobile") {
    await page.setViewportSize({ width: 320, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test("review regression: full template capacity preserves the workspace and unsaved drafts", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Keep the task");
  for (let index = 0; index < 20; index++) {
    const response = await page.request.post("/api/v1/templates", {
      headers: { Origin: new URL(page.url()).origin },
      data: { name: `Routine ${index}`, items: [{ name: "Read", kind: "task" }] },
    });
    expect(response.status()).toBe(201);
  }
  await page.getByText("Daily planning tools", { exact: true }).click();
  await expect(page.getByText("Routine 19", { exact: true })).toBeVisible();
  await page.getByLabel("New task", { exact: true }).fill("Preserve my draft");
  await page.getByLabel("Template name", { exact: true }).fill("Overflow routine");
  await page.getByRole("button", { name: "Save day as template", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "up to 20 templates" })).toBeVisible();
  await expect(page.getByLabel("New task", { exact: true })).toHaveValue("Preserve my draft");
  await expect(page.getByLabel("Template name", { exact: true })).toHaveValue("Overflow routine");
});

test("review regression: dark content has readable contrast and dark form surfaces", async ({
  page,
}) => {
  await register(page);
  await add(page, "task", "Dark task");
  await page.getByLabel("Colour theme", { exact: true }).selectOption("dark");
  await expect(async () => {
    const checks = await page.evaluate(() => {
      const rgb = (color: string) => [...(color.match(/[\d.]+/g) ?? [])].slice(0, 3).map(Number);
      const light = (color: number[]) =>
        color.reduce((sum, value, index) => {
          const v = value / 255;
          return (
            sum +
            (index === 0 ? 0.2126 : index === 1 ? 0.7152 : 0.0722) *
              (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
      const contrast = (element: Element) => {
        let parent: Element | null = element;
        let background = "";
        while (parent) {
          background = getComputedStyle(parent).backgroundColor;
          if (!background.endsWith(", 0)") && background !== "transparent") break;
          parent = parent.parentElement;
        }
        const a = light(rgb(getComputedStyle(element).color)),
          b = light(rgb(background));
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      const content = Array.from(
        document.querySelectorAll(".kural-meaning p,.sidebar .brand,.breadcrumb span"),
      )
        .filter((element) => element.getClientRects().length > 0)
        .map(contrast);
      const fields = Array.from(
        document.querySelectorAll('[aria-label="New task"],#focus-task,#colour-theme'),
      ).map((element) => light(rgb(getComputedStyle(element).backgroundColor)));
      return { content, fields };
    });
    for (const ratio of checks.content) expect(ratio).toBeGreaterThanOrEqual(4.5);
    for (const light of checks.fields) expect(light).toBeLessThan(0.15);
  }).toPass({ timeout: 5000 });
});

test("planning opened offline explains that a connection is required", async ({
  page,
  context,
}) => {
  await register(page);
  await context.setOffline(true);
  await page.getByText("Daily planning tools", { exact: true }).click();
  await expect(page.getByText("Connect to load earlier tasks.", { exact: true })).toBeVisible();
  await expect(page.getByText("Connect to load templates.", { exact: true })).toBeVisible();
});
