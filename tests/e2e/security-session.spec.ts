import { type BrowserContext, expect, type Route, test } from "@playwright/test";

const alice = {
  user: { id: "00000000-0000-4000-8000-000000000001", email: "alice@example.com" },
  workspace: { id: "00000000-0000-4000-8000-000000000011", timeZone: "Asia/Kolkata" },
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  refreshExpiresAt: new Date(Date.now() + 604800000).toISOString(),
};
const bob = {
  user: { id: "00000000-0000-4000-8000-000000000002", email: "bob@example.com" },
  workspace: { id: "00000000-0000-4000-8000-000000000012", timeZone: "Asia/Kolkata" },
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  refreshExpiresAt: new Date(Date.now() + 604800000).toISOString(),
};
const json = (route: Route, body: unknown, status = 200, headers: Record<string, string> = {}) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers });
const pause = () => {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};

async function mockApi(context: BrowserContext, authenticate: (route: Route) => Promise<void>) {
  await context.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const cookies = route.request().headers().cookie ?? "";
    const session = cookies.includes("audit_session=alice")
      ? alice
      : cookies.includes("audit_session=bob")
        ? bob
        : null;
    if (path === "/api/v1/auth/register" || path === "/api/v1/auth/login")
      return authenticate(route);
    if (path === "/api/v1/auth/logout")
      return route.fulfill({
        status: 204,
        headers: { "set-cookie": "audit_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax" },
      });
    if (path === "/api/v1/auth/me")
      return session ? json(route, session) : json(route, { message: "Sign in" }, 401);
    if (path === "/api/v1/auth/refresh") return json(route, { message: "Sign in" }, 401);
    if (path === "/api/v1/entries") return json(route, []);
    if (path === "/api/v1/insights")
      return json(route, { message: "Unavailable in this isolated auth test" }, 503);
    if (path === "/api/v1/kurals/daily")
      return json(route, { message: "Unavailable in this isolated auth test" }, 503);
    return json(route, { message: "Not found" }, 404);
  });
}

test.use({ serviceWorkers: "block" });

test("an aborted old private response cannot expire a newer account", async ({ page, context }) => {
  const held = pause();
  const handled = pause();
  const received = pause();
  await mockApi(context, async (route) => {
    const account = route.request().postDataJSON().email === alice.user.email ? alice : bob;
    await json(route, account, 201, {
      "set-cookie": `audit_session=${account === alice ? "alice" : "bob"}; Path=/; HttpOnly; SameSite=Lax`,
    });
  });
  await page.route("**/api/v1/entries?*", async (route) => {
    if (!(route.request().headers().cookie ?? "").includes("audit_session=alice"))
      return route.fallback();
    received.release();
    await held.promise;
    try {
      await json(route, { message: "Old session expired" }, 401);
    } catch {
      /* Cancelled requests cannot deliver a response. */
    } finally {
      handled.release();
    }
  });
  try {
    await page.goto("/");
    await page.getByLabel("Email address").fill(alice.user.email);
    await page.getByLabel("Password", { exact: true }).fill("My very long password!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await received.promise;
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await page.getByLabel("Email address").fill(bob.user.email);
    await page.getByLabel("Password", { exact: true }).fill("My very long password!");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
    held.release();
    await handled.promise;
    await expect(page.getByRole("heading", { name: "Make room for a good day." })).toBeVisible();
    await expect(page.getByText("Your session expired. Please sign in again.")).toHaveCount(0);
  } finally {
    held.release();
  }
});

test("authentication mode cannot be changed while a request is pending", async ({
  page,
  context,
}) => {
  const held = pause();
  await mockApi(context, async (route) => {
    await held.promise;
    await json(route, alice, 201).catch(() => {});
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Email address").fill(alice.user.email);
    await page.getByLabel("Password", { exact: true }).fill("My very long password!");
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.getByRole("button", { name: "Sign in instead" })).toBeDisabled();
  } finally {
    held.release();
  }
});

test("a delayed auth response cannot restore a cookie or workspace after another tab logs out", async ({
  page,
  context,
}) => {
  const held = pause();
  const received = pause();
  await mockApi(context, async (route) => {
    const account = route.request().postDataJSON().email === alice.user.email ? alice : bob;
    if (account === alice) {
      received.release();
      await held.promise;
    }
    await json(route, account, 201, {
      "set-cookie": `audit_session=${account === alice ? "alice" : "bob"}; Path=/; HttpOnly; SameSite=Lax`,
    }).catch(() => {});
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Email address").fill(alice.user.email);
    await page.getByLabel("Password", { exact: true }).fill("My very long password!");
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await received.promise;
    const second = await context.newPage();
    await second.goto("/");
    // Resume a pending sign-out in another tab while the first tab's login is in flight.
    await second.evaluate(() => localStorage.setItem("daymark:logout-pending", "1"));
    await second.reload();
    await second.getByRole("button", { name: "Retry sign out" }).click();
    await expect(second.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    held.release();
    await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    await expect
      .poll(
        async () =>
          (await context.cookies()).filter((cookie) => cookie.name === "audit_session").length,
      )
      .toBe(0);
    await expect(page.getByRole("heading", { name: "Make room for a good day." })).toHaveCount(0);
  } finally {
    held.release();
  }
});
