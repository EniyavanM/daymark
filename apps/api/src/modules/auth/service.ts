import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Session } from "@tracker/contracts";
import { argon2id, hash, verify } from "argon2";
import type { FastifyReply, FastifyRequest } from "fastify";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import type { Store } from "../../db/store.js";
import { HttpError, isUniqueViolation } from "../../lib/errors.js";
import type { AppConfig } from "../../plugins/config.js";

const accessLifetime = 15 * 60;
const refreshLifetime = 7 * 24 * 60 * 60;
const accessClaims = z.object({
  sid: z.uuid(),
  sub: z.uuid(),
  exp: z.number().int(),
  iat: z.number().int(),
});
const refreshCredential = z.templateLiteral([z.uuid(), ".", z.string().regex(/^[\w-]{43}$/)]);
const passwordOptions = { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const dummyHash = hash("not-an-account-password", passwordOptions);

function hashRefresh(credential: string) {
  return createHash("sha256").update(credential).digest("hex");
}

function newRefresh(id: string) {
  return `${id}.${randomBytes(32).toString("base64url")}`;
}

type StoredSession = NonNullable<Awaited<ReturnType<Store["getSession"]>>>;

function responseSession(session: StoredSession, accessExpiry: number): Session {
  return {
    ...session,
    expiresAt: new Date(accessExpiry * 1000).toISOString(),
    refreshExpiresAt: session.refreshExpiresAt.toISOString(),
  };
}

export function createAuth(store: Store, config: AppConfig, now: () => Date) {
  const key = new TextEncoder().encode(config.jwtSecret);
  const secureCookie = config.production || new URL(config.origin).protocol === "https:";
  const cookieName = secureCookie ? "__Host-tracker_session" : "tracker_dev_session";
  const refreshCookieName = secureCookie ? "__Host-tracker_refresh" : "tracker_dev_refresh";
  const cookieOptions = {
    httpOnly: true,
    secure: secureCookie,
    sameSite: "lax" as const,
    path: "/",
  };
  const denied = () => new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue");
  const workspaceChanged = () =>
    new HttpError(409, "SESSION_CHANGED", "Your account changed. Reopening your workspace.");

  async function readAccess(request: FastifyRequest) {
    const token = request.cookies[cookieName];
    if (!token) return;
    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ["HS256"],
        issuer: "daily-tracker",
        audience: "daily-tracker-web",
        currentDate: now(),
        maxTokenAge: accessLifetime,
        requiredClaims: ["exp", "iat", "sub", "sid"],
      });
      const claims = accessClaims.parse(payload);
      const lifetime = claims.exp - claims.iat;
      if (lifetime > 0 && lifetime <= accessLifetime) return claims;
    } catch {
      return;
    }
  }

  function readRefresh(request: FastifyRequest) {
    const parsed = refreshCredential.safeParse(request.cookies[refreshCookieName]);
    if (parsed.success)
      return { id: parsed.data.slice(0, 36), tokenHash: hashRefresh(parsed.data) };
  }

  async function issueCookies(
    reply: FastifyReply,
    id: string,
    session: StoredSession,
    refresh: string,
  ) {
    const issuedAt = Math.floor(now().getTime() / 1000);
    const familyExpiry = Math.floor(session.refreshExpiresAt.getTime() / 1000);
    const expiresAt = Math.min(issuedAt + accessLifetime, familyExpiry);
    if (expiresAt <= issuedAt) throw denied();
    const token = await new SignJWT({ sid: id })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(session.user.id)
      .setIssuer("daily-tracker")
      .setAudience("daily-tracker-web")
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .sign(key);
    reply.setCookie(cookieName, token, { ...cookieOptions, maxAge: expiresAt - issuedAt });
    reply.setCookie(refreshCookieName, refresh, {
      ...cookieOptions,
      maxAge: familyExpiry - issuedAt,
    });
    return responseSession(session, expiresAt);
  }

  function verifyWorkspace(request: FastifyRequest, session: StoredSession) {
    const expectedWorkspace = request.headers["x-workspace-id"];
    if (expectedWorkspace && expectedWorkspace !== session.workspace.id) throw workspaceChanged();
  }

  return {
    async register(email: string, password: string) {
      try {
        return await store.createAccount(email, await hash(password, passwordOptions));
      } catch (error) {
        if (isUniqueViolation(error))
          throw new HttpError(409, "EMAIL_EXISTS", "An account with this email already exists");
        throw error;
      }
    },
    async login(email: string, password: string) {
      const user = await store.findUser(email);
      const valid = await verify(user?.passwordHash ?? (await dummyHash), password);
      if (!user || !valid)
        throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
      return user;
    },
    async issue(userId: string, reply: FastifyReply) {
      const time = Math.floor(now().getTime() / 1000);
      const id = randomUUID();
      const refresh = newRefresh(id);
      await store.createSession(
        id,
        userId,
        new Date((time + refreshLifetime) * 1000),
        hashRefresh(refresh),
      );
      const session = await store.getSession(id, userId, now());
      if (!session) throw denied();
      return issueCookies(reply, id, session, refresh);
    },
    async refresh(request: FastifyRequest, reply: FastifyReply) {
      const current = readRefresh(request);
      if (!current) throw denied();
      const next = newRefresh(current.id);
      const session = await store.rotateRefreshToken(
        current.id,
        current.tokenHash,
        hashRefresh(next),
        now,
        request.headers["x-workspace-id"],
      );
      if (!session) throw denied();
      if (session === "workspace-mismatch") throw workspaceChanged();
      return issueCookies(reply, current.id, session, next);
    },
    async require(request: FastifyRequest): Promise<{ session: Session; sessionId: string }> {
      const identity = await readAccess(request);
      if (!identity) throw denied();
      const session = await store.getSession(identity.sid, identity.sub, now());
      if (!session) throw denied();
      verifyWorkspace(request, session);
      return {
        session: responseSession(session, identity.exp),
        sessionId: identity.sid,
      };
    },
    async logout(request: FastifyRequest, reply: FastifyReply) {
      const identity = await readAccess(request);
      const session = identity && (await store.getSession(identity.sid, identity.sub, now()));
      if (session) verifyWorkspace(request, session);
      const result = await store.revokeSessions(
        session ? identity : undefined,
        readRefresh(request),
        now(),
        request.headers["x-workspace-id"],
      );
      if (result === "workspace-mismatch") throw workspaceChanged();
      reply.clearCookie(cookieName, cookieOptions);
      reply.clearCookie(refreshCookieName, cookieOptions);
    },
  };
}
export type Auth = ReturnType<typeof createAuth>;
