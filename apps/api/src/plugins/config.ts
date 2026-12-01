import { z } from "zod";

export interface AppConfig {
  origin: string;
  jwtSecret: string;
  production: boolean;
  staticDirectory?: string;
  authRateLimitMax?: number;
  rateLimitMax?: number;
  originProxySecret?: string;
}
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.url(),
  DATABASE_CA_CERT: z.string().optional(),
  JWT_SECRET: z.string().min(32),
  ORIGIN_PROXY_SECRET: z
    .string()
    .regex(/^[!-~]{32,}$/)
    .optional(),
  WEB_ORIGIN: z.url(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});
export function readConfig(env: NodeJS.ProcessEnv) {
  const parsed = envSchema.parse(env);
  if (parsed.NODE_ENV === "production" && !parsed.ORIGIN_PROXY_SECRET)
    throw new Error("ORIGIN_PROXY_SECRET is required in production for the Pages API proxy");
  for (const name of ["JWT_SECRET", "ORIGIN_PROXY_SECRET"] as const)
    if (
      parsed.NODE_ENV === "production" &&
      /^(replace[_-]|change[_-]?me|your[_-]secret)/i.test(parsed[name] ?? "")
    )
      throw new Error(
        `Replace the example ${name} with a cryptographically random production secret`,
      );
  const origin = new URL(parsed.WEB_ORIGIN);
  if (
    origin.origin !== parsed.WEB_ORIGIN ||
    (parsed.NODE_ENV === "production" && origin.protocol !== "https:")
  )
    throw new Error("WEB_ORIGIN must be a bare origin, with HTTPS in production");
  const database = new URL(parsed.DATABASE_URL);
  if (!["postgres:", "postgresql:"].includes(database.protocol))
    throw new Error("DATABASE_URL must use PostgreSQL");
  const loopback = (host: string) => ["localhost", "127.0.0.1", "[::1]"].includes(host);
  if (
    origin.protocol !== "https:" &&
    !(parsed.NODE_ENV !== "production" && origin.protocol === "http:" && loopback(origin.hostname))
  )
    throw new Error("Non-Secure development cookies are only allowed on loopback origins");
  const databaseTls =
    parsed.NODE_ENV !== "production" && loopback(database.hostname)
      ? (false as const)
      : {
          rejectUnauthorized: true,
          ...(parsed.DATABASE_CA_CERT
            ? { ca: parsed.DATABASE_CA_CERT.replaceAll("\\n", "\n") }
            : {}),
        };
  return {
    ...parsed,
    origin: parsed.WEB_ORIGIN,
    jwtSecret: parsed.JWT_SECRET,
    production: parsed.NODE_ENV === "production",
    originProxySecret: parsed.ORIGIN_PROXY_SECRET,
    databaseTls,
  };
}
