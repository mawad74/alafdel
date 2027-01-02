import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
const SITE_ORIGIN = "https://alafdel.vercel.app";
const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function clean(value, max = 200) {
  if (typeof value !== "string") return null;
  const s = value.trim().slice(0, max);
  return s || null;
}
function validId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
}
function validIp(value) {
  if (!value || value.length > 45) return null;
  if (value.split(".").length === 4) {
    const ok = value.split(".").every((p)=>/^\d{1,3}$/.test(p) && Number(p) <= 255);
    return ok ? value : null;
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
  try {
    const u = new URL(value, SITE_ORIGIN);
    return u.origin === SITE_ORIGIN ? (u.pathname || "/").slice(0, 500) : "/";
  } catch  {
    return "/";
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
      const body = await req.json();
      if (!validId(body?.visitor_id) || !validId(body?.session_id)) return Response.json({
        error: "Invalid identity"
      }, {
        status: 400
      });
      const ip = validIp(req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null);
      if (!ip) return Response.json({
        error: "Client IP unavailable"
      }, {
        status: 503
      });
      const { data: allowed, error: quotaError } = await ctx.supabaseAdmin.rpc("consume_presence_quota", {
        p_ip: ip,
        p_limit: 10
      });
      if (quotaError || allowed !== true) return Response.json({
        error: quotaError ? "Rate limit unavailable" : "Too many requests"
      }, {
        status: quotaError ? 503 : 429
      });
      const record = {
        site_id: siteId,
        visitor_id: body.visitor_id,
        session_id: body.session_id,
        ip_address: ip,
        page_path: safePath(body.page_path),
        device_type: clean(body.device_type, 30),
        operating_system: clean(body.operating_system, 80),
        browser: clean(body.browser, 100),
        last_seen_at: new Date().toISOString()
      };
      const { error } = await ctx.supabaseAdmin.from("visitor_presence").upsert(record, {
        onConflict: "visitor_id,session_id"
      });
      if (error) {
        console.error("Presence upsert failed:", error.message);
        return Response.json({
          error: "Could not update presence"
        }, {
          status: 500
        });
      }
      return Response.json({
        success: true,
        active: true
      });
    } catch (error) {
      console.error("Presence error:", error);
      return Response.json({
        error: "Invalid request"
      }, {
        status: 400
      });
    }
  })
};
