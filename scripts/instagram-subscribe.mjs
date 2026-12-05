const token = process.env.IG_ACCESS_TOKEN;
if (!token) {
  console.error("IG_ACCESS_TOKEN missing. Run: vercel env pull .env.local && node --env-file=.env.local scripts/instagram-subscribe.mjs");
  process.exit(1);
}
const base = `https://graph.facebook.com/${process.env.IG_GRAPH_VERSION ?? "v27.0"}`;
const fields = "comments,messages,messaging_postbacks";

async function call(method, path) {
  const res = await fetch(`${base}/${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} /${path}: ${json?.error?.message ?? res.statusText}`);
  return json;
}

const { data: accounts = [] } = await call("GET", "me/assigned_instagram_accounts?fields=id,username");
if (accounts.length === 0) {
  console.error("No Instagram accounts are assigned to this token.");
  process.exit(1);
}
for (const acc of accounts) {
  await call("POST", `${acc.id}/subscribed_apps?subscribed_fields=${fields}`);
  const check = await call("GET", `${acc.id}/subscribed_apps`);
  console.log(`@${acc.username ?? acc.id} (${acc.id}) subscribed:`, JSON.stringify(check.data));
}
