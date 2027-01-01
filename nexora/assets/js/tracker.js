/* NEXORA Universal Tracker v1.1
 * One lightweight snippet per website. The public site key is scoped to the registered HTTPS origin.
 * Do not add form values, passwords, payment data, or other sensitive content to custom event labels.
 */
(() => {
  'use strict';
  if (window.__NEXORA_TRACKER_LOADED__) return;
  window.__NEXORA_TRACKER_LOADED__ = true;

  const script = document.currentScript;
  const siteKey = script?.dataset?.siteKey || '';
  const trackerBase = script?.src ? new URL(script.src).origin : window.location.origin;
  const SUPABASE_URL = 'https://pdyrubccrwjgybhjdtzn.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC';
  const TRACK_URL = `${SUPABASE_URL}/functions/v1/nexora-track`;
  const REPLAY_URL = `${trackerBase}/nexora/assets/js/session-replay.js?v=20261231-theme-refactor`;
  const IDLE_SESSION_MS = 30 * 60 * 1000;
  const prefix = `nexora_${siteKey.slice(3, 19)}`;
  const VISITOR_KEY = `${prefix}_visitor_v1`;
  const SESSION_KEY = `${prefix}_session_v1`;
  // Path pages use an internal site-bound key, but share identity with the
  // customer's existing tracker on the same host (same-domain, not subdomain).
  const sharedPrefix = `nexora_shared_${location.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '_')}`;
  const SHARED_VISITOR_KEY = `${sharedPrefix}_visitor_v1`;
  const SHARED_SESSION_KEY = `${sharedPrefix}_session_v1`;
  const ALLOWED_EVENTS = new Set(['phone_click','whatsapp_click','section_navigation','internal_link_click','external_link_click','lead_form_submit_attempt','lead_form_response_received','scroll_depth','page_engagement','button_click']);
  let eventQueue = [];
  let flushTimer = null;
  let presenceTimer = null;
  let replayLoaded = false;
  let lastActivityAt = Date.now();
  let engagedMs = 0;
  let lastEngagementAt = Date.now();
  const scrollMarks = new Set();

  function uuid() {
    if (crypto?.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
      return (c === 'x' ? r : (r & 3) | 8).toString(16);
    });
  }
  function validKey(value) { return /^nx_[a-f0-9]{64}$/.test(value); }
  function identity() {
    let visitorId = null;
    let session = null;
    try {
      visitorId = localStorage.getItem(SHARED_VISITOR_KEY) || localStorage.getItem(VISITOR_KEY);
      // Migrate an identity created by an older version of the original site tracker.
      if (!visitorId) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && /^nexora_[a-f0-9]{16}_visitor_v1$/.test(key)) {
            const candidate = localStorage.getItem(key);
            if (candidate && /^[A-Za-z0-9_-]{8,100}$/.test(candidate)) { visitorId = candidate; break; }
          }
        }
      }
      if (!visitorId || !/^[A-Za-z0-9_-]{8,100}$/.test(visitorId)) visitorId = `v_${uuid().replace(/-/g, '')}`;
      localStorage.setItem(SHARED_VISITOR_KEY, visitorId);
      localStorage.setItem(VISITOR_KEY, visitorId);

      const rawSession = localStorage.getItem(SHARED_SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      session = JSON.parse(rawSession || 'null');
      if (!session || !session.id || Date.now() - Number(session.last_seen || 0) > IDLE_SESSION_MS) {
        session = { id: `s_${uuid().replace(/-/g, '')}`, last_seen: Date.now() };
      } else session.last_seen = Date.now();
      localStorage.setItem(SHARED_SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (_) {
      visitorId = visitorId || `v_${uuid().replace(/-/g, '')}`;
      session = session && session.id ? session : { id: `s_${uuid().replace(/-/g, '')}`, last_seen: Date.now() };
    }
    return { visitor_id: visitorId, session_id: session.id };
  }
  const ids = validKey(siteKey) ? identity() : null;
  if (!ids) {
    console.warn('[NEXORA] Tracking snippet is missing a valid site key.');
    return;
  }
  window.NEXORA_TRACKING_IDENTITY = ids;

  function deviceInfo() {
    const ua = navigator.userAgent || '';
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    let os = 'Unknown';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Linux/i.test(ua)) os = 'Linux';
    let browser = 'Other';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
    return { device_type: mobile ? 'mobile' : 'desktop', operating_system: os, browser };
  }
  function pagePath() { return `${location.pathname || '/'}${location.hash || ''}`.slice(0, 800); }
  async function post(payload, keepalive = false) {
    const response = await fetch(TRACK_URL, {
      method: 'POST', mode: 'cors', credentials: 'omit', keepalive,
      headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_key: siteKey, ...payload })
    });
    let result = null;
    try { result = await response.json(); } catch (_) {}
    if (!response.ok || !result?.success) throw new Error(result?.error || `NEXORA returned ${response.status}`);
    return result;
  }
  function campaignData() {
    const query = new URLSearchParams(location.search);
    const keys = ['gclid','gbraid','wbraid','utm_source','utm_medium','utm_campaign','utm_term','utm_content'];
    const out = {};
    keys.forEach(key => { const value = query.get(key); if (value) out[key] = value.slice(0, 500); });
    return out;
  }
  function eventRow(eventName, meta = {}) {
    if (!ALLOWED_EVENTS.has(eventName)) return;
    const targetType = ['phone_click','whatsapp_click'].includes(eventName) ? eventName.replace('_click','') : meta.target_type || null;
    const row = {
      client_event_id: uuid(), visitor_id: ids.visitor_id, session_id: ids.session_id,
      event_name: eventName, page_path: pagePath(), target_type: targetType,
      target_path: meta.target_path || null, target_label: meta.target_label || null,
      target_key: meta.target_key || null, scroll_percent: meta.scroll_percent || null,
      engagement_ms: meta.engagement_ms || null
    };
    eventQueue.push(row);
    if (eventQueue.length >= 10) void flushEvents();
    else if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; void flushEvents(); }, 1400);
  }
  async function flushEvents(keepalive = false) {
    if (!eventQueue.length) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    const batch = eventQueue.splice(0, 15);
    try { await post({ action: 'events', events: batch }, keepalive); }
    catch (error) {
      eventQueue = batch.concat(eventQueue).slice(0, 100);
      if (!keepalive && !flushTimer) flushTimer = setTimeout(() => { flushTimer = null; void flushEvents(); }, 5000);
      console.debug('[NEXORA] Event batch was not accepted.', error?.message || error);
    }
    if (eventQueue.length && !keepalive) void flushEvents();
  }
  function loadReplay(enabled) {
    if (!enabled || replayLoaded || window.__NEXORA_REPLAY_SCRIPT_LOADING__) return;
    replayLoaded = true;
    window.__NEXORA_REPLAY_SCRIPT_LOADING__ = true;
    const replay = document.createElement('script');
    replay.src = REPLAY_URL;
    replay.async = true;
    replay.dataset.siteKey = siteKey;
    replay.onload = () => { window.__NEXORA_REPLAY_SCRIPT_LOADING__ = false; };
    replay.onerror = () => { replayLoaded = false; window.__NEXORA_REPLAY_SCRIPT_LOADING__ = false; console.warn('[NEXORA] Session Replay script could not load.'); };
    (document.head || document.documentElement).appendChild(replay);
  }
  async function start() {
    try {
      const result = await post({
        action: 'visit', visitor_id: ids.visitor_id, session_id: ids.session_id,
        page_path: pagePath(), referrer: document.referrer || null,
        ...deviceInfo(), ...campaignData()
      });
      if (result.replay_enabled === true) loadReplay(true);
    } catch (error) { console.warn('[NEXORA] Visit could not be recorded.', error?.message || error); }
    try { await post({ action: 'presence', visitor_id: ids.visitor_id, session_id: ids.session_id, page_path: pagePath(), ...deviceInfo() }); } catch (_) {}
  }
  function safeTarget(element) {
    const label = element?.getAttribute?.('aria-label') || element?.getAttribute?.('data-nexora-label') || element?.id || element?.tagName?.toLowerCase() || 'element';
    return String(label).slice(0, 100);
  }
  document.addEventListener('click', (event) => {
    const target = event.target?.closest?.('a,button,[role="button"],[data-nexora-event]');
    if (!target) return;
    const href = target.getAttribute('href') || '';
    const label = safeTarget(target);
    if (/^tel:/i.test(href)) eventRow('phone_click', { target_label: label, target_path: href.slice(0, 200), target_type: 'phone' });
    else if (/wa\.me|whatsapp\.com/i.test(href)) eventRow('whatsapp_click', { target_label: label, target_path: href.split('?')[0].slice(0, 200), target_type: 'whatsapp' });
    else if (href.startsWith('#')) eventRow('section_navigation', { target_label: label, target_path: href.slice(0, 200), target_type: 'section' });
    else if (href) {
      try {
        const parsed = new URL(href, location.href);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          const internal = parsed.hostname === location.hostname;
          eventRow(internal ? 'internal_link_click' : 'external_link_click', { target_label: label, target_path: `${parsed.origin}${parsed.pathname}`.slice(0, 300), target_type: internal ? 'internal' : 'external' });
        }
      } catch (_) {}
    } else if (target.matches('button,[role="button"]') || target.hasAttribute('data-nexora-event')) {
      eventRow('button_click', { target_label: label, target_type: 'button' });
    }
  }, true);
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    // Deliberately never inspect or transmit form field values.
    eventRow('lead_form_submit_attempt', { target_label: form.id || form.getAttribute('name') || 'form', target_type: 'form' });
  }, true);
  window.NEXORA = window.NEXORA || {};
  window.NEXORA.track = (name, detail = {}) => {
    if (!ALLOWED_EVENTS.has(name)) return false;
    const safe = {};
    if (typeof detail.target_label === 'string') safe.target_label = detail.target_label.slice(0, 100);
    if (typeof detail.target_path === 'string') safe.target_path = detail.target_path.slice(0, 250);
    if (typeof detail.target_type === 'string') safe.target_type = detail.target_type;
    eventRow(name, safe);
    return true;
  };
  window.NEXORA.trackLeadConfirmed = (label = 'lead-confirmed') => window.NEXORA.track('lead_form_response_received', { target_label: label, target_type: 'form' });

  const scrollHandler = () => {
    lastActivityAt = Date.now();
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.round((window.scrollY / maxScroll) * 100);
    [25,50,75,90,100].forEach(mark => {
      if (pct >= mark && !scrollMarks.has(mark)) { scrollMarks.add(mark); eventRow('scroll_depth', { scroll_percent: mark }); }
    });
  };
  window.addEventListener('scroll', scrollHandler, { passive: true });
  ['mousemove','keydown','touchstart','pointerdown'].forEach(name => window.addEventListener(name, () => { lastActivityAt = Date.now(); }, { passive: true }));
  setInterval(() => {
    const now = Date.now();
    if (document.visibilityState === 'visible' && now - lastActivityAt < 60000) {
      engagedMs += Math.min(30000, Math.max(0, now - lastEngagementAt));
      eventRow('page_engagement', { engagement_ms: Math.min(3600000, engagedMs) });
    }
    lastEngagementAt = now;
    if (document.visibilityState === 'visible') post({ action: 'presence', visitor_id: ids.visitor_id, session_id: ids.session_id, page_path: pagePath(), ...deviceInfo() }).catch(() => {});
  }, 30000);
  window.addEventListener('pagehide', () => { void flushEvents(true); }, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flushEvents(true); });

  void start();
})();
