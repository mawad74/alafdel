// Returns a live 7/30/90-day campaign report for the primary Google Ads account
// linked to the requested site. The browser never receives refresh tokens or
// Supabase secret keys. Deploy with built-in JWT verification OFF; this function
// verifies the Supabase user JWT and dashboard-admin permission itself.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const CLIENT_ID = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
const CLIENT_SECRET = Deno.env.get("GOOGLE_ADS_CLIENT_SECRET");
const API_VERSION = "v26";
const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const ALLOWED_ORIGINS = new Set([
  "https://alafdel.vercel.app",
  ...(Deno.env.get("GOOGLE_ADS_ALLOWED_ORIGINS") ?? "").split(",").map((x)=>x.trim()).filter(Boolean)
]);
function keyFromEnv(name) {
  const raw = Deno.env.get(name);
  if (!raw) throw new Error(`Missing environment variable: ${name}`);
  try {
    const parsed = JSON.parse(raw);
    const value = parsed.default ?? Object.values(parsed)[0];
    if (typeof value === "string" && value.length > 0) return value;
  } catch  {
  // Older Supabase key variables can be plain strings.
  }
  return raw;
}
function json(data, status = 200, origin = "") {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  });
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), {
    status,
    headers
  });
}
async function authenticateUser(req: Request) {
  const token=(req.headers.get("authorization")??"").replace(/^Bearer\s+/i,"").trim();
  if(!token)throw new Error("Missing Supabase user access token");
  const publishableKey=keyFromEnv("SUPABASE_PUBLISHABLE_KEYS");
  const userResponse=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:publishableKey,Authorization:`Bearer ${token}`}});
  if(!userResponse.ok)throw new Error("Supabase login is invalid or expired");
  return {user:await userResponse.json(),token,publishableKey};
}
async function userRpc(token: string,publishableKey: string,name: string,args: Record<string,unknown>){
  const response=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{method:"POST",headers:{apikey:publishableKey,Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(args)});
  if(!response.ok)throw new Error(`Permission check failed (${name}): ${await response.text()}`);
  return await response.json();
}
async function requireSiteRole(siteId: string,token: string,publishableKey: string,roles: string[]){
  const allowed=await userRpc(token,publishableKey,"has_site_role",{p_site_id:siteId,p_roles:roles});
  if(allowed!==true)throw new Error("Owner or workspace administrator permission is required for this action");
}
async function requireSiteAnalyticsAccess(siteId: string,token: string,publishableKey: string){
  const allowed=await userRpc(token,publishableKey,"has_active_site_analytics_access",{p_site_id:siteId});
  if(allowed!==true)throw new Error("An active subscription and access to this site are required");
}
async function adminFetch(path: string, init: RequestInit = {}) {
  const secretKey = keyFromEnv("SUPABASE_SECRET_KEYS");
  const headers = new Headers(init.headers ?? {});
  headers.set("apikey", secretKey);
  if (!headers.has("Content-Type") && init.body) headers.set("Content-Type", "application/json");
  return await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
}
function asNumber(value) {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}
function validCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function resolveDateSelection(body) {
  const start = body.start_date;
  const end = body.end_date;
  if (start !== undefined || end !== undefined) {
    if (!validCalendarDate(start) || !validCalendarDate(end)) {
      throw new Error("Both start_date and end_date must be valid YYYY-MM-DD dates.");
    }
    if (start > end) throw new Error("start_date must be on or before end_date.");
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Riyadh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date());
    if (end > today) throw new Error("end_date cannot be in the future.");
    const days = Math.floor((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;
    if (days > 1827) throw new Error("The selected date range cannot exceed five years.");
    return {
      condition: `segments.date BETWEEN '${start}' AND '${end}'`,
      date_range: "CUSTOM",
      date_from: start,
      date_to: end
    };
  }
  const allowed = new Set([
    "LAST_7_DAYS",
    "LAST_30_DAYS",
    "LAST_90_DAYS",
    "THIS_MONTH"
  ]);
  const range = String(body.date_range ?? "LAST_30_DAYS");
  if (!allowed.has(range)) throw new Error("Invalid report date range");
  return {
    condition: `segments.date DURING ${range}`,
    date_range: range,
    date_from: null,
    date_to: null
  };
}
function parseScopes(value) {
  if (Array.isArray(value)) return value.map((x)=>String(x));
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map((x)=>String(x));
    } catch  {
      return value.split(/\s+/).filter(Boolean);
    }
  }
  return [];
}
async function googleSearch(customerId, accessToken, query) {
  const response = await fetch(`https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/googleAds:search`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      query
    })
  });
  const payload = await response.json().catch(()=>({}));
  return {
    response,
    payload
  };
}
async function getPrimaryGoogleContext(siteId: string, userToken: string, publishableKey: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId)) throw new Error("Invalid site_id");
  await requireSiteAnalyticsAccess(siteId, userToken, publishableKey);

  const siteResponse = await adminFetch(`sites?id=eq.${encodeURIComponent(siteId)}&is_active=eq.true&select=id,name,domain,workspace_id&limit=1`);
  if (!siteResponse.ok) throw new Error(`Could not verify site: ${await siteResponse.text()}`);
  const sites = await siteResponse.json();
  if (!Array.isArray(sites) || sites.length !== 1 || !sites[0].workspace_id) throw new Error("Active site not found");
  const site = sites[0];

  const linkResponse = await adminFetch(`site_google_ads_accounts?site_id=eq.${encodeURIComponent(siteId)}&is_primary=eq.true&select=id,site_id,google_ads_customer_id&limit=1`);
  if (!linkResponse.ok) throw new Error(`Could not read primary Google Ads account: ${await linkResponse.text()}`);
  const links = await linkResponse.json();
  if (!Array.isArray(links) || links.length !== 1) throw new Error("No primary Google Ads account is linked to this site yet");

  const customerResponse = await adminFetch(`google_ads_customers?id=eq.${encodeURIComponent(links[0].google_ads_customer_id)}&select=id,connection_id,customer_id,descriptive_name,currency_code,time_zone,is_manager&limit=1`);
  if (!customerResponse.ok) throw new Error(`Could not read Google Ads customer: ${await customerResponse.text()}`);
  const customers = await customerResponse.json();
  if (!Array.isArray(customers) || customers.length !== 1) throw new Error("Linked Google Ads customer record not found");
  const customer = customers[0];
  const customerId = String(customer.customer_id ?? "");
  if (!/^\d{10}$/.test(customerId)) throw new Error("Invalid Google Ads customer ID");

  const connectionResponse = await adminFetch(`google_ads_oauth_connections?id=eq.${encodeURIComponent(customer.connection_id)}&workspace_id=eq.${encodeURIComponent(site.workspace_id)}&connection_status=eq.connected&select=id,user_id,workspace_id,google_email,refresh_token_secret_id,granted_scopes,connection_status&limit=1`);
  if (!connectionResponse.ok) throw new Error(`Could not read workspace Google connection: ${await connectionResponse.text()}`);
  const connections = await connectionResponse.json();
  if (!Array.isArray(connections) || connections.length !== 1) throw new Error("The selected Google Ads connection does not belong to this workspace. Choose an account connected inside this site's workspace.");
  const connection = connections[0];
  if (!connection.refresh_token_secret_id) throw new Error("Google connection has no saved refresh token. Reconnect Google Ads.");
  if (!parseScopes(connection.granted_scopes).includes(GOOGLE_ADS_SCOPE)) throw new Error("Saved Google connection is missing the Google Ads scope. Reconnect and approve Google Ads permission.");

  const secretResponse = await adminFetch("rpc/google_ads_vault_read_secret", { method: "POST", body: JSON.stringify({ p_secret_id: connection.refresh_token_secret_id }) });
  if (!secretResponse.ok) throw new Error(`Could not read Refresh Token from Vault: ${await secretResponse.text()}`);
  const refreshToken = await secretResponse.json();
  if (typeof refreshToken !== "string" || !refreshToken) throw new Error("Refresh Token is missing from Vault");

  if (!CLIENT_ID || !CLIENT_SECRET) throw new Error("Google Ads OAuth client settings are incomplete");
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, refresh_token: refreshToken, grant_type: "refresh_token" })
  });
  const tokenData = await tokenResponse.json();
  if (!tokenResponse.ok) throw new Error(`Google token refresh failed: ${tokenData.error_description ?? tokenData.error ?? "Unknown error"}`);
  return { site, customer, customerId, connection, accessToken: String(tokenData.access_token ?? "") };
}
Deno.serve(async (req)=>{
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", {
      status: 403
    });
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin"
      }
    });
  }
  if (req.method !== "POST") return json({
    error: "Method not allowed"
  }, 405, origin);
  if (!ALLOWED_ORIGINS.has(origin)) return json({
    error: "Origin not allowed"
  }, 403);
  try {
    const auth = await authenticateUser(req);
    const user = auth.user;
    const body = await req.json().catch(()=>({}));
    const siteId = String(body.site_id ?? "");
    const dateSelection = resolveDateSelection(body);
    const ctx = await getPrimaryGoogleContext(siteId, auth.token, auth.publishableKey);
    const sites = [ctx.site];
    const customer = ctx.customer;
    const customerId = ctx.customerId;
    const connection = ctx.connection;
    const accessToken = ctx.accessToken;
    const customerQuery = "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager FROM customer LIMIT 1";
    const customerLookup = await googleSearch(customerId, accessToken, customerQuery);
    if (!customerLookup.response.ok) {
      const details = JSON.stringify(customerLookup.payload).slice(0, 2500);
      return json({
        error: `Google Ads account lookup failed (${customerLookup.response.status}).`,
        google_response: details,
        request_id: customerLookup.response.headers.get("request-id")
      }, customerLookup.response.status, origin);
    }
    const customerInfo = customerLookup.payload?.results?.[0]?.customer ?? {};
    const currencyCode = String(customerInfo.currencyCode ?? customer.currency_code ?? "USD");
    const timeZone = String(customerInfo.timeZone ?? customer.time_zone ?? "");
    const customerName = String(customerInfo.descriptiveName ?? customer.descriptive_name ?? "");
    const isManager = customerInfo.manager === true;
    if (customerName || currencyCode || timeZone || customerInfo.manager !== undefined) {
      await adminFetch(`google_ads_customers?id=eq.${encodeURIComponent(customer.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          descriptive_name: customerName || null,
          currency_code: currencyCode,
          time_zone: timeZone || null,
          is_manager: isManager,
          last_synced_at: new Date().toISOString()
        })
      });
    }
    const campaignQuery = `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.advertising_channel_sub_type, campaign_budget.amount_micros, metrics.impressions, metrics.clicks, metrics.ctr, metrics.average_cpc, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE campaign.status != 'REMOVED' AND ${dateSelection.condition} ORDER BY metrics.cost_micros DESC LIMIT 200`;
    const campaignLookup = await googleSearch(customerId, accessToken, campaignQuery);
    if (!campaignLookup.response.ok) {
      const details = JSON.stringify(campaignLookup.payload).slice(0, 3000);
      const status = campaignLookup.response.status;
      const googleMessage = String(campaignLookup.payload?.error?.message ?? "");
      return json({
        error: status === 403 ? "Google Ads rejected the campaign report request. Check account permissions and the Google Cloud project's Explorer access." : `Google Ads campaign report failed (${status}).`,
        google_response: details,
        request_id: campaignLookup.response.headers.get("request-id"),
        customer_id: customerId,
        customer_is_manager: isManager,
        hint: googleMessage.includes("USER_PERMISSION_DENIED") ? "The connected Google identity may not have direct reporting access to this customer." : undefined
      }, status, origin);
    }
    const campaigns = (campaignLookup.payload?.results ?? []).map((row)=>{
      const metrics = row.metrics ?? {};
      const budget = row.campaignBudget ?? {};
      return {
        campaign_id: String(row.campaign?.id ?? ""),
        name: String(row.campaign?.name ?? "Unnamed campaign"),
        status: String(row.campaign?.status ?? "UNKNOWN"),
        channel_type: String(row.campaign?.advertisingChannelType ?? "UNKNOWN"),
        channel_sub_type: String(row.campaign?.advertisingChannelSubType ?? "UNSPECIFIED"),
        budget_micros: String(budget.amountMicros ?? "0"),
        impressions: asNumber(metrics.impressions),
        clicks: asNumber(metrics.clicks),
        ctr: asNumber(metrics.ctr),
        average_cpc_micros: String(metrics.averageCpc ?? "0"),
        cost_micros: String(metrics.costMicros ?? "0"),
        conversions: asNumber(metrics.conversions),
        conversions_value: asNumber(metrics.conversionsValue)
      };
    });
    const totals = campaigns.reduce((sum, campaign)=>{
      sum.impressions += campaign.impressions;
      sum.clicks += campaign.clicks;
      sum.cost_micros += asNumber(campaign.cost_micros);
      sum.conversions += campaign.conversions;
      sum.conversions_value += campaign.conversions_value;
      return sum;
    }, {
      impressions: 0,
      clicks: 0,
      cost_micros: 0,
      conversions: 0,
      conversions_value: 0
    });
    totals.ctr = totals.impressions > 0 ? totals.clicks / totals.impressions : 0;
    totals.average_cpc_micros = totals.clicks > 0 ? String(Math.round(totals.cost_micros / totals.clicks)) : "0";
    return json({
      site: sites[0],
      google_email: connection.google_email,
      customer: {
        id: customer.id,
        customer_id: customerId,
        descriptive_name: customerName || null,
        currency_code: currencyCode,
        time_zone: timeZone || null,
        is_manager: isManager
      },
      date_range: dateSelection.date_range,
      date_from: dateSelection.date_from,
      date_to: dateSelection.date_to,
      campaign_count: campaigns.length,
      totals,
      campaigns,
      synced_at: new Date().toISOString(),
      api_version: API_VERSION,
      note: isManager ? "This selected customer is a manager account. The report contains campaigns directly owned by this manager account, not campaigns owned by its child accounts." : null
    }, 200, origin);
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "Unexpected error"
    }, 400, origin);
  }
});
