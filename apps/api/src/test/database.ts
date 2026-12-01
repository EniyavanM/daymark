import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../db/schema.js";
import { createStore } from "../db/store.js";

export async function testDatabase(migrated = true) {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  const applyMigrations = () =>
    migrate(db, { migrationsFolder: fileURLToPath(new URL("../db/migrations/", import.meta.url)) });
  if (migrated) await applyMigrations();
  return { client, db, store: createStore(db), applyMigrations };
}
