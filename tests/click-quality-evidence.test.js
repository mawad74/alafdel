'use strict';
const assert = require('node:assert/strict');
require('../nexora/assets/js/click-quality-evidence.js');
const api = globalThis.NEXORA_CLICK_QUALITY;
assert.ok(api, 'Click Quality helper must expose its API');

const headers = api.headersForTimeZone('Asia/Riyadh');
const expectedCore = [
  'Timestamp (Asia/Riyadh)','GCLID','IP Address','IP Blocked At','Delay After Block',
  'Campaign ID','Keyword','Duration (sec)','Clicks','IP Country','IP City',
  'Browser Timezone','Device / Browser','Suspicion Score',
  'Classification (Google Review)','Forensic Details'
];
assert.deepEqual(headers.slice(0,16), expectedCore, 'First 16 CSV columns must match the provided export model exactly');
assert.deepEqual(headers.slice(16,19), ['GBRAID','WBRAID','Landing Page Path']);
assert.equal(api.normalizePath('https://example.com/offer/?utm_source=ads#top'), '/offer');
assert.equal(api.formatDelay(14000), '+14s');
assert.equal(api.maskIp('197.38.113.206'), '197.38.113.x');
assert.equal(api.dateInZone('2026-12-31T00:00:00Z','Asia/Riyadh'), '2026-12-31 03:00:00');

const visits = [
  {id:'v1',session_id:'s1',ip_address:'197.38.113.206',created_at:'2026-12-31T12:00:00Z',gclid:'gclid-one',campaign_id:'c1',ad_keyword:'كشف تسربات المياه',country:'Egypt',city:'Sohag',timezone:'Africa/Cairo',device_type:'iPhone',operating_system:'iOS',browser:'Safari',risk_score:92,is_bot:false,landing_path:'/offer'},
  {id:'v2',session_id:'s2',ip_address:'197.38.113.206',created_at:'2026-12-31T12:05:00Z',gclid:'gclid-two',campaign_id:'c1',ad_keyword:'كشف تسربات المياه',country:'Egypt',city:'Sohag',timezone:'Africa/Cairo',device_type:'iPhone',operating_system:'iOS',browser:'Safari',risk_score:26,is_bot:false,landing_path:'/offer'}
];
const auditRows = [{ip_address:'197.38.113.206',scope_type:'ACCOUNT',action_type:'EXCLUDE',created_at:'2026-12-31T11:59:46Z'}];
const eventRows = [
  {session_id:'s1',page_path:'/offer?utm_source=google',event_name:'phone_click',engagement_ms:4000},
  {session_id:'s1',page_path:'/offer',event_name:'lead_form_submit_attempt',engagement_ms:5000},
  {session_id:'s1',page_path:'/offer',event_name:'lead_form_response_received',engagement_ms:5500}
];
const replayRows = [{session_id:'s1',page_path:'/offer',duration_ms:8200}];
const built = api.buildEvidenceRows({
  visits, auditRows, eventRows, replayRows, eventsAvailable:true,
  timeZone:'Asia/Riyadh', includeFullIp:false,
  isPaid:r=>!!r.gclid
});
assert.equal(built.rows.length, 2);
const rowOne = built.rows.find(row=>row[1]==='gclid-one');
assert.equal(rowOne.length, headers.length);
assert.equal(rowOne[2], '197.38.113.x', 'IP must be masked by default');
assert.equal(rowOne[4], '+14s', 'Delay should retain the human-readable evidence interval');
assert.equal(rowOne[7], '8', 'Duration should use replay/engagement telemetry');
assert.equal(rowOne[8], 1, 'Clicks column must count tracked site interaction events, not ad clicks');
assert.match(rowOne[14], /^NEXORA Evidence:/);
assert.doesNotMatch(rowOne[14], /confirmed invalid|Google confirmed/i);
assert.match(rowOne[15], /does not establish Google's propagation time/i);
assert.match(rowOne[15], /do not prove VPN use/i);
assert.match(rowOne[19], /not a Google invalid-click determination/i);
assert.match(rowOne[21], /not Google Ads click count/i);


// Repeated patterns are described as NEXORA profile signals, never as a confirmed Google decision.
const repeated = api.buildEvidenceRows({visits,eventRows:[],replayRows:[],auditRows:[],eventsAvailable:false,timeZone:'Asia/Riyadh',isPaid:r=>!!r.gclid});
assert.match(repeated.rows[0][14], /^NEXORA Evidence: Rapid Repeat Pattern/);
assert.match(repeated.rows[1][14], /^NEXORA Evidence: Rapid Repeat Pattern/);

// An account-level EXCLUDE remains active even if the campaign scope was later removed.
const scoped = api.buildEvidenceRows({visits:[{...visits[0],created_at:'2026-12-31T12:10:00Z'}],auditRows:[
  {ip_address:'197.38.113.206',scope_type:'ACCOUNT',action_type:'EXCLUDE',created_at:'2026-12-31T11:59:00Z'},
  {ip_address:'197.38.113.206',scope_type:'CAMPAIGN',campaign_id:'c1',action_type:'REMOVE',created_at:'2026-12-31T12:01:00Z'}
],timeZone:'Asia/Riyadh',isPaid:r=>!!r.gclid});
assert.notEqual(scoped.rows[0][3], '-', 'Campaign removal must not cancel account-level exclusion');

const braided = api.buildEvidenceRows({visits:[{...visits[0],gclid:null,gbraid:'gbraid-test',wbraid:'wbraid-test'}],timeZone:'Asia/Riyadh',isPaid:r=>!!(r.gclid||r.gbraid||r.wbraid)});
assert.equal(braided.rows[0][16], 'gbraid-test');
assert.equal(braided.rows[0][17], 'wbraid-test');
assert.equal(braided.rows[0][18], '/offer');
assert.match(braided.rows[0][22], /Not available/);

const full = api.buildEvidenceRows({visits:[visits[0]],auditRows,eventRows,replayRows,timeZone:'Asia/Riyadh',includeFullIp:true,isPaid:r=>!!r.gclid});
assert.equal(full.rows[0][2], '197.38.113.206', 'Full IP must only appear after explicit opt-in');

const removed = api.buildEvidenceRows({visits:[{...visits[0],created_at:'2026-12-31T12:02:00Z'}],auditRows:[...auditRows,{ip_address:'197.38.113.206',scope_type:'ACCOUNT',action_type:'REMOVE',created_at:'2026-12-31T12:00:30Z'}],timeZone:'Asia/Riyadh',isPaid:r=>!!r.gclid});
assert.equal(removed.rows[0][3], '-', 'A later REMOVE must not create an active exclusion for this visit');

const csv = api.toCsv({headers:['Delay After Block','User Text'],rows:[['+14s','=HYPERLINK("https://bad.example")']]});
assert.match(csv, /"\+14s"/);
assert.match(csv, /"'=HYPERLINK\(""https:\/\/bad\.example""\)"/);

console.log('Click Quality evidence test suite passed (30 assertions).');
