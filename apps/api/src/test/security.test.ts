import { decodeJwt, SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { testDatabase } from "./database.js";

const origin = "https://daymark.example";
const secret = "security-tests-only-key-at-least-32-characters";
let database: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  database = await testDatabase();
});
afterAll(async () => {
  await database.client.close();
});

describe("security boundaries", () => {
  it("refuses an administrative production role and accepts a restricted runtime role", async () => {
    await expect(database.store.assertRuntimeRole()).rejects.toThrow("restricted");
    await database.client.exec(
      "CREATE ROLE audit_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS; GRANT USAGE ON SCHEMA tracker TO audit_runtime; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA tracker TO audit_runtime; SET ROLE audit_runtime;",
    );
    try {
      await expect(database.store.assertRuntimeRole()).resolves.toBeUndefined();
    } finally {
      await database.client.exec("RESET ROLE;");
    }
  });
  it("refuses a runtime role that is a member of a tracker table owner role", async () => {
    await database.client.exec(`
      CREATE ROLE audit_owner NOLOGIN;
      CREATE ROLE audit_owner_member NOLOGIN NOINHERIT;
      ALTER TABLE tracker.entries OWNER TO audit_owner;
      GRANT audit_owner TO audit_owner_member;
      SET ROLE audit_owner_member;
    `);
    try {
      await expect(database.store.assertRuntimeRole()).rejects.toThrow("restricted");
    } finally {
      await database.client.exec("RESET ROLE; ALTER TABLE tracker.entries OWNER TO CURRENT_USER;");
    }
  });
  it("cannot bypass authentication throttling with a percent-encoded API path", async () => {
    const app = await createApp({
      store: database.store,
      config: { origin, jwtSecret: secret, production: true, authRateLimitMax: 1 },
    });
    try {
      const attempt = (url: string) =>
        app.inject({ method: "POST", url, headers: { origin }, payload: {} });
      expect((await attempt("/api/v1/auth/login")).statusCode).toBe(400);
      expect((await attempt("/%61pi/v1/auth/login")).statusCode).toBe(429);
      expect((await attempt("/api/v1/auth/register")).statusCode).toBe(400);
      expect((await attempt("/%61pi/v1/auth/register")).statusCode).toBe(429);
    } finally {
      await app.close();
    }
  });
  it("marks encoded private API responses no-store as well as ordinary routes", async () => {
    const app = await createApp({
      store: database.store,
      config: { origin, jwtSecret: secret, production: true },
    });
    try {
      for (const url of [
        "/api/v1/auth/me",
        "/%61pi/v1/auth/me",
        "/%61pi/v1/entries?date=2026-12-01",
      ]) {
        const response = await app.inject(url);
        expect(response.statusCode).toBe(401);
        expect(response.headers["cache-control"]).toBe("no-store");
      }
    } finally {
      await app.close();
    }
  });
  it("rejects wrong-signature, wrong-audience and wrong-algorithm JWTs", async () => {
    const app = await createApp({
      store: database.store,
      config: { origin, jwtSecret: secret, production: true },
    });
    try {
      const registered = await app.inject({
        method: "POST",
        url: "/api/v1/auth/register",
        headers: { origin },
        payload: {
          email: `jwt-${crypto.randomUUID()}@example.com`,
          password: "A long test-only password",
        },
      });
      expect(registered.statusCode).toBe(201);
      const cookie = registered.headers["set-cookie"];
      const rawCookie = Array.isArray(cookie) ? cookie[0] : cookie;
      const token = rawCookie?.split(";")[0]?.split("=").slice(1).join("=");
      if (!token) throw new Error("Expected a real signed session cookie");
      const validClaims = decodeJwt(token);
      if (validClaims.iat === undefined || validClaims.exp === undefined)
        throw new Error("Expected issued-at and expiration claims");
      for (const variant of ["signature", "audience", "algorithm"] as const) {
        const token = await new SignJWT({ sid: validClaims.sid })
          .setProtectedHeader({ alg: variant === "algorithm" ? "HS384" : "HS256" })
          .setSubject(registered.json().user.id)
          .setIssuer("daily-tracker")
          .setAudience(variant === "audience" ? "another-app" : "daily-tracker-web")
          .setIssuedAt(validClaims.iat)
          .setExpirationTime(validClaims.exp)
          .sign(
            new TextEncoder().encode(
              variant === "signature" ? "wrong-key-at-least-thirty-two-characters" : secret,
            ),
          );
        expect(
          (
            await app.inject({
              url: "/api/v1/auth/me",
              headers: { cookie: `__Host-tracker_session=${token}` },
            })
          ).statusCode,
        ).toBe(401);
      }
    } finally {
      await app.close();
    }
  });
  it("does not treat a caller-supplied forwarded IP as trusted by default", async () => {
    const app = await createApp({
      store: database.store,
      config: { origin, jwtSecret: secret, production: true, authRateLimitMax: 1 },
    });
    try {
      const first = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin, "x-forwarded-for": "203.0.113.1" },
        payload: {},
      });
      const second = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin, "x-forwarded-for": "203.0.113.2" },
        payload: {},
      });
      expect(first.statusCode).toBe(400);
      expect(second.statusCode).toBe(429);
    } finally {
      await app.close();
    }
  });
});
