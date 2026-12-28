/* NEXORA Session Replay v2 — automatic start, discreet notice, privacy-first masking. */
const NEXORA_REPLAY = (() => {
  "use strict";

  const ENDPOINT = "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-session-replay";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
  const SITE_ID = "e692cbe5-2b3a-4ba4-8e3c-c1601f0c4a8e";
  const VISITOR_KEY = "alafdal_visitor_id_v2";
  const SESSION_KEY = "alafdal_tracking_session_v2";
  const PREFERENCE_KEY = "alafdal_session_replay_consent_v1";
  const RECORD_MODULE = "https://cdn.rrweb.com/record/current/dist/record.js";
  const PRIVACY_POLICY_URL = "/privacy-policy.html";
  const MAX_CHUNK_BYTES = 420 * 1024;
  const FLUSH_INTERVAL_MS = 3000;
  const MAX_RECORDING_MS = 30 * 60 * 1000;
  const IDENTITY_RETRY_MS = 1200;

  // Enable this only after the site's documented lawful-basis assessment is complete.
  // Where local law requires prior consent, connect the consent manager before this script.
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
  let ending = false;
  let serverRecordingCreated = false;
  let noticeNode = null;

  const banner = document.getElementById("sessionReplayConsent");
  const acceptButton = document.getElementById("sessionReplayAccept");
  const declineButton = document.getElementById("sessionReplayDecline");
  const settingsButton = document.getElementById("sessionReplayPrivacySettings");

  const EXCLUDED_PATH = /(^|\/)(login|log-in|register|checkout|payment|billing|account|profile|admin|dashboard)(\/|$)/i;

  function getPreference() {
    try { return localStorage.getItem(PREFERENCE_KEY); }
    catch (_) { return null; }
  }

  function recordingAllowed() {
    const preference = getPreference();
    if (preference === "denied") return false;
    if (preference === "granted") return true;
    return AUTO_RECORD_BY_DEFAULT;
  }

  function updateNotice() {
    if (!noticeNode) return;
    const status = noticeNode.querySelector("[data-nx-replay-status]");
    const toggle = noticeNode.querySelector("[data-nx-replay-toggle]");
    const active = started || starting;
    if (status) status.textContent = active ? "نستخدم بيانات التصفح لتحسين الموقع" : "جمع بيانات الاستخدام متوقف";
    if (toggle) toggle.textContent = active ? "إيقاف" : "تشغيل";
    noticeNode.dataset.active = active ? "true" : "false";
  }

  function mountNotice() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", mountNotice, { once: true });
      return;
    }
    if (noticeNode || document.getElementById("nexoraReplayNotice")) return;

    // Keep the existing modal hidden: a compact, non-blocking status chip replaces it.
    if (banner) {
      banner.hidden = true;
      banner.setAttribute("aria-hidden", "true");
      banner.style.setProperty("display", "none", "important");
    }

    const style = document.createElement("style");
    style.id = "nexoraReplayNoticeStyles";
    style.textContent = `
      #nexoraReplayNotice{position:fixed;right:12px;bottom:12px;z-index:99999;display:flex;align-items:center;gap:9px;max-width:min(440px,calc(100vw - 24px));padding:9px 11px;border:1px solid rgba(50,82,119,.28);border-radius:12px;background:rgba(12,27,45,.94);box-shadow:0 8px 28px rgba(0,0,0,.2);color:#eaf2fb;font:11px/1.4 Tahoma,Arial,sans-serif;direction:rtl;backdrop-filter:blur(10px)}
      #nexoraReplayNotice .nx-dot{width:8px;height:8px;flex:0 0 8px;border-radius:50%;background:#3ed6a1;box-shadow:0 0 0 3px rgba(62,214,161,.13)}
      #nexoraReplayNotice[data-active="false"] .nx-dot{background:#9aa8b8;box-shadow:none}
      #nexoraReplayNotice [data-nx-replay-status]{white-space:nowrap}
      #nexoraReplayNotice a{color:#a9d5ff;text-decoration:underline;white-space:nowrap}
      #nexoraReplayNotice button{border:1px solid #3b5879;border-radius:8px;background:#172f4d;color:#fff;padding:5px 9px;font:600 10px Tahoma,Arial,sans-serif;cursor:pointer;white-space:nowrap}
      @media(max-width:480px){#nexoraReplayNotice{right:8px;bottom:8px;gap:7px;padding:8px 9px;font-size:10px}#nexoraReplayNotice a{display:none}}
    `;
    document.head.appendChild(style);

    const node = document.createElement("aside");
    node.id = "nexoraReplayNotice";
    node.setAttribute("role", "status");
    node.setAttribute("aria-live", "polite");
    node.innerHTML = `
      <span class="nx-dot" aria-hidden="true"></span>
      <span data-nx-replay-status>نستخدم بيانات التصفح لتحسين الموقع</span>
      <a href="${PRIVACY_POLICY_URL}">سياسة الخصوصية</a>
      <button type="button" data-nx-replay-toggle>إيقاف</button>
    `;
    node.querySelector("[data-nx-replay-toggle]").addEventListener("click", async () => {
      if (recordingAllowed()) {
        try { localStorage.setItem(PREFERENCE_KEY, "denied"); } catch (_) {}
        await stop();
      } else {
        try { localStorage.setItem(PREFERENCE_KEY, "granted"); } catch (_) {}
        await start();
      }
      updateNotice();
    });
    document.body.appendChild(node);
    noticeNode = node;
    updateNotice();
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
      if (!batch.length && candidateBytes > 900 * 1024) {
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
    updateNotice();
    visitorId = identity.visitor_id;
    sessionId = identity.session_id;
    recordingId = crypto.randomUUID();

    try {
      // Load rrweb first. Do not create an empty DB recording if the recorder cannot load.
      const module = await import(RECORD_MODULE);
      const record = module.record;
      if (typeof record !== "function") throw new Error("rrweb record() is unavailable.");
      if (!recordingAllowed()) throw new Error("Replay has been disabled by the visitor.");

      await request({
        action: "start",
        page_path: window.location.pathname || "/",
        viewport_width: window.innerWidth,
        viewport_height: window.innerHeight
      });
      serverRecordingCreated = true;

      stopRecording = record({
        emit(event) {
          pendingEvents.push(event);
          if (pendingEvents.length === 1 && !firstFlushTimer) {
            firstFlushTimer = window.setTimeout(() => {
              firstFlushTimer = null;
              void flush(false);
            }, 1200);
          }
          if (pendingEvents.length >= 24 || bytesOf(pendingEvents) >= 150 * 1024) {
            if (firstFlushTimer) window.clearTimeout(firstFlushTimer);
            firstFlushTimer = null;
            void flush(false);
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

      if (typeof stopRecording !== "function") {
        throw new Error("rrweb did not return a stop function.");
      }
      started = true;
      recordingTimer = window.setTimeout(() => { void stop(); }, MAX_RECORDING_MS);
      updateNotice();
      console.info("[NEXORA Replay] Automatic recording started with privacy masking.");
    } catch (error) {
      console.warn("[NEXORA Replay] Recording could not start.", error?.message || error);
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
      pendingEvents = [];
      chunkIndex = 0;
    } finally {
      starting = false;
      updateNotice();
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
    recordingId = null;
    visitorId = null;
    sessionId = null;
    pendingEvents = [];
    chunkIndex = 0;
    updateNotice();
  }

  function showSettings() {
    mountNotice();
    noticeNode?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  function hideSettings() {
    if (banner) {
      banner.hidden = true;
      banner.style.setProperty("display", "none", "important");
    }
  }

  // Retain compatibility with any existing page buttons, but no modal is shown.
  acceptButton?.addEventListener("click", async () => {
    try { localStorage.setItem(PREFERENCE_KEY, "granted"); } catch (_) {}
    hideSettings();
    await start();
    updateNotice();
  });
  declineButton?.addEventListener("click", async () => {
    try { localStorage.setItem(PREFERENCE_KEY, "denied"); } catch (_) {}
    hideSettings();
    await stop();
    updateNotice();
  });
  settingsButton?.addEventListener("click", showSettings);

  hideSettings();
  mountNotice();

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
  window.addEventListener("pagehide", () => { if (started) void stop(); });

  return { showSettings, start, stop };
})();
