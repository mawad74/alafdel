import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLISHABLE_KEY = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_EVENTS_PER_CHUNK = 250;
const MAX_CHUNK_INDEX = 600;
const MAX_RECORDING_MS = 30 * 60 * 1000;

function cors(origin: string, status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), { status, headers: {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "apikey, authorization, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
  } });
}
function preflight() {
  return new Response("ok", { headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "apikey, authorization, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  } });
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function validTrackedId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(value);
}
function validIp(value: string | null) {
  if (!value || value.length > 45) return null;
  const parts = value.split(".");
  if (parts.length === 4) return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255) ? value : null;
  try { new URL(`http://[${value}]/`); return value.includes(":") ? value : null; } catch { return null; }
}
async function hashHex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function adminFetch(path: string, method = "GET", body?: unknown, prefer?: string) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers: {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await response.text();
  let parsed: unknown = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  if (!response.ok) {
    const message = typeof parsed === "object" && parsed && "message" in parsed ? String((parsed as {message: unknown}).message) : `Supabase returned ${response.status}`;
    throw new Error(message);
  }
  return parsed;
}
async function resolveSite(siteKey: unknown, origin: URL) {
  if (typeof siteKey !== "string" || !/^nx_[a-f0-9]{64}$/.test(siteKey)) return null;
  const keyHash = await hashHex(siteKey);
  const result = await adminFetch("rpc/get_tracking_site_by_key", "POST", { p_site_key_hash: keyHash });
  if (!result || typeof result !== "object") return null;
  const site = result as Record<string, unknown>;
  if (typeof site.site_id !== "string" || typeof site.domain !== "string") return null;
  const host = origin.hostname.toLowerCase();
  const domain = site.domain.toLowerCase();
  if (host !== domain && host !== `www.${domain}` && !(domain.startsWith("www.") && host === domain.slice(4))) return null;
  if (site.tracking_status !== "active" || site.domain_verified_at == null) return null;
  return site;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return preflight();
  const rawOrigin = request.headers.get("origin") ?? "";
  let origin: URL;
  try { origin = new URL(rawOrigin); } catch { return new Response("Origin not allowed", { status: 403 }); }
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.port) return new Response("HTTPS origin required", { status: 403 });
  if (request.method !== "POST") return cors(origin.origin, 405, { success: false, error: "Method not allowed" });
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return cors(origin.origin, 500, { success: false, error: "Server configuration is incomplete" });
  if (request.headers.get("apikey") !== PUBLISHABLE_KEY) return cors(origin.origin, 401, { success: false, error: "Invalid publishable key" });

  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_BYTES) return cors(origin.origin, 413, { success: false, error: "Chunk is too large" });
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return cors(origin.origin, 413, { success: false, error: "Chunk is too large" });
    const payload = JSON.parse(raw);
    const site = await resolveSite(payload?.site_key, origin);
    if (!site || site.replay_enabled !== true) return cors(origin.origin, 403, { success: false, error: "Session Replay is unavailable for this site or subscription" });
    const siteId = String(site.site_id);
    const visitorId = payload?.visitor_id;
    const sessionId = payload?.session_id;
    const recordingId = payload?.recording_id;
    if (!validTrackedId(visitorId) || !validTrackedId(sessionId) || !validUuid(recordingId)) return cors(origin.origin, 400, { success: false, error: "Invalid recording identity" });

    const rawIp = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const ip = validIp(rawIp);
    if (!ip) return cors(origin.origin, 503, { success: false, error: "Client IP unavailable" });
    const allowed = await adminFetch("rpc/consume_tracking_quota", "POST", { p_ip: ip, p_limit: 120 });
    if (allowed !== true) return cors(origin.origin, 429, { success: false, error: "Too many requests" });

    const action = String(payload?.action ?? "");
    const recordingFilter = `id=eq.${encodeURIComponent(recordingId)}&site_id=eq.${encodeURIComponent(siteId)}&visitor_id=eq.${encodeURIComponent(visitorId)}&session_id=eq.${encodeURIComponent(sessionId)}`;

    if (action === "start") {
      const basis = payload.processing_basis;
      const noticeVersion = Number(payload.privacy_notice_version);
      if (basis !== "legitimate_interest" || noticeVersion !== 5) {
        return cors(origin.origin, 400, { success: false, error: "The current privacy notice and configured lawful processing basis are required" });
      }
      const pagePath = typeof payload.page_path === "string" && payload.page_path.startsWith("/") && !payload.page_path.startsWith("//") ? payload.page_path.split(/[?#]/)[0].slice(0, 1000) || "/" : "/";
      const width = Number.isInteger(payload.viewport_width) ? Math.min(10000, Math.max(0, payload.viewport_width)) : null;
      const height = Number.isInteger(payload.viewport_height) ? Math.min(10000, Math.max(0, payload.viewport_height)) : null;
      await adminFetch("session_replay_recordings", "POST", [{
        id: recordingId, site_id: siteId, visitor_id: visitorId, session_id: sessionId,
        page_url: `${origin.origin}${pagePath}`, page_path: pagePath,
        viewport_width: width, viewport_height: height,
        processing_basis: basis, privacy_notice_version: noticeVersion,
        recording_status: "recording",
      }], "return=minimal");
      return cors(origin.origin, 200, { success: true, recording_id: recordingId });
    }

    const existing = await adminFetch(`session_replay_recordings?select=id,started_at,recording_status&${recordingFilter}&limit=1`) as Array<Record<string, unknown>>;
    if (!Array.isArray(existing) || existing.length !== 1) return cors(origin.origin, 404, { success: false, error: "Recording not found" });

    if (action === "chunk") {
      if (existing[0].recording_status !== "recording") return cors(origin.origin, 409, { success: false, error: "Recording is not active" });
      const startedAt = new Date(String(existing[0].started_at)).getTime();
      if (!Number.isFinite(startedAt) || Date.now() - startedAt > MAX_RECORDING_MS) {
        await adminFetch(`session_replay_recordings?${recordingFilter}`, "PATCH", { ended_at: new Date().toISOString(), duration_ms: MAX_RECORDING_MS, recording_status: "interrupted" }, "return=minimal");
        return cors(origin.origin, 409, { success: false, error: "Recording duration limit reached" });
      }
      const chunkIndex = Number(payload.chunk_index);
      const events = payload.events;
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > MAX_CHUNK_INDEX || !Array.isArray(events) || events.length < 1 || events.length > MAX_EVENTS_PER_CHUNK) {
        return cors(origin.origin, 400, { success: false, error: "Invalid event chunk" });
      }
      const validEvents = events.every((event: unknown) => {
        if (!event || typeof event !== "object") return false;
        const item = event as Record<string, unknown>;
        const type = Number(item.type);
        const timestamp = Number(item.timestamp);
        return Number.isInteger(type) && type >= 0 && type <= 10 && Number.isFinite(timestamp) && timestamp > 0 && timestamp <= Date.now() + 60000;
      });
      if (!validEvents) return cors(origin.origin, 400, { success: false, error: "Invalid rrweb event format" });
      const existingChunk = await adminFetch(`session_replay_chunks?select=chunk_index&recording_id=eq.${encodeURIComponent(recordingId)}&chunk_index=eq.${chunkIndex}&limit=1`) as Array<Record<string, unknown>>;
      if (Array.isArray(existingChunk) && existingChunk.length) {
        return cors(origin.origin, 200, { success: true, accepted: 0, duplicate: true, chunk_index: chunkIndex });
      }
      if (await adminFetch("rpc/consume_site_monthly_events", "POST", { p_site_id: siteId, p_amount: events.length }) !== true) {
        return cors(origin.origin, 429, { success: false, error: "Monthly site event limit reached" });
      }
      await adminFetch("session_replay_chunks?on_conflict=recording_id,chunk_index", "POST", [{ recording_id: recordingId, chunk_index: chunkIndex, event_count: events.length, events }], "resolution=ignore-duplicates,return=minimal");
      const chunkRows = await adminFetch(`session_replay_chunks?select=event_count&recording_id=eq.${encodeURIComponent(recordingId)}&limit=5000`) as Array<Record<string, unknown>>;
      const eventCount = Array.isArray(chunkRows) ? chunkRows.reduce((sum, row) => sum + Number(row.event_count || 0), 0) : events.length;
      await adminFetch(`session_replay_recordings?${recordingFilter}`, "PATCH", { last_event_at: new Date().toISOString(), event_count: eventCount, chunk_count: Array.isArray(chunkRows) ? chunkRows.length : 1 }, "return=minimal");
      return cors(origin.origin, 200, { success: true, accepted: events.length, chunk_index: chunkIndex });
    }

    if (action === "finish") {
      const startedAt = new Date(String(existing[0].started_at)).getTime();
      const durationMs = Number.isFinite(startedAt) ? Math.max(0, Math.min(MAX_RECORDING_MS, Date.now() - startedAt)) : 0;
      await adminFetch(`session_replay_recordings?${recordingFilter}`, "PATCH", { ended_at: new Date().toISOString(), duration_ms: durationMs, recording_status: "completed" }, "return=minimal");
      return cors(origin.origin, 200, { success: true, recording_id: recordingId });
    }

    return cors(origin.origin, 400, { success: false, error: "Unknown action" });
  } catch (error) {
    console.error("nexora-session-replay error:", error instanceof Error ? error.message : "unknown error");
    return cors(origin.origin, 500, { success: false, error: "Could not store recording event" });
  }
});