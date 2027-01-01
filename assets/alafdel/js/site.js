document.getElementById("year").textContent =
      new Date().getFullYear();

    (function () {
      const form = document.getElementById("leadForm");
      const status = document.getElementById("leadStatus");
      const submitButton = document.getElementById("leadSubmit");
      const responseFrame = document.getElementById("leadResponseFrame");

      const nameInput = document.getElementById("leadName");
      const phoneInput = document.getElementById("leadPhone");
      const neighborhoodInput = document.getElementById("leadNeighborhood");
      const notesInput = document.getElementById("leadNotes");

      // Save GCLID for Google Ads attribution.
      const params = new URLSearchParams(window.location.search);
      const incomingGclid = params.get("gclid");

      if (incomingGclid) {
        sessionStorage.setItem("alafdal_gclid", incomingGclid);
      }

      document.getElementById("leadGclid").value =
        sessionStorage.getItem("alafdal_gclid") || "";

      let waitingForResponse = false;
      let responseTimer = null;
      let frameLoadedBeforeSubmit = false;

      function showError(message) {
        status.textContent = message;
        status.className = "lead-status error";
      }

      function normalizeSaudiPhone(value) {
        let phone = value.trim();

        if (!/^[0-9+\s()\-]+$/.test(phone)) {
          return "";
        }

        phone = phone.replace(/[\s()\-]/g, "");

        // Local format: 05XXXXXXXX
        if (/^05(?:0|[3-9])\d{7}$/.test(phone)) {
          return "966" + phone.substring(1);
        }

        // International format: +9665XXXXXXXX
        if (/^\+9665(?:0|[3-9])\d{7}$/.test(phone)) {
          return phone.substring(1);
        }

        // International format without plus.
        if (/^9665(?:0|[3-9])\d{7}$/.test(phone)) {
          return phone;
        }

        return "";
      }

      function validName(value) {
        const name = value.trim().replace(/\s+/g, " ");

        if (name.length < 2 || name.length > 60) {
          return false;
        }

        const pattern =
          /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u;

        return pattern.test(name);
      }

      function validNeighborhood(value) {
        const neighborhood = value.trim().replace(/\s+/g, " ");

        if (neighborhood.length < 2 || neighborhood.length > 100) {
          return false;
        }

        const pattern =
          /^[\p{L}\p{M}\p{N}]+(?:[ '\u2019\-،,.\/][\p{L}\p{M}\p{N}]+)*$/u;

        return pattern.test(neighborhood);
      }

      function validNotes(value) {
        const notes = value.trim();

        if (notes.length > 500) {
          return false;
        }

        if (/<[^>]*>/i.test(notes)) {
          return false;
        }

        const suspiciousPatterns = [
          /javascript\s*:/i,
          /vbscript\s*:/i,
          /data\s*:\s*text\/html/i,
          /https?:\/\//i,
          /www\./i,
          /<script/i,
          /<\/script/i,
          /onerror\s*=/i,
          /onload\s*=/i,
          /eval\s*\(/i
        ];

        return !suspiciousPatterns.some(pattern => pattern.test(notes));
      }

      // Validate phone when the visitor leaves the field.
      phoneInput.addEventListener("blur", function () {
        if (!phoneInput.value.trim()) return;

        const normalized = normalizeSaudiPhone(phoneInput.value);

        if (!normalized) {
          phoneInput.setCustomValidity(
            "يرجى إدخال رقم جوال سعودي صحيح."
          );
        } else {
          phoneInput.setCustomValidity("");
        }
      });

      phoneInput.addEventListener("input", function () {
        phoneInput.setCustomValidity("");
      });

      form.addEventListener("submit", function (event) {
        status.textContent = "";
        status.className = "lead-status";

        // Validate name.
        if (!validName(nameInput.value)) {
          event.preventDefault();
          showError("يرجى كتابة اسم صحيح باستخدام الحروف فقط.");
          nameInput.focus();
          return;
        }

        // Validate Saudi phone.
        const normalizedPhone =
          normalizeSaudiPhone(phoneInput.value);

        if (!normalizedPhone) {
          event.preventDefault();
          showError(
            "رقم الجوال غير صحيح. يرجى إدخال رقم جوال سعودي يبدأ بـ 05 أو +9665."
          );
          phoneInput.focus();
          return;
        }

        // Send normalized phone to the server.
        phoneInput.value = normalizedPhone;

        // Validate neighborhood.
        if (!validNeighborhood(neighborhoodInput.value)) {
          event.preventDefault();
          showError("يرجى كتابة اسم الحي بشكل صحيح.");
          neighborhoodInput.focus();
          return;
        }

        // Validate additional notes.
        if (!validNotes(notesInput.value)) {
          event.preventDefault();
          showError(
            "التفاصيل تحتوي على رموز أو روابط غير مسموح بها. يرجى كتابة وصف عادي للمشكلة."
          );
          notesInput.focus();
          return;
        }

        // Check Turnstile.
        const token = form.querySelector(
          '[name="cf-turnstile-response"]'
        );

        if (!token || !token.value) {
          event.preventDefault();
          showError("يرجى إكمال التحقق الأمني أولاً.");
          return;
        }

        if (!form.reportValidity()) {
          event.preventDefault();
          return;
        }

        waitingForResponse = true;
        frameLoadedBeforeSubmit = false;

        submitButton.disabled = true;
        submitButton.textContent = "جارٍ إرسال الطلب...";

        status.textContent =
          "جارٍ إرسال طلبك، برجاء الانتظار.";

        responseTimer = setTimeout(function () {
          if (!waitingForResponse) return;

          waitingForResponse = false;

          submitButton.disabled = false;
          submitButton.textContent = "إرسال طلب الخدمة";

          showError(
            "تعذر تأكيد استلام الطلب. يرجى المحاولة مرة أخرى أو الاتصال بنا على 0596600434."
          );

          if (window.turnstile) {
            window.turnstile.reset();
          }

        }, 20000);
      });

      responseFrame.addEventListener("load", function () {
        if (!waitingForResponse) return;

        if (frameLoadedBeforeSubmit) return;

        frameLoadedBeforeSubmit = true;

        waitingForResponse = false;
        clearTimeout(responseTimer);

        submitButton.disabled = false;
        submitButton.textContent = "إرسال طلب الخدمة";

        status.className = "lead-status";

        // The existing form handler treats the iframe load as its acknowledgement.
        // Record only that the response frame loaded; this is not proof of a completed sale.
        window.dispatchEvent(new CustomEvent("nexora:lead-form-response-received"));

        // Display the designed confirmation message.
        status.innerHTML = `
          <div class="success-message">
            <div class="success-icon">✓</div>

            <h3>تم إرسال طلبك بنجاح!</h3>

            <p>شكرًا لثقتك في شركة الأفضل.</p>

            <p>
              استلمنا طلبك، وسيقوم فريقنا بالتواصل معك
              في أقرب وقت ممكن لتأكيد التفاصيل وتحديد الخدمة المناسبة.
            </p>

            <small>شركة الأفضل — المدينة المنورة</small>
          </div>
        `;

        if (window.turnstile) {
          window.turnstile.reset();
        }

        form.reset();

        document.getElementById("leadGclid").value =
          sessionStorage.getItem("alafdal_gclid") || "";

        status.scrollIntoView({
          behavior:"smooth",
          block:"center"
        });
      });

    })();

;/* Next original inline script */
(function () {
      "use strict";

      const TRACKING_URL =
        "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-visitor";
      // This is a public/publishable key. Never place a Supabase secret or service-role key in the page.
      const SUPABASE_PUBLISHABLE_KEY =
        "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";

      const VISITOR_KEY = "alafdal_visitor_id_v2";
      const SESSION_KEY = "alafdal_tracking_session_v2";
      const SESSION_TIMEOUT_MS = 30 * 60 * 1000;

      function safeGet(storage, key) {
        try { return storage.getItem(key); } catch (_) { return null; }
      }

      function safeSet(storage, key, value) {
        try { storage.setItem(key, value); return true; } catch (_) { return false; }
      }

      function safeRemove(storage, key) {
        try { storage.removeItem(key); } catch (_) {}
      }

      function makeId(prefix) {
        const value = window.crypto && typeof window.crypto.randomUUID === "function"
          ? window.crypto.randomUUID()
          : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
              const r = Math.random() * 16 | 0;
              const v = c === "x" ? r : (r & 0x3 | 0x8);
              return v.toString(16);
            });
        return prefix + "_" + value;
      }

      function makeUuidV4() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
        return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
          const r = Math.random() * 16 | 0;
          return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
        });
      }
      const CLIENT_VISIT_ID = makeUuidV4();

      function validId(value) {
        return typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
      }

      function readVisitorCookie() {
        try {
          const part = document.cookie.split(";").map(value => value.trim()).find(value => value.startsWith("nexora_visitor_v1="));
          return part ? decodeURIComponent(part.slice("nexora_visitor_v1=".length)) : null;
        } catch (_) { return null; }
      }
      function writeVisitorCookie(visitorId) {
        try {
          document.cookie = "nexora_visitor_v1=" + encodeURIComponent(visitorId) + "; Path=/; Max-Age=31536000; SameSite=Lax; Secure";
        } catch (_) {}
      }
      // First-party pseudonymous browser-profile ID. Cookie fallback improves
      // continuity when localStorage is unavailable; it is not a MAC address,
      // physical-device serial, or verified real-world identity.
      function getOrCreateVisitorId() {
        let visitorId = null;
        try { visitorId = window.localStorage.getItem(VISITOR_KEY); } catch (_) {}
        if (!validId(visitorId)) {
          const cookieId = readVisitorCookie();
          visitorId = validId(cookieId) ? cookieId : makeId("visitor");
          try { window.localStorage.setItem(VISITOR_KEY, visitorId); } catch (_) {}
        }
        writeVisitorCookie(visitorId);
        return visitorId;
      }

      function readSession() {
        const raw = safeGet(localStorage, SESSION_KEY);
        if (!raw) return null;
        try {
          const value = JSON.parse(raw);
          if (!value || !validId(value.id) || !Number.isFinite(value.lastActivity)) return null;
          return value;
        } catch (_) {
          return null;
        }
      }

      let currentSessionId = null;
      let lastSessionWrite = 0;

      function startOrResumeSession() {
        const now = Date.now();
        const saved = readSession();
        if (saved && now - saved.lastActivity <= SESSION_TIMEOUT_MS) {
          currentSessionId = saved.id;
        } else {
          currentSessionId = makeId("session");
        }
        safeSet(localStorage, SESSION_KEY, JSON.stringify({
          id: currentSessionId,
          lastActivity: now
        }));
        lastSessionWrite = now;
        return currentSessionId;
      }

      // Refresh session activity while the visitor interacts with the page.
      function recordActivity() {
        if (Date.now() - lastSessionWrite < 10000) return;
        const now = Date.now();
        const saved = readSession();
        if (!saved || now - saved.lastActivity > SESSION_TIMEOUT_MS) {
          currentSessionId = makeId("session");
        } else {
          currentSessionId = saved.id;
        }
        safeSet(localStorage, SESSION_KEY, JSON.stringify({
          id: currentSessionId,
          lastActivity: now
        }));
        lastSessionWrite = now;
      }

      function getDeviceInfo() {
        const ua = navigator.userAgent || "";
        let deviceType = "desktop";
        if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) {
          deviceType = "tablet";
        } else if (/Mobi|Android|iPhone|iPod|Windows Phone/i.test(ua)) {
          deviceType = "mobile";
        }

        let os = "Unknown";
        let match;
        if ((match = ua.match(/Android\s([0-9.]+)/i))) {
          os = "Android " + match[1];
        } else if ((match = ua.match(/(?:iPhone OS|CPU OS)\s([0-9_]+)/i))) {
          os = "iOS " + match[1].replace(/_/g, ".");
        } else if ((match = ua.match(/Windows NT\s([0-9.]+)/i))) {
          const versions = {"10.0":"10/11", "6.3":"8.1", "6.2":"8", "6.1":"7"};
          os = "Windows " + (versions[match[1]] || match[1]);
        } else if ((match = ua.match(/Mac OS X\s([0-9_]+)/i))) {
          os = "macOS " + match[1].replace(/_/g, ".");
        } else if (/Linux/i.test(ua)) {
          os = "Linux";
        }

        let browser = "Unknown browser";
        if ((match = ua.match(/EdgA?\/([0-9.]+)/))) {
          browser = "Microsoft Edge " + match[1];
        } else if ((match = ua.match(/OPR\/([0-9.]+)/))) {
          browser = "Opera " + match[1];
        } else if ((match = ua.match(/SamsungBrowser\/([0-9.]+)/))) {
          browser = "Samsung Internet " + match[1];
        } else if ((match = ua.match(/CriOS\/([0-9.]+)/))) {
          browser = "Chrome iOS " + match[1];
        } else if ((match = ua.match(/FxiOS\/([0-9.]+)/))) {
          browser = "Firefox iOS " + match[1];
        } else if ((match = ua.match(/Chrome\/([0-9.]+)/))) {
          browser = "Chrome " + match[1];
        } else if ((match = ua.match(/Firefox\/([0-9.]+)/))) {
          browser = "Firefox " + match[1];
        } else if ((match = ua.match(/Version\/([0-9.]+).*Safari/))) {
          browser = "Safari " + match[1];
        }

        return {
          device_type: deviceType,
          operating_system: os.slice(0, 80),
          browser: browser.slice(0, 500)
        };
      }

      const ATTRIBUTION_KEY = "alafdal_attribution_v9";
      const ATTRIBUTION_PARAMS = {
        gclid: "gclid", gbraid: "gbraid", wbraid: "wbraid",
        utm_source: "utm_source", utm_medium: "utm_medium", utm_campaign: "utm_campaign",
        utm_term: "utm_term", utm_content: "utm_content",
        campaignid: "campaign_id", gad_campaignid: "campaign_id", adgroupid: "ad_group_id", gad_source: "ad_source",
        keyword: "ad_keyword", matchtype: "ad_match_type", creative: "ad_creative_id",
        device: "ad_device", network: "ad_network", placement: "ad_placement",
        targetid: "ad_target_id", feeditemid: "ad_feed_item_id", extensionid: "ad_extension_id",
        search_term_matchtype: "search_term_match_type"
      };

      function captureAttribution(params, sessionId) {
        let saved = {};
        try { saved = JSON.parse(safeGet(sessionStorage, ATTRIBUTION_KEY) || "{}"); }
        catch (_) { saved = {}; }
        if (!saved || saved.session_id !== sessionId) saved = { session_id: sessionId };
        Object.entries(ATTRIBUTION_PARAMS).forEach(function ([param, field]) {
          const value = params.get(param);
          if (value) saved[field] = value.slice(0, field === "ad_keyword" || field === "utm_term" ? 250 : 500);
        });
        // Preserve the explicit campaign ID if both Google parameter spellings exist.
        if (params.get("campaignid")) saved.campaign_id = params.get("campaignid").slice(0, 80);
        try { safeSet(sessionStorage, ATTRIBUTION_KEY, JSON.stringify(saved)); } catch (_) {}
        // Compatibility with the existing lead form's GCLID field.
        if (saved.gclid) safeSet(sessionStorage, "alafdal_gclid", saved.gclid);
        if (saved.gbraid) safeSet(sessionStorage, "alafdal_gbraid", saved.gbraid);
        if (saved.wbraid) safeSet(sessionStorage, "alafdal_wbraid", saved.wbraid);
        return saved;
      }

      function getReferrerOrigin() {
        try { return document.referrer ? new URL(document.referrer).origin : ""; }
        catch (_) { return ""; }
      }

      function sendTrafficSource(attribution, referrer) {
        if (attribution.gclid || attribution.gbraid || attribution.wbraid) return "google_ads";
        if (attribution.utm_source) return "utm";
        if (!referrer) return "direct_or_unknown";
        try {
          const host = new URL(referrer).hostname.toLowerCase();
          if (host === "google.com" || host.endsWith(".google.com") || host.endsWith(".google.sa") || host.endsWith(".google.co.uk")) return "google_referral";
        } catch (_) {}
        return "referral";
      }

      async function sendPageView() {
        const visitorId = getOrCreateVisitorId();
        const sessionId = startOrResumeSession();
        const params = new URLSearchParams(window.location.search);
        const attribution = captureAttribution(params, sessionId);
        const device = getDeviceInfo();
        const referrer = getReferrerOrigin();
        const currentPath = window.location.origin + (window.location.pathname || "/");
        const payload = {
          client_visit_id: CLIENT_VISIT_ID,
          visitor_id: visitorId,
          session_id: sessionId,
          device_type: device.device_type,
          operating_system: device.operating_system,
          browser: device.browser,
          page_url: currentPath,
          referrer: referrer,
          landing_path: window.location.pathname || "/",
          traffic_source: sendTrafficSource(attribution, referrer),
          ad_source: attribution.ad_source || "",
          gclid: attribution.gclid || "",
          gbraid: attribution.gbraid || "",
          wbraid: attribution.wbraid || "",
          utm_source: attribution.utm_source || "",
          utm_medium: attribution.utm_medium || "",
          utm_campaign: attribution.utm_campaign || "",
          utm_term: attribution.utm_term || "",
          utm_content: attribution.utm_content || "",
          campaign_id: attribution.campaign_id || "",
          ad_group_id: attribution.ad_group_id || "",
          ad_keyword: attribution.ad_keyword || "",
          ad_match_type: attribution.ad_match_type || "",
          ad_creative_id: attribution.ad_creative_id || "",
          ad_device: attribution.ad_device || "",
          ad_network: attribution.ad_network || "",
          ad_placement: attribution.ad_placement || "",
          ad_target_id: attribution.ad_target_id || "",
          ad_feed_item_id: attribution.ad_feed_item_id || "",
          ad_extension_id: attribution.ad_extension_id || "",
          search_term_match_type: attribution.search_term_match_type || ""
        };

        let lastError = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const response = await fetch(TRACKING_URL, {
              method: "POST", mode: "cors", credentials: "omit", keepalive: true,
              headers: { "apikey": SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            const result = await response.json().catch(() => null);
            if (!response.ok || result?.success !== true) {
              const error = new Error(result?.error || `HTTP ${response.status}`);
              error.status = response.status;
              throw error;
            }
            window.dispatchEvent(new CustomEvent("nexora:visit-recording-result", { detail: { success: true } }));
            return;
          } catch (error) {
            lastError = error;
            const status = Number(error?.status) || 0;
            if (attempt >= 2 || (status > 0 && status < 500 && status !== 429)) break;
            await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
          }
        }
        console.warn("NEXORA visit was not accepted:", lastError?.status || "network", lastError?.message || "tracking request failed");
        window.dispatchEvent(new CustomEvent("nexora:visit-recording-result", { detail: { success: false, status: lastError?.status || null } }));
      }

      ["pointerdown", "keydown", "scroll", "touchstart", "focus"].forEach(function (eventName) {
        window.addEventListener(eventName, recordActivity, {passive: true});
      });
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) recordActivity();
      });

      // Records a page view; the visitor ID persists across visits, sessions expire after 30 idle minutes.
      sendPageView();
    })();

;/* Next original inline script */
/* Visitor behavior events: clicks, navigation, scroll depth and active-page time. */
(function () {
  "use strict";

  const EVENT_URL = "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-event";
  const PRESENCE_URL = "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/track-presence";
  // Public/publishable key only. Never place a service-role or secret key in browser code.
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
  const VISITOR_KEY = "alafdal_visitor_id_v2";
  const SESSION_KEY = "alafdal_tracking_session_v2";
  const MAX_BATCH = 10;
  const FLUSH_INTERVAL_MS = 5000;
  const queue = [];
  let flushing = false;
  let flushPromise = null;
  let maxScrollPercent = 0;
  let engagedMs = 0;
  let visibleSince = document.visibilityState === "visible" ? performance.now() : null;

  function readIdentity() {
    try {
      let visitorId = null;
      try { visitorId = window.localStorage.getItem(VISITOR_KEY); } catch (_) {}
      if (!visitorId) {
        const part = document.cookie.split(";").map(value => value.trim()).find(value => value.startsWith("nexora_visitor_v1="));
        if (part) visitorId = decodeURIComponent(part.slice("nexora_visitor_v1=".length));
      }
      const rawSession = window.localStorage.getItem(SESSION_KEY);
      const session = rawSession ? JSON.parse(rawSession) : null;
      if (!visitorId || !session || !session.id) return null;
      return { visitor_id: visitorId, session_id: session.id };
    } catch (_) {
      return null;
    }
  }

  function uuidV4() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      const r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  function enqueue(eventName, details) {
    const identity = readIdentity();
    if (!identity) return;

    const event = Object.assign({
      client_event_id: uuidV4(),
      visitor_id: identity.visitor_id,
      session_id: identity.session_id,
      event_name: eventName,
      page_path: window.location.pathname || "/"
    }, details || {});

    // Never collect form values, names, phone numbers, free text or full query strings.
    queue.push(event);
    if (queue.length >= MAX_BATCH) flush(false);
  }

  // Build one event record for high-priority conversions (phone / WhatsApp).
  // This helper is also used by the immediate-send path below.
  function createEvent(eventName, details) {
    const identity = readIdentity();
    if (!identity) return null;

    return Object.assign({
      client_event_id: uuidV4(),
      visitor_id: identity.visitor_id,
      session_id: identity.session_id,
      event_name: eventName,
      page_path: window.location.pathname || "/"
    }, details || {});
  }


  function safeTargetLabel(element) {
    if (!element) return null;
    const raw = element.getAttribute("data-analytics-label") || element.getAttribute("aria-label") || element.getAttribute("title") || element.innerText || element.textContent || "";
    const cleaned = String(raw).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
      .replace(/\+?\d[\d\s().-]{6,}\d/g, "[number]").replace(/\s+/g, " ").trim().slice(0, 100);
    return cleaned || null;
  }
  function safeTargetKey(element) {
    if (!element) return null;
    const value = element.getAttribute("data-analytics-id") || element.id || "";
    return /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/.test(value) ? value : null;
  }

  async function flush(keepalive) {
    if (queue.length === 0) {
      if (flushPromise) await flushPromise;
      return;
    }
    if (flushing) {
      if (flushPromise) await flushPromise;
      // A pagehide/visibility flush may arrive while an earlier batch is in
      // flight. Drain the remaining queue after that request settles instead
      // of returning and silently losing the short-session tail events.
      if (queue.length) return flush(keepalive);
      return;
    }
    const identity = readIdentity();
    if (!identity) return;

    flushing = true;
    flushPromise = (async function () {
      while (queue.length) {
        const batch = queue.splice(0, MAX_BATCH);
        try {
          const response = await fetch(EVENT_URL, {
            method: "POST",
            mode: "cors",
            credentials: "omit",
            keepalive: Boolean(keepalive),
            headers: {
              "apikey": SUPABASE_PUBLISHABLE_KEY,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              visitor_id: identity.visitor_id,
              session_id: identity.session_id,
              events: batch
            })
          });
          let payload = null;
          try { payload = await response.clone().json(); } catch (_) {}
          if (!response.ok || (payload && payload.success === false)) {
            queue.unshift.apply(queue, batch);
            while (queue.length > 30) queue.pop();
            console.warn("Visitor event batch was not accepted:", response.status, payload?.error || "");
            break;
          }
        } catch (error) {
          queue.unshift.apply(queue, batch);
          while (queue.length > 30) queue.pop();
          console.warn("Visitor event batch request failed; retained for retry:", error?.message || error);
          break;
        }
      }
    })();
    try { await flushPromise; }
    finally { flushing = false; flushPromise = null; }
  }

  // Lightweight live-presence heartbeat; runs only while the page is visible.
  // It stores the current page/session, not screen contents or keystrokes.
  let presenceInFlight = false;
  async function sendPresence() {
    if (document.visibilityState !== "visible" || presenceInFlight) return;
    const identity = readIdentity();
    if (!identity) return;
    presenceInFlight = true;
    const ua = navigator.userAgent || "";
    let deviceType = /iPad|Tablet|PlayBook|Silk/i.test(ua) ? "tablet" : (/Mobi|Android|iPhone|iPod|Windows Phone/i.test(ua) ? "mobile" : "desktop");
    let operatingSystem = /Android/i.test(ua) ? "Android" : (/iPhone|iPad|iPod/i.test(ua) ? "iOS" : (/Windows/i.test(ua) ? "Windows" : (/Mac OS X|Macintosh/i.test(ua) ? "macOS" : (/Linux/i.test(ua) ? "Linux" : "Unknown"))));
    let browser = /Edg\//.test(ua) ? "Edge" : (/OPR\//.test(ua) ? "Opera" : (/Chrome\//.test(ua) ? "Chrome" : (/Firefox\//.test(ua) ? "Firefox" : (/Safari\//.test(ua) ? "Safari" : "Unknown"))));
    try {
      const response = await fetch(PRESENCE_URL, {
        method: "POST", mode: "cors", credentials: "omit", keepalive: true,
        headers: { "apikey": SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          visitor_id: identity.visitor_id,
          session_id: identity.session_id,
          page_path: window.location.pathname || "/",
          device_type: deviceType,
          operating_system: operatingSystem,
          browser: browser
        })
      });
      if (!response.ok) console.warn("Visitor presence was not accepted:", response.status);
    } catch (error) {
      console.warn("Visitor presence request failed:", error);
    } finally {
      presenceInFlight = false;
    }
  }

  // Acknowledge the existing cross-origin lead-form response callback.
  // The recorded event means the response iframe loaded; it is not a verified sale.
  window.addEventListener("nexora:lead-form-response-received", function () {
    enqueue("lead_form_response_received", {
      target_type: "form",
      target_label: "استجابة نموذج طلب الخدمة",
      target_key: "leadForm"
    });
    flush(true);
  });

  // Page view detail complements the visit row stored by track-visitor.
  enqueue("page_view");
  sendPresence();
  window.setInterval(sendPresence, 30000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") sendPresence();
  });

  // Resolve marked conversion links and ordinary anchors, including nested icons.
  function findAnchor(event) {
    const path = typeof event.composedPath === "function" ? event.composedPath() : [];
    for (const node of path) {
      if (!(node instanceof Element)) continue;
      const match = node.closest("[data-track-click], a[href]");
      if (match) return match;
    }
    const target = event.target;
    const element = target instanceof Element ? target : target && target.parentElement;
    return element && element.closest
      ? element.closest("[data-track-click], a[href]")
      : null;
  }

  function classifyConversion(anchor) {
    const explicit = (anchor.getAttribute("data-track-click") || "").toLowerCase();
    const rawHref = (anchor.getAttribute("href") || "").trim();
    if (explicit === "phone" || /^tel:/i.test(rawHref)) {
      return { event_name: "phone_click", target_type: "phone" };
    }
    if (explicit === "whatsapp" || /^whatsapp:/i.test(rawHref)) {
      return { event_name: "whatsapp_click", target_type: "whatsapp" };
    }
    let destination;
    try { destination = new URL(rawHref, window.location.href); }
    catch (_) { return null; }
    const host = destination.hostname.toLowerCase();
    const isWhatsApp = host === "wa.me" || host.endsWith(".wa.me") ||
      host === "whatsapp.com" || host.endsWith(".whatsapp.com");
    return isWhatsApp
      ? { event_name: "whatsapp_click", target_type: "whatsapp" }
      : null;
  }

  // Conversion-intent clicks are sent immediately. Capture at window level so
  // page scripts that handle bubbling clicks cannot swallow the analytics event.
  function sendCriticalClick(event, anchor, eventName, targetType) {
    const record = createEvent(eventName, { target_type: targetType, target_label: safeTargetLabel(anchor), target_key: safeTargetKey(anchor) });
    if (!record) {
      console.warn("[Visitor tracking] No visitor/session identity; click was not queued.");
      return false;
    }

    const href = anchor.href || anchor.getAttribute("href");
    const target = (anchor.getAttribute("target") || "").toLowerCase();
    const modifiedClick = event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || anchor.hasAttribute("download") ||
      (target && target !== "_self");

    const request = fetch(EVENT_URL, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      keepalive: true,
      headers: {
        "apikey": SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        visitor_id: record.visitor_id,
        session_id: record.session_id,
        events: [record]
      })
    }).then(async function (response) {
      let payload = null;
      try { payload = await response.clone().json(); } catch (_) {}
      if (!response.ok || !payload || payload.success !== true || Number(payload.accepted) < 1) {
        console.warn("[Visitor tracking] Click event not accepted:", eventName, response.status, payload);
      } else {
        console.info("[Visitor tracking] Click event saved:", eventName, payload.accepted);
      }
      return response.ok && payload && payload.success === true && Number(payload.accepted) > 0;
    }).catch(function (error) {
      console.warn("[Visitor tracking] Click event request failed:", eventName, error);
      return false;
    });

    // Modified clicks/new tabs retain normal browser behavior; keepalive continues the request.
    if (modifiedClick) return true;

    // For normal clicks, wait briefly for the event response, then open the requested destination.
    event.preventDefault();
    let navigated = false;
    function continueToDestination() {
      if (navigated) return;
      navigated = true;
      window.location.assign(href);
    }
    Promise.race([
      request,
      new Promise(function (resolve) { window.setTimeout(resolve, 700); })
    ]).finally(continueToDestination);
    return true;
  }

  let conversionClickHandled = false;
  window.addEventListener("click", function (event) {
    if (conversionClickHandled) return;
    const anchor = findAnchor(event);
    if (!anchor) return;

    const conversion = classifyConversion(anchor);
    if (conversion) {
      conversionClickHandled = true;
      window.setTimeout(function () { conversionClickHandled = false; }, 0);
      sendCriticalClick(event, anchor, conversion.event_name, conversion.target_type);
      return;
    }

    const rawHref = (anchor.getAttribute("href") || "").trim();
    let destination;
    try { destination = new URL(rawHref, window.location.href); }
    catch (_) { return; }

    if (destination.origin === window.location.origin) {
      if (destination.hash) {
        enqueue("section_navigation", {
          target_type: "section",
          target_path: destination.hash,
          target_label: safeTargetLabel(anchor),
          target_key: safeTargetKey(anchor)
        });
      } else if (destination.pathname !== window.location.pathname) {
        enqueue("internal_link_click", {
          target_type: "internal",
          target_path: destination.pathname,
          target_label: safeTargetLabel(anchor),
          target_key: safeTargetKey(anchor)
        });
      }
    } else if (destination.protocol === "http:" || destination.protocol === "https:") {
      enqueue("external_link_click", { target_type: "external", target_label: safeTargetLabel(anchor), target_key: safeTargetKey(anchor) });
    }
  }, true);

  // Record non-submit button actions by their safe visible/accessibility label only.
  // Never collect form values, typed text, email addresses, or phone numbers.
  window.addEventListener("click", function (event) {
    const target = event.target instanceof Element ? event.target : event.target && event.target.parentElement;
    const control = target && target.closest ? target.closest("button, [role=button], input[type=button]") : null;
    if (!control || control.closest("a[href]") || control.matches("button[type=submit], input[type=submit]")) return;
    enqueue("button_click", {
      target_type: "button",
      target_label: safeTargetLabel(control),
      target_key: safeTargetKey(control)
    });
  }, true);

  // Count a valid form submission attempt only; no form field values are collected.
  const leadForm = document.getElementById("leadForm");
  if (leadForm) {
    leadForm.addEventListener("submit", function (event) {
      if (!event.defaultPrevented) {
        enqueue("lead_form_submit_attempt", {
          target_type: "form",
          target_label: safeTargetLabel(event.submitter),
          target_key: safeTargetKey(event.submitter)
        });
      }
    });
  }

  // Record each scroll milestone once per page.
  const scrollMilestones = [25, 50, 75, 90, 100];
  let scrollScheduled = false;
  window.addEventListener("scroll", function () {
    if (scrollScheduled) return;
    scrollScheduled = true;
    window.setTimeout(function () {
      scrollScheduled = false;
      const doc = document.documentElement;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      if (maxScroll <= 0) return;
      const percent = Math.min(100, Math.round((window.scrollY / maxScroll) * 100));
      scrollMilestones.forEach(function (milestone) {
        if (percent >= milestone && maxScrollPercent < milestone) {
          enqueue("scroll_depth", {
            target_type: null,
            scroll_percent: milestone
          });
        }
      });
      if (percent > maxScrollPercent) maxScrollPercent = percent;
    }, 150);
  }, { passive: true });

  // Count only time while the page is visible; send each segment once.
  // This is engagement duration, not a screen recording.
  let engagementAlreadySentMs = 0;
  function commitVisibleTime() {
    if (visibleSince !== null) {
      engagedMs += Math.max(0, performance.now() - visibleSince);
      visibleSince = null;
    }
    const delta = Math.max(0, Math.round(engagedMs - engagementAlreadySentMs));
    if (delta >= 1000) {
      enqueue("page_engagement", {
        engagement_ms: Math.min(3600000, delta)
      });
      engagementAlreadySentMs = engagedMs;
    }
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") {
      commitVisibleTime();
      flush(true);
    } else if (visibleSince === null) {
      visibleSince = performance.now();
    }
  });

  window.addEventListener("pagehide", function () {
    commitVisibleTime();
    flush(true);
  });

  window.setInterval(function () { flush(false); }, FLUSH_INTERVAL_MS);
})();
