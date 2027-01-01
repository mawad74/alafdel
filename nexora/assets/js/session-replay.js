/* NEXORA Universal Session Replay v1.1
 * Automatic on public pages when the plan enables it. Visitors can opt out using the site privacy control.
 * The customer must publish an appropriate privacy notice and document its lawful processing basis.
 */
(() => {
  'use strict';
  if (window.__NEXORA_REPLAY_LOADED__) return;
  window.__NEXORA_REPLAY_LOADED__ = true;

  const script = document.currentScript;
  const siteKey = script?.dataset?.siteKey || '';
  const SUPABASE_URL = 'https://pdyrubccrwjgybhjdtzn.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC';
  const ENDPOINT = `${SUPABASE_URL}/functions/v1/nexora-session-replay`;
  const RECORD_MODULE = 'https://cdn.rrweb.com/record/2.1.7/dist/record.js';
  const MAX_CHUNK_BYTES = 3.5 * 1024 * 1024;
  const MAX_RECORDING_MS = 30 * 60 * 1000;
  const FLUSH_INTERVAL_MS = 3000;
  const basisVersion = 3;
  const prefix = `nexora_${siteKey.slice(3,19)}`;
  const PREFERENCE_KEY = `${prefix}_replay_preference_v1`;
  const SHARED_PREFERENCE_KEY = `nexora_shared_${location.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '_')}_replay_preference_v1`;
  const EXCLUDED_PATH = /(^|\/)(login|log-in|register|checkout|payment|billing|account|profile|admin|dashboard)(\/|$)/i;

  let recorderStop = null;
  let recordingId = null;
  let started = false;
  let starting = false;
  let ending = false;
  let serverRecordingCreated = false;
  let metaEventReceived = false;
  let fullSnapshotReceived = false;
  let pendingEvents = [];
  let chunkIndex = 0;
  let flushPromise = null;
  let flushing = false;
  let maxTimer = null;
  let flushTimer = null;
  let retryTimer = null;
  let identity = null;
  const autoStart = true;

  function allowed() {
    try {
      let preference = localStorage.getItem(SHARED_PREFERENCE_KEY);
      if (!preference) {
        preference = localStorage.getItem(PREFERENCE_KEY);
        if (!preference) {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && /^nexora_[a-f0-9]{16}_replay_preference_v1$/.test(key)) {
              preference = localStorage.getItem(key);
              if (preference) break;
            }
          }
        }
        if (preference) localStorage.setItem(SHARED_PREFERENCE_KEY, preference);
      }
      return preference !== 'denied';
    } catch (_) { return false; }
  }
  function currentIdentity() {
    const value = window.NEXORA_TRACKING_IDENTITY;
    if (!value || !/^[A-Za-z0-9_-]{8,100}$/.test(value.visitor_id || '') || !/^[A-Za-z0-9_-]{8,100}$/.test(value.session_id || '')) return null;
    return value;
  }
  function bytes(value) { return new TextEncoder().encode(JSON.stringify(value)).byteLength; }
  async function request(payload, keepalive = false) {
    const response = await fetch(ENDPOINT, {
      method: 'POST', mode: 'cors', credentials: 'omit', keepalive,
      headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_key: siteKey, visitor_id: identity.visitor_id, session_id: identity.session_id, recording_id: recordingId, ...payload })
    });
    let result = null;
    try { result = await response.json(); } catch (_) {}
    if (!response.ok || !result?.success) throw new Error(result?.error || `Replay endpoint returned ${response.status}`);
    return result;
  }
  function nextChunk() {
    const batch = [];
    while (pendingEvents.length) {
      const next = [...batch, pendingEvents[0]];
      if (batch.length && bytes(next) > MAX_CHUNK_BYTES) break;
      if (!batch.length && bytes(next) > MAX_CHUNK_BYTES) {
        const oversized = pendingEvents.shift();
        console.warn('[NEXORA Replay] An individual event exceeded the upload limit and was skipped.', { type: oversized?.type, bytes: bytes([oversized]) });
        continue;
      }
      batch.push(pendingEvents.shift());
      if (bytes(batch) > MAX_CHUNK_BYTES) break;
    }
    return batch;
  }
  async function flush(finalFlush = false) {
    if (flushPromise) await flushPromise;
    if (!pendingEvents.length || !recordingId) return;
    if (flushing) return;
    flushing = true;
    flushPromise = (async () => {
      while (pendingEvents.length) {
        const batch = nextChunk();
        if (!batch.length) break;
        try {
          await request({ action: 'chunk', chunk_index: chunkIndex, events: batch }, finalFlush && bytes(batch) < 50 * 1024);
          chunkIndex += 1;
        } catch (error) {
          pendingEvents = batch.concat(pendingEvents);
          console.warn('[NEXORA Replay] Upload failed; remaining events kept for retry.', error?.message || error);
          break;
        }
      }
    })();
    try { await flushPromise; }
    finally { flushPromise = null; flushing = false; }
  }
  async function start() {
    if (started || starting || ending || !allowed() || EXCLUDED_PATH.test(location.pathname || '/')) return;
    identity = currentIdentity();
    if (!identity || !/^nx_[a-f0-9]{64}$/.test(siteKey)) return;
    starting = true;
    recordingId = crypto.randomUUID();
    try {
      const module = await import(RECORD_MODULE);
      if (typeof module.record !== 'function' || !allowed()) throw new Error('Replay recording is unavailable.');

      // Start the browser recorder first. Do not create a server-side recording
      // until rrweb has emitted its FullSnapshot (EventType 2). This prevents
      // blank/incomplete rows when script loading begins late on a page.
      let resolveSnapshot;
      let snapshotTooLarge = false;
      const snapshotReady = new Promise(resolve => { resolveSnapshot = resolve; });
      recorderStop = module.record({
        emit(event) {
          const type = Number(event?.type);
          const timestamp = Number(event?.timestamp);
          if (!Number.isInteger(type) || type < 0 || type > 10 || !Number.isFinite(timestamp) || timestamp <= 0) return;
          if (type === 2 && bytes([event]) > MAX_CHUNK_BYTES) {
            snapshotTooLarge = true;
            resolveSnapshot(false);
            return;
          }
          pendingEvents.push(event);
          if (type === 4) metaEventReceived = true;
          if (type === 2) fullSnapshotReceived = true;
          if (metaEventReceived && fullSnapshotReceived) resolveSnapshot(true);
          if (serverRecordingCreated) {
            if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; void flush(false); }, 1200);
            if (pendingEvents.length >= 24 || bytes(pendingEvents) >= 150 * 1024) {
              if (flushTimer) clearTimeout(flushTimer);
              flushTimer = null;
              void flush(false);
            }
          }
        },
        maskAllInputs: true,
        maskTextSelector: 'input,textarea,select,[contenteditable="true"],[data-rr-mask],.rr-mask',
        blockSelector: 'form,[data-rr-block],[data-private],.rr-block,[autocomplete="cc-number"],[autocomplete="cc-csc"]',
        ignoreSelector: '[data-rr-ignore],.rr-ignore',
        recordCanvas: false,
        recordCrossOriginIframes: false,
        collectFonts: false,
        checkoutEveryNms: 60000,
        sampling: { mousemove: 80, scroll: 150, input: 'last' }
      });
      if (typeof recorderStop !== 'function') throw new Error('rrweb did not return a stop function.');

      const hasSnapshot = await Promise.race([
        snapshotReady,
        new Promise(resolve => setTimeout(() => resolve(false), 10000))
      ]);
      if (snapshotTooLarge) throw new Error('The page FullSnapshot exceeds the 3.5 MB upload limit; no incomplete recording was saved.');
      if (!hasSnapshot || !pendingEvents.some(event => Number(event?.type) === 4) || !pendingEvents.some(event => Number(event?.type) === 2)) {
        throw new Error('rrweb did not emit both the required Meta and FullSnapshot events within 10 seconds; no incomplete recording was saved.');
      }
      if (!allowed()) throw new Error('Replay recording was disabled before the initial snapshot completed.');

      await request({ action: 'start', processing_basis: 'legitimate_interest', privacy_notice_version: basisVersion, page_path: location.pathname || '/', viewport_width: innerWidth, viewport_height: innerHeight });
      serverRecordingCreated = true;
      started = true;
      void flush(false);
      maxTimer = setTimeout(() => { void stop(); }, MAX_RECORDING_MS);
      console.info('[NEXORA Replay] Session recording started after Meta + FullSnapshot; input masking is enabled.');
    } catch (error) {
      console.warn('[NEXORA Replay] Could not start a complete recording.', error?.message || error);
      try { recorderStop?.(); } catch (_) {}
      recorderStop = null;
      if (serverRecordingCreated) { try { await request({ action: 'finish' }); } catch (_) {} }
      reset();
    } finally { starting = false; }
  }
  function reset() {
    started = false; serverRecordingCreated = false; metaEventReceived = false; fullSnapshotReceived = false; recordingId = null; pendingEvents = []; chunkIndex = 0;
    if (maxTimer) clearTimeout(maxTimer);
    if (flushTimer) clearTimeout(flushTimer);
    maxTimer = null; flushTimer = null;
  }
  async function stop() {
    if ((!recordingId && !started) || ending) return;
    ending = true;
    try { if (maxTimer) clearTimeout(maxTimer); if (flushTimer) clearTimeout(flushTimer); } catch (_) {}
    maxTimer = null; flushTimer = null;
    try { recorderStop?.(); } catch (_) {}
    recorderStop = null;
    await flush(true);
    try { if (serverRecordingCreated) await request({ action: 'finish' }, true); } catch (error) { console.warn('[NEXORA Replay] Could not finish recording.', error?.message || error); }
    reset(); ending = false;
  }
  function showSettings() {
    const enabled = allowed();
    const choice = window.confirm(enabled
      ? 'تسجيل الجلسات يعمل على هذا الموقع. اضغط موافق لإيقاف التسجيل لهذا المتصفح، أو إلغاء للإبقاء عليه.'
      : 'تسجيل الجلسات متوقف لهذا المتصفح. اضغط موافق لتشغيله مرة أخرى.');
    try {
      const preference = choice ? (enabled ? 'denied' : 'granted') : (enabled ? 'granted' : 'denied');
      localStorage.setItem(SHARED_PREFERENCE_KEY, preference);
      localStorage.setItem(PREFERENCE_KEY, preference);
    } catch (_) {}
    if (enabled && choice) void stop();
    else if (!enabled && choice) void start();
  }
  window.NEXORA_REPLAY = { start, stop, showSettings, get active() { return started; } };
  document.getElementById('sessionReplayPrivacySettings')?.addEventListener('click', showSettings);
  if (autoStart && allowed()) {
    retryTimer = setInterval(() => { if (!started && !starting && allowed()) void start(); }, 1200);
    setTimeout(() => { if (retryTimer) clearInterval(retryTimer); retryTimer = null; }, 30000);
    void start();
  }
  setInterval(() => { if (started && document.visibilityState === 'visible') void flush(false); }, FLUSH_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && started) void flush(true); });
  window.addEventListener('pagehide', () => { if (started) void stop(); });
})();
