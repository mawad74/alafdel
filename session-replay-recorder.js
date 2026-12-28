/* NEXORA Session Replay v1 — explicit opt-in, masked form content, bounded chunks. */
const NEXORA_REPLAY = (() => {
  "use strict";

  const ENDPOINT = "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-session-replay";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
  const SITE_ID = "e692cbe5-2b3a-4ba4-8e3c-c1601f0c4a8e";
  const VISITOR_KEY = "alafdal_visitor_id_v2";
  const SESSION_KEY = "alafdal_tracking_session_v2";
  const CONSENT_KEY = "alafdal_session_replay_consent_v1";
  const RECORD_MODULE = "https://cdn.rrweb.com/record/2.4.2/dist/record.js";
  const MAX_CHUNK_BYTES = 420 * 1024;
  const FLUSH_INTERVAL_MS = 3000;
  const MAX_RECORDING_MS = 30 * 60 * 1000;

  let stopRecording = null;
  let recordingTimer = null;
  let recordingId = null;
  let visitorId = null;
  let sessionId = null;
  let chunkIndex = 0;
  let pendingEvents = [];
  let flushing = false;
  let flushPromise = null;
  let started = false;
  let ending = false;

  const banner = document.getElementById("sessionReplayConsent");
  const acceptButton = document.getElementById("sessionReplayAccept");
  const declineButton = document.getElementById("sessionReplayDecline");
  const settingsButton = document.getElementById("sessionReplayPrivacySettings");

  function getIdentity() {
    try {
      const v = localStorage.getItem(VISITOR_KEY);
      const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (!v || !session?.id || !/^[A-Za-z0-9_-]{8,100}$/.test(v) || !/^[A-Za-z0-9_-]{8,100}$/.test(session.id)) return null;
      return { visitor_id: v, session_id: session.id };
    } catch (_) { return null; }
  }

  async function request(payload, keepalive = false) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      keepalive,
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        site_id: SITE_ID,
        visitor_id: visitorId,
        session_id: sessionId,
        recording_id: recordingId,
        ...payload
      })
    });
    let result = null;
    try { result = await response.json(); } catch (_) {}
    if (!response.ok || !result?.success) {
      throw new Error(result?.error || `Replay endpoint returned ${response.status}`);
    }
    return result;
  }

  function bytesOf(value) {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  }

  function nextChunk() {
    const batch = [];
    while (pendingEvents.length) {
      const candidate = [...batch, pendingEvents[0]];
      const candidateBytes = bytesOf(candidate);
      if (batch.length && candidateBytes > MAX_CHUNK_BYTES) break;
      if (!batch.length && candidateBytes > 900 * 1024) {
        // Refuse an unusually large single event instead of repeatedly retrying it.
        pendingEvents.shift();
        console.warn("[NEXORA Replay] An oversized replay event was skipped.");
        continue;
      }
      batch.push(pendingEvents.shift());
      if (candidateBytes > MAX_CHUNK_BYTES) break;
    }
    return batch;
  }

  async function flush(finalFlush = false) {
    if (!recordingId || pendingEvents.length === 0) {
      if (flushPromise) await flushPromise;
      return;
    }
    if (flushing) {
      if (flushPromise) await flushPromise;
      if (pendingEvents.length) return flush(finalFlush);
      return;
    }
    flushing = true;
    flushPromise = (async () => {
      while (pendingEvents.length) {
        const batch = nextChunk();
        if (!batch.length) break;
        const payload = {
          action: "chunk",
          chunk_index: chunkIndex,
          events: batch
        };
        const keepalive = finalFlush && bytesOf(payload) < 55 * 1024;
        try {
          await request(payload, keepalive);
          chunkIndex += 1;
        } catch (error) {
          pendingEvents = batch.concat(pendingEvents);
          console.warn("[NEXORA Replay] Chunk upload failed; will retry.", error?.message || error);
          break;
        }
      }
    })();
    try { await flushPromise; }
    finally { flushing = false; flushPromise = null; }
  }

  function consentGranted() {
    try { return localStorage.getItem(CONSENT_KEY) === "granted"; }
    catch (_) { return false; }
  }

  async function start() {
    if (started || !consentGranted()) return;
    const identity = getIdentity();
    if (!identity) return;
    visitorId = identity.visitor_id;
    sessionId = identity.session_id;
    recordingId = crypto.randomUUID();

    try {
      await request({
        action: "start",
        page_path: window.location.pathname || "/",
        viewport_width: window.innerWidth,
        viewport_height: window.innerHeight
      });
      const { record } = await import(RECORD_MODULE);
      stopRecording = record({
        emit(event) {
          pendingEvents.push(event);
          if (pendingEvents.length >= 24 || bytesOf(pendingEvents) >= 150 * 1024) void flush(false);
        },
        maskAllInputs: true,
        maskTextSelector: "[data-rr-mask], .rr-mask",
        blockSelector: "form, [data-rr-block], [data-private], .rr-block",
        ignoreSelector: "[data-rr-ignore], .rr-ignore",
        recordCanvas: false,
        recordCrossOriginIframes: false,
        collectFonts: false,
        checkoutEveryNms: 60_000,
        sampling: { mousemove: 80, scroll: 150, input: "last" }
      });
      started = true;
      recordingTimer = window.setTimeout(() => { void stop(); }, MAX_RECORDING_MS);
      console.info("[NEXORA Replay] Recording started with consent.");
    } catch (error) {
      console.warn("[NEXORA Replay] Recording could not start.", error?.message || error);
      try { await request({ action: "finish" }); } catch (_) {}
      recordingId = null;
    }
  }

  async function stop() {
    if (!recordingId || ending) return;
    ending = true;
    if (recordingTimer) window.clearTimeout(recordingTimer);
    recordingTimer = null;
    try { if (typeof stopRecording === "function") stopRecording(); } catch (_) {}
    stopRecording = null;
    await flush(true);
    try { await request({ action: "finish" }, true); } catch (_) {}
    started = false;
    ending = false;
    recordingId = null;
    visitorId = null;
    sessionId = null;
    pendingEvents = [];
    chunkIndex = 0;
  }

  function showSettings() {
    if (banner) banner.hidden = false;
  }

  function hideSettings() {
    if (banner) banner.hidden = true;
  }

  acceptButton?.addEventListener("click", async () => {
    try { localStorage.setItem(CONSENT_KEY, "granted"); } catch (_) {}
    hideSettings();
    await start();
  });

  declineButton?.addEventListener("click", async () => {
    try { localStorage.setItem(CONSENT_KEY, "denied"); } catch (_) {}
    hideSettings();
    await stop();
  });

  settingsButton?.addEventListener("click", showSettings);

  try {
    const choice = localStorage.getItem(CONSENT_KEY);
    if (!choice) showSettings();
    if (choice === "granted") void start();
  } catch (_) { showSettings(); }

  window.setInterval(() => { if (started && document.visibilityState === "visible") void flush(false); }, FLUSH_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && started) void flush(true);
  });
  window.addEventListener("pagehide", () => { if (started) void stop(); });

  return { showSettings, stop };
})();
