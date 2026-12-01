import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { expect, it } from "vitest";
import { createApp } from "../app.js";
import { testDatabase } from "./database.js";

async function cleanup(directory: string) {
  const absolute = resolve(directory);
  if (
    !absolute.startsWith(resolve(tmpdir()) + sep) ||
    !basename(absolute).startsWith("daymark-security-")
  )
    throw new Error("Refusing cleanup outside the test temporary directory");
  await rm(absolute, { recursive: true });
}

it("serves public assets with production security headers while refusing hidden files and traversal", async () => {
  const directory = await mkdtemp(join(tmpdir(), "daymark-security-"));
  const database = await testDatabase(false);
  await writeFile(
    join(directory, "index.html"),
    "<!doctype html><title>Public application</title>",
  );
  await writeFile(join(directory, ".env"), "TEST_ONLY_PRIVATE_VALUE=must-not-be-served");
  const app = await createApp({
    store: database.store,
    config: {
      origin: "https://daymark.example",
      jwtSecret: "headers-test-only-secret-at-least-32-characters",
      production: true,
      staticDirectory: directory,
    },
  });
  try {
    const index = await app.inject("/");
    expect(index.statusCode).toBe(200);
    expect(index.headers["content-security-policy"]).toContain("script-src 'self'");
    expect(index.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(index.headers["content-security-policy"]).toContain("object-src 'none'");
    expect(index.headers["content-security-policy"]).not.toContain("unsafe-eval");
    expect(index.headers["strict-transport-security"]).toContain("max-age=");
    expect(index.headers["x-content-type-options"]).toBe("nosniff");
    for (const url of ["/.env", "/%2eenv", "/../.env", "/%2e%2e/.env", "/src/server.ts"]) {
      const response = await app.inject(url);
      expect(response.body).not.toContain("must-not-be-served");
      expect(response.statusCode, `${url}: ${response.body}`).not.toBe(200);
    }
  } finally {
    await app.close();
    await database.client.close();
    await cleanup(directory);
  }
});
