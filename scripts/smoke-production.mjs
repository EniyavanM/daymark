const origin = process.env.PRODUCTION_URL;
if (!origin || new URL(origin).origin !== origin || new URL(origin).protocol !== "https:")
  throw new Error("PRODUCTION_URL must be an HTTPS origin");

async function check() {
  const home = await fetch(origin, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (home.status !== 200) throw new Error(`Frontend returned HTTP ${home.status}`);
  await home.body?.cancel();

  const session = await fetch(`${origin}/api/v1/auth/me`, {
    redirect: "error",
    signal: AbortSignal.timeout(75000),
  });
  if (session.status !== 401)
    throw new Error(`Signed-out session returned HTTP ${session.status}; expected 401`);
  if (!(session.headers.get("cache-control") ?? "").includes("no-store"))
    throw new Error("Session response must not be cached");
  if ((await session.json()).code !== "UNAUTHENTICATED")
    throw new Error("Unexpected signed-out session response");
}

// Allow a bounded interval for a new Pages deployment to propagate.
const deadline = Date.now() + 180000;
for (;;) {
  try {
    await check();
    console.log("Production frontend and signed-out API smoke checks passed.");
    break;
  } catch (error) {
    if (Date.now() >= deadline) throw error;
    console.log("Waiting for the public deployment to pass smoke checks.");
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
}
