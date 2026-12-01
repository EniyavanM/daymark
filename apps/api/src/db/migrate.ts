import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { readConfig } from "../plugins/config.js";

const config = readConfig(process.env);
const client = postgres(config.DATABASE_URL, {
  ssl: config.databaseTls,
  max: 1,
  prepare: false,
});
try {
  await migrate(drizzle(client), {
    migrationsFolder: fileURLToPath(new URL("./migrations/", import.meta.url)),
  });
  console.log("Database migrations applied.");
} finally {
  await client.end();
}
