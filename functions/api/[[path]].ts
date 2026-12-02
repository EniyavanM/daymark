interface ProxyBindings {
  API_ORIGIN?: string;
  ORIGIN_PROXY_SECRET?: string;
}

const maxBodyBytes = 16 * 1024;
const upstreamTimeoutMs = 65_000;
const requestHeaders = ["Accept", "Content-Type", "Cookie", "Origin", "X-Workspace-Id"];
const responseHeaders = [
  "Date",
  "Content-Type",
  "Content-Encoding",
  "Retry-After",
  "X-RateLimit-Limit",
  "X-RateLimit-Remaining",
  "X-RateLimit-Reset",
];
const privateHeaders = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

function proxyError(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status, headers: privateHeaders });
}

function configuredOrigin(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value ? url : undefined;
  } catch {
    return undefined;
  }
}

function copyHeaders(source: Headers, destination: Headers, names: string[]) {
  for (const name of names) {
    const value = source.get(name);
    if (value !== null) destination.set(name, value);
  }
}

function setCookies(headers: Headers) {
  // Workers supports getAll for Set-Cookie. Standard Fetch exposes getSetCookie.
  const cloudflare = headers as Headers & { getAll?(name: "Set-Cookie"): string[] };
  return cloudflare.getAll?.("Set-Cookie") ?? headers.getSetCookie();
}

async function boundedBody(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const buffer = new Uint8Array(limit);
  let bytesRead = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return buffer.subarray(0, bytesRead);
      if (bytesRead + value.byteLength > limit) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      buffer.set(value, bytesRead);
      bytesRead += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function onRequest({ request, env }: { request: Request; env: ProxyBindings }) {
  const source = new URL(request.url);
  if (!source.pathname.startsWith("/api/"))
    return proxyError(404, "NOT_FOUND", "The requested resource was not found.");

  const destination = configuredOrigin(env.API_ORIGIN);
  const secret = env.ORIGIN_PROXY_SECRET;
  // Cloudflare sets this header for incoming client traffic. Fastify validates the IP syntax.
  const clientIp = request.headers.get("CF-Connecting-IP");
  if (!destination || !secret || !/^[!-~]{32,}$/.test(secret) || !clientIp)
    return proxyError(503, "PROXY_UNAVAILABLE", "The service is temporarily unavailable.");

  destination.pathname = source.pathname;
  destination.search = source.search;

  let body: Uint8Array<ArrayBuffer> | undefined;
  // A full 30-item Unicode routine can exceed 16 KiB after JSON escaping.
  const bodyLimit =
    request.method === "POST" && source.pathname === "/api/v1/templates" ? 64 * 1024 : maxBodyBytes;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const tooLarge = () => proxyError(413, "PAYLOAD_TOO_LARGE", "The request body is too large.");
    const contentLength = request.headers.get("Content-Length");
    if (contentLength !== null && !/^\d+$/.test(contentLength))
      return proxyError(400, "INVALID_BODY", "The request body could not be read.");
    if (contentLength !== null && Number(contentLength) > bodyLimit) {
      void request.body?.cancel().catch(() => undefined);
      return tooLarge();
    }

    if (request.body) {
      try {
        const buffered = await boundedBody(request.body, bodyLimit);
        if (buffered === null) return tooLarge();
        body = buffered;
      } catch {
        return proxyError(400, "INVALID_BODY", "The request body could not be read.");
      }
    }
  }

  const headers = new Headers();
  copyHeaders(request.headers, headers, requestHeaders);
  headers.set("X-Daymark-Origin", secret);
  headers.set("X-Daymark-Client-IP", clientIp);

  const signal = AbortSignal.timeout(upstreamTimeoutMs);
  try {
    const upstream = await fetch(destination, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal,
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      void upstream.body?.cancel().catch(() => undefined);
      return proxyError(502, "UPSTREAM_UNAVAILABLE", "The service is temporarily unavailable.");
    }

    const outgoing = new Headers(privateHeaders);
    copyHeaders(upstream.headers, outgoing, responseHeaders);
    for (const cookie of setCookies(upstream.headers)) outgoing.append("Set-Cookie", cookie);
    return new Response(upstream.body, { status: upstream.status, headers: outgoing });
  } catch {
    if (signal.aborted)
      return proxyError(504, "UPSTREAM_TIMEOUT", "The service took too long to respond.");
    return proxyError(502, "UPSTREAM_UNAVAILABLE", "The service is temporarily unavailable.");
  }
}
