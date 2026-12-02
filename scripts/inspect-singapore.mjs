const key = process.env.RENDER_API_KEY;
const sourceId = process.env.RENDER_SERVICE_ID;
if (!key || !/^srv-[a-z0-9]+$/.test(sourceId ?? "")) throw new Error("Missing Render settings");
async function get(path) {
  const r = await fetch(`https://api.render.com/v1${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`Render status HTTP ${r.status}`);
  return r.json();
}
const source = await get(`/services/${sourceId}`);
const list = await get(
  `/services?name=daymark-singapore&ownerId=${encodeURIComponent(source.ownerId)}&limit=100`,
);
for (const { service } of list) {
  if (
    service.name !== "daymark-singapore" ||
    service.ownerId !== source.ownerId ||
    service.repo !== source.repo
  )
    continue;
  const deployments = await get(`/services/${service.id}/deploys?limit=1`);
  console.log(
    JSON.stringify({
      id: service.id,
      url: service.serviceDetails.url,
      region: service.serviceDetails.region,
      plan: service.serviceDetails.plan,
      suspended: service.suspended,
      suspenders: service.suspenders,
      runtime: service.serviceDetails.runtime,
      healthCheckPath: service.serviceDetails.healthCheckPath,
      rootDir: service.rootDir,
      startCommand: service.serviceDetails.envSpecificDetails?.startCommand,
      buildCommand: service.serviceDetails.envSpecificDetails?.buildCommand,
      deployment: deployments[0]?.deploy?.status,
    }),
  );
  if (deployments[0]?.deploy?.status !== "live") {
    const env = await get(`/services/${service.id}/env-vars?limit=100`);
    const secrets = env.map((item) => item.envVar.value).filter((value) => value?.length >= 8);
    for (const item of env)
      if (item.envVar.key === "DATABASE_URL") {
        try {
          secrets.push(decodeURIComponent(new URL(item.envVar.value).password));
        } catch {
          /* Invalid URL cannot add a secret variant. */
        }
      }
    const type = deployments[0]?.deploy?.status === "build_failed" ? "build" : "app";
    const logs = await get(
      `/logs?ownerId=${encodeURIComponent(source.ownerId)}&resource=${service.id}&type=${type}&limit=100`,
    );
    for (const line of (logs.logs ?? []).slice().reverse()) {
      let message = String(line.message ?? "");
      for (const value of secrets)
        if (value?.length >= 8) message = message.replaceAll(value, "[redacted]");
      console.log(message);
    }
  }
}
