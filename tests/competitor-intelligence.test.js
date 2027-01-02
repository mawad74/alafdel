"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const html = read("nexora/dashboard.html");
const js = read("nexora/assets/js/dashboard.js");
const css = read("nexora/assets/css/competitor-intelligence.css");
const fn = read("supabase/functions/nexora-competitor-intelligence/index.ts");
const migration = read("supabase/migrations/20270102065358_nexora_competitor_intelligence.sql");
const guardMigration = read("supabase/migrations/20270102070250_nexora_competitor_api_mutation_guard.sql");
assert.match(html, /id="page-competitors"/);
assert.match(html, /data-page-link="competitors"/);
assert.match(html, /competitor-intelligence\.css/);
assert.match(js, /nexora-competitor-intelligence/);
assert.match(js, /parseCompetitorCsv/);
assert.match(js, /auction_insights_import/);
assert.match(js, /competitorSafeLink/);
assert.match(fn, /has_active_site_analytics_access/);
assert.match(fn, /has_site_role/);
assert.match(fn, /SUPABASE_PUBLISHABLE_KEY/);
assert.match(fn, /SUPABASE_SERVICE_ROLE_KEY/);
assert.doesNotMatch(fn, /SUPABASE_PUBLISHABLE_KEYS|SUPABASE_SECRET_KEYS/);
assert.match(read("supabase/config.toml"), /verify_jwt = true/);
assert.match(fn, /redirect:\s*"manual"/);
assert.match(fn, /resolveDns/);
assert.match(migration, /enable row level security/i);
assert.match(migration, /nexora_competitor_scans/);
assert.match(migration, /has_active_site_analytics_access/);
assert.match(guardMigration, /revoke insert, update, delete/i);
assert.match(css, /#page-competitors/);
assert.doesNotMatch(css, /:root\s*\{/i, "Competitor styles must stay scoped and not change global theme tokens");
assert.doesNotMatch(fn, /session_replay|track-visitor|google-ads-campaign-report|refresh_token|campaigns\?/i,
  "Competitor function must not access tracking tables, campaigns or OAuth tokens");
for (const tracker of [
  "nexora/assets/js/tracker.js", "nexora/assets/js/session-replay.js",
  "nexora/assets/js/theme.js", "nexora/assets/js/visitor-intelligence.js"
]) assert.ok(fs.existsSync(path.join(root, tracker)), `Expected protected file: ${tracker}`);
console.log("NEXORA Competitor Intelligence: 22 checks passed.");
