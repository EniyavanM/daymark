import {
  ENTRY_ACCEPT,
  type Entry,
  type EntryKind,
  entriesSchema,
  entrySchema,
  insightsSchema,
  kuralSchema,
  type Session,
  sessionSchema,
} from "@tracker/contracts";
import { z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
let expectedWorkspace: string | undefined;
let identityVersion = 0;
let renewal: Promise<Session> | undefined;
let renewalController: AbortController | undefined;
let accessDeadline:
  | { workspace: string; expiresAt: string; monotonicDeadline: number; wallDeadline: number }
  | undefined;
function rememberExpiry(session: Session, response: Response) {
  const serverTime = Date.parse(response.headers.get("date") ?? "");
  const remaining = Math.min(
    900000,
    Math.max(
      0,
      Date.parse(session.expiresAt) - (Number.isFinite(serverTime) ? serverTime : Date.now()),
    ),
  );
  accessDeadline = {
    workspace: session.workspace.id,
    expiresAt: session.expiresAt,
    monotonicDeadline: performance.now() + remaining,
    wallDeadline: Date.now() + remaining,
  };
}
export function sessionRemaining(session: Session) {
  if (
    accessDeadline?.workspace === session.workspace.id &&
    accessDeadline.expiresAt === session.expiresAt
  )
    // Some browsers pause the monotonic clock while the device sleeps.
    return Math.min(
      accessDeadline.monotonicDeadline - performance.now(),
      accessDeadline.wallDeadline - Date.now(),
    );
  return Math.min(900000, Date.parse(session.expiresAt) - Date.now());
}
export function invalidateSessionRequests() {
  identityVersion++;
  renewalController?.abort();
  renewal = undefined;
  renewalController = undefined;
}
export function setExpectedWorkspace(id: string | undefined) {
  if (id !== expectedWorkspace) identityVersion++;
  expectedWorkspace = id;
}
type RequestOptions = { method?: string; body?: unknown; signal?: AbortSignal; workspace?: string };
async function send(path: string, options?: RequestOptions) {
  const workspace = options?.workspace ?? expectedWorkspace;
  try {
    return await fetch(`/api/v1${path}`, {
      credentials: "same-origin",
      cache: "no-store",
      method: options?.method ?? "GET",
      signal: options?.signal,
      headers: {
        Accept: ENTRY_ACCEPT,
        ...(workspace &&
        (!path.startsWith("/auth/") || ["/auth/refresh", "/auth/logout"].includes(path))
          ? { "X-Workspace-Id": workspace }
          : {}),
        ...(options?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    throw new ApiError(0, "Couldn't connect. Check your connection and try again.");
  }
}
async function withAuthLock<T>(action: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (navigator.locks) return navigator.locks.request("daymark:auth", { signal }, action);
  signal?.throwIfAborted();
  return action();
}
export function renewSession() {
  if (renewal) return renewal;
  const version = identityVersion;
  const workspace = expectedWorkspace;
  const controller = new AbortController();
  renewalController = controller;
  const pending = withAuthLock(async () => {
    controller.signal.throwIfAborted();
    // A different tab may already have replaced the access cookie while we waited.
    let response = await send("/auth/me", { signal: controller.signal });
    if (response.status === 401) {
      controller.signal.throwIfAborted();
      if (version !== identityVersion) throw new DOMException("Session changed", "AbortError");
      response = await send("/auth/refresh", {
        method: "POST",
        signal: controller.signal,
        workspace,
      });
    }
    controller.signal.throwIfAborted();
    if (version !== identityVersion) throw new DOMException("Session changed", "AbortError");
    if (!response.ok) throw new ApiError(response.status, "Your session could not be renewed.");
    const data = sessionSchema.parse(await response.json());
    controller.signal.throwIfAborted();
    if (version !== identityVersion) throw new DOMException("Session changed", "AbortError");
    if (workspace && workspace !== data.workspace.id)
      throw new ApiError(409, "Your active workspace changed.");
    rememberExpiry(data, response);
    if (workspace)
      window.dispatchEvent(new CustomEvent("tracker:session-refreshed", { detail: data }));
    return data;
  }, controller.signal).catch((error: unknown) => {
    if (
      error instanceof ApiError &&
      error.status === 409 &&
      workspace &&
      version === identityVersion
    )
      window.dispatchEvent(new Event("tracker:session-changed"));
    throw error;
  });
  renewal = pending;
  void pending
    .finally(() => {
      if (renewal === pending) {
        renewal = undefined;
        renewalController = undefined;
      }
    })
    .catch(() => {});
  return pending;
}
async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options?: RequestOptions,
): Promise<T> {
  const requestVersion = identityVersion;
  if (!path.startsWith("/auth/") && options?.method && !expectedWorkspace)
    throw new ApiError(409, "Your active workspace changed.");
  let response = await send(path, options);
  const renewable = !path.startsWith("/auth/") || path === "/auth/me";
  if (response.status === 401 && renewable && requestVersion === identityVersion) {
    options?.signal?.throwIfAborted();
    try {
      const renewed = await renewSession();
      options?.signal?.throwIfAborted();
      if (requestVersion !== identityVersion)
        throw new DOMException("Session changed", "AbortError");
      if (path === "/auth/me") return schema.parse(renewed);
      response = await send(path, options);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 401 &&
        requestVersion === identityVersion &&
        !options?.signal?.aborted
      )
        window.dispatchEvent(new Event("tracker:unauthenticated"));
      throw error;
    }
  }
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    const parsed = z.object({ message: z.string() }).safeParse(error);
    if (requestVersion === identityVersion && response.status === 401 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("tracker:unauthenticated"));
    if (requestVersion === identityVersion && response.status === 409 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("tracker:session-changed"));
    throw new ApiError(
      response.status,
      parsed.success ? parsed.data.message : "The request failed. Please try again.",
    );
  }
  if (response.status === 204) return schema.parse(undefined);
  const data = schema.parse(await response.json());
  if (["/auth/me", "/auth/login", "/auth/register"].includes(path))
    rememberExpiry(sessionSchema.parse(data), response);
  return data;
}
export const api = {
  async me(signal?: AbortSignal) {
    try {
      return await request("/auth/me", sessionSchema, { signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  authenticate(
    mode: "login" | "register",
    input: { email: string; password: string },
    signal?: AbortSignal,
  ) {
    return withAuthLock(
      () => request(`/auth/${mode}`, sessionSchema, { method: "POST", body: input, signal }),
      signal,
    );
  },
  logout(workspace?: string) {
    return withAuthLock(() =>
      request("/auth/logout", z.undefined(), { method: "POST", workspace }),
    );
  },
  entries(day: string, signal?: AbortSignal) {
    return request(`/entries?date=${encodeURIComponent(day)}`, entriesSchema, { signal });
  },
  reminders(signal?: AbortSignal) {
    return request("/reminders", entriesSchema, { signal });
  },
  create(day: string, kind: EntryKind, name: string) {
    return request("/entries", entrySchema, { method: "POST", body: { day, kind, name } });
  },
  update(id: string, input: Partial<Pick<Entry, "completed" | "name" | "reminderAt">>) {
    return request(`/entries/${id}`, entrySchema, { method: "PATCH", body: input });
  },
  remove(id: string) {
    return request(`/entries/${id}`, z.undefined(), { method: "DELETE" });
  },
  insights(day: string, signal?: AbortSignal) {
    return request(`/insights?endDate=${encodeURIComponent(day)}`, insightsSchema, { signal });
  },
  kural(day: string, signal?: AbortSignal) {
    return request(`/kurals/daily?date=${encodeURIComponent(day)}`, kuralSchema, { signal });
  },
};
