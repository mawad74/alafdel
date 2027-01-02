import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
const SITE_ORIGIN = "https://alafdel.vercel.app";
const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function clean(value, max = 500) {
  if (typeof value !== "string") return null;
  const result = value.trim().slice(0, max);
  return result || null;
}
function validId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
}
function validUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function validIp(value) {
  if (!value || value.length > 45) return null;
  const parts = value.split(".");
  if (parts.length === 4) {
    const valid = parts.every((part)=>/^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
    return valid ? value : null;
  }
  try {
    new URL(`http://[${value}]/`);
    return value.includes(":") ? value : null;
  } catch  {
    return null;
  }
}
function safePath(value) {
  if (typeof value !== "string") return "/";
  const raw = value.trim();
  if (!raw || raw.length > 1000 || raw.startsWith("//")) return "/";
  try {
    const parsed = new URL(raw, SITE_ORIGIN);
    return parsed.origin === SITE_ORIGIN ? parsed.pathname || "/" : "/";
  } catch  {
    return "/";
  }
}
function classifySource(input) {
  if (clean(input.gclid, 500) || clean(input.gbraid, 500) || clean(input.wbraid, 500) || clean(input.campaign_id, 80) || clean(input.ad_group_id, 80)) return "google_ads";
  if (clean(input.utm_source, 200)) return "utm";
  const ref = clean(input.referrer, 1000) || "";
  if (!ref) return "direct_or_unknown";
  try {
    const host = new URL(ref).hostname.toLowerCase();
    if (host === "google.com" || host.endsWith(".google.com") || host.endsWith(".google.sa") || host.endsWith(".google.co.uk") || host.endsWith(".google.com.eg") || host.endsWith(".google.ae")) return "google_referral";
    return "referral";
  } catch  {
    return "referral";
  }
}
async function resolveRegisteredSiteId(admin) {
  const expectedDomain = new URL(SITE_ORIGIN).hostname.toLowerCase();
  const { data, error } = await admin.from("sites")
    .select("id,domain,is_active,tracking_status,domain_verified_at")
    .eq("domain", expectedDomain)
    .eq("is_active", true)
    .eq("tracking_status", "active")
    .not("domain_verified_at", "is", null)
    .maybeSingle();
  if (error) throw new Error(`Registered site lookup failed: ${error.message}`);
  if (!data || String(data.domain || "").toLowerCase() !== expectedDomain) return null;
  return data.id;
}

async function lookupGeo(ip, admin) {
  const now = Date.now();
  try {
    const { data: cached } = await admin.from("ip_geo_cache").select("country,country_code,region,city,isp,timezone,updated_at").eq("ip_address", ip).maybeSingle();
    if (cached?.updated_at && now - new Date(cached.updated_at).getTime() < 30 * 24 * 60 * 60 * 1000) {
      return cached;
    }
  } catch (error) {
    console.warn("Geo cache read failed:", error);
  }
  // The lookup is server-side; the IP is not sent from the browser to a geolocation vendor directly.
  // IPWho free endpoint is limited to 1,000 requests/day; cache avoids repeated lookups.
  try {
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(), 2800);
    const url = `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,region,city,connection.isp,timezone.id`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "Accept": "application/json"
      }
    });
    clearTimeout(timeout);
    if (!response.ok) return null;
    const data = await response.json();
    if (data?.success !== true) return null;
    const geo = {
      ip_address: ip,
      country: clean(data.country, 120),
      country_code: clean(data.country_code, 2),
      region: clean(data.region, 120),
      city: clean(data.city, 120),
      isp: clean(data.connection?.isp, 180),
      timezone: clean(data.timezone?.id, 100),
      provider: "ipwho.is",
      updated_at: new Date().toISOString()
    };
    await admin.from("ip_geo_cache").upsert(geo, {
      onConflict: "ip_address"
    });
    return geo;
  } catch (error) {
    console.warn("Geo lookup unavailable:", error);
    return null;
  }
}
export default {
  fetch: withSupabase({
    auth: "publishable",
    cors: {
      headers: corsHeaders
    }
  }, async (req, ctx)=>{
    try {
      if (req.method !== "POST") return Response.json({
        error: "Method not allowed"
      }, {
        status: 405
      });
      if (req.headers.get("origin") !== SITE_ORIGIN) return Response.json({
        error: "Origin not allowed"
      }, {
        status: 403
      });
      const siteId = await resolveRegisteredSiteId(ctx.supabaseAdmin);
      if (!siteId) return Response.json({ error: "No active registered NEXORA site for this domain" }, { status: 403 });
      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).length > 12000) return Response.json({
        error: "Payload too large"
      }, {
        status: 413
      });
      const body = JSON.parse(rawBody);
      if (!validId(body.visitor_id) || !validId(body.session_id)) return Response.json({
        error: "Invalid visitor or session ID"
      }, {
        status: 400
      });
      const ip = validIp(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null);
      if (!ip) return Response.json({
        error: "Client IP unavailable"
      }, {
        status: 503
      });
      const { data: allowed, error: quotaError } = await ctx.supabaseAdmin.rpc("consume_tracking_quota", {
        p_ip: ip,
        p_limit: 60
      });
      if (quotaError) {
        console.error("Visit rate-limit check failed:", quotaError.message);
        return Response.json({
          error: "Rate limit service unavailable"
        }, {
          status: 503
        });
      }
      if (allowed !== true) return Response.json({
        error: "Too many requests"
      }, {
        status: 429
      });
      const params = {
        gclid: clean(body.gclid, 500),
        gbraid: clean(body.gbraid, 500),
        wbraid: clean(body.wbraid, 500),
        utm_source: clean(body.utm_source, 200),
        utm_medium: clean(body.utm_medium, 200),
        utm_campaign: clean(body.utm_campaign, 200),
        utm_term: clean(body.utm_term, 200),
        utm_content: clean(body.utm_content, 200)
      };
      const geo = await lookupGeo(ip, ctx.supabaseAdmin);
      const pagePath = safePath(body.page_url);
      const trafficSource = classifySource({
        ...params,
        referrer: body.referrer,
        campaign_id: body.campaign_id,
        ad_group_id: body.ad_group_id
      });
      const clientVisitId = validUuid(body.client_visit_id) ? body.client_visit_id : null;
      const record = {
        site_id: siteId,
        ...(clientVisitId ? { client_visit_id: clientVisitId } : {}),
        visitor_id: body.visitor_id,
        session_id: body.session_id,
        ip_address: ip,
        country: geo?.country ?? null,
        country_code: geo?.country_code ?? null,
        region: geo?.region ?? null,
        city: geo?.city ?? null,
        isp: geo?.isp ?? null,
        timezone: geo?.timezone ?? null,
        device_type: clean(body.device_type, 30),
        operating_system: clean(body.operating_system, 80),
        browser: clean(body.browser, 500),
        page_url: SITE_ORIGIN + pagePath,
        landing_path: pagePath,
        referrer: clean(body.referrer, 1000),
        ...params,
        traffic_source: trafficSource,
        ad_source: clean(body.ad_source, 30),
        campaign_id: clean(body.campaign_id, 80),
        ad_group_id: clean(body.ad_group_id, 80),
        ad_keyword: clean(body.ad_keyword, 250),
        ad_match_type: clean(body.ad_match_type, 30),
        ad_creative_id: clean(body.ad_creative_id, 80),
        ad_device: clean(body.ad_device, 20),
        ad_network: clean(body.ad_network, 80),
        ad_placement: clean(body.ad_placement, 250),
        ad_target_id: clean(body.ad_target_id, 100),
        ad_feed_item_id: clean(body.ad_feed_item_id, 100),
        ad_extension_id: clean(body.ad_extension_id, 100),
        search_term_match_type: clean(body.search_term_match_type, 30),
        is_bot: false,
        risk_score: 0
      };
      // Backfill older rows sharing this same public IP when the geo lookup has become available.
      if (geo?.country || geo?.city) {
        await ctx.supabaseAdmin.from("visits").update({
          country: geo.country,
          country_code: geo.country_code,
          region: geo.region,
          city: geo.city,
          isp: geo.isp,
          timezone: geo.timezone
        }).eq("ip_address", ip).is("country", null);
      }
      const writeResult = clientVisitId
        ? await ctx.supabaseAdmin.from("visits").upsert(record, { onConflict: "site_id,client_visit_id", ignoreDuplicates: true }).select("id").maybeSingle()
        : await ctx.supabaseAdmin.from("visits").insert(record).select("id").single();
      if (writeResult.error) {
        console.error("Visit insert failed:", writeResult.error.message);
        return Response.json({ error: "Could not save visit" }, { status: 500 });
      }
      // The database trigger has already queued this visit when an enabled
      // campaign rule matches. Kick the worker immediately; pg_cron is the
      // independent retry path if this background invocation cannot complete.
      let savedVisitId = writeResult.data?.id || null;
      if (!savedVisitId && clientVisitId) {
        const { data: existingVisit, error: existingError } = await ctx.supabaseAdmin.from("visits")
          .select("id").eq("site_id", siteId).eq("client_visit_id", clientVisitId).maybeSingle();
        if (existingError) console.warn("Could not resolve duplicate visit id for geo queue:", existingError.message);
        savedVisitId = existingVisit?.id || null;
      }
      if (savedVisitId) {
        const workerKick = ctx.supabaseAdmin.functions.invoke("nexora-geo-auto-exclusion", {
          body: { action: "process_visit", visit_id: savedVisitId }
        }).then(({ error }) => {
          if (error) console.warn("Immediate geo exclusion worker kick failed; the scheduled queue will retry:", error.message);
        }).catch((error) => console.warn("Immediate geo exclusion worker kick failed; the scheduled queue will retry:", error));
        const runtime = (globalThis as any).EdgeRuntime;
        if (runtime && typeof runtime.waitUntil === "function") runtime.waitUntil(workerKick);
        else await workerKick;
      }
      return Response.json({
        success: true,
        message: "Visit recorded",
        site_linked: true,
        duplicate_safe: Boolean(clientVisitId),
        geo_found: Boolean(geo?.country || geo?.city),
        geo_exclusion_queued: Boolean(savedVisitId),
        traffic_source: trafficSource
      });
    } catch (error) {
      console.error("Tracking error:", error);
      return Response.json({
        error: "Invalid request"
      }, {
        status: 400
      });
    }
  })
};
