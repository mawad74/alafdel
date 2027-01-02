import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLISHABLE_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
const ALLOWED_EVENTS = new Set([
  "page_view", "phone_click", "whatsapp_click", "section_navigation", "internal_link_click",
  "external_link_click", "lead_form_submit_attempt", "lead_form_response_received",
  "scroll_depth", "page_engagement", "button_click",
]);
const ALLOWED_TARGET_TYPES = new Set(["phone", "whatsapp", "section", "internal", "external", "form", "button"]);

function response(origin: string, status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "apikey, authorization, x-client-info, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}
function preflight() {
  // The preflight cannot contain the site key. The actual POST validates the domain/key pair.
  return new Response("ok", { headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "apikey, authorization, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  } });
}
function clean(value: unknown, max = 500): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim().slice(0, max);
  return result || null;
}
function validId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(value);
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function validIp(value: string | null): string | null {
  if (!value || value.length > 45) return null;
  const parts = value.split(".");
  if (parts.length === 4) return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255) ? value : null;
  try { new URL(`http://[${value}]/`); return value.includes(":") ? value : null; } catch { return null; }
}
function requestIp(req: Request) {
  const cf = req.headers.get("cf-connecting-ip");
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  return validIp(cf || forwarded);
}
function requestOrigin(req: Request) {
  const raw = req.headers.get("origin") ?? "";
  try {
    const origin = new URL(raw);
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.port) return null;
    return origin;
  } catch { return null; }
}
function originMatches(origin: URL, domain: string) {
  const host = origin.hostname.toLowerCase();
  const expected = domain.toLowerCase();
  return host === expected || host === `www.${expected}` || (expected.startsWith("www.") && host === expected.slice(4));
}
async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function adminFetch(path: string, method = "GET", body?: unknown, prefer?: string) {
  const result = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await result.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!result.ok) {
    const message = typeof data === "object" && data && "message" in data ? String((data as {message: unknown}).message) : `Supabase returned ${result.status}`;
    throw new Error(message);
  }
  return data;
}
async function resolveSite(siteKey: unknown, origin: URL) {
  if (typeof siteKey !== "string" || !/^nx_[a-f0-9]{64}$/.test(siteKey)) return null;
  const keyHash = await sha256Hex(siteKey);
  const data = await adminFetch("rpc/get_tracking_site_by_key", "POST", { p_site_key_hash: keyHash });
  if (!data || typeof data !== "object") return null;
  const site = data as Record<string, unknown>;
  if (typeof site.site_id !== "string" || typeof site.domain !== "string" || !originMatches(origin, site.domain)) return null;
  return site;
}
async function consumeIpQuota(ip: string, limit: number, presence = false) {
  const fn = presence ? "consume_presence_quota" : "consume_tracking_quota";
  return await adminFetch(`rpc/${fn}`, "POST", { p_ip: ip, p_limit: limit }) === true;
}
async function consumeSiteUsage(siteId: string, amount: number) {
  return await adminFetch("rpc/consume_site_monthly_events", "POST", { p_site_id: siteId, p_amount: amount }) === true;
}
function safePath(value: unknown, origin: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > 1500 || value.startsWith("//")) return "/";
  try {
    const parsed = new URL(value, origin);
    return parsed.origin === origin ? (parsed.pathname || "/").slice(0, 800) : "/";
  } catch { return "/"; }
}
function safeTargetLabel(value: unknown) {
  const raw = clean(value, 160);
  if (!raw) return null;
  return raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "[number]")
    .replace(/\s+/g, " ").trim().slice(0, 120) || null;
}
function safeTargetPath(value: unknown, origin: string): string | null {
  const raw = clean(value, 1000);
  if (!raw) return null;
  if (/^tel:/i.test(raw)) {
    const number = raw.slice(4).replace(/[^0-9+*#]/g, "").slice(0, 32);
    return number ? `tel:${number}` : null;
  }
  try {
    const parsed = new URL(raw, origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    // Keep destination host/path, but never persist query strings or fragments.
    return `${parsed.origin}${parsed.pathname || "/"}`.slice(0, 500);
  } catch { return null; }
}
function validEvent(input: unknown, siteId: string, ip: string, origin: string) {
  if (!input || typeof input !== "object") return null;
  const event = input as Record<string, unknown>;
  const eventName = clean(event.event_name, 50);
  if (!eventName || !ALLOWED_EVENTS.has(eventName) || !validUuid(event.client_event_id) || !validId(event.visitor_id) || !validId(event.session_id)) return null;
  const targetRaw = clean(event.target_type, 30);
  const targetType = targetRaw && ALLOWED_TARGET_TYPES.has(targetRaw) ? targetRaw : null;
  let scrollPercent: number | null = null;
  if (eventName === "scroll_depth") {
    const n = Number(event.scroll_percent);
    if (![25, 50, 75, 90, 100].includes(n)) return null;
    scrollPercent = n;
  }
  let engagementMs: number | null = null;
  if (eventName === "page_engagement") {
    const n = Number(event.engagement_ms);
    if (!Number.isFinite(n) || n < 0) return null;
    engagementMs = Math.min(Math.round(n), 3600000);
  }
  return {
    client_event_id: event.client_event_id,
    visitor_id: event.visitor_id,
    session_id: event.session_id,
    ip_address: ip,
    site_id: siteId,
    event_name: eventName,
    page_path: safePath(event.page_path, origin),
    target_type: targetType,
    target_path: event.target_path == null ? null : safeTargetPath(event.target_path, origin),
    target_label: safeTargetLabel(event.target_label),
    target_key: clean(event.target_key, 100),
    scroll_percent: scrollPercent,
    engagement_ms: engagementMs,
  };
}
function classifySource(input: Record<string, unknown>) {
  if (clean(input.gclid, 500) || clean(input.gbraid, 500) || clean(input.wbraid, 500) || clean(input.campaign_id, 80) || clean(input.ad_group_id, 80)) return "google_ads";
  if (clean(input.utm_source, 200)) return "utm";
  const referrer = clean(input.referrer, 1000) ?? "";
  if (!referrer) return "direct_or_unknown";
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    if (host === "google.com" || host.endsWith(".google.com") || host.endsWith(".google.sa") || host.endsWith(".google.co.uk") || host.endsWith(".google.com.eg") || host.endsWith(".google.ae")) return "google_referral";
    return "referral";
  } catch { return "referral"; }
}
async function lookupGeo(ip: string): Promise<Record<string, unknown> | null> {
  try {
    const cached = await adminFetch(`ip_geo_cache?select=country,country_code,region,city,isp,timezone,updated_at&ip_address=eq.${encodeURIComponent(ip)}&limit=1`) as Array<Record<string, unknown>>;
    if (cached?.[0]?.updated_at && Date.now() - new Date(String(cached[0].updated_at)).getTime() < 30 * 86400000) return cached[0];
  } catch { /* cache miss */ }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,region,city,connection.isp,timezone.id`, { signal: controller.signal, headers: { Accept: "application/json" } });
    clearTimeout(timer);
    if (!response.ok) return null;
    const data = await response.json();
    if (data?.success !== true) return null;
    const geo = {
      ip_address: ip, country: clean(data.country, 120), country_code: clean(data.country_code, 2),
      region: clean(data.region, 120), city: clean(data.city, 120), isp: clean(data.connection?.isp, 180),
      timezone: clean(data.timezone?.id, 100), provider: "ipwho.is", updated_at: new Date().toISOString(),
    };
    await adminFetch("ip_geo_cache?on_conflict=ip_address", "POST", [geo], "resolution=merge-duplicates,return=minimal");
    return geo;
  } catch { return null; }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return preflight();
  const origin = requestOrigin(request);
  if (!origin) return new Response("HTTPS origin required", { status: 403 });
  const originValue = origin.origin;
  if (request.method !== "POST") return response(originValue, 405, { success: false, error: "Method not allowed" });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return response(originValue, 500, { success: false, error: "Server configuration is incomplete" });
  if (request.headers.get("apikey") !== PUBLISHABLE_KEY) return response(originValue, 401, { success: false, error: "Invalid publishable key" });

  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 24000) return response(originValue, 413, { success: false, error: "Payload too large" });
    const body = JSON.parse(raw);
    const site = await resolveSite(body?.site_key, origin);
    if (!site) return response(originValue, 403, { success: false, error: "Site key, subscription or verified domain is invalid" });
    const siteId = String(site.site_id);
    // First-party handshake: a valid issued key arriving from its registered HTTPS origin
    // indicates that the workspace has installed the snippet on that domain in a normal browser. This also works
    // for hosted subdomains (for example *.vercel.app) where customers cannot add DNS TXT.
    if (site.domain_verified_at == null || site.tracking_status !== "active") {
      await adminFetch(`sites?id=eq.${encodeURIComponent(siteId)}&is_active=eq.true`, "PATCH", {
        domain_verified_at: new Date().toISOString(),
        tracking_status: "active",
      }, "return=minimal");
      site.domain_verified_at = new Date().toISOString();
      site.tracking_status = "active";
    }
    const action = String(body?.action ?? "");
    const ip = requestIp(request);
    if (!ip) return response(originValue, 503, { success: false, error: "Client IP unavailable" });

    if (action === "diagnostics") {
      if (!Array.isArray(body.diagnostics) || body.diagnostics.length < 1 || body.diagnostics.length > 8) {
        return response(originValue, 400, { success: false, error: "Diagnostics must contain 1 to 8 items" });
      }
      if (!(await consumeIpQuota(ip, 10, true))) return response(originValue, 429, { success: false, error: "Too many diagnostic reports" });
      const allowedCodes = new Set([
        "visit_network_error", "visit_http_error", "events_network_error", "events_http_error",
        "presence_network_error", "presence_http_error", "asset_load_error", "replay_load_error",
      ]);
      let accepted = 0;
      for (const item of body.diagnostics as Array<Record<string, unknown>>) {
        const errorCode = clean(item?.error_code, 60);
        if (!errorCode || !allowedCodes.has(errorCode)) continue;
        const pagePath = safePath(item?.page_path, originValue);
        const status = Number(item?.http_status);
        const httpStatus = Number.isInteger(status) && status >= 100 && status <= 599 ? status : null;
        await adminFetch("rpc/record_nexora_tracking_diagnostic", "POST", {
          p_site_id: siteId, p_component: "tracker", p_error_code: errorCode,
          p_page_path: pagePath, p_http_status: httpStatus,
        });
        accepted++;
      }
      return response(originValue, 200, { success: true, accepted });
    }

    if (action === "visit") {
      if (!validId(body.visitor_id) || !validId(body.session_id)) return response(originValue, 400, { success: false, error: "Invalid visitor/session identity" });
      const clientVisitId = validUuid(body.client_visit_id) ? body.client_visit_id : null;
      if (clientVisitId) {
        const existing = await adminFetch(`visits?select=id&site_id=eq.${encodeURIComponent(siteId)}&client_visit_id=eq.${encodeURIComponent(clientVisitId)}&limit=1`) as Array<Record<string, unknown>>;
        if (existing?.length) return response(originValue, 200, { success: true, duplicate: true, replay_enabled: site.replay_enabled === true });
      }
      if (!(await consumeIpQuota(ip, 60))) return response(originValue, 429, { success: false, error: "Too many requests" });
      if (!(await consumeSiteUsage(siteId, 1))) return response(originValue, 429, { success: false, error: "Monthly site event limit reached" });
      const geo = await lookupGeo(ip);
      const params = {
        gclid: clean(body.gclid, 500), gbraid: clean(body.gbraid, 500), wbraid: clean(body.wbraid, 500),
        utm_source: clean(body.utm_source, 200), utm_medium: clean(body.utm_medium, 200),
        utm_campaign: clean(body.utm_campaign, 200), utm_term: clean(body.utm_term, 200), utm_content: clean(body.utm_content, 200),
      };
      const pagePath = safePath(body.page_path, originValue);
      const record = {
        site_id: siteId, visitor_id: body.visitor_id, session_id: body.session_id, ip_address: ip,
        ...(clientVisitId ? { client_visit_id: clientVisitId } : {}),
        country: geo?.country ?? null, country_code: geo?.country_code ?? null, region: geo?.region ?? null,
        city: geo?.city ?? null, isp: geo?.isp ?? null, timezone: geo?.timezone ?? null,
        device_type: clean(body.device_type, 30), operating_system: clean(body.operating_system, 80),
        browser: clean(body.browser, 500), page_url: `${originValue}${pagePath}`, landing_path: pagePath,
        referrer: clean(body.referrer, 1000), ...params,
        traffic_source: classifySource({ ...params, referrer: body.referrer, campaign_id: body.campaign_id, ad_group_id: body.ad_group_id }),
        ad_source: clean(body.ad_source, 30), campaign_id: clean(body.campaign_id, 80), ad_group_id: clean(body.ad_group_id, 80),
        ad_keyword: clean(body.ad_keyword, 250), ad_match_type: clean(body.ad_match_type, 30),
        ad_creative_id: clean(body.ad_creative_id, 80), ad_device: clean(body.ad_device, 20),
        ad_network: clean(body.ad_network, 80), ad_placement: clean(body.ad_placement, 250),
        ad_target_id: clean(body.ad_target_id, 100), ad_feed_item_id: clean(body.ad_feed_item_id, 100),
        ad_extension_id: clean(body.ad_extension_id, 100), search_term_match_type: clean(body.search_term_match_type, 30),
        is_bot: false, risk_score: 0,
      };
      if (clientVisitId) {
        await adminFetch("visits?on_conflict=site_id,client_visit_id", "POST", [record], "resolution=ignore-duplicates,return=minimal");
      } else {
        await adminFetch("visits", "POST", [record], "return=minimal");
      }
      return response(originValue, 200, { success: true, traffic_source: record.traffic_source, replay_enabled: site.replay_enabled === true });
    }

    if (action === "events") {
      if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > 15) return response(originValue, 400, { success: false, error: "Events must contain 1 to 15 items" });
      if (!(await consumeIpQuota(ip, 60))) return response(originValue, 429, { success: false, error: "Too many requests" });
      const rows = body.events.map((event: unknown) => validEvent(event, siteId, ip, originValue)).filter((row: unknown) => row !== null) as Array<Record<string, unknown>>;
      if (!rows.length) return response(originValue, 400, { success: false, error: "No valid events" });
      const ids = rows.map((row) => String(row.client_event_id));
      const existingRows = await adminFetch(`visit_events?select=client_event_id&client_event_id=in.(${ids.map(encodeURIComponent).join(',')})`) as Array<Record<string, unknown>>;
      const existingIds = new Set((Array.isArray(existingRows) ? existingRows : []).map((row) => String(row.client_event_id)));
      const freshRows = rows.filter((row) => !existingIds.has(String(row.client_event_id)));
      if (!freshRows.length) return response(originValue, 200, { success: true, accepted: 0, duplicate: true });
      if (!(await consumeSiteUsage(siteId, freshRows.length))) return response(originValue, 429, { success: false, error: "Monthly site event limit reached" });
      await adminFetch("visit_events?on_conflict=client_event_id", "POST", freshRows, "resolution=ignore-duplicates,return=minimal");
      return response(originValue, 200, { success: true, accepted: freshRows.length });
    }

    if (action === "presence") {
      if (!validId(body.visitor_id) || !validId(body.session_id)) return response(originValue, 400, { success: false, error: "Invalid visitor/session identity" });
      if (!(await consumeIpQuota(ip, 10, true))) return response(originValue, 429, { success: false, error: "Too many presence updates" });
      const row = {
        site_id: siteId, visitor_id: body.visitor_id, session_id: body.session_id, ip_address: ip,
        page_path: safePath(body.page_path, originValue), device_type: clean(body.device_type, 30),
        operating_system: clean(body.operating_system, 80), browser: clean(body.browser, 100), last_seen_at: new Date().toISOString(),
      };
      await adminFetch("visitor_presence?on_conflict=visitor_id,session_id", "POST", [row], "resolution=merge-duplicates,return=minimal");
      return response(originValue, 200, { success: true, active: true });
    }

    return response(originValue, 400, { success: false, error: "Unknown tracking action" });
  } catch (error) {
    console.error("nexora-track error:", error instanceof Error ? error.message : "unknown error");
    return response(originValue, 500, { success: false, error: "Tracking request could not be processed" });
  }
});