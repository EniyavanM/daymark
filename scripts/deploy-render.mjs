const required = ["RENDER_API_KEY", "RENDER_SERVICE_ID", "GITHUB_SHA"];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing deployment setting: ${name}`);
}
const { RENDER_API_KEY: apiKey, RENDER_SERVICE_ID: service, GITHUB_SHA: commit } = process.env;
if (!/^srv-[a-z0-9]+$/.test(service) || !/^[a-f0-9]{40}$/.test(commit))
  throw new Error("Invalid service ID or commit SHA");

async function json(url, options) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new Error("Render request failed; inspect the provider dashboard");
  }
  if (!response.ok) throw new Error(`Render returned HTTP ${response.status}`);
  if (response.status === 202)
    throw new Error(
      "Render queued a deployment without an ID; inspect the dashboard before retrying",
    );
  try {
    return await response.json();
  } catch {
    throw new Error("Render returned an invalid response");
  }
}
// Existing scoped credentials can keep using a hook, but only for its exact service.
const hook = process.env.RENDER_DEPLOY_HOOK_URL
  ? new URL(process.env.RENDER_DEPLOY_HOOK_URL)
  : undefined;
const matchingHook =
  hook?.origin === "https://api.render.com" && hook.pathname === `/deploy/${service}`;
let id;
if (matchingHook) {
  hook.searchParams.set("ref", commit);
  id = (await json(hook, { method: "POST" })).deploy?.id;
} else {
  id = (
    await json(`https://api.render.com/v1/services/${service}/deploys`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ commitId: commit, clearCache: "do_not_clear" }),
    })
  ).id;
}
if (typeof id !== "string" || !/^dep-[a-z0-9]+$/.test(id))
  throw new Error("Render did not return a deployment ID; inspect the dashboard");
console.log(`Waiting for Render deployment ${id}`);
const deadline = Date.now() + 15 * 60 * 1000;
while (Date.now() < deadline) {
  const deploy = await json(`https://api.render.com/v1/services/${service}/deploys/${id}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  if (deploy.commit?.id !== commit)
    throw new Error("Render deployment commit does not match the validated commit");
  if (deploy.status === "live") {
    console.log("Validated API commit is live on Render.");
    process.exit(0);
  }
  if (
    ["build_failed", "update_failed", "pre_deploy_failed", "canceled", "deactivated"].includes(
      deploy.status,
    )
  )
    throw new Error(`Render deployment ended with status ${deploy.status}`);
  await new Promise((resolve) => setTimeout(resolve, 10000));
}
throw new Error("Timed out waiting for Render; inspect the dashboard before retrying");
