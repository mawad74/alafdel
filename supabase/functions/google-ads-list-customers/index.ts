// Lists Google Ads customers for a workspace-owned Google OAuth connection.
// Deploy with verify_jwt=false; validates Supabase JWT and workspace/site permissions below.
const CLIENT_ID = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
const CLIENT_SECRET = Deno.env.get("GOOGLE_ADS_CLIENT_SECRET");
const API_VERSION = "v26";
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

function response(data: unknown,status=200,origin=""){
  const headers=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin"});
  if(origin&&ALLOWED_ORIGINS.has(origin)){headers.set("Access-Control-Allow-Origin",origin);headers.set("Access-Control-Allow-Headers","authorization, apikey, content-type, x-client-info");headers.set("Access-Control-Allow-Methods","POST, OPTIONS");}
  return new Response(JSON.stringify(data),{status,headers});
}
Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin")??"";
  if(req.method==="OPTIONS"){
    if(!ALLOWED_ORIGINS.has(origin))return new Response("Origin not allowed",{status:403});
    return new Response("ok",{headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}});
  }
  if(req.method!=="POST")return response({error:"Method not allowed"},405,origin);
  if(!ALLOWED_ORIGINS.has(origin))return response({error:"Origin not allowed"},403);
  try{
    const {user,token,publishableKey}=await authenticateUser(req);
    const body=await req.json().catch(()=>({}));
    const siteId=String(body.site_id??"");
    const connectionId=String(body.connection_id??"");
    if(!/^[0-9a-f-]{36}$/i.test(siteId)||!/^[0-9a-f-]{36}$/i.test(connectionId))return response({error:"Valid site_id and connection_id are required"},400,origin);
    await requireSiteRole(siteId,token,publishableKey,["owner","admin"]);
    await requireSiteAnalyticsAccess(siteId,token,publishableKey);
    const siteResponse=await adminFetch(`sites?id=eq.${encodeURIComponent(siteId)}&is_active=eq.true&select=id,workspace_id&limit=1`);
    if(!siteResponse.ok)throw new Error(`Could not verify site: ${await siteResponse.text()}`);
    const sites=await siteResponse.json();
    if(!Array.isArray(sites)||sites.length!==1||!sites[0].workspace_id)return response({error:"Active site not found"},404,origin);
    const workspaceId=sites[0].workspace_id;
    const connectionResponse=await adminFetch(`google_ads_oauth_connections?id=eq.${encodeURIComponent(connectionId)}&workspace_id=eq.${encodeURIComponent(workspaceId)}&connection_status=eq.connected&select=id,workspace_id,user_id,google_email,refresh_token_secret_id,connection_status,granted_scopes&limit=1`);
    if(!connectionResponse.ok)throw new Error(`Could not read workspace connection: ${await connectionResponse.text()}`);
    const rows=await connectionResponse.json();
    if(!Array.isArray(rows)||rows.length!==1)return response({error:"This Google connection does not belong to the current workspace"},403,origin);
    const connection=rows[0];
    if(!connection.refresh_token_secret_id)return response({error:"Connection has no saved refresh token; reconnect Google Ads"},409,origin);
    const scopes=Array.isArray(connection.granted_scopes)?connection.granted_scopes.map(String):String(connection.granted_scopes??"").split(/\s+/).filter(Boolean);
    if(!scopes.includes(GOOGLE_ADS_SCOPE))return response({error:"Google Ads permission is missing. Reconnect and approve the Google Ads permission." ,reconnect_required:true},409,origin);
    if(!CLIENT_ID||!CLIENT_SECRET)throw new Error("Google Ads OAuth client settings are incomplete");
    const secretResponse=await adminFetch("rpc/google_ads_vault_read_secret",{method:"POST",body:JSON.stringify({p_secret_id:connection.refresh_token_secret_id})});
    if(!secretResponse.ok)throw new Error(`Could not read refresh token: ${await secretResponse.text()}`);
    const refreshToken=await secretResponse.json();
    if(typeof refreshToken!=="string"||!refreshToken)throw new Error("Refresh token is missing from Vault");
    const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:CLIENT_ID,client_secret:CLIENT_SECRET,refresh_token:refreshToken,grant_type:"refresh_token"})});
    const tokenData=await tokenResponse.json();
    if(!tokenResponse.ok){
      if(tokenData.error==="invalid_grant")await adminFetch(`google_ads_oauth_connections?id=eq.${encodeURIComponent(connectionId)}`,{method:"PATCH",body:JSON.stringify({connection_status:"error",updated_at:new Date().toISOString()})});
      return response({error:tokenData.error==="invalid_grant"?"Google authorization expired or was revoked. Reconnect this account.":`Google token refresh failed: ${tokenData.error_description??tokenData.error??"Unknown error"}`,reconnect_required:tokenData.error==="invalid_grant"},401,origin);
    }
    const customersResponse=await fetch(`https://googleads.googleapis.com/${API_VERSION}/customers:listAccessibleCustomers`,{headers:{Authorization:`Bearer ${tokenData.access_token}`}});
    const customersData=await customersResponse.json().catch(()=>({}));
    if(!customersResponse.ok)return response({error:`Google Ads API error (${customersResponse.status})`,google_response:JSON.stringify(customersData).slice(0,1800)},customersResponse.status,origin);
    const ids=(customersData.resourceNames??[]).map((name:string)=>String(name).match(/^customers\/(\d{10})$/)?.[1]).filter(Boolean);
    if(ids.length){
      const saved=await adminFetch("google_ads_customers?on_conflict=connection_id,customer_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(ids.map((customerId:string)=>({connection_id:connectionId,customer_id:customerId,is_manager:false,last_synced_at:new Date().toISOString()})))});
      if(!saved.ok)throw new Error(`Could not save Google Ads customer list: ${await saved.text()}`);
    }
    return response({connection_id:connectionId,site_id:siteId,workspace_id:workspaceId,google_email:connection.google_email,customers:ids.map((customer_id:string)=>({customer_id})),count:ids.length,api_version:API_VERSION},200,origin);
  }catch(error){return response({error:error instanceof Error?error.message:"Unexpected error"},400,origin);}
});
