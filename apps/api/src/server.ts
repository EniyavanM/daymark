import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { createApp } from "./app.js";
import * as schema from "./db/schema.js";
import { createStore } from "./db/store.js";
import { UnsafeRuntimeRoleError } from "./lib/errors.js";
import { readConfig } from "./plugins/config.js";

const config = readConfig(process.env);
const client = postgres(config.DATABASE_URL, {
  ssl: config.databaseTls,
  max: 5,
  prepare: false,
  connect_timeout: 15,
});
const db = drizzle(client, { schema });
const store = createStore(db);
const staticDirectory = fileURLToPath(new URL("../../web/dist/", import.meta.url));
if (config.production && !existsSync(staticDirectory))
  throw new Error("Build the web application before starting production");
const app = await createApp({
  store,
  config: { ...config, ...(config.production ? { staticDirectory } : {}) },
});
app.addHook("onClose", async () => {
  await client.end({ timeout: 5 });
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    void app.close().catch(() => {
      process.exitCode = 1;
    });
  });
try {
  if (config.production) await store.assertRuntimeRole();
  await app.listen({ port: config.PORT, host: config.production ? "0.0.0.0" : "127.0.0.1" });
} catch (error) {
  console.error(
    error instanceof UnsafeRuntimeRoleError
      ? error.message
      : "Unable to start the application. Check database configuration and port availability.",
  );
  await app.close();
  process.exitCode = 1;
}
