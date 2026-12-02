import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequest } from "../../functions/api/[[path]].js";

const env = {
  API_ORIGIN: "https://api.example.test",
  ORIGIN_PROXY_SECRET: "test-value-which-is-longer-than-32-characters",
};
const base = "https://daymark.example.test";
const clientIp = "2001:db8::1";
const limit = 16 * 1024;
const upstream = vi.fn<typeof fetch>();

beforeEach(() => {
  upstream.mockReset();
  upstream.mockImplementation(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", upstream);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function request(path = "/api/v1/auth/me", init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set("CF-Connecting-IP", clientIp);
  return new Request(base + path, { ...init, headers });
}

describe("Pages API proxy", () => {
  it("permits bounded large template payloads while retaining the ordinary route limit", async () => {
    const body = JSON.stringify({
      name: "Tamil",
      items: Array.from({ length: 30 }, () => ({ kind: "task", name: "தமிழ்".repeat(40) })),
    });
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(limit);
    const result = await onRequest({
      request: request("/api/v1/templates", { method: "POST", body }),
      env,
    });
    expect(result.status).toBe(200);
    const oversized = await onRequest({
      request: request("/api/v1/templates", {
        method: "POST",
        body: "a",
        headers: { "Content-Length": String(64 * 1024 + 1) },
      }),
      env,
    });
    expect(oversized.status).toBe(413);
    const other = await onRequest({
      request: request("/api/v1/entries", { method: "POST", body }),
      env,
    });
    expect(other.status).toBe(413);
  });
  it("preserves the API path, query and application headers while replacing internal identity", async () => {
    const result = await onRequest({
      request: request("/api/v1/entries/a%2Fb?date=2026-12-01&tag=%2F", {
        headers: {
          Origin: base,
          Cookie: "session=example",
          "X-Workspace-Id": "example",
          "X-Daymark-Origin": "forged",
          "X-Daymark-Client-IP": "203.0.113.10",
          Forwarded: "for=203.0.113.11",
          "X-Forwarded-For": "203.0.113.12",
          "X-Forwarded-Host": "spoofed.example.test",
          Host: "spoofed.example.test",
        },
      }),
      env,
    });
    expect(result.status).toBe(200);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0] ?? [];
    expect(String(url)).toBe(`${env.API_ORIGIN}/api/v1/entries/a%2Fb?date=2026-12-01&tag=%2F`);
    expect(init).toMatchObject({ method: "GET", redirect: "manual", cache: "no-store" });
    expect(init?.body).toBeUndefined();
    const headers = new Headers(init?.headers);
    expect(headers.get("Origin")).toBe(base);
    expect(headers.get("Cookie")).toBe("session=example");
    expect(headers.get("X-Workspace-Id")).toBe("example");
    expect(headers.get("X-Daymark-Origin")).toBe(env.ORIGIN_PROXY_SECRET);
    expect(headers.get("X-Daymark-Client-IP")).toBe(clientIp);
    for (const name of [
      "Forwarded",
      "X-Forwarded-For",
      "X-Forwarded-Host",
      "Host",
      "CF-Connecting-IP",
    ]) {
      expect(headers.has(name)).toBe(false);
    }
  });

  it("forwards a request at the size limit and preserves two distinct cookies", async () => {
    const cookies = [
      "__Host-tracker_session=first; Secure; HttpOnly; Path=/",
      "__Host-tracker_refresh=second; Expires=Wed, 09 Dec 2026 00:00:00 GMT; Secure; HttpOnly; Path=/",
    ];
    const headers = new Headers({
      "Cache-Control": "public, max-age=600",
      "CDN-Cache-Control": "public, max-age=600",
      "X-Daymark-Origin": env.ORIGIN_PROXY_SECRET,
    });
    for (const cookie of cookies) headers.append("Set-Cookie", cookie);
    upstream.mockResolvedValueOnce(Response.json({ ok: true }, { headers }));
    const body = "é".repeat(limit / 2);
    const result = await onRequest({
      request: request("/api/v1/auth/login", {
        method: "POST",
        body,
        headers: { "Content-Type": "application/json", "Content-Length": String(limit) },
      }),
      env,
    });
    expect(result.status).toBe(200);
    expect(result.headers.getSetCookie()).toEqual(cookies);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(result.headers.has("CDN-Cache-Control")).toBe(false);
    expect(result.headers.has("X-Daymark-Origin")).toBe(false);
    expect(new TextDecoder().decode(upstream.mock.calls[0]?.[1]?.body as Uint8Array)).toBe(body);
  });

  it("rejects an oversized Content-Length", async () => {
    const result = await onRequest({
      request: request("/api/v1/auth/login", {
        method: "POST",
        body: "a",
        headers: { "Content-Length": String(limit + 1) },
      }),
      env,
    });
    expect(result.status).toBe(413);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("counts chunked bytes and cancels the reader on overflow", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(limit));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });
    const init = { method: "POST", body: stream, duplex: "half" } as const;
    const result = await onRequest({ request: request("/api/v1/entries", init), env });
    expect(result.status).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    "http://api.example.test",
    "https://some:credentials@api.example.test",
    "https://api.example.test/",
    "https://api.example.test/path",
    "https://api.example.test?query",
    "https://api.example.test#fragment",
    "//api.example.test",
    "",
  ])("rejects invalid API_ORIGIN %s", async (API_ORIGIN) => {
    const result = await onRequest({ request: request(), env: { ...env, API_ORIGIN } });
    expect(result.status).toBe(503);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("fails closed without a valid binding or platform client IP", async () => {
    const shortSecret = await onRequest({
      request: request(),
      env: { ...env, ORIGIN_PROXY_SECRET: "short" },
    });
    const missingIp = await onRequest({
      request: new Request(`${base}/api/v1/auth/me`, {
        headers: { "X-Daymark-Client-IP": clientIp, "X-Forwarded-For": clientIp },
      }),
      env,
    });
    expect(shortSecret.status).toBe(503);
    expect(missingIp.status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects responses in the 3xx range without exposing redirect headers or cookies", async () => {
    upstream.mockResolvedValueOnce(
      new Response("private response", {
        status: 307,
        headers: {
          Location: "https://other.example.test",
          "Set-Cookie": "from_redirect=true",
        },
      }),
    );
    const result = await onRequest({ request: request(), env });
    expect(result.status).toBe(502);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(result.headers.has("Location")).toBe(false);
    expect(result.headers.has("Set-Cookie")).toBe(false);
    expect(await result.text()).not.toContain("private response");
    expect(upstream).toHaveBeenCalledOnce();
  });

  it("uses a generic error for network failures", async () => {
    upstream.mockRejectedValueOnce(new Error(env.ORIGIN_PROXY_SECRET));
    const result = await onRequest({ request: request(), env });
    expect(result.status).toBe(502);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(await result.text()).not.toContain(env.ORIGIN_PROXY_SECRET);
  });

  it("allows up to 65 seconds for the upstream and returns a private timeout error", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal);
    upstream.mockImplementationOnce(async (_url, init) => {
      controller.abort();
      init?.signal?.throwIfAborted();
      return new Response(null);
    });
    const result = await onRequest({ request: request(), env });
    expect(timeout).toHaveBeenCalledWith(65_000);
    expect(result.status).toBe(504);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
  });

  it("passes HEAD through without reading or sending a body", async () => {
    upstream.mockResolvedValueOnce(new Response(null));
    const result = await onRequest({ request: request(undefined, { method: "HEAD" }), env });
    expect(result.status).toBe(200);
    expect(result.body).toBeNull();
    expect(upstream.mock.calls[0]?.[1]).toMatchObject({ method: "HEAD", body: undefined });
  });

  it("only serves the /api/ path family", async () => {
    const result = await onRequest({ request: request("/api/../health"), env });
    expect(result.status).toBe(404);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(upstream).not.toHaveBeenCalled();
  });
});
