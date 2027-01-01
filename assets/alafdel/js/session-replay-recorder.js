/* NEXORA Session Replay v2.3 — automatic start with privacy-first masking and visitor opt-out. */
const NEXORA_REPLAY = (() => {
  "use strict";

  const ENDPOINT = "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-session-replay";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
  const SITE_ID = "e692cbe5-2b3a-4ba4-8e3c-c1601f0c4a8e";
  const VISITOR_KEY = "alafdal_visitor_id_v2";
  const SESSION_KEY = "alafdal_tracking_session_v2";
  const PREFERENCE_KEY = "alafdal_session_replay_consent_v1";
  const RECORD_MODULE = "https://cdn.rrweb.com/record/2.1.7/dist/record.js";
  const MAX_CHUNK_BYTES = 3.5 * 1024 * 1024;
  const FLUSH_INTERVAL_MS = 3000;
  const MAX_RECORDING_MS = 30 * 60 * 1000;
  const IDENTITY_RETRY_MS = 1200;

  // Automatic start is enabled on public pages. A saved opt-out always takes priority.
  // Confirm and document the lawful basis for each applicable jurisdiction before deployment.
  const AUTO_RECORD_BY_DEFAULT = true;

  let stopRecording = null;
  let recordingTimer = null;
  let identityRetryTimer = null;
  let firstFlushTimer = null;
  let recordingId = null;
  let visitorId = null;
  let sessionId = null;
  let chunkIndex = 0;
  let pendingEvents = [];
  let flushing = false;
  let flushPromise = null;
  let started = false;
  let starting = false;
  let stopWhenStarted = false;
  let ending = false;
  let serverRecordingCreated = false;
  let metaEventReceived = false;
  let fullSnapshotReceived = false;

  const banner = document.getElementById("sessionReplayConsent");
  const acceptButton = document.getElementById("sessionReplayAccept");
  const declineButton = document.getElementById("sessionReplayDecline");
  const settingsButton = document.getElementById("sessionReplayPrivacySettings");

  const EXCLUDED_PATH = /(^|\/)(login|log-in|register|checkout|payment|billing|account|profile|admin|dashboard)(\/|$)/i;

  function getPreference() {
    try { return localStorage.getItem(PREFERENCE_KEY); }
    catch (_) { return "denied"; }
  }

  function recordingAllowed() {
    const preference = getPreference();
    if (preference === "granted") return true;
    if (preference === "denied") return false;
    return AUTO_RECORD_BY_DEFAULT;
  }

  function hideSettings() {
    if (!banner) return;
    banner.hidden = true;
    banner.setAttribute("aria-hidden", "true");
  }

  function showSettings() {
    if (!banner) return;
    const enableButton = banner.querySelector("#sessionReplayAccept");
    const disableButton = banner.querySelector("#sessionReplayDecline");
    const enabled = recordingAllowed();
    if (enableButton) {
      enableButton.disabled = enabled;
      enableButton.textContent = enabled ? "التسجيل يعمل تلقائيًا" : "تشغيل تسجيل الجلسات";
    }
    if (disableButton) {
      disableButton.disabled = !enabled;
      disableButton.textContent = "إيقاف تسجيل الجلسات";
    }
    banner.hidden = false;
    banner.setAttribute("aria-hidden", "false");
    enableButton?.focus?.();
  }

  function getIdentity() {
    try {
      const visitor = localStorage.getItem(VISITOR_KEY);
      const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (!visitor || !session?.id ||
          !/^[A-Za-z0-9_-]{8,100}$/.test(visitor) ||
          !/^[A-Za-z0-9_-]{8,100}$/.test(session.id)) return null;
      return { visitor_id: visitor, session_id: session.id };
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
      if (!batch.length && candidateBytes > MAX_CHUNK_BYTES) {
        const oversized = pendingEvents.shift();
        console.error("[NEXORA Replay] An individual event exceeded the upload limit and was skipped.", { type: oversized?.type, bytes: bytesOf([oversized]) });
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
        const payload = { action: "chunk", chunk_index: chunkIndex, events: batch };
        const keepalive = finalFlush && bytesOf(payload) < 55 * 1024;
        try {
          await request(payload, keepalive);
          chunkIndex += 1;
          console.debug("[NEXORA Replay] Chunk uploaded", chunkIndex - 1, batch.length);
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

  async function start() {
    if (started || starting || ending || !recordingAllowed()) return;
    if (EXCLUDED_PATH.test(window.location.pathname || "/")) {
      console.info("[NEXORA Replay] Recording skipped on a sensitive route.");
      return;
    }
    const identity = getIdentity();
    if (!identity) return;

    starting = true;
    visitorId = identity.visitor_id;
    sessionId = identity.session_id;
    recordingId = crypto.randomUUID();

    try {
      const module = await import(RECORD_MODULE);
      const record = module.record;
      if (typeof record !== "function") throw new Error("rrweb record() is unavailable.");
      if (!recordingAllowed()) throw new Error("Session replay has been disabled in privacy settings.");

      let resolveSnapshot;
      let snapshotTooLarge = false;
      const snapshotReady = new Promise(resolve => { resolveSnapshot = resolve; });
      stopRecording = record({
        emit(event) {
          const type = Number(event?.type);
          const timestamp = Number(event?.timestamp);
          if (!Number.isInteger(type) || type < 0 || type > 10 || !Number.isFinite(timestamp) || timestamp <= 0) return;
          if (type === 2 && bytesOf([event]) > MAX_CHUNK_BYTES) {
            snapshotTooLarge = true;
            resolveSnapshot(false);
            return;
          }
          pendingEvents.push(event);
          if (type === 4) metaEventReceived = true;
          if (type === 2) fullSnapshotReceived = true;
          if (metaEventReceived && fullSnapshotReceived) resolveSnapshot(true);
          if (serverRecordingCreated) {
            if (pendingEvents.length === 1 && !firstFlushTimer) {
              firstFlushTimer = window.setTimeout(() => { firstFlushTimer = null; void flush(false); }, 1200);
            }
            if (pendingEvents.length >= 24 || bytesOf(pendingEvents) >= 150 * 1024) {
              if (firstFlushTimer) window.clearTimeout(firstFlushTimer);
              firstFlushTimer = null;
              void flush(false);
            }
          }
        },
        maskAllInputs: true,
        maskTextSelector: "input, textarea, select, [contenteditable='true'], [data-rr-mask], .rr-mask",
        blockSelector: "form, [data-rr-block], [data-private], .rr-block, [autocomplete='cc-number'], [autocomplete='cc-csc']",
        ignoreSelector: "[data-rr-ignore], .rr-ignore",
        recordCanvas: false,
        recordCrossOriginIframes: false,
        collectFonts: false,
        checkoutEveryNms: 60_000,
        sampling: { mousemove: 80, scroll: 150, input: "last" }
      });

      if (typeof stopRecording !== "function") throw new Error("rrweb did not return a stop function.");
      const hasSnapshot = await Promise.race([
        snapshotReady,
        new Promise(resolve => window.setTimeout(() => resolve(false), 10000))
      ]);
      if (snapshotTooLarge) throw new Error("The page FullSnapshot exceeds the 3.5 MB upload limit; no incomplete recording was saved.");
      if (!hasSnapshot || !pendingEvents.some(event => Number(event?.type) === 4) || !pendingEvents.some(event => Number(event?.type) === 2)) {
        throw new Error("rrweb did not emit both the required Meta and FullSnapshot events within 10 seconds; no incomplete recording was saved.");
      }
      if (!recordingAllowed()) throw new Error("Session replay has been disabled before the initial snapshot completed.");

      await request({
        action: "start",
        processing_basis: "legitimate_interest",
        privacy_notice_version: 2,
        page_path: window.location.pathname || "/",
        viewport_width: window.innerWidth,
        viewport_height: window.innerHeight
      });
      serverRecordingCreated = true;
      started = true;
      void flush(false);
      recordingTimer = window.setTimeout(() => { void stop(); }, MAX_RECORDING_MS);
      // A short visit may leave while the recorder is still waiting for the
      // dynamic rrweb module. Finish immediately after the initial snapshot
      // is ready instead of silently abandoning the pending short session.
      if (stopWhenStarted) void stop();
      console.info("[NEXORA Replay] Recording started after Meta + FullSnapshot with input masking.");
    } catch (error) {
      console.warn("[NEXORA Replay] Recording could not start as a complete replay.", error?.message || error);
      if (typeof stopRecording === "function") {
        try { stopRecording(); } catch (_) {}
      }
      stopRecording = null;
      if (serverRecordingCreated) {
        try { await request({ action: "finish" }); } catch (_) {}
      }
      recordingId = null;
      visitorId = null;
      sessionId = null;
      serverRecordingCreated = false;
      metaEventReceived = false;
      fullSnapshotReceived = false;
      pendingEvents = [];
      chunkIndex = 0;
      stopWhenStarted = false;
    } finally {
      starting = false;
    }
  }

  async function stop() {
    if ((!recordingId && !started) || ending) return;
    ending = true;
    if (recordingTimer) window.clearTimeout(recordingTimer);
    if (firstFlushTimer) window.clearTimeout(firstFlushTimer);
    recordingTimer = null;
    firstFlushTimer = null;
    try { if (typeof stopRecording === "function") stopRecording(); } catch (_) {}
    stopRecording = null;
    await flush(true);
    try {
      if (serverRecordingCreated) await request({ action: "finish" }, true);
    } catch (error) {
      console.warn("[NEXORA Replay] Finish request failed.", error?.message || error);
    }
    started = false;
    ending = false;
    serverRecordingCreated = false;
    metaEventReceived = false;
    fullSnapshotReceived = false;
    recordingId = null;
    visitorId = null;
    sessionId = null;
    pendingEvents = [];
    chunkIndex = 0;
    stopWhenStarted = false;
  }

  // No floating badge or consent banner. Recording starts automatically on public pages;
  // visitors can stop future recording at any time from the footer privacy settings.
  acceptButton?.addEventListener("click", async () => {
    try { localStorage.setItem(PREFERENCE_KEY, "granted"); } catch (_) {}
    hideSettings();
    await start();
  });

  declineButton?.addEventListener("click", async () => {
    try { localStorage.setItem(PREFERENCE_KEY, "denied"); } catch (_) {}
    hideSettings();
    await stop();
  });

  document.getElementById("sessionReplayCloseSettings")?.addEventListener("click", hideSettings);
  settingsButton?.addEventListener("click", showSettings);
  hideSettings();

  if (recordingAllowed()) {
    void start();
  }

  // Retry briefly if visitor/session IDs are initialized by the main tracker later in page load.
  identityRetryTimer = window.setInterval(() => {
    if (!started && !starting && recordingAllowed()) void start();
  }, IDENTITY_RETRY_MS);
  window.setTimeout(() => {
    if (identityRetryTimer) window.clearInterval(identityRetryTimer);
    identityRetryTimer = null;
  }, 30_000);

  window.setInterval(() => {
    if (started && document.visibilityState === "visible") void flush(false);
  }, FLUSH_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && started) void flush(true);
  });
  window.addEventListener("pagehide", () => {
    if (started) void stop();
    else if (starting) stopWhenStarted = true;
  });

  return { showSettings, start, stop };
})();
