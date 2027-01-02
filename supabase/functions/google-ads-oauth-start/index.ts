// Starts a Google Ads connection for one active NEXORA site and workspace.
// Deploy with verify_jwt=false; this function validates the Supabase user JWT itself.
const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
const GOOGLE_REDIRECT_URI = Deno.env.get("GOOGLE_ADS_REDIRECT_URI");
const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const ALLOWED_ORIGINS = new Set(["https://alafdel.vercel.app", ...(Deno.env.get("GOOGLE_ADS_ALLOWED_ORIGINS") ?? "").split(",").map(x=>x.trim()).filter(Boolean)]);
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
function keyFromEnv(name: string): string {
  const raw = Deno.env.get(name);
  if (!raw) throw new Error(`Missing environment variable: ${name}`);
  try {
    const parsed = JSON.parse(raw);
    const value = parsed.default ?? Object.values(parsed)[0];
    if (typeof value === "string" && value.length > 0) return value;
  } catch { /* Legacy plain key. */ }
  return raw;
}
async function authenticateUser(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) throw new Error("Missing Supabase user access token");
  const publishableKey = keyFromEnv("SUPABASE_PUBLISHABLE_KEYS");
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${token}` }
  });
  if (!response.ok) throw new Error("Supabase login is invalid or expired");
  const user = await response.json();
  return { user, token, publishableKey };
}
async function userRpc(token: string, publishableKey: string, name: string, args: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: publishableKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args)
  });
  if (!response.ok) throw new Error(`Permission check failed (${name}): ${await response.text()}`);
  return await response.json();
}
async function requireSiteRole(siteId: string, token: string, publishableKey: string, roles: string[]) {
  const allowed = await userRpc(token, publishableKey, "has_site_role", { p_site_id: siteId, p_roles: roles });
  if (allowed !== true) throw new Error("Owner or workspace administrator permission is required for this action");
}
async function requireSiteAnalyticsAccess(siteId: string, token: string, publishableKey: string) {
  const allowed = await userRpc(token, publishableKey, "has_active_site_analytics_access", { p_site_id: siteId });
  if (allowed !== true) throw new Error("An active subscription and access to this site are required");
}
async function adminFetch(path: string, init: RequestInit = {}) {
  const secretKey = keyFromEnv("SUPABASE_SECRET_KEYS");
  const headers = new Headers(init.headers ?? {});
  headers.set("apikey", secretKey);
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
}

function json(data: unknown, status = 200, origin = "") {
  const headers = new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin"});
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), {status, headers});
}
function randomState() {
  const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
  return Array.from(bytes, b=>b.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed",{status:403});
    return new Response("ok",{headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});
  }
  if (req.method !== "POST") return json({error:"Method not allowed"},405,origin);
  if (!ALLOWED_ORIGINS.has(origin)) return json({error:"Origin not allowed"},403);
  try {
    if (!SUPABASE_URL || !GOOGLE_CLIENT_ID || !GOOGLE_REDIRECT_URI) throw new Error("Google Ads OAuth environment is incomplete");
    const { user, token, publishableKey } = await authenticateUser(req);
    const body = await req.json().catch(()=>({}));
    const siteId = String(body.site_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId)) throw new Error("A valid site_id is required. Open Google Ads from a site's dashboard.");
    await requireSiteRole(siteId, token, publishableKey, ["owner","admin"]);
    await requireSiteAnalyticsAccess(siteId, token, publishableKey);
    const siteResponse = await adminFetch(`sites?id=eq.${encodeURIComponent(siteId)}&is_active=eq.true&select=id,workspace_id,domain,name&limit=1`);
    if (!siteResponse.ok) throw new Error(`Could not verify site: ${await siteResponse.text()}`);
    const sites = await siteResponse.json();
    if (!Array.isArray(sites) || sites.length !== 1 || !sites[0].workspace_id) throw new Error("Active site or workspace not found");
    const site = sites[0];
    const state = randomState();
    const expiresAt = new Date(Date.now()+20*60*1000).toISOString();
    const saved = await adminFetch("google_ads_oauth_states",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({state,user_id:user.id,workspace_id:site.workspace_id,site_id:site.id,expires_at:expiresAt})});
    if (!saved.ok) throw new Error(`Could not save OAuth state: ${await saved.text()}`);
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({client_id:GOOGLE_CLIENT_ID,redirect_uri:GOOGLE_REDIRECT_URI,response_type:"code",scope:`openid email ${GOOGLE_ADS_SCOPE}`,access_type:"offline",prompt:"consent select_account",include_granted_scopes:"true",enable_granular_consent:"true",state}).toString();
    return json({auth_url:url.toString(),expires_at:expiresAt,site_id:site.id,workspace_id:site.workspace_id},200,origin);
  } catch(error) {
    return json({error:error instanceof Error?error.message:"Unexpected error"},400,origin);
  }
});
