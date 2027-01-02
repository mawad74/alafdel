import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";
const SITE_ORIGIN = "https://alafdel.vercel.app";
const corsHeaders = {
  "Access-Control-Allow-Origin": SITE_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const ALLOWED_EVENTS = new Set([
  "page_view",
  "phone_click",
  "whatsapp_click",
  "section_navigation",
  "internal_link_click",
  "external_link_click",
  "lead_form_submit_attempt",
  "lead_form_response_received",
  "scroll_depth",
  "page_engagement",
  "button_click"
]);
const ALLOWED_TARGET_TYPES = new Set([
  "phone",
  "whatsapp",
  "section",
  "internal",
  "external",
  "form",
  "button"
]);
function cleanString(value, max = 500) {
  if (typeof value !== "string") return null;
  const result = value.trim().slice(0, max);
  return result || null;
}
function safeTargetLabel(value) {
  const raw = cleanString(value, 160);
  if (!raw) return null;
  // Do not let visible labels accidentally persist phone numbers or email addresses.
  const scrubbed = raw.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]").replace(/\+?\d[\d\s().-]{6,}\d/g, "[number]").replace(/\s+/g, " ").trim().slice(0, 100);
  return scrubbed || null;
}
function safeTargetKey(value) {
  const raw = cleanString(value, 100);
  if (!raw || !/^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/.test(raw)) return null;
  return raw;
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
    const valid = parts.every((part)=>{
      if (!/^\d{1,3}$/.test(part)) return false;
      const n = Number(part);
      return n >= 0 && n <= 255;
    });
    return valid ? value : null;
  }
  try {
    new URL(`http://[${value}]/`);
    return value.includes(":") ? value : null;
  } catch  {
    return null;
  }
}
function safeSitePath(value) {
  if (typeof value !== "string") return "/";
  const raw = value.trim();
  if (!raw || raw.length > 1000 || raw.startsWith("//")) return "/";
  try {
    const parsed = new URL(raw, SITE_ORIGIN);
    if (parsed.origin !== SITE_ORIGIN) return "/";
    return (parsed.pathname || "/") + (parsed.hash || "");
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

function safeEvent(input, ip, siteId) {
  if (!input || typeof input !== "object") return null;
  const event = input;
  const eventName = cleanString(event.event_name, 50);
  if (!eventName || !ALLOWED_EVENTS.has(eventName) || !validUuid(event.client_event_id) || !validId(event.visitor_id) || !validId(event.session_id)) return null;
  const targetTypeRaw = cleanString(event.target_type, 30);
  const targetType = targetTypeRaw && ALLOWED_TARGET_TYPES.has(targetTypeRaw) ? targetTypeRaw : null;
  let scrollPercent = null;
  if (eventName === "scroll_depth") {
    const value = Number(event.scroll_percent);
    if (![
      25,
      50,
      75,
      90,
      100
    ].includes(value)) return null;
    scrollPercent = value;
  }
  let engagementMs = null;
  if (eventName === "page_engagement") {
    const value = Number(event.engagement_ms);
    if (!Number.isFinite(value) || value < 0) return null;
    engagementMs = Math.min(Math.round(value), 3600000);
  }
  return {
    site_id: siteId,
    client_event_id: event.client_event_id,
    visitor_id: event.visitor_id,
    session_id: event.session_id,
    ip_address: ip,
    event_name: eventName,
    page_path: safeSitePath(event.page_path),
    target_type: targetType,
    target_path: event.target_path == null ? null : safeSitePath(event.target_path),
    target_label: safeTargetLabel(event.target_label),
    target_key: safeTargetKey(event.target_key),
    scroll_percent: scrollPercent,
    engagement_ms: engagementMs
  };
}
export default {
  fetch: withSupabase({
    auth: "publishable",
    cors: {
      headers: corsHeaders
    }
  }, async (req, ctx)=>{
    if (req.method !== "POST") return Response.json({
      error: "Method not allowed"
    }, {
      status: 405
    });
    try {
      if (req.headers.get("origin") !== SITE_ORIGIN) {
        return Response.json({
          error: "Origin not allowed"
        }, {
          status: 403
        });
      }
      const siteId = await resolveRegisteredSiteId(ctx.supabaseAdmin);
      if (!siteId) return Response.json({ error: "No active registered NEXORA site for this domain" }, { status: 403 });
      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).length > 16000) {
        return Response.json({
          error: "Payload too large"
        }, {
          status: 413
        });
      }
      const body = JSON.parse(rawBody);
      if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > 15) {
        return Response.json({
          error: "Events must be an array containing 1 to 15 items"
        }, {
          status: 400
        });
      }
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
        console.error("Event rate-limit check failed:", quotaError.message);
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
      const rows = body.events.map((event)=>safeEvent(event, ip, siteId)).filter((row)=>row !== null);
      if (rows.length === 0) return Response.json({
        error: "No valid events"
      }, {
        status: 400
      });
      const { error } = await ctx.supabaseAdmin.from("visit_events").upsert(rows, {
        onConflict: "client_event_id",
        ignoreDuplicates: true
      });
      if (error) {
        console.error("Event insert failed:", error.message);
        return Response.json({
          error: "Could not save events"
        }, {
          status: 500
        });
      }
      return Response.json({
        success: true,
        accepted: rows.length
      }, {
        status: 200
      });
    } catch (error) {
      console.error("Event tracking error:", error);
      return Response.json({
        error: "Invalid request"
      }, {
        status: 400
      });
    }
  })
};
