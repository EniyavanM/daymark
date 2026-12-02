import { expect, test } from "@playwright/test";

test("signup shows a correct-email message and blocks requests until the email format is valid", async ({
  page,
}) => {
  let registrations = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/auth/register") registrations++;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page.getByLabel("Email address", { exact: true }).fill("wrong-email");
  await page.getByLabel("Password", { exact: true }).fill("ValidPass123");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Enter a correct email address", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(registrations).toBe(0);
  await page
    .getByLabel("Email address", { exact: true })
    .fill(`signup-email-${crypto.randomUUID()}@example.com`);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Make room for a good day.", exact: true }),
  ).toBeVisible();
  expect(registrations).toBe(1);
});

test("signup blocks an eleven-character password and accepts exactly twelve characters", async ({
  page,
}) => {
  let registrations = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/auth/register") registrations++;
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account", exact: true }).click();
  await page
    .getByLabel("Email address", { exact: true })
    .fill(`signup-password-${crypto.randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("short-pass!");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Use at least 12 characters", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(registrations).toBe(0);
  await page.getByLabel("Password", { exact: true }).fill("ValidPass123");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Make room for a good day.", exact: true }),
  ).toBeVisible();
  expect(registrations).toBe(1);
});
