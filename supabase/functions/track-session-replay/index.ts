const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SITE_ID = "e692cbe5-2b3a-4ba4-8e3c-c1601f0c4a8e";
const PUBLISHABLE_KEY = "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
const ALLOWED_ORIGINS = new Set([
  "https://alafdel.vercel.app"
]);
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_EVENTS_PER_CHUNK = 250;
const MAX_CHUNK_INDEX = 600;
const MAX_RECORDING_MS = 30 * 60 * 1000;
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "apikey, authorization, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}
function jsonResponse(origin, status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}
function isUuid(value) {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function isTrackedId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(value);
}
function validIp(value) {
  if (typeof value !== "string" || !value || value.length > 45) return null;
  const parts = value.split(".");
  if (parts.length === 4) {
    const valid = parts.every((part) => {
      if (!/^\d{1,3}$/.test(part)) return false;
      const n = Number(part);
      return n >= 0 && n <= 255;
    });
    return valid ? value : null;
  }
  try {
    new URL(`http://[${value}]/`);
    return value.includes(":") ? value : null;
  } catch {
    return null;
  }
}
function safePagePath(value, origin) {
  if (typeof value !== "string" || !value || value.length > 1000 || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const parsed = new URL(value, origin);
    if (parsed.origin !== origin) return "/";
    // Query strings and fragments can contain personal or session-specific data.
    return parsed.pathname || "/";
  } catch {
    return "/";
  }
}
async function supabaseRest(path: string, method: string, body?: unknown, prefer?: string) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      "apikey": SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...prefer ? {
        "Prefer": prefer
      } : {}
    },
    ...body === undefined ? {} : {
      body: JSON.stringify(body)
    }
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch  {
    data = text;
  }
  if (!response.ok) {
    const detail = typeof data === "object" && data && "message" in data ? String(data.message) : `Supabase REST returned ${response.status}`;
    throw new Error(detail);
  }
  return data;
}
Deno.serve(async (request)=>{
  const origin = request.headers.get("origin") ?? "";
  if (request.method === "OPTIONS") {
    if (!ALLOWED_ORIGINS.has(origin)) return new Response("forbidden", {
      status: 403
    });
    return new Response("ok", {
      headers: corsHeaders(origin)
    });
  }
  if (!ALLOWED_ORIGINS.has(origin)) {
    return new Response("forbidden", { status: 403 });
  }
  if (request.method !== "POST") {
    return jsonResponse(origin, 405, {
      success: false,
      error: "Method not allowed"
    });
  }
  if (request.headers.get("apikey") !== PUBLISHABLE_KEY) {
    return jsonResponse(origin, 401, {
      success: false,
      error: "Missing publishable API key"
    });
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return jsonResponse(origin, 500, {
      success: false,
      error: "Server configuration is incomplete"
    });
  }
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return jsonResponse(origin, 413, { success: false, error: "Chunk is too large" });
    }
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return jsonResponse(origin, 413, {
        success: false,
        error: "Chunk is too large"
      });
    }
    const payload = JSON.parse(rawBody);
    const action = payload?.action;
    const visitorId = payload?.visitor_id;
    const sessionId = payload?.session_id;
    const recordingId = payload?.recording_id;
    if (payload?.site_id !== SITE_ID || !isTrackedId(visitorId) || !isTrackedId(sessionId) || !isUuid(recordingId)) {
      return jsonResponse(origin, 400, {
        success: false,
        error: "Invalid recording identity"
      });
    }
    const ip = validIp(request.headers.get("cf-connecting-ip") || "");
    if (!ip) {
      return jsonResponse(origin, 503, { success: false, error: "Client IP unavailable" });
    }
    const allowed = await supabaseRest("rpc/consume_tracking_quota", "POST", {
      p_ip: ip,
      p_limit: 60
    });
    if (allowed !== true) {
      return jsonResponse(origin, 429, { success: false, error: "Too many requests" });
    }
    if (action === "start") {
      if (payload.processing_basis !== "legitimate_interest" || payload.privacy_notice_version !== 5) {
        return jsonResponse(origin, 403, { success: false, error: "The current privacy notice and configured lawful processing basis are required" });
      }
      const pagePath = safePagePath(payload.page_path, origin);
      const pageUrl = `${origin}${pagePath}`;
      const width = Number.isInteger(payload.viewport_width) ? Math.min(10000, Math.max(0, payload.viewport_width)) : null;
      const height = Number.isInteger(payload.viewport_height) ? Math.min(10000, Math.max(0, payload.viewport_height)) : null;
      await supabaseRest("session_replay_recordings", "POST", {
        id: recordingId,
        site_id: SITE_ID,
        visitor_id: visitorId,
        session_id: sessionId,
        page_url: pageUrl,
        page_path: pagePath,
        viewport_width: width,
        viewport_height: height,
        processing_basis: payload.processing_basis,
        privacy_notice_version: payload.privacy_notice_version,
        recording_status: "recording"
      }, "return=minimal");
      return jsonResponse(origin, 200, {
        success: true,
        recording_id: recordingId
      });
    }
    const recordingFilter = `id=eq.${encodeURIComponent(recordingId)}&site_id=eq.${SITE_ID}&visitor_id=eq.${encodeURIComponent(visitorId)}&session_id=eq.${encodeURIComponent(sessionId)}`;
    const existing = await supabaseRest(`session_replay_recordings?select=id,started_at,recording_status&${recordingFilter}&limit=1`, "GET");
    if (!Array.isArray(existing) || existing.length !== 1) {
      return jsonResponse(origin, 404, {
        success: false,
        error: "Recording not found"
      });
    }
    if (action === "chunk") {
      if (existing[0].recording_status !== "recording") {
        return jsonResponse(origin, 409, { success: false, error: "Recording is not active" });
      }
      const recordingStartedAt = new Date(existing[0].started_at).getTime();
      if (!Number.isFinite(recordingStartedAt) || Date.now() - recordingStartedAt > MAX_RECORDING_MS) {
        await supabaseRest(`session_replay_recordings?${recordingFilter}`, "PATCH", {
          ended_at: new Date().toISOString(),
          duration_ms: MAX_RECORDING_MS,
          recording_status: "interrupted"
        }, "return=minimal");
        return jsonResponse(origin, 409, { success: false, error: "Recording duration limit reached" });
      }
      const chunkIndex = Number(payload.chunk_index);
      const events = payload.events;
      if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > MAX_CHUNK_INDEX || !Array.isArray(events) || events.length < 1 || events.length > MAX_EVENTS_PER_CHUNK) {
        return jsonResponse(origin, 400, {
          success: false,
          error: "Invalid event chunk"
        });
      }
      const validEvents = events.every((event)=>{
        if (!event || typeof event !== "object") return false;
        const item = event;
        const type = Number(item.type);
        const timestamp = Number(item.timestamp);
        return Number.isInteger(type) && type >= 0 && type <= 10 &&
          Number.isFinite(timestamp) && timestamp > 0 && timestamp <= Date.now() + 60_000;
      });
      if (!validEvents) return jsonResponse(origin, 400, {
        success: false,
        error: "Invalid rrweb event format"
      });
      await supabaseRest("session_replay_chunks?on_conflict=recording_id,chunk_index", "POST", [
        {
          recording_id: recordingId,
          chunk_index: chunkIndex,
          event_count: events.length,
          events
        }
      ], "resolution=ignore-duplicates,return=minimal");
      const chunkRows = await supabaseRest(`session_replay_chunks?select=event_count&recording_id=eq.${encodeURIComponent(recordingId)}&limit=5000`, "GET");
      const eventCount = Array.isArray(chunkRows) ? chunkRows.reduce((sum, row)=>sum + Number(row.event_count || 0), 0) : events.length;
      await supabaseRest(`session_replay_recordings?${recordingFilter}`, "PATCH", {
        last_event_at: new Date().toISOString(),
        event_count: eventCount,
        chunk_count: Array.isArray(chunkRows) ? chunkRows.length : 1
      }, "return=minimal");
      return jsonResponse(origin, 200, {
        success: true,
        accepted: events.length,
        chunk_index: chunkIndex
      });
    }
    if (action === "finish") {
      const startedAt = new Date(existing[0].started_at).getTime();
      const durationMs = Number.isFinite(startedAt) ? Math.max(0, Math.min(MAX_RECORDING_MS, Date.now() - startedAt)) : 0;
      await supabaseRest(`session_replay_recordings?${recordingFilter}`, "PATCH", {
        ended_at: new Date().toISOString(),
        duration_ms: durationMs,
        recording_status: "completed"
      }, "return=minimal");
      return jsonResponse(origin, 200, {
        success: true,
        recording_id: recordingId
      });
    }
    return jsonResponse(origin, 400, {
      success: false,
      error: "Unknown action"
    });
  } catch (error) {
    console.error("track-session-replay error", error instanceof Error ? error.message : "unknown error");
    return jsonResponse(origin, 500, {
      success: false,
      error: "Could not store recording event"
    });
  }
});
