'use strict';
const assert = require('node:assert/strict');
const intelligence = require('../nexora/assets/js/visitor-intelligence.js');

function event(event_name, session_id, seconds, extra = {}) {
  return {
    event_name,
    session_id,
    created_at: new Date(Date.UTC(2026, 11, 31, 0, 0, seconds)).toISOString(),
    ...extra
  };
}

function profile(overrides = {}) {
  return { visit_count: 5, session_count: 4, total_engagement_ms: 0, ...overrides };
}

// A missing event feed must never be interpreted as a safe/low-risk visitor.
{
  const result = intelligence.evaluate({ profile: profile(), events: [], trackingAvailable: false });
  assert.equal(result.risk, null);
  assert.equal(result.lead, null);
  assert.equal(result.riskLabel, 'غير متاح');
  assert.equal(result.trackingAvailable, false);
}

// Repeated phone taps in one session count as one intent-bearing session and do not create risk.
{
  const events = [
    event('phone_click', 's1', 1), event('phone_click', 's1', 2),
    event('phone_click', 's1', 3), event('page_view', 's1', 4, { page_path: '/' })
  ];
  const result = intelligence.evaluate({ profile: profile(), events, trackingAvailable: true });
  assert.equal(result.phone, 3);
  assert.equal(result.phoneSessions, 1);
  assert.equal(result.risk, 0);
  assert.equal(result.lead, 22); // 14 for the single contact-intent session + 8 for repeated site visits.
  const oneTap = intelligence.evaluate({ profile: profile(), events: [events[0], events[3]], trackingAvailable: true });
  assert.equal(oneTap.lead, result.lead); // extra taps in the same session add no extra intent points.
}

// Repeat visits without suspicious actions must not be labeled as fraud.
{
  const events = [
    event('page_view', 's1', 1, { page_path: '/' }),
    event('page_view', 's2', 2, { page_path: '/services' }),
    event('page_view', 's3', 3, { page_path: '/contact' })
  ];
  const result = intelligence.evaluate({ profile: profile(), events, trackingAvailable: true });
  assert.equal(result.risk, 0);
  assert.equal(result.riskLabel, 'لا توجد إشارات قوية مرصودة');
}

// An isolated burst is a review signal, not an urgent/automatic block.
{
  const events = Array.from({ length: 18 }, (_, index) =>
    event('button_click', 's1', 10 + index % 7, { target_key: `button-${index}` })
  );
  const result = intelligence.evaluate({ profile: profile(), events, trackingAvailable: true });
  assert.ok(result.risk >= 35 && result.risk < 80, `unexpected single-family risk ${result.risk}`);
  assert.notEqual(result.riskLabel, 'أولوية مراجعة عاجلة');
}

// A repetitive form-only loop is clamped below urgent review because the two counters are correlated.
{
  const events = Array.from({ length: 6 }, (_, index) =>
    event('lead_form_submit_attempt', 's1', 5 + index, { target_key: 'leadForm' })
  );
  const result = intelligence.evaluate({ profile: profile(), events, trackingAvailable: true });
  assert.ok(result.risk < 80, `form-only loop should not be urgent, got ${result.risk}`);
}

// A high score requires a combination of independent behavioral patterns.
{
  const events = [];
  for (let i = 0; i < 18; i += 1) events.push(event('button_click', 's1', 5 + (i % 6), { target_key: `b-${i}` }));
  for (let i = 0; i < 6; i += 1) events.push(event('lead_form_submit_attempt', 's1', 20 + i, { target_key: 'leadForm' }));
  const result = intelligence.evaluate({ profile: profile(), events, trackingAvailable: true });
  assert.ok(result.risk >= 80, `expected urgent review, got ${result.risk}`);
  assert.equal(result.riskLabel, 'أولوية مراجعة عاجلة');
}

// Legacy iframe load events do not increase lead score or count as confirmed conversions.
{
  const events = Array.from({ length: 5 }, (_, i) => event('lead_form_response_received', 's1', i + 1));
  const result = intelligence.evaluate({ profile: profile(), events, trackingAvailable: true });
  assert.equal(result.lead, 8); // baseline points for repeated visits only; iframe responses add zero.
  assert.equal(result.responses, 5);
  assert.ok(result.leadReasons.some(reason => reason.includes('غير مؤكدة')));
}

// Insufficient data yields NULL scores rather than a false green/safe score.
{
  const events = [event('phone_click', 's1', 1)];
  const result = intelligence.evaluate({ profile: { visit_count: 1, session_count: 1 }, events, trackingAvailable: true });
  assert.equal(result.coverage, 'منخفضة');
  assert.equal(result.risk, null);
  assert.equal(result.lead, null);
  assert.equal(result.riskLabel, 'بيانات غير كافية');
}

console.log(`NEXORA Visitor Intelligence ${intelligence.VERSION}: 8 tests passed.`);
