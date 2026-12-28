
/* NEXORA Session Replay v1 — explicit opt-in, masked form content, bounded chunks. */
const NEXORA_REPLAY = (() => {
  "use strict";

  const ENDPOINT =
    "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-session-replay";

  const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";

  const SITE_ID = "e692cbe5-2b3a-4ba4-8e3c-c1601f0c4a8e";

  const VISITOR_KEY = "alafdal_visitor_id_v2";
  const SESSION_KEY = "alafdal_tracking_session_v2";
  const CONSENT_KEY = "alafdal_session_replay_consent_v1";

  // Official rrweb ESM browser build.
  const RECORD_MODULE =
    "https://cdn.rrweb.com/record/current/dist/record.js";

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
  let starting = false;
  let ending = false;
  let serverRecordingCreated = false;

  const banner = document.getElementById("sessionReplayConsent");
  const acceptButton = document.getElementById("sessionReplayAccept");
  const declineButton = document.getElementById("sessionReplayDecline");
  const settingsButton = document.getElementById("sessionReplayPrivacySettings");

  function getIdentity() {
    try {
      const visitor = localStorage.getItem(VISITOR_KEY);
      const session = JSON.parse(
        localStorage.getItem(SESSION_KEY) || "null"
      );

      if (
        !visitor ||
        !session?.id ||
        !/^[A-Za-z0-9_-]{8,100}$/.test(visitor) ||
        !/^[A-Za-z0-9_-]{8,100}$/.test(session.id)
      ) {
        return null;
      }

      return {
        visitor_id: visitor,
        session_id: session.id
      };
    } catch (_) {
      return null;
    }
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

    try {
      result = await response.json();
    } catch (_) {}

    if (!response.ok || !result?.success) {
      throw new Error(
        result?.error || `Replay endpoint returned ${response.status}`
      );
    }

    return result;
  }

  function bytesOf(value) {
    return new TextEncoder()
      .encode(JSON.stringify(value))
      .byteLength;
  }

  function nextChunk() {
    const batch = [];

    while (pendingEvents.length) {
      const candidate = [...batch, pendingEvents[0]];
      const candidateBytes = bytesOf(candidate);

      if (batch.length && candidateBytes > MAX_CHUNK_BYTES) {
        break;
      }

      if (!batch.length && candidateBytes > 900 * 1024) {
        pendingEvents.shift();
        console.warn(
          "[NEXORA Replay] An oversized replay event was skipped."
        );
        continue;
      }

      batch.push(pendingEvents.shift());

      if (candidateBytes > MAX_CHUNK_BYTES) {
        break;
      }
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

      if (pendingEvents.length) {
        return flush(finalFlush);
      }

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

        const keepalive =
          finalFlush && bytesOf(payload) < 55 * 1024;

        try {
          await request(payload, keepalive);
          chunkIndex += 1;

          console.debug(
            "[NEXORA Replay] Chunk uploaded:",
            chunkIndex - 1,
            "Events:",
            batch.length
          );
        } catch (error) {
          pendingEvents = batch.concat(pendingEvents);

          console.warn(
            "[NEXORA Replay] Chunk upload failed; will retry.",
            error?.message || error
          );

          break;
        }
      }
    })();

    try {
      await flushPromise;
    } finally {
      flushing = false;
      flushPromise = null;
    }
  }

  function consentGranted() {
    try {
      return localStorage.getItem(CONSENT_KEY) === "granted";
    } catch (_) {
      return false;
    }
  }

  async function start() {
    if (started || starting || ending || !consentGranted()) {
      return;
    }

    const identity = getIdentity();

    if (!identity) {
      console.warn(
        "[NEXORA Replay] Visitor or session identity is unavailable."
      );
      return;
    }

    starting = true;

    visitorId = identity.visitor_id;
    sessionId = identity.session_id;
    recordingId = crypto.randomUUID();

    try {
      // Load and validate rrweb BEFORE creating a database recording.
      const rrwebModule = await import(RECORD_MODULE);
      const record = rrwebModule.record;

      if (typeof record !== "function") {
        throw new Error(
          "rrweb module loaded, but record() is unavailable."
        );
      }

      // Check consent again before starting collection.
      if (!consentGranted()) {
        throw new Error("Recording consent is not granted.");
      }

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

          if (
            pendingEvents.length >= 24 ||
            bytesOf(pendingEvents) >= 150 * 1024
          ) {
            void flush(false);
          }
        },

        maskAllInputs: true,

        maskTextSelector:
          "[data-rr-mask], .rr-mask",

        blockSelector:
          "form, [data-rr-block], [data-private], .rr-block",

        ignoreSelector:
          "[data-rr-ignore], .rr-ignore",

        recordCanvas: false,
        recordCrossOriginIframes: false,
        collectFonts: false,

        checkoutEveryNms: 60_000,

        sampling: {
          mousemove: 80,
          scroll: 150,
          input: "last"
        }
      });

      if (typeof stopRecording !== "function") {
        throw new Error("rrweb did not return a stop function.");
      }

      started = true;

      recordingTimer = window.setTimeout(() => {
        void stop();
      }, MAX_RECORDING_MS);

      console.info(
        "[NEXORA Replay] Recording started successfully."
      );
    } catch (error) {
      console.error(
        "[NEXORA Replay] Recording could not start:",
        error?.message || error
      );

      if (typeof stopRecording === "function") {
        try {
          stopRecording();
        } catch (_) {}
      }

      stopRecording = null;

      if (serverRecordingCreated) {
        try {
          await request({ action: "finish" });
        } catch (_) {}
      }

      recordingId = null;
      visitorId = null;
      sessionId = null;
      serverRecordingCreated = false;
      pendingEvents = [];
      chunkIndex = 0;
    } finally {
      starting = false;
    }
  }

  async function stop() {
    if (!recordingId || ending || starting) return;

    ending = true;

    if (recordingTimer) {
      window.clearTimeout(recordingTimer);
    }

    recordingTimer = null;

    try {
      if (typeof stopRecording === "function") {
        stopRecording();
      }
    } catch (_) {}

    stopRecording = null;

    await flush(true);

    try {
      if (serverRecordingCreated) {
        await request({ action: "finish" }, true);
      }
    } catch (error) {
      console.warn(
        "[NEXORA Replay] Finish request failed:",
        error?.message || error
      );
    }

    started = false;
    ending = false;
    serverRecordingCreated = false;

    recordingId = null;
    visitorId = null;
    sessionId = null;

    pendingEvents = [];
    chunkIndex = 0;

    console.info("[NEXORA Replay] Recording stopped.");
  }

  function showSettings() {
    if (banner) banner.hidden = false;
  }

  function hideSettings() {
    if (banner) banner.hidden = true;
  }

  acceptButton?.addEventListener("click", async () => {
    try {
      localStorage.setItem(CONSENT_KEY, "granted");
    } catch (_) {}

    hideSettings();
    await start();
  });

  declineButton?.addEventListener("click", async () => {
    try {
      localStorage.setItem(CONSENT_KEY, "denied");
    } catch (_) {}

    hideSettings();
    await stop();
  });

  settingsButton?.addEventListener("click", showSettings);

  try {
    const choice = localStorage.getItem(CONSENT_KEY);

    if (!choice) {
      showSettings();
    } else if (choice === "granted") {
      void start();
    }
  } catch (_) {
    showSettings();
  }

  window.setInterval(() => {
    if (started && document.visibilityState === "visible") {
      void flush(false);
    }
  }, FLUSH_INTERVAL_MS);

  document.addEventListener("visibilitychange", () => {
    if (
      document.visibilityState === "hidden" &&
      started
    ) {
      void flush(true);
    }
  });

  window.addEventListener("pagehide", () => {
    if (started) {
      void stop();
    }
  });

  return {
    showSettings,
    start,
    stop
  };
})();
