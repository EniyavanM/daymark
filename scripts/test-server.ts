import { fileURLToPath } from "node:url";
import { createApp } from "../apps/api/src/app.js";
import { testDatabase } from "../apps/api/src/test/database.js";

const database = await testDatabase();
const app = await createApp({
  store: database.store,
  config: {
    origin: "http://127.0.0.1:4173",
    jwtSecret: "disposable-e2e-only-secret-with-48-characters",
    production: false,
    authRateLimitMax: 1000,
    rateLimitMax: 10000,
    staticDirectory: fileURLToPath(new URL("../apps/web/dist/", import.meta.url)),
  },
});
app.addHook("onClose", async () => {
  await database.client.close();
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    void app.close();
  });
await app.listen({ host: "127.0.0.1", port: 4173 });
