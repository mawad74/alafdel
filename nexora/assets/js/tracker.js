/* NEXORA Universal Tracker v1.3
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
  const REPLAY_URL = `${trackerBase}/nexora/assets/js/session-replay.js?v=20270101-explicit-consent-v2`;
  const IDLE_SESSION_MS = 30 * 60 * 1000;
  const prefix = `nexora_${siteKey.slice(3, 19)}`;
  const VISITOR_KEY = `${prefix}_visitor_v1`;
  const SESSION_KEY = `${prefix}_session_v1`;
  const EVENT_QUEUE_KEY = `${prefix}_event_queue_v1`;
  const DIAGNOSTICS_KEY = `${prefix}_diagnostics_v1`;
  const CLIENT_VISIT_ID = uuid();
  // Path pages use an internal site-bound key, but share identity with the
  // customer's existing tracker on the same host (same-domain, not subdomain).
  const sharedPrefix = `nexora_shared_${location.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, '_')}`;
  const SHARED_VISITOR_KEY = `${sharedPrefix}_visitor_v1`;
  const SHARED_SESSION_KEY = `${sharedPrefix}_session_v1`;
  const SHARED_ATTRIBUTION_KEY = `${sharedPrefix}_attribution_v1`;
  const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
  const ALLOWED_EVENTS = new Set(['phone_click','whatsapp_click','section_navigation','internal_link_click','external_link_click','lead_form_submit_attempt','lead_form_response_received','scroll_depth','page_engagement','button_click']);
  let eventQueue = [];
  try {
    const savedQueue = JSON.parse(sessionStorage.getItem(EVENT_QUEUE_KEY) || '[]');
    if (Array.isArray(savedQueue)) eventQueue = savedQueue.filter(row => row && typeof row.client_event_id === 'string').slice(-100);
  } catch (_) {}
  let diagnosticsFlushing = false;
  let flushTimer = null;
  let eventFlushPromise = null;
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
  function persistEventQueue() {
    try { sessionStorage.setItem(EVENT_QUEUE_KEY, JSON.stringify(eventQueue.slice(-100))); } catch (_) {}
  }
  function readDiagnostics() {
    try { const rows = JSON.parse(localStorage.getItem(DIAGNOSTICS_KEY) || '[]'); return Array.isArray(rows) ? rows.slice(-8) : []; }
    catch (_) { return []; }
  }
  function rememberDiagnostic(action, error) {
    if (!['visit','events','presence'].includes(action)) return;
    const status = Number(error?.status) || null;
    const code = `${action}_${status ? 'http' : 'network'}_error`;
    const rows = readDiagnostics();
    const path = pagePath();
    const key = `${code}|${path}`;
    const existing = rows.find(row => `${row.error_code}|${row.page_path}` === key);
    if (existing) { existing.http_status = status; existing.last_seen = Date.now(); }
    else rows.push({ id: uuid(), error_code: code, page_path: path, http_status: status, last_seen: Date.now() });
    try { localStorage.setItem(DIAGNOSTICS_KEY, JSON.stringify(rows.slice(-8))); } catch (_) {}
  }
  async function flushPendingDiagnostics() {
    if (diagnosticsFlushing) return;
    const rows = readDiagnostics();
    if (!rows.length) return;
    diagnosticsFlushing = true;
    try {
      const response = await fetch(TRACK_URL, {
        method: 'POST', mode: 'cors', credentials: 'omit', keepalive: true,
        headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ site_key: siteKey, action: 'diagnostics', diagnostics: rows.map(row => ({
          error_code: row.error_code, page_path: row.page_path, http_status: row.http_status
        })) })
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.success) {
        const sent = new Set(rows.map(row => row.id));
        const remaining = readDiagnostics().filter(row => !sent.has(row.id));
        try { localStorage.setItem(DIAGNOSTICS_KEY, JSON.stringify(remaining)); } catch (_) {}
      }
    } catch (_) { /* Keep diagnostics locally until a later successful request. */ }
    finally { diagnosticsFlushing = false; }
  }
  async function rawPost(payload, keepalive = false) {
    const controller = new AbortController();
    const timeout = keepalive ? null : setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(TRACK_URL, {
        method: 'POST', mode: 'cors', credentials: 'omit', keepalive,
        headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ site_key: siteKey, ...payload }),
        signal: controller.signal
      });
      let result = null;
      try { result = await response.json(); } catch (_) {}
      if (!response.ok || !result?.success) {
        const error = new Error(result?.error || `NEXORA returned ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return result;
    } finally { if (timeout) clearTimeout(timeout); }
  }
  async function post(payload, keepalive = false) {
    const retryable = !keepalive && ['visit','events','presence'].includes(payload.action);
    const maxAttempts = retryable ? 2 : 1;
    let lastError = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const result = await rawPost(payload, keepalive);
        if (payload.action !== 'diagnostics') void flushPendingDiagnostics();
        return result;
      } catch (error) {
        lastError = error;
        if (attempt + 1 >= maxAttempts || (error?.status && error.status < 500 && error.status !== 429)) break;
        await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }
    rememberDiagnostic(payload.action, lastError);
    throw lastError || new Error('NEXORA request failed');
  }
  function campaignData() {
    const query = new URLSearchParams(location.search || '');
    const aliases = {
      gclid: ['gclid'], gbraid: ['gbraid'], wbraid: ['wbraid'],
      utm_source: ['utm_source'], utm_medium: ['utm_medium'],
      utm_campaign: ['utm_campaign'], utm_term: ['utm_term'], utm_content: ['utm_content'],
      campaign_id: ['campaignid', 'gad_campaignid', 'campaign_id'],
      ad_group_id: ['adgroupid', 'ad_group_id'],
      ad_keyword: ['keyword', 'ad_keyword'],
      ad_match_type: ['matchtype', 'ad_match_type'],
      ad_creative_id: ['creative', 'ad_creative_id'],
      ad_device: ['device', 'ad_device'],
      ad_network: ['network', 'ad_network'],
      ad_placement: ['placement', 'ad_placement'],
      ad_target_id: ['targetid', 'ad_target_id'],
      ad_feed_item_id: ['feeditemid', 'ad_feed_item_id'],
      ad_extension_id: ['extensionid', 'ad_extension_id'],
      search_term_match_type: ['search_term_matchtype', 'search_term_match_type'],
      ad_source: ['gad_source', 'ad_source']
    };
    const limits = {
      utm_source: 200, utm_medium: 200, utm_campaign: 200, utm_term: 250, utm_content: 200,
      ad_keyword: 250, ad_placement: 250
    };
    const incoming = {};
    for (const [field, names] of Object.entries(aliases)) {
      for (const name of names) {
        const value = query.get(name);
        if (value && value.trim()) {
          incoming[field] = value.trim().slice(0, limits[field] || 500);
          break;
        }
      }
    }

    let saved = {};
    try {
      const raw = localStorage.getItem(SHARED_ATTRIBUTION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.values && typeof parsed.values === 'object' &&
          Date.now() - Number(parsed.captured_at || 0) <= ATTRIBUTION_TTL_MS) {
        saved = parsed.values;
      }
    } catch (_) { /* Attribution is optional; never block the visit when storage is unavailable. */ }

    // A fresh campaign URL replaces stale campaign data. Pages without campaign
    // parameters reuse the most recent known touch for same-domain path tracking.
    const hasFreshCampaign = Object.keys(incoming).length > 0;
    const result = hasFreshCampaign ? { ...incoming } : { ...saved };
    if (result.gclid || result.gbraid || result.wbraid) result.ad_source = result.ad_source || 'google_ads';
    if (hasFreshCampaign) {
      try { localStorage.setItem(SHARED_ATTRIBUTION_KEY, JSON.stringify({ captured_at: Date.now(), values: result })); } catch (_) {}
    }
    return result;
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
    if (eventQueue.length > 100) eventQueue = eventQueue.slice(-100);
    persistEventQueue();
    if (eventQueue.length >= 10) void flushEvents();
    else if (!flushTimer) flushTimer = setTimeout(() => { flushTimer = null; void flushEvents(); }, 1400);
  }
  async function flushEvents(keepalive = false) {
    if (eventFlushPromise) {
      await eventFlushPromise;
      if (keepalive && eventQueue.length) return flushEvents(true);
      return;
    }
    if (!eventQueue.length) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;

    eventFlushPromise = (async () => {
      const failedBatches = [];
      const maxBatches = keepalive ? 7 : 1; // API accepts 15 events per request; queue is capped at 100.
      for (let index = 0; index < maxBatches && eventQueue.length; index += 1) {
        const batch = eventQueue.splice(0, 15);
        persistEventQueue();
        try {
          await post({ action: 'events', events: batch }, keepalive);
        } catch (error) {
          failedBatches.push(batch);
          console.debug('[NEXORA] Event batch was not accepted.', error?.message || error);
          break;
        }
      }
      if (failedBatches.length) eventQueue = failedBatches.flat().concat(eventQueue).slice(0, 100);
      persistEventQueue();
    })();

    try { await eventFlushPromise; }
    finally { eventFlushPromise = null; }
    if (eventQueue.length && !keepalive && !flushTimer) {
      flushTimer = setTimeout(() => { flushTimer = null; void flushEvents(); }, 1000);
    }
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
        action: 'visit', client_visit_id: CLIENT_VISIT_ID, visitor_id: ids.visitor_id, session_id: ids.session_id,
        page_path: pagePath(), referrer: document.referrer || null,
        ...deviceInfo(), ...campaignData()
      });
      if (result.replay_enabled === true) loadReplay(true);
      if (eventQueue.length) void flushEvents();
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
  document.addEventListener('error', (event) => {
    const target = event.target;
    const src = target && (target.src || target.href) ? String(target.src || target.href) : '';
    if (src && src.startsWith(location.origin) && /\/nexora\/assets\//i.test(new URL(src, location.href).pathname)) {
      const rows = readDiagnostics();
      const key = `asset_load_error|${pagePath()}`;
      if (!rows.some(row => `${row.error_code}|${row.page_path}` === key)) {
        rows.push({ id: uuid(), error_code: 'asset_load_error', page_path: pagePath(), http_status: null, last_seen: Date.now() });
        try { localStorage.setItem(DIAGNOSTICS_KEY, JSON.stringify(rows.slice(-8))); } catch (_) {}
      }
      void flushPendingDiagnostics();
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
      const elapsedMs = Math.min(30000, Math.max(0, now - lastEngagementAt));
      const creditedMs = Math.min(elapsedMs, Math.max(0, 3600000 - engagedMs));
      if (creditedMs > 0) {
        engagedMs += creditedMs;
        // Store an interval delta, not a cumulative total: analytics sum event values.
        eventRow('page_engagement', { engagement_ms: creditedMs });
      }
    }
    lastEngagementAt = now;
    if (document.visibilityState === 'visible') post({ action: 'presence', visitor_id: ids.visitor_id, session_id: ids.session_id, page_path: pagePath(), ...deviceInfo() }).catch(() => {});
  }, 30000);
  window.addEventListener('online', () => { void flushPendingDiagnostics(); void flushEvents(); });
  window.addEventListener('pagehide', () => { persistEventQueue(); void flushEvents(true); }, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flushEvents(true); });

  void start();
})();
