/* NEXORA manual IP exclusion. Requires explicit admin confirmation; defaults to a scoped action. */ const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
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
    if (typeof value === "string" && value) return value;
  } catch  {}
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
function parseScopes(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch  {}
    return value.split(/\s+/).filter(Boolean);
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
  await requireSiteAnalyticsAccess(siteId,userToken,publishableKey);
  const siteResponse=await adminFetch(`sites?id=eq.${encodeURIComponent(siteId)}&is_active=eq.true&select=id,name,domain,workspace_id&limit=1`);
  if(!siteResponse.ok)throw new Error(`Could not verify site: ${await siteResponse.text()}`);
  const sites=await siteResponse.json();
  if(!Array.isArray(sites)||sites.length!==1||!sites[0].workspace_id)throw new Error("Active site not found");
  const site=sites[0];
  const linksResponse=await adminFetch(`site_google_ads_accounts?site_id=eq.${encodeURIComponent(siteId)}&is_primary=eq.true&select=id,site_id,google_ads_customer_id&limit=1`);
  if(!linksResponse.ok)throw new Error(`Could not read primary Google Ads account: ${await linksResponse.text()}`);
  const links=await linksResponse.json();
  if(!Array.isArray(links)||links.length!==1)throw new Error("No primary Google Ads account is linked to this site yet");
  const customerResponse=await adminFetch(`google_ads_customers?id=eq.${encodeURIComponent(links[0].google_ads_customer_id)}&select=id,connection_id,customer_id,descriptive_name,currency_code,time_zone,is_manager&limit=1`);
  if(!customerResponse.ok)throw new Error(`Could not read Google Ads customer: ${await customerResponse.text()}`);
  const customers=await customerResponse.json();
  if(!Array.isArray(customers)||customers.length!==1)throw new Error("Linked Google Ads customer record not found");
  const customer=customers[0];
  const customerId=String(customer.customer_id??"");
  if(!/^\d{10}$/.test(customerId))throw new Error("Invalid Google Ads customer ID");
  const connectionResponse=await adminFetch(`google_ads_oauth_connections?id=eq.${encodeURIComponent(customer.connection_id)}&workspace_id=eq.${encodeURIComponent(site.workspace_id)}&connection_status=eq.connected&select=id,user_id,workspace_id,google_email,refresh_token_secret_id,granted_scopes,connection_status&limit=1`);
  if(!connectionResponse.ok)throw new Error(`Could not read workspace Google connection: ${await connectionResponse.text()}`);
  const connections=await connectionResponse.json();
  if(!Array.isArray(connections)||connections.length!==1)throw new Error("The selected Google Ads connection does not belong to this workspace. Choose an account connected inside this site's workspace.");
  const connection=connections[0];
  if(!connection.refresh_token_secret_id)throw new Error("Google connection has no saved refresh token. Reconnect Google Ads.");
  if(!parseScopes(connection.granted_scopes).includes(GOOGLE_ADS_SCOPE))throw new Error("Saved Google connection is missing the Google Ads scope. Reconnect and approve Google Ads permission.");
  const secretResponse=await adminFetch("rpc/google_ads_vault_read_secret",{method:"POST",body:JSON.stringify({p_secret_id:connection.refresh_token_secret_id})});
  if(!secretResponse.ok)throw new Error(`Could not read Refresh Token from Vault: ${await secretResponse.text()}`);
  const refreshToken=await secretResponse.json();
  if(typeof refreshToken!=="string"||!refreshToken)throw new Error("Refresh Token is missing from Vault");
  const tokenResponse=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:CLIENT_ID,client_secret:CLIENT_SECRET,refresh_token:refreshToken,grant_type:"refresh_token"})});
  const tokenData=await tokenResponse.json();
  if(!tokenResponse.ok)throw new Error(`Google token refresh failed: ${tokenData.error_description??tokenData.error??"Unknown error"}`);
  return {site,customer,customerId,connection,accessToken:String(tokenData.access_token??"")};
}
function validatePublicIpv4(input) {
  const value = String(input ?? "").trim().replace(/\/32$/, "");
  const parts = value.split(".");
  if (parts.length !== 4 || !parts.every((x)=>/^\d{1,3}$/.test(x) && Number(x) >= 0 && Number(x) <= 255)) {
    throw new Error("Enter one valid public IPv4 address. CIDR blocks and IPv6 are not accepted in this first release.");
  }
  const octets = parts.map(Number);
  const [a, b, c] = octets;
  const blocked = a === 0 || a === 10 || a === 127 || a >= 224 || a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 192 && b === 0 && c === 0 || a === 192 && b === 0 && c === 2 || a === 198 && (b === 18 || b === 19) || a === 198 && b === 51 && c === 100 || a === 203 && b === 0 && c === 113 || a === 255 && b === 255 && c === 255 && octets[3] === 255;
  if (blocked) throw new Error("This is a private, reserved, or non-public IP address and cannot be excluded.");
  return value;
}
async function googleMutate(url, token, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(()=>({}));
  return {
    response,
    payload
  };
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
        Vary: "Origin"
      }
    });
  }
  if (req.method !== "POST") return json({
    error: "Method not allowed"
  }, 405, origin);
  if (!ALLOWED_ORIGINS.has(origin)) return json({
    error: "Origin not allowed"
  }, 403, origin);
  try {
    const auth = await authenticateUser(req);
    const user = auth.user;
    const body = await req.json().catch(()=>({}));
    const action = String(body.action ?? "exclude").toLowerCase();
    const siteId = String(body.site_id ?? "");
    if (!new Set([
      "sync",
      "exclude",
      "remove"
    ]).has(action)) return json({
      error: "Invalid action"
    }, 400, origin);
    if (action !== "sync" && body.confirmation !== true) {
      return json({
        error: "Explicit confirmation is required for this IP exclusion change."
      }, 400, origin);
    }
    const ctx = await getPrimaryGoogleContext(siteId, auth.token, auth.publishableKey);
    if (action !== "sync") await requireSiteRole(siteId, auth.token, auth.publishableKey, ["owner","admin"]);
    const customerId = ctx.customerId;
    const accountQuery = "SELECT customer_negative_criterion.resource_name, customer_negative_criterion.ip_block.ip_address FROM customer_negative_criterion WHERE customer_negative_criterion.type = IP_BLOCK LIMIT 501";
    const campaignQuery = "SELECT campaign.id, campaign.name, campaign_criterion.resource_name, campaign_criterion.ip_block.ip_address FROM campaign_criterion WHERE campaign_criterion.type = IP_BLOCK AND campaign_criterion.status != 'REMOVED' LIMIT 10000";
    if (action === "sync") {
      const [accountResult, campaignResult] = await Promise.all([
        googleSearch(customerId, ctx.accessToken, accountQuery),
        googleSearch(customerId, ctx.accessToken, campaignQuery)
      ]);
      if (!accountResult.response.ok) return json({
        error: "Could not read account-level IP exclusions.",
        google_response: JSON.stringify(accountResult.payload).slice(0, 1800)
      }, accountResult.response.status, origin);
      if (!campaignResult.response.ok) return json({
        error: "Could not read campaign-level IP exclusions.",
        google_response: JSON.stringify(campaignResult.payload).slice(0, 1800)
      }, campaignResult.response.status, origin);
      const accountExclusions = (accountResult.payload?.results ?? []).map((row)=>({
          scope_type: "ACCOUNT",
          campaign_id: null,
          campaign_name: null,
          ip_address: String(row.customerNegativeCriterion?.ipBlock?.ipAddress ?? "").replace(/\/(32|128)$/, ""),
          google_resource_name: String(row.customerNegativeCriterion?.resourceName ?? "")
        })).filter((row)=>row.ip_address && row.google_resource_name);
      const campaignExclusions = (campaignResult.payload?.results ?? []).map((row)=>({
          scope_type: "CAMPAIGN",
          campaign_id: String(row.campaign?.id ?? ""),
          campaign_name: String(row.campaign?.name ?? ""),
          ip_address: String(row.campaignCriterion?.ipBlock?.ipAddress ?? "").replace(/\/(32|128)$/, ""),
          google_resource_name: String(row.campaignCriterion?.resourceName ?? "")
        })).filter((row)=>row.ip_address && row.campaign_id && row.google_resource_name);
      return json({
        success: true,
        action,
        customer_id: customerId,
        exclusions: [
          ...accountExclusions,
          ...campaignExclusions
        ],
        synced_at: new Date().toISOString()
      }, 200, origin);
    }
    const ip = validatePublicIpv4(body.ip_address);
    const ipWithMask = `${ip}/32`;
    const scopeType = String(body.scope_type ?? "CAMPAIGN").toUpperCase();
    if (!new Set([
      "ACCOUNT",
      "CAMPAIGN"
    ]).has(scopeType)) return json({
      error: "Invalid exclusion scope"
    }, 400, origin);
    const reason = typeof body.reason === "string" ? body.reason.trim().replace(/[<>]/g, "").slice(0, 240) : null;
    let campaignId = null;
    let campaignName = null;
    if (scopeType === "CAMPAIGN") {
      campaignId = String(body.campaign_id ?? "");
      if (!/^\d{4,20}$/.test(campaignId)) return json({
        error: "Choose a valid campaign."
      }, 400, origin);
      const campaignQueryForId = `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.advertising_channel_sub_type FROM campaign WHERE campaign.id = ${campaignId} AND campaign.status != 'REMOVED' LIMIT 1`;
      const campaignResult = await googleSearch(customerId, ctx.accessToken, campaignQueryForId);
      if (!campaignResult.response.ok) return json({
        error: "Could not verify the selected campaign.",
        google_response: JSON.stringify(campaignResult.payload).slice(0, 1500)
      }, campaignResult.response.status, origin);
      const campaign = campaignResult.payload?.results?.[0]?.campaign;
      if (!campaign) return json({
        error: "Campaign not found in the linked Google Ads account."
      }, 404, origin);
      const channel = String(campaign.advertisingChannelType ?? "");
      const subType = String(campaign.advertisingChannelSubType ?? "");
      if (!(channel === "SEARCH" || channel === "DISPLAY" && subType !== "SMART_DISPLAY")) {
        return json({
          error: `Campaign-level IP exclusion is not supported for this campaign type (${channel}${subType ? ` / ${subType}` : ""}).`
        }, 409, origin);
      }
      campaignName = String(campaign.name ?? "");
    }
    const query = scopeType === "ACCOUNT" ? accountQuery : `SELECT campaign.id, campaign.name, campaign_criterion.resource_name, campaign_criterion.ip_block.ip_address FROM campaign_criterion WHERE campaign.id = ${campaignId} AND campaign_criterion.type = IP_BLOCK AND campaign_criterion.status != 'REMOVED' LIMIT 501`;
    const existingResult = await googleSearch(customerId, ctx.accessToken, query);
    if (!existingResult.response.ok) return json({
      error: "Could not check existing IP exclusions.",
      google_response: JSON.stringify(existingResult.payload).slice(0, 1800)
    }, existingResult.response.status, origin);
    const existingRows = existingResult.payload?.results ?? [];
    const matches = existingRows.filter((row)=>{
      const value = scopeType === "ACCOUNT" ? row.customerNegativeCriterion?.ipBlock?.ipAddress : row.campaignCriterion?.ipBlock?.ipAddress;
      return String(value ?? "").replace(/\/(32|128)$/, "") === ip;
    });
    if (action === "remove") {
      if (scopeType === "CAMPAIGN" && matches.length) campaignName = String(matches[0]?.campaign?.name ?? campaignName ?? "");
      const resourceNames = matches.map((row)=>String(scopeType === "ACCOUNT" ? row.customerNegativeCriterion?.resourceName ?? "" : row.campaignCriterion?.resourceName ?? "")).filter(Boolean);
      if (!resourceNames.length) return json({
        success: true,
        action,
        already_removed: true,
        ip_address: ipWithMask,
        customer_id: customerId,
        scope_type: scopeType,
        campaign_id: campaignId
      }, 200, origin);
      const mutateUrl = scopeType === "ACCOUNT" ? `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/customerNegativeCriteria:mutate` : `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/campaignCriteria:mutate`;
      const mutate = await googleMutate(mutateUrl, ctx.accessToken, {
        operations: resourceNames.map((resourceName)=>({
            remove: resourceName
          })),
        partialFailure: false,
        validateOnly: false
      });
      if (!mutate.response.ok) return json({
        error: `Google Ads rejected the IP exclusion removal (${mutate.response.status}).`,
        google_response: JSON.stringify(mutate.payload).slice(0, 2200),
        request_id: mutate.response.headers.get("request-id")
      }, mutate.response.status, origin);
      const auditResponse = await adminFetch("google_ads_ip_exclusion_audit", {
        method: "POST",
        headers: {
          Prefer: "return=minimal"
        },
        body: JSON.stringify({
          site_id: siteId,
          customer_id: customerId,
          scope_type: scopeType,
          campaign_id: campaignId,
          campaign_name: campaignName,
          ip_address: ip,
          reason: "إلغاء الاستبعاد",
          actor_user_id: user.id,
          google_resource_name: resourceNames[0],
          action_type: "REMOVE"
        })
      });
      return json({
        success: true,
        action,
        ip_address: ipWithMask,
        customer_id: customerId,
        scope_type: scopeType,
        campaign_id: campaignId,
        removed_count: resourceNames.length,
        audit_logged: auditResponse.ok,
        audit_warning: auditResponse.ok ? null : `IP exclusion was removed, but audit logging failed: ${await auditResponse.text()}`
      }, 200, origin);
    }
    if (matches.length) return json({
      error: "This IP address is already excluded at the selected scope."
    }, 409, origin);
    if (existingRows.length >= 500) return json({
      error: scopeType === "ACCOUNT" ? "Google Ads allows up to 500 account-level IP exclusions." : "Google Ads allows up to 500 campaign-level IP exclusions per campaign."
    }, 409, origin);
    const mutateUrl = scopeType === "ACCOUNT" ? `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/customerNegativeCriteria:mutate` : `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/campaignCriteria:mutate`;
    const operation = scopeType === "ACCOUNT" ? {
      create: {
        ipBlock: {
          ipAddress: ipWithMask
        }
      }
    } : {
      create: {
        campaign: `customers/${customerId}/campaigns/${campaignId}`,
        negative: true,
        ipBlock: {
          ipAddress: ipWithMask
        }
      }
    };
    const mutate = await googleMutate(mutateUrl, ctx.accessToken, {
      operations: [
        operation
      ],
      partialFailure: false,
      validateOnly: false
    });
    if (!mutate.response.ok) return json({
      error: `Google Ads rejected the IP exclusion (${mutate.response.status}).`,
      google_response: JSON.stringify(mutate.payload).slice(0, 2200),
      request_id: mutate.response.headers.get("request-id")
    }, mutate.response.status, origin);
    const resourceName = String(mutate.payload?.results?.[0]?.resourceName ?? "");
    const auditResponse = await adminFetch("google_ads_ip_exclusion_audit", {
      method: "POST",
      headers: {
        Prefer: "return=minimal"
      },
      body: JSON.stringify({
        site_id: siteId,
        customer_id: customerId,
        scope_type: scopeType,
        campaign_id: campaignId,
        campaign_name: campaignName,
        ip_address: ip,
        reason,
        actor_user_id: user.id,
        google_resource_name: resourceName || null,
        action_type: "EXCLUDE"
      })
    });
    return json({
      success: true,
      action,
      ip_address: ipWithMask,
      customer_id: customerId,
      scope_type: scopeType,
      campaign_id: campaignId,
      campaign_name: campaignName,
      google_resource_name: resourceName || null,
      audit_logged: auditResponse.ok,
      audit_warning: auditResponse.ok ? null : `Google Ads exclusion was applied, but audit logging failed: ${await auditResponse.text()}`
    }, 200, origin);
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : "Unexpected error"
    }, 400, origin);
  }
});
