/* NEXORA Visitor Intelligence — explainable rules engine (rules-v3.0)
 * Pure scoring module: no network access, no storage writes, and no automated blocking.
 * The dashboard supplies only events already scoped to its active site and filters.
 */
(function attachNexoraIntelligence(root, factory) {
  const api = factory();
  if (root) root.NEXORA_INTELLIGENCE = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis, function createNexoraIntelligence() {
  'use strict';

  const VERSION = 'rules-v3.0';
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

    // Intent uses distinct sessions, not click volume, so repeated taps in one
    // visit do not masquerade as multiple independent leads.
    if (phoneSessions > 0) {
      lead += Math.min(2, phoneSessions) * 14;
      leadReasons.push(`${phoneSessions} جلسة تضمنت ضغط اتصال؛ هذا اهتمام وليس مكالمة مؤكدة`);
    }
    if (whatsappSessions > 0) {
      lead += Math.min(2, whatsappSessions) * 16;
      leadReasons.push(`${whatsappSessions} جلسة تضمنت فتح واتساب؛ هذا لا يثبت إرسال رسالة`);
    }
    if (formSessions > 0) {
      lead += Math.min(2, formSessions) * 12;
      leadReasons.push(`${formSessions} جلسة تضمنت محاولة إرسال نموذج`);
    }
    if (engagement >= 300_000) {
      lead += 12;
      leadReasons.push('وقت تفاعل نشط مسجل يتجاوز 5 دقائق');
    } else if (engagement >= 120_000) {
      lead += 8;
      leadReasons.push('وقت تفاعل نشط مسجل يتجاوز دقيقتين');
    } else if (engagement >= 45_000) {
      lead += 5;
      leadReasons.push('وقت تفاعل نشط مسجل يتجاوز 45 ثانية');
    }
    if (visits >= 4) {
      lead += 8;
      leadReasons.push('عاد لزيارة الموقع عدة مرات');
    } else if (visits >= 2) {
      lead += 4;
      leadReasons.push('عاد لزيارة الموقع');
    }
    if (uniquePages >= 5 || pageEvents.length >= 5) {
      lead += 8;
      leadReasons.push('استكشف عدة صفحات');
    } else if (uniquePages >= 3 || pageEvents.length >= 3) {
      lead += 5;
      leadReasons.push('شاهد أكثر من صفحة');
    }
    if (scrolls >= 4) {
      lead += 5;
      leadReasons.push('تفاعل مع عدة مستويات من الصفحة');
    } else if (scrolls >= 2) {
      lead += 3;
      leadReasons.push('تفاعل مع تمرير الصفحة');
    }

    // An iframe load is not an acknowledgement from Google Apps Script.
    // Historical response events remain visible as diagnostics but add zero score.
    if (responses > 0) {
      leadReasons.push(`${responses} استجابة iframe تاريخية غير مؤكدة؛ لم تُحتسب كنموذج محفوظ أو تحويل`);
    }

    const risk = dataAdequate ? riskAnalysis.score : null;
    const leadScore = dataAdequate ? Math.min(100, Math.round(lead)) : null;
    const riskLabel = !dataAdequate ? 'بيانات غير كافية'
      : risk >= 80 ? 'أولوية مراجعة عاجلة'
      : risk >= 65 ? 'مراجعة مرتفعة'
      : risk >= 35 ? 'تحت المراقبة'
      : 'لا توجد إشارات قوية مرصودة';
    const leadLabel = !dataAdequate ? 'بيانات غير كافية'
      : leadScore >= 65 ? 'اهتمام محتمل مرتفع'
      : leadScore >= 35 ? 'اهتمام متوسط'
      : 'اهتمام غير واضح';

    if (!riskAnalysis.reasons.length && dataAdequate) {
      riskAnalysis.reasons.push('لا توجد أنماط آلية قوية ضمن الأحداث المتاحة؛ هذا لا يثبت أن الزيارة بشرية.');
    }
    if (!leadReasons.length && dataAdequate) {
      leadReasons.push('لا توجد بعد إشارات اهتمام كافية ضمن البيانات المتاحة.');
    }
    if (!dataAdequate) {
      if (!eventCount) leadReasons.push('لا توجد أحداث تفاعل كافية لإصدار تقييم.');
      else leadReasons.push('اجمع مزيدًا من الأحداث والجلسات قبل الاعتماد على التقدير.');
    }

    return {
      version: VERSION, trackingAvailable: true, dataAdequate,
      risk, lead: leadScore, coverage, coverageScore,
      riskLabel, leadLabel,
      riskReasons: riskAnalysis.reasons,
      leadReasons,
      eventCount, phone, whatsapp, forms, responses,
      pageViews: pageEvents.length, uniquePages, scrolls,
      engagementMs: engagement,
      phoneSessions, whatsappSessions, formSessions,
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
