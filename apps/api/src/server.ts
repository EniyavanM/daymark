
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { createApp } from "./app.js";
import * as schema from "./db/schema.js";
import { createStore } from "./db/store.js";
import { UnsafeRuntimeRoleError } from "./lib/errors.js";
import { readConfig } from "./plugins/config.js";

type StartupError = Error & {
  code?: string;
  cause?: unknown;
};

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const value = error as { code?: unknown };

  return typeof value.code === "string"
    ? value.code
    : undefined;
}

const config = readConfig(process.env);

const client = postgres(config.DATABASE_URL, {
  ssl: config.databaseTls,
  max: 5,
  prepare: false,
  connect_timeout: 15,
});

const db = drizzle(client, { schema });
const store = createStore(db);

const staticDirectory = fileURLToPath(
  new URL("../../web/dist/", import.meta.url),
);

let app: Awaited<ReturnType<typeof createApp>> | undefined;
let startupStage = "initialization";
let shuttingDown = false;

async function shutdown(): Promise<void> {
  if (shuttingDown) return;

  shuttingDown = true;

  try {
    if (app) {
      await app.close();
    }
  } catch {
    console.error("[SHUTDOWN] Failed to close Fastify");
    process.exitCode = 1;
  } finally {
    try {
      await client.end({ timeout: 5 });
    } catch {
      console.error("[SHUTDOWN] Failed to close database");
      process.exitCode = 1;
    }
  }
}

async function start(): Promise<void> {
  try {
    startupStage = "static directory validation";

    if (config.production && !existsSync(staticDirectory)) {
      throw new Error(
        "Build the web application before starting production",
      );
    }

    startupStage = "database connection";

    console.log("[STARTUP] Connecting to PostgreSQL...");

    await client`SELECT 1`;

    console.log("[STARTUP] PostgreSQL connected successfully");

    if (config.production) {
      startupStage = "runtime role validation";

      console.log("[STARTUP] Validating database runtime role...");

      await store.assertRuntimeRole();

      console.log("[STARTUP] Runtime role validated successfully");
    }

    startupStage = "application initialization";

    console.log("[STARTUP] Initializing Fastify...");

    app = await createApp({
      store,
      config: {
        ...config,
        ...(config.production ? { staticDirectory } : {}),
      },
    });

    startupStage = "server listen";

    const host = config.production
      ? "0.0.0.0"
      : "127.0.0.1";

    console.log("[STARTUP] Starting HTTP server", {
      host,
      port: config.PORT,
    });

    await app.listen({
      port: config.PORT,
      host,
    });

    console.log("[STARTUP] Application started successfully");

  } catch (error: unknown) {
    const err = error instanceof Error
      ? (error as StartupError)
      : undefined;

    console.error("[STARTUP] Application failed", {
      stage: startupStage,
      name: err?.name ?? "UnknownError",
      code: getErrorCode(error),
      causeCode: getErrorCode(err?.cause),
    });

    if (error instanceof UnsafeRuntimeRoleError) {
      console.error("[SECURITY]", error.message);
    }

    await shutdown();

    process.exitCode = 1;
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    console.log(`[SHUTDOWN] Received ${signal}`);
    void shutdown();
  });
}

await start();
