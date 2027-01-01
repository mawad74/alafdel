/* NEXORA Visitor Intelligence — explainable rules engine (rules-v4.0)
 * Pure scoring module: no network access, no storage writes, and no automated blocking.
 * The dashboard supplies only events already scoped to its active site and filters.
 */
(function attachNexoraIntelligence(root, factory) {
  const api = factory();
  if (root) root.NEXORA_INTELLIGENCE = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function createNexoraIntelligence() {
  'use strict';

  const VERSION = 'rules-v4.0';
  const ACTION_EVENTS = new Set(['button_click', 'lead_form_submit_attempt']);

  function number(value, fallback = 0) {
    const result = Number(value);
    return Number.isFinite(result) ? result : fallback;
  }

  function timestamp(event) {
    const value = event && event.created_at;
    if (value === null || value === undefined || value === '') return NaN;
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  function uniqueSessionCount(events, eventName) {
    const sessions = new Set();
    for (const event of events) {
      if (event.event_name !== eventName) continue;
      const sessionId = String(event.session_id || '').trim();
      if (sessionId) sessions.add(sessionId);
    }
    return sessions.size;
  }

  function maxWindowCount(values, windowMs) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    let left = 0;
    let maximum = 0;
    for (let right = 0; right < sorted.length; right += 1) {
      while (left < right && sorted[right] - sorted[left] > windowMs) left += 1;
      maximum = Math.max(maximum, right - left + 1);
    }
    return maximum;
  }

  function analyzeRisk(events) {
    const bySession = new Map();
    for (const event of events) {
      if (!ACTION_EVENTS.has(event.event_name)) continue;
      const sessionId = String(event.session_id || '').trim();
      const time = timestamp(event);
      if (!sessionId || !Number.isFinite(time)) continue;
      const list = bySession.get(sessionId) || [];
      list.push({ ...event, _time: time });
      bySession.set(sessionId, list);
    }

    let strongestBurst = 0;
    let strongestButtonBurst = 0;
    let strongestButtonRepeat = 0;
    let strongestRepeat = 0;
    let strongestFormBurst = 0;
    let sessionsWithBurst = 0;
    let sessionsWithFormBurst = 0;

    for (const list of bySession.values()) {
      const burst = maxWindowCount(list.map(item => item._time), 10_000);
      const buttonTimes = list.filter(item => item.event_name === 'button_click').map(item => item._time);
      strongestButtonBurst = Math.max(strongestButtonBurst, maxWindowCount(buttonTimes, 10_000));
      strongestBurst = Math.max(strongestBurst, burst);
      if (burst >= 12) sessionsWithBurst += 1;

      const formTimes = list
        .filter(item => item.event_name === 'lead_form_submit_attempt')
        .map(item => item._time);
      const formBurst = maxWindowCount(formTimes, 120_000);
      strongestFormBurst = Math.max(strongestFormBurst, formBurst);
      if (formBurst >= 3) sessionsWithFormBurst += 1;

      const byTarget = new Map();
      for (const item of list) {
        const target = String(item.target_key || item.target_path || item.target_label || '').trim();
        if (!target) continue;
        const key = `${item.event_name}|${target}`;
        const times = byTarget.get(key) || [];
        times.push(item._time);
        byTarget.set(key, times);
      }
      for (const [key, times] of byTarget.entries()) {
        const repeat = maxWindowCount(times, 90_000);
        strongestRepeat = Math.max(strongestRepeat, repeat);
        if (key.startsWith('button_click|')) strongestButtonRepeat = Math.max(strongestButtonRepeat, repeat);
      }
    }

    // Scores deliberately cap each signal family. One noisy pattern alone cannot
    // reach the urgent-review threshold, and none of these scores blocks a visitor.
    const signalScores = [];
    const reasons = [];
    if (strongestBurst >= 18) {
      signalScores.push(42);
      reasons.push(`كثافة إجراءات مرتفعة: ${strongestBurst} إجراءً خلال 10 ثوانٍ في جلسة واحدة`);
    } else if (strongestBurst >= 12) {
      signalScores.push(30);
      reasons.push(`تتابع سريع: ${strongestBurst} إجراءً خلال 10 ثوانٍ`);
    } else if (strongestBurst >= 9) {
      signalScores.push(16);
      reasons.push(`نشاط متقارب زمنيًا: ${strongestBurst} إجراءات خلال 10 ثوانٍ`);
    }

    if (strongestRepeat >= 8) {
      signalScores.push(40);
      reasons.push(`تكرار نفس الهدف ${strongestRepeat} مرات خلال 90 ثانية`);
    } else if (strongestRepeat >= 5) {
      signalScores.push(26);
      reasons.push(`تكرار ملحوظ لنفس الهدف ${strongestRepeat} مرات خلال 90 ثانية`);
    }

    if (strongestFormBurst >= 6) {
      signalScores.push(40);
      reasons.push(`محاولات نماذج متكررة جدًا: ${strongestFormBurst} خلال دقيقتين في جلسة واحدة`);
    } else if (strongestFormBurst >= 4) {
      signalScores.push(28);
      reasons.push(`محاولات نماذج متكررة: ${strongestFormBurst} خلال دقيقتين في جلسة واحدة`);
    } else if (strongestFormBurst >= 3) {
      signalScores.push(18);
      reasons.push(`ثلاث محاولات نموذج أو أكثر خلال دقيقتين في جلسة واحدة`);
    }

    const rawScore = Math.min(100, signalScores.reduce((sum, item) => sum + item, 0));
    // Urgent review requires at least two different evidence families, one of
    // which must be repeated form submission; a noisy button loop alone cannot
    // trigger the urgent label even if it also repeats the same target.
    const urgentCombination = strongestFormBurst >= 4 && (strongestButtonBurst >= 12 || strongestButtonRepeat >= 5);
    const score = rawScore >= 80 && !urgentCombination ? 79 : rawScore;
    return {
      score,
      reasons,
      signals: signalScores.length,
      strongestBurst,
      strongestButtonBurst,
      strongestButtonRepeat,
      strongestRepeat,
      strongestFormBurst,
      rawScore,
      urgentCombination,
      sessionsWithBurst,
      sessionsWithFormBurst,
      sessionCount: bySession.size
    };
  }

  function evaluate(input = {}) {
    const profile = input.profile || {};
    const events = Array.isArray(input.events) ? input.events : [];
    const trackingAvailable = input.trackingAvailable === true;
    const visits = Math.max(0, number(profile.visit_count));
    const sessions = Math.max(0, number(profile.session_count));
    const eventCount = events.length;
    const phone = events.filter(event => event.event_name === 'phone_click').length;
    const whatsapp = events.filter(event => event.event_name === 'whatsapp_click').length;
    const forms = events.filter(event => event.event_name === 'lead_form_submit_attempt').length;
    const responses = events.filter(event => event.event_name === 'lead_form_response_received').length;
    const pageEvents = events.filter(event => event.event_name === 'page_view');
    const scrolls = events.filter(event => event.event_name === 'scroll_depth').length;
    const engagementEvents = events.filter(event => event.event_name === 'page_engagement');
    const engagement = engagementEvents.length
      ? engagementEvents.reduce((sum, event) => sum + Math.max(0, number(event.engagement_ms || event.details?.engagement_ms)), 0)
      : Math.max(0, number(profile.total_engagement_ms));
    const uniquePages = new Set(pageEvents.map(event => String(event.page_path || '').trim()).filter(Boolean)).size;
    const phoneSessions = uniqueSessionCount(events, 'phone_click');
    const whatsappSessions = uniqueSessionCount(events, 'whatsapp_click');
    const formSessions = uniqueSessionCount(events, 'lead_form_submit_attempt');
    const contactIntentSessionsSet = new Set();
    for (const event of events) {
      if (!['phone_click', 'whatsapp_click'].includes(event.event_name)) continue;
      const sessionId = String(event.session_id || '').trim();
      if (sessionId) contactIntentSessionsSet.add(sessionId);
    }
    const contactIntentSessions = contactIntentSessionsSet.size;
    const coverageScore = Math.min(100,
      Math.min(visits, 5) * 6 +
      Math.min(sessions, 4) * 8 +
      Math.min(eventCount, 19) * 2
    );
    const coverage = coverageScore >= 65 ? 'جيدة' : coverageScore >= 30 ? 'متوسطة' : 'منخفضة';

    if (!trackingAvailable) {
      return {
        version: VERSION, trackingAvailable: false, dataAdequate: false,
        risk: null, lead: null, coverage, coverageScore,
        riskLabel: 'غير متاح', leadLabel: 'غير متاح',
        riskReasons: ['مصدر أحداث التفاعل غير متاح؛ لا يمكن حساب درجة موثوقة.'],
        leadReasons: ['لا يتم إصدار درجة اهتمام عند تعذر تحميل الأحداث.'],
        eventCount, phone, whatsapp, forms, responses, pageViews: pageEvents.length,
        uniquePages, scrolls, engagementMs: engagement,
        phoneSessions, whatsappSessions, formSessions,
        riskSignals: 0
      };
    }

    const riskAnalysis = analyzeRisk(events);
    const dataAdequate = coverageScore >= 30 && eventCount >= 2;
    let lead = 0;
    const leadReasons = [];

    // Phone and WhatsApp are separate contact-intent channels. A click is only
    // an intent signal; it never proves that a call connected or a message was sent.
    if (contactIntentSessions > 0) {
      lead = 55 + Math.min(2, Math.max(0, contactIntentSessions - 1)) * 15;
      if (phoneSessions > 0) {
        leadReasons.push(`${phoneSessions} جلسة تضمنت ضغطًا على رابط الاتصال؛ هذه نية اتصال وليست إثباتًا لمكالمة مكتملة`);
      }
      if (whatsappSessions > 0) {
        leadReasons.push(`${whatsappSessions} جلسة تضمنت فتح واتساب؛ هذه نية تواصل وليست إثباتًا لإرسال رسالة أو بدء محادثة`);
      }
      if (phoneSessions > 0 && whatsappSessions > 0) {
        lead += 8;
        leadReasons.push('استخدم الزائر قناتي الاتصال وواتساب؛ هذا يعزز إشارة النية ولا يؤكد نجاح التواصل');
      }
      if (formSessions > 0) {
        lead += 5;
        leadReasons.push(`${formSessions} جلسة تضمنت محاولة إرسال نموذج؛ لا يثبت ذلك حفظ الطلب`);
      }
      if (engagement >= 120_000) {
        lead += 5;
        leadReasons.push('تفاعل نشط مسجل لأكثر من دقيقتين مع وجود إشارة تواصل');
      }
      if (visits >= 2) {
        lead += 4;
        leadReasons.push('عاد إلى الموقع مرة أخرى بعد تسجيل نية التواصل');
      }
      if (uniquePages >= 3) {
        lead += 3;
        leadReasons.push('استكشف أكثر من صفحة بعد تسجيل نية التواصل');
      }
    } else {
      lead = 0;
      leadReasons.push('زيارة فقط — لم تُسجل إشارة ضغط على الاتصال أو واتساب؛ التصفح وحده لا يجعل الزائر عميلًا محتملًا.');
      if (formSessions > 0) leadReasons.push('تم تسجيل محاولة نموذج، لكنها تحتاج تأكيدًا ولا تُحتسب وحدها كعميل محتمل محفوظ.');
    }

    // An iframe load is not an acknowledgement from Google Apps Script.
    if (responses > 0) {
      leadReasons.push(`${responses} استجابة iframe تاريخية غير مؤكدة؛ لم تُحتسب كنموذج محفوظ أو تحويل`);
    }

    const risk = dataAdequate ? riskAnalysis.score : null;
    const leadScore = Math.min(100, Math.round(lead));
    const riskLabel = !dataAdequate ? 'بيانات غير كافية'
      : risk >= 80 ? 'أولوية مراجعة عاجلة'
      : risk >= 65 ? 'مراجعة مرتفعة'
      : risk >= 35 ? 'تحت المراقبة'
      : 'لا توجد إشارات قوية مرصودة';
    const leadLabel = !dataAdequate ? 'بيانات غير كافية'
      : contactIntentSessions === 0 ? (formSessions > 0 ? 'محاولة تواصل تحتاج تأكيدًا' : 'زيارة فقط — بدون نية تواصل')
      : phoneSessions > 0 && whatsappSessions > 0 ? 'عميل محتمل — نية اتصال وواتساب غير مؤكدة'
      : phoneSessions > 0 ? (leadScore >= 75 ? 'عميل محتمل — نية اتصال متكررة' : 'عميل محتمل — ضغط اتصال غير مؤكد')
      : 'عميل محتمل — نية تواصل عبر واتساب غير مؤكدة';

    if (!riskAnalysis.reasons.length && dataAdequate) {
      riskAnalysis.reasons.push('لا توجد أنماط آلية قوية ضمن الأحداث المتاحة؛ هذا لا يثبت أن الزيارة بشرية.');
    }
    if (!eventCount && phoneSessions === 0) {
      leadReasons.push('لا توجد أحداث تفاعل؛ تم الإبقاء على التصنيف زيارة فقط إلى أن يظهر حدث اتصال مسجل.');
    }
    if (!dataAdequate) {
      if (!eventCount) leadReasons.push('بيانات التفاعل محدودة؛ درجة الخطورة غير متاحة، لكن لا يوجد دليل اتصال مسجل.');
      else leadReasons.push('درجة الخطورة تحتاج بيانات أكثر؛ تصنيف نية الاتصال يعتمد فقط على حدث ضغط الاتصال.');
    }

    return {
      version: VERSION, trackingAvailable: true, dataAdequate,
      risk, lead: dataAdequate ? leadScore : null, coverage, coverageScore,
      riskLabel, leadLabel,
      riskReasons: riskAnalysis.reasons,
      leadReasons,
      eventCount, phone, whatsapp, forms, responses,
      pageViews: pageEvents.length, uniquePages, scrolls,
      engagementMs: engagement,
      phoneSessions, whatsappSessions, formSessions, contactIntentSessions,
      riskSignals: riskAnalysis.signals,
      riskDiagnostics: {
        strongestBurst: riskAnalysis.strongestBurst,
        strongestButtonBurst: riskAnalysis.strongestButtonBurst,
        strongestButtonRepeat: riskAnalysis.strongestButtonRepeat,
        strongestRepeat: riskAnalysis.strongestRepeat,
        strongestFormBurst: riskAnalysis.strongestFormBurst,
        rawScore: riskAnalysis.rawScore,
        urgentCombination: riskAnalysis.urgentCombination,
        sessionsWithBurst: riskAnalysis.sessionsWithBurst,
        sessionsWithFormBurst: riskAnalysis.sessionsWithFormBurst
      }
    };
  }

  return Object.freeze({ VERSION, evaluate });
});
