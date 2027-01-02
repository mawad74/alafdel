'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const html = read('nexora/dashboard.html');
const js = read('nexora/assets/js/dashboard.js');
const engineSource = read('nexora/assets/js/visitor-intelligence.js');
const css = read('nexora/assets/css/dashboard.css');
const schema = fs.existsSync(path.join(root, 'schema.sql')) ? read('schema.sql') : '';

const engineTag = html.indexOf('assets/js/visitor-intelligence.js');
const dashboardTag = html.indexOf('assets/js/dashboard.js');
assert.ok(engineTag >= 0 && dashboardTag > engineTag, 'The v4 engine must load before dashboard.js');
assert.match(js, /AI_REVIEW_VERSION = 'rules-v4\.0'/);
assert.match(js, /assessment\.dataAdequate/);
assert.match(js, /lead_score:assessment\.trackingAvailable&&assessment\.dataAdequate\?assessment\.lead:null/);
assert.match(js, /item\.assessment\.trackingAvailable&&item\.assessment\.dataAdequate&&item\.assessment\.risk!==null/);
assert.match(html, /قواعد الإصدار الرابع/);
assert.match(html, /استجابات النماذج/);
assert.match(html, /استجابات النموذج/);
assert.match(js, /ai-score-unavailable/);
assert.match(js, /class=\\?"count\\?"/);

// The engine is intentionally pure: the dashboard provides already-scoped events.
assert.doesNotMatch(engineSource, /fetch\s*\(|\.from\s*\(|supabase|localStorage|sessionStorage/);
assert.doesNotMatch(engineSource, /blockVisitor|excludeIp|applyIpExclusion/);

// Historical iframe events are diagnostic only and cannot become lead-score points.
const intelligence = require('../nexora/assets/js/visitor-intelligence.js');
const now = new Date().toISOString();
const diagnostic = intelligence.evaluate({
  profile: { visit_count: 5, session_count: 4 }, trackingAvailable: true,
  events: Array.from({ length: 5 }, (_, index) => ({
    event_name: 'lead_form_response_received', session_id: `s${index}`, created_at: now
  }))
});
assert.equal(diagnostic.responses, 5);
assert.equal(diagnostic.lead, 0); // no contact intent; iframe responses add zero lead points.

// Rules v4 remains unchanged. The uploaded website ZIP omitted historical
// migration source files; only the live-applied competitor migrations are packaged.
assert.equal(fs.existsSync(path.join(root, 'supabase/migrations/20270102065358_nexora_competitor_intelligence.sql')), true);
assert.equal(fs.existsSync(path.join(root, 'supabase/migrations/20270102065730_nexora_competitor_rls_initplan_optimization.sql')), true);
assert.equal(fs.existsSync(path.join(root, 'supabase/migrations/20270102070250_nexora_competitor_api_mutation_guard.sql')), true);
assert.equal(fs.existsSync(path.join(root, 'supabase/data.sql')), false);
assert.equal(fs.existsSync(path.join(root, 'supabase/schema.snapshot.sql')), true);

console.log('NEXORA Core Integrity: 10 checks passed.');
