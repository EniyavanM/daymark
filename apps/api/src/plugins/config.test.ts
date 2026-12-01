import { describe, expect, it } from "vitest";
import { readConfig } from "./config.js";

const base = {
  JWT_SECRET: "test-secret-at-least-thirty-two-characters",
  WEB_ORIGIN: "http://localhost:5173",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/test",
  ORIGIN_PROXY_SECRET: "test-edge-secret-at-least-thirty-two-characters",
};
describe("database transport configuration", () => {
  it("requires a valid private proxy secret for the production topology", () => {
    const production = { ...base, NODE_ENV: "production", WEB_ORIGIN: "https://daymark.pages.dev" };
    expect(() => readConfig({ ...production, ORIGIN_PROXY_SECRET: undefined })).toThrow(
      "ORIGIN_PROXY_SECRET",
    );
    expect(() =>
      readConfig({
        ...production,
        ORIGIN_PROXY_SECRET: "replace_with_a_random_secret_of_at_least_32_characters",
      }),
    ).toThrow("ORIGIN_PROXY_SECRET");
    expect(() =>
      readConfig({
        ...production,
        ORIGIN_PROXY_SECRET: "invalid\nheader-with-at-least-32-characters",
      }),
    ).toThrow();
  });
  it("rejects example secrets and insecure origins in production", () => {
    expect(() =>
      readConfig({
        ...base,
        NODE_ENV: "production",
        WEB_ORIGIN: "https://daymark.example",
        JWT_SECRET: "replace_with_a_random_secret_of_at_least_32_characters",
      }),
    ).toThrow();
    expect(() =>
      readConfig({ ...base, NODE_ENV: "production", WEB_ORIGIN: "http://daymark.example" }),
    ).toThrow();
  });
  it("uses verified TLS for hosted databases even during development", () => {
    const config = readConfig({
      ...base,
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/test?sslmode=require",
    });
    expect(config.databaseTls).toEqual({ rejectUnauthorized: true });
  });
  it("permits plaintext only for local development, and verifies TLS in production", () => {
    expect(readConfig(base).databaseTls).toBe(false);
    expect(
      readConfig({ ...base, NODE_ENV: "production", WEB_ORIGIN: "https://daymark.example" })
        .databaseTls,
    ).toEqual({ rejectUnauthorized: true });
  });
  it("supports a provider CA without disabling certificate checks", () => {
    expect(
      readConfig({
        ...base,
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/test",
        DATABASE_CA_CERT: "provider-ca",
      }).databaseTls,
    ).toEqual({ rejectUnauthorized: true, ca: "provider-ca" });
  });
});
