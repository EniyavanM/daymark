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
      deployment: deployments[0]?.deploy?.status,
    }),
  );
}
