import { createHash, randomBytes } from "node:crypto";
import { decodeJwt, SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { testDatabase } from "../../test/database.js";

const origin = "https://tracker.example";
const jwtSecret = "refresh-tests-only-secret-at-least-32-characters";
const start = Date.parse("2026-12-01T10:00:00Z");
const minute = 60_000;
const week = 7 * 24 * 60 * minute;
let clock = start;
let database: Awaited<ReturnType<typeof testDatabase>>;
let app: Awaited<ReturnType<typeof createApp>>;
let accountSequence = 0;

beforeAll(async () => {
  database = await testDatabase();
  app = await createApp({
    store: database.store,
    config: { origin, jwtSecret, production: true, authRateLimitMax: 100 },
    now: () => new Date(clock),
  });
});
beforeEach(() => {
  clock = start;
});
afterAll(async () => {
  await app?.close();
  await database?.client.close();
});

function cookies(response: { headers: { "set-cookie"?: string | string[] } }) {
  const raw = response.headers["set-cookie"];
  return raw ? [raw].flat() : [];
}

function authCookie(response: Parameters<typeof cookies>[0], name: "session" | "refresh") {
  const value = cookies(response).find((cookie) => cookie.startsWith(`__Host-tracker_${name}=`));
  expect(value).toBeDefined();
  return value?.split(";")[0] ?? "";
}

async function register() {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/register",
    headers: { origin },
    payload: {
      email: `refresh-${++accountSequence}@example.com`,
      password: "A long test password",
    },
  });
  expect(response.statusCode).toBe(201);
  return response;
}

function refresh(cookie: string, requestOrigin = origin) {
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/refresh",
    headers: { origin: requestOrigin, cookie },
  });
}

function me(cookie: string) {
  return app.inject({ url: "/api/v1/auth/me", headers: { cookie } });
}

describe("refresh sessions against PostgreSQL", () => {
  it("issues short-lived access and a hashed opaque refresh credential in host-only secure cookies", async () => {
    const registered = await register();
    expect(registered.json()).toMatchObject({
      expiresAt: new Date(start + 15 * minute).toISOString(),
      refreshExpiresAt: new Date(start + week).toISOString(),
    });
    expect(cookies(registered)).toHaveLength(2);
    for (const cookie of cookies(registered)) {
      expect(cookie).toContain("HttpOnly");
      expect(cookie).toContain("Secure");
      expect(cookie).toContain("SameSite=Lax");
      expect(cookie).toContain("Path=/");
      expect(cookie).not.toContain("Domain=");
    }
    const access = authCookie(registered, "session");
    const refreshToken = authCookie(registered, "refresh").split("=")[1] ?? "";
    const [selector, randomPart] = refreshToken.split(".");
    expect(decodeJwt(access.split("=")[1] ?? "")).toMatchObject({ sid: selector });
    expect(Buffer.from(randomPart ?? "", "base64url")).toHaveLength(32);
    const stored = await database.client.query<{ token_hash: string }>(
      "select token_hash from tracker.refresh_tokens where session_id = $1",
      [selector],
    );
    expect(stored.rows).toEqual([
      { token_hash: createHash("sha256").update(refreshToken).digest("hex") },
    ]);
    expect((await me(access)).json()).toEqual(registered.json());
    clock += 15 * minute;
    expect((await me(access)).statusCode).toBe(401);
  });

  it("rotates after access expiry and commits family revocation when a used token reappears", async () => {
    const registered = await register();
    const original = authCookie(registered, "refresh");
    clock += 16 * minute;
    const renewed = await refresh(original);
    expect(renewed.statusCode).toBe(200);
    const nextRefresh = authCookie(renewed, "refresh");
    const nextAccess = authCookie(renewed, "session");
    expect(nextRefresh).not.toBe(original);
    expect((await me(nextAccess)).statusCode).toBe(200);
    expect((await refresh(original)).statusCode).toBe(401);
    expect((await me(nextAccess)).statusCode).toBe(401);
    expect((await refresh(nextRefresh)).statusCode).toBe(401);
  });

  it("ignores unknown secrets for a known selector and enforces refresh origin", async () => {
    const original = authCookie(await register(), "refresh");
    const guessed = `${original.split(".")[0]}.${randomBytes(32).toString("base64url")}`;
    expect((await refresh(original, "https://elsewhere.example")).statusCode).toBe(403);
    expect((await refresh(guessed)).statusCode).toBe(401);
    expect((await refresh(original)).statusCode).toBe(200);
  });

  it("rejects stale workspace refresh without consuming the submitted credential", async () => {
    const original = await register();
    const other = await register();
    const cookie = authCookie(original, "refresh");
    const refreshFor = (workspaceId: string) =>
      app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        headers: { origin, cookie, "x-workspace-id": workspaceId },
      });
    const stale = await refreshFor(other.json().workspace.id);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("SESSION_CHANGED");
    expect(cookies(stale)).toEqual([]);
    expect((await refreshFor(original.json().workspace.id)).statusCode).toBe(200);
  });

  it("rejects stale workspace logout with only a refresh credential", async () => {
    const original = await register();
    const other = await register();
    const cookie = authCookie(original, "refresh");
    const logoutFor = (workspaceId: string, credential = cookie) =>
      app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        headers: { origin, cookie: credential, "x-workspace-id": workspaceId },
      });
    clock += 16 * minute;
    const stale = await logoutFor(other.json().workspace.id);
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe("SESSION_CHANGED");
    expect(cookies(stale)).toEqual([]);
    const renewed = await refresh(cookie);
    expect(renewed.statusCode).toBe(200);
    const next = authCookie(renewed, "refresh");
    expect((await logoutFor(original.json().workspace.id, next)).statusCode).toBe(204);
    expect((await refresh(next)).statusCode).toBe(401);
  });

  it("allows at most one rotation when parallel requests submit the same refresh token", async () => {
    const original = authCookie(await register(), "refresh");
    const responses = await Promise.all([refresh(original), refresh(original)]);
    expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([200, 401]);
    const renewed = responses.find(({ statusCode }) => statusCode === 200);
    if (!renewed) throw new Error("Expected one successful rotation");
    expect((await me(authCookie(renewed, "session"))).statusCode).toBe(401);
    expect((await refresh(authCookie(renewed, "refresh"))).statusCode).toBe(401);
  });

  it("caps access expiry to the original absolute family expiry", async () => {
    const registered = await register();
    clock += week - minute;
    const renewed = await refresh(authCookie(registered, "refresh"));
    expect(renewed.statusCode).toBe(200);
    expect(renewed.json()).toMatchObject({
      expiresAt: registered.json().refreshExpiresAt,
      refreshExpiresAt: registered.json().refreshExpiresAt,
    });
    expect(authCookie(renewed, "session")).toBeTruthy();
    clock += minute;
    expect((await refresh(authCookie(renewed, "refresh"))).statusCode).toBe(401);
    expect((await me(authCookie(renewed, "session"))).statusCode).toBe(401);
  });

  it("clears both cookies and revokes the family on logout with expired access", async () => {
    const registered = await register();
    const access = authCookie(registered, "session");
    const original = authCookie(registered, "refresh");
    clock += 16 * minute;
    const rotated = await refresh(original);
    expect(rotated.statusCode).toBe(200);
    const logout = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin, cookie: `${access}; ${original}` },
    });
    expect(logout.statusCode).toBe(204);
    expect(cookies(logout)).toHaveLength(2);
    for (const cookie of cookies(logout)) expect(cookie).toContain("Expires=Thu, 01 Jan 1970");
    expect((await me(authCookie(rotated, "session"))).statusCode).toBe(401);
    expect((await refresh(authCookie(rotated, "refresh"))).statusCode).toBe(401);
  });

  it("revokes the refresh family on logout authenticated with access alone", async () => {
    const registered = await register();
    const access = authCookie(registered, "session");
    const logout = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin, cookie: access },
    });
    expect(logout.statusCode).toBe(204);
    expect(cookies(logout)).toHaveLength(2);
    expect((await refresh(authCookie(registered, "refresh"))).statusCode).toBe(401);
  });

  it("revokes both families when logout presents credentials from different sessions", async () => {
    const first = await register();
    const second = await register();
    const access = authCookie(first, "session");
    const secondRefresh = authCookie(second, "refresh");
    const logout = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { origin, cookie: `${access}; ${secondRefresh}` },
    });
    expect(logout.statusCode).toBe(204);
    expect(cookies(logout)).toHaveLength(2);
    expect((await refresh(authCookie(first, "refresh"))).statusCode).toBe(401);
    expect((await refresh(secondRefresh)).statusCode).toBe(401);
  });

  it("rejects a signed legacy access credential even when it is freshly issued", async () => {
    const registered = await register();
    const valid = decodeJwt(authCookie(registered, "session").split("=")[1] ?? "");
    const issuedAt = start / 1000;
    const legacy = await new SignJWT({ sid: valid.sid })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(registered.json().user.id)
      .setIssuer("daily-tracker")
      .setAudience("daily-tracker-web")
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 86_400)
      .sign(new TextEncoder().encode(jwtSecret));
    expect((await me(`__Host-tracker_session=${legacy}`)).statusCode).toBe(401);
  });
});
