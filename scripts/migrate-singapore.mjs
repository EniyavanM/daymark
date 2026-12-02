const apiKey = process.env.RENDER_API_KEY;
const sourceId = process.env.RENDER_SERVICE_ID;
if (!apiKey || !/^srv-[a-z0-9]+$/.test(sourceId ?? ""))
  throw new Error("Missing Render migration settings");
const renderBase = "https://api.render.com/v1";
const sensitive = [apiKey];
async function request(url, options = {}, key = apiKey) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    let reason =
      typeof problem.message === "string" ? problem.message : "Inspect provider dashboard";
    for (const value of sensitive)
      if (value && value.length >= 8) reason = reason.replaceAll(value, "[redacted]");
    throw new Error(`Migration API returned HTTP ${response.status}: ${reason.slice(0, 500)}`);
  }
  return response.json();
}
const source = await request(`${renderBase}/services/${sourceId}`);
if (
  source.repo !== "https://github.com/EniyavanM/daymark" &&
  source.repo !== "https://github.com/EniyavanM/daymark.git"
)
  throw new Error("Source repository mismatch");
if (source.type !== "web_service") throw new Error("Expected Daymark web service");
let target;
if (process.env.MIGRATION_PHASE === "prepare") {
  const matches = await request(
    `${renderBase}/services?name=daymark-singapore&ownerId=${encodeURIComponent(source.ownerId)}&limit=100`,
  );
  target = matches.map((item) => item.service).find((item) => item.name === "daymark-singapore");
  if (!target) {
    const envVars = [];
    let cursor = "";
    for (;;) {
      const page = await request(
        `${renderBase}/services/${sourceId}/env-vars?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      for (const item of page) envVars.push({ key: item.envVar.key, value: item.envVar.value });
      for (const item of page) sensitive.push(item.envVar.value);
      if (page.length < 100) break;
      cursor = page.at(-1).cursor;
      if (!cursor) throw new Error("Cannot paginate source environment safely");
    }
    for (const name of ["DATABASE_URL", "JWT_SECRET", "ORIGIN_PROXY_SECRET", "WEB_ORIGIN"])
      if (!envVars.some((item) => item.key === name && item.value))
        throw new Error(`Source is missing ${name}`);
    const result = await request(`${renderBase}/services`, {
      method: "POST",
      body: JSON.stringify({
        type: "web_service",
        name: "daymark-singapore",
        ownerId: source.ownerId,
        repo: source.repo,
        branch: "main",
        rootDir: source.rootDir ?? "",
        autoDeployTrigger: "off",
        envVars,
        serviceDetails: {
          runtime: "node",
          plan: "free",
          region: "singapore",
          numInstances: 1,
          healthCheckPath: "/ready",
          envSpecificDetails: {
            buildCommand:
              "corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm build",
            startCommand: "node apps/api/dist/server.js",
          },
        },
      }),
    });
    target = result.service;
  }
} else if (process.env.MIGRATION_PHASE === "cutover") {
  const id = process.env.TARGET_SERVICE_ID;
  if (!/^srv-[a-z0-9]+$/.test(id ?? "")) throw new Error("Missing verified Singapore service ID");
  target = await request(`${renderBase}/services/${id}`);
} else throw new Error("Invalid migration phase");
if (
  !target ||
  target.ownerId !== source.ownerId ||
  target.name !== "daymark-singapore" ||
  target.serviceDetails?.region !== "singapore" ||
  target.serviceDetails?.plan !== "free" ||
  target.repo !== source.repo
)
  throw new Error("Target must be the same owner's Daymark Free Singapore service");
const origin = target.serviceDetails.url;
if (
  !origin ||
  new URL(origin).protocol !== "https:" ||
  !new URL(origin).hostname.endsWith(".onrender.com")
)
  throw new Error("Invalid target origin");
console.log(`SINGAPORE_SERVICE_ID=${target.id}`);
console.log(`SINGAPORE_ORIGIN=${origin}`);
let deploymentId;
if (process.env.MIGRATION_PHASE === "prepare") {
  await request(`${renderBase}/services/${target.id}`, {
    method: "PATCH",
    body: JSON.stringify({
      serviceDetails: {
        envSpecificDetails: {
          buildCommand:
            "corepack pnpm install --frozen-lockfile --prod=false && corepack pnpm build",
            startCommand: "node apps/api/dist/server.js",
        },
      },
    }),
  });
  const deployment = await request(`${renderBase}/services/${target.id}/deploys`, {
    method: "POST",
    body: JSON.stringify({ commitId: process.env.GITHUB_SHA, clearCache: "do_not_clear" }),
  });
  deploymentId = deployment.id;
  if (!/^dep-[a-z0-9]+$/.test(deploymentId ?? ""))
    throw new Error("Missing Singapore deployment ID");
}
const deadline = Date.now() + 18 * 60 * 1000;
let ready = false;
while (Date.now() < deadline) {
  if (deploymentId) {
    const deployment = await request(`${renderBase}/services/${target.id}/deploys/${deploymentId}`);
    if (
      ["build_failed", "update_failed", "pre_deploy_failed", "canceled"].includes(deployment.status)
    )
      throw new Error(`Singapore deployment ended with ${deployment.status}`);
  }
  try {
    const response = await fetch(`${origin}/ready`, { signal: AbortSignal.timeout(15000) });
    ready = response.ok && (await response.json()).status === "ok";
  } catch {
    /* Cold start or build still pending. */
  }
  if (ready) break;
  await new Promise((resolve) => setTimeout(resolve, 10000));
}
if (!ready)
  throw new Error("Singapore readiness timed out; Oregon and proxy settings are unchanged");
if (process.env.MIGRATION_PHASE === "cutover") {
  const {
    CLOUDFLARE_API_TOKEN: cfKey,
    CLOUDFLARE_ACCOUNT_ID: account,
    CLOUDFLARE_PAGES_PROJECT: project,
  } = process.env;
  if (!cfKey || !/^[a-f0-9]{32}$/.test(account ?? "") || !/^[a-z0-9-]+$/.test(project ?? ""))
    throw new Error("Missing Cloudflare settings");
  const projectUrl = `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${project}`;
  const result = await request(
    projectUrl,
    {
      method: "PATCH",
      body: JSON.stringify({
        deployment_configs: {
          production: { env_vars: { API_ORIGIN: { type: "plain_text", value: origin } } },
        },
      }),
    },
    cfKey,
  );
  if (!result.success) throw new Error("Cloudflare rejected the origin update");
  console.log("Pages production API_ORIGIN updated; publish the Pages deployment next.");
}
console.log("Singapore readiness verified. Oregon service was retained.");
