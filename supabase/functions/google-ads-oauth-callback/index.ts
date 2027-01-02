// Public Google OAuth callback. It binds the returned Google identity to the workspace/site in one-time state.
// Deploy with verify_jwt=false because Google does not send a Supabase JWT to the callback.
const CLIENT_ID = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
const CLIENT_SECRET = Deno.env.get("GOOGLE_ADS_CLIENT_SECRET");
const REDIRECT_URI = Deno.env.get("GOOGLE_ADS_REDIRECT_URI");
const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const DASHBOARD_URL = "https://alafdel.vercel.app/visitor-dashboard.html";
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

function redirectToDashboard(status: string, siteId?: string | null) {
  const destination = new URL(DASHBOARD_URL);
  if (siteId) {
    destination.searchParams.set("site_id", siteId);
    destination.searchParams.set("v", "20261230-05");
  } else destination.pathname = "/nexora-portal.html";
  destination.searchParams.set("google_ads_oauth", status);
  destination.hash = "overview";
  return new Response(null,{status:303,headers:{Location:destination.toString(),"Cache-Control":"no-store, max-age=0","Pragma":"no-cache"}});
}
Deno.serve(async (req: Request) => {
  if (req.method !== "GET") return redirectToDashboard("invalid_return");
  let siteId: string | null = null;
  try {
    if (!SUPABASE_URL || !CLIENT_ID || !CLIENT_SECRET || !REDIRECT_URI) throw new Error("Google OAuth settings are incomplete");
    const current = new URL(req.url);
    const code = current.searchParams.get("code");
    const state = current.searchParams.get("state");
    const googleError = current.searchParams.get("error");
    if (!state || !/^[a-f0-9]{64}$/.test(state)) return redirectToDashboard("invalid_return");
    const stateResponse = await adminFetch(`google_ads_oauth_states?state=eq.${encodeURIComponent(state)}&select=state,user_id,workspace_id,site_id,used_at,expires_at&limit=1`);
    if (!stateResponse.ok) throw new Error(`Could not validate OAuth state: ${await stateResponse.text()}`);
    const rows = await stateResponse.json();
    if (!Array.isArray(rows) || rows.length !== 1) return redirectToDashboard("state_not_found");
    const stateRow = rows[0];
    siteId = stateRow.site_id || null;
    if (!stateRow.workspace_id || !stateRow.user_id || !siteId) return redirectToDashboard("state_incomplete",siteId);
    if (stateRow.used_at) return redirectToDashboard("state_used",siteId);
    if (!stateRow.expires_at || new Date(stateRow.expires_at).getTime() <= Date.now()) return redirectToDashboard("state_expired",siteId);
    const consumedResponse = await adminFetch(`google_ads_oauth_states?state=eq.${encodeURIComponent(state)}&used_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({used_at:new Date().toISOString()})});
    if (!consumedResponse.ok) throw new Error(`Could not consume OAuth state: ${await consumedResponse.text()}`);
    const consumed = await consumedResponse.json();
    if (!Array.isArray(consumed) || consumed.length !== 1) return redirectToDashboard("state_used",siteId);

    // Re-check the saved workspace, user role, site and subscription at callback time.
    // The user may have been removed or their subscription may have expired during OAuth.
    const [siteCheck, workspaceCheck, memberCheck, subscriptionsCheck] = await Promise.all([
      adminFetch(`sites?id=eq.${encodeURIComponent(siteId)}&workspace_id=eq.${encodeURIComponent(stateRow.workspace_id)}&is_active=eq.true&select=id,workspace_id&limit=1`),
      adminFetch(`workspaces?id=eq.${encodeURIComponent(stateRow.workspace_id)}&status=eq.active&select=id&limit=1`),
      adminFetch(`workspace_members?workspace_id=eq.${encodeURIComponent(stateRow.workspace_id)}&user_id=eq.${encodeURIComponent(stateRow.user_id)}&role=in.(owner,admin)&select=id&limit=1`),
      adminFetch(`subscriptions?workspace_id=eq.${encodeURIComponent(stateRow.workspace_id)}&status=eq.active&select=starts_at,ends_at`)
    ]);
    for (const check of [siteCheck, workspaceCheck, memberCheck, subscriptionsCheck]) {
      if (!check.ok) throw new Error(`Could not revalidate Google Ads authorization: ${await check.text()}`);
    }
    const [siteRows, workspaceRows, memberRows, subscriptionRows] = await Promise.all([
      siteCheck.json(), workspaceCheck.json(), memberCheck.json(), subscriptionsCheck.json()
    ]);
    const now = Date.now();
    const subscriptionStillActive = Array.isArray(subscriptionRows) && subscriptionRows.some((row) =>
      (!row.starts_at || new Date(row.starts_at).getTime() <= now) &&
      (!row.ends_at || new Date(row.ends_at).getTime() > now)
    );
    if (!Array.isArray(siteRows) || siteRows.length !== 1 || !Array.isArray(workspaceRows) || workspaceRows.length !== 1 || !Array.isArray(memberRows) || memberRows.length !== 1 || !subscriptionStillActive) {
      return redirectToDashboard("access_changed",siteId);
    }

    if (googleError) return redirectToDashboard(googleError === "access_denied" ? "cancelled" : "google_error",siteId);
    if (!code) return redirectToDashboard("invalid_return",siteId);

    const tokenResponse = await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:CLIENT_ID,client_secret:CLIENT_SECRET,redirect_uri:REDIRECT_URI,grant_type:"authorization_code"})});
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok) throw new Error(`Google token exchange failed: ${tokenData.error_description ?? tokenData.error ?? "unknown error"}`);
    if (!tokenData.refresh_token) return redirectToDashboard("refresh_token_missing",siteId);
    const scopes = String(tokenData.scope ?? "").split(/\s+/).filter(Boolean);
    if (!scopes.includes(GOOGLE_ADS_SCOPE)) return redirectToDashboard("scope_missing",siteId);
    const userInfoResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:`Bearer ${tokenData.access_token}`}});
    if (!userInfoResponse.ok) throw new Error("Could not read the Google account email");
    const userInfo = await userInfoResponse.json();
    const googleEmail = String(userInfo.email ?? "").trim().toLowerCase();
    if (!googleEmail) throw new Error("Google did not return an account email");
    const secretId = await adminFetch("rpc/google_ads_vault_store_secret",{method:"POST",body:JSON.stringify({p_secret:tokenData.refresh_token,p_name:`google_ads_refresh_${crypto.randomUUID().replaceAll("-","")}`,p_description:`Workspace Google Ads refresh token for ${googleEmail}`})}).then(async r=>{if(!r.ok)throw new Error(`Vault save failed: ${await r.text()}`);return await r.json();});
    const payload = {user_id:stateRow.user_id,workspace_id:stateRow.workspace_id,google_email:googleEmail,refresh_token_secret_id:secretId,granted_scopes:scopes,connection_status:"connected",updated_at:new Date().toISOString()};
    const existingResponse = await adminFetch(`google_ads_oauth_connections?workspace_id=eq.${encodeURIComponent(stateRow.workspace_id)}&google_email=eq.${encodeURIComponent(googleEmail)}&select=id&order=updated_at.desc&limit=1`);
    if (!existingResponse.ok) throw new Error(`Could not find an existing workspace connection: ${await existingResponse.text()}`);
    const existing = await existingResponse.json();
    let saveResponse: Response;
    if (Array.isArray(existing) && existing.length) {
      saveResponse = await adminFetch(`google_ads_oauth_connections?id=eq.${encodeURIComponent(existing[0].id)}`,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(payload)});
    } else {
      saveResponse = await adminFetch("google_ads_oauth_connections",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(payload)});
    }
    if (!saveResponse.ok) throw new Error(`Could not save the workspace Google connection: ${await saveResponse.text()}`);
    return redirectToDashboard("connected",siteId);
  } catch(error) {
    console.error("NEXORA Google Ads OAuth callback failed",error);
    return redirectToDashboard("callback_failed",siteId);
  }
});
