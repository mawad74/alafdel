/* NEXORA Click Quality evidence export helpers.
 * The classification is produced from NEXORA first-party telemetry; it is not Google's invalid-click decision.
 */
(function(root){
  'use strict';
  const CLICK_EVENTS = new Set([
    'phone_click','whatsapp_click','section_navigation','internal_link_click',
    'external_link_click','button_click'
  ]);
  const CORE_HEADERS = [
    'Timestamp ({timeZone})','GCLID','IP Address','IP Blocked At','Delay After Block',
    'Campaign ID','Keyword','Duration (sec)','Clicks','IP Country','IP City',
    'Browser Timezone','Device / Browser','Suspicion Score',
    'Classification (Google Review)','Forensic Details'
  ];
  const EXTRA_HEADERS = ['GBRAID','WBRAID','Landing Page Path','Classification Source','Exclusion Record Source','Clicks Source','Duration Source'];

  function normalizeIp(value){return String(value||'').trim().replace(/\/(32|128)$/,'');}
  function normalizePath(value){
    let path=String(value||'/').trim();
    if(!path)return '/';
    try{if(/^https?:\/\//i.test(path))path=new URL(path).pathname;}catch(_){}
    path=path.split('?')[0].split('#')[0]||'/';
    if(!path.startsWith('/'))path=`/${path}`;
    path=path.replace(/\/{2,}/g,'/');
    if(path.length>1)path=path.replace(/\/+$/,'');
    return path||'/';
  }
  function deviceKey(row){
    return [row?.device_type,row?.operating_system,row?.browser].map(v=>String(v||'').trim().toLowerCase()).join('|');
  }
  function sessionPathKey(sessionId,path){return `${String(sessionId||'')}|${normalizePath(path)}`;}
  function safeDate(value){const n=new Date(value||'').getTime();return Number.isFinite(n)?n:null;}
  function dateInZone(value,timeZone){
    const stamp=safeDate(value);if(stamp===null)return '';
    let formatter;
    try{formatter=new Intl.DateTimeFormat('en-GB',{timeZone:timeZone||'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});}
    catch(_){formatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});}
    const parts=formatter.formatToParts(new Date(stamp));
    const o=Object.fromEntries(parts.map(p=>[p.type,p.value]));
    return `${o.year}-${o.month}-${o.day} ${o.hour}:${o.minute}:${o.second}`;
  }
  function formatDelay(ms){
    if(!Number.isFinite(ms)||ms<0)return '-';
    if(ms<60000)return `+${Math.round(ms/1000)}s`;
    if(ms<3600000)return `+${(ms/60000).toFixed(1).replace(/\.0$/,'')}m`;
    return `+${(ms/3600000).toFixed(1).replace(/\.0$/,'')}h`;
  }
  function formatDuration(ms){
    if(!Number.isFinite(ms)||ms<0)return '';
    return String(Math.round(ms/1000));
  }
  function maskIp(value){
    const ip=normalizeIp(value);if(!ip)return '';
    if(ip.includes(':'))return ip.split(':').slice(0,4).join(':')+'::/64';
    const parts=ip.split('.');return parts.length===4?`${parts[0]}.${parts[1]}.${parts[2]}.x`:ip;
  }
  function latestByScope(rows){return rows.sort((a,b)=>(safeDate(b.created_at)||0)-(safeDate(a.created_at)||0))[0]||null;}
  function findActiveExclusion(visit,auditRows){
    const ip=normalizeIp(visit?.ip_address),visitTime=safeDate(visit?.created_at);
    if(!ip||visitTime===null)return null;
    const eligible=(auditRows||[]).filter(item=>normalizeIp(item.ip_address)===ip&&(safeDate(item.created_at)||Infinity)<=visitTime);
    const account=latestByScope(eligible.filter(item=>item.scope_type==='ACCOUNT'));
    const campaignId=String(visit.campaign_id||'');
    const campaign=campaignId?latestByScope(eligible.filter(item=>item.scope_type==='CAMPAIGN'&&String(item.campaign_id||'')===campaignId)):null;
    return [account,campaign].filter(item=>item?.action_type==='EXCLUDE')
      .sort((a,b)=>(safeDate(b.created_at)||0)-(safeDate(a.created_at)||0))[0]||null;
  }
  function aggregateSessionMetrics(visit,eventRows,replayRows,eventsAvailable){
    const key=sessionPathKey(visit.session_id,visit.landing_path||visit.page_url);
    const events=(eventRows||[]).filter(event=>sessionPathKey(event.session_id,event.page_path)===key);
    const replays=(replayRows||[]).filter(record=>sessionPathKey(record.session_id,record.page_path)===key);
    const clicks=events.filter(event=>CLICK_EVENTS.has(String(event.event_name||''))).length;
    const formAttempts=events.filter(event=>event.event_name==='lead_form_submit_attempt').length;
    const formResponses=events.filter(event=>event.event_name==='lead_form_response_received').length;
    const engagement=events.reduce((max,event)=>Math.max(max,Number(event.engagement_ms)||0),0);
    const replayDuration=replays.reduce((max,record)=>Math.max(max,Number(record.duration_ms)||0),0);
    const duration=replayDuration||engagement||null;
    return {
      clicks:eventsAvailable?clicks:'',duration_ms:duration,
      formAttempts,formResponses,hasEvents:eventsAvailable
    };
  }
  function maskSuspicionScore(row){
    const risk=Math.max(0,Math.min(100,Number(row?.risk_score)||0));
    return `${row?.is_bot===true?100:risk}%`;
  }
  function classify(visit,audit,peerStats,metrics,timeZone){
    const risk=Math.max(0,Math.min(100,Number(visit?.risk_score)||0));
    const duration=metrics.duration_ms;
    let classification='NEXORA Evidence: No Strong Anomaly Recorded';
    if(audit)classification='NEXORA Evidence: Post-Exclusion Visit (Audit Record)';
    else if(peerStats.rapidDistinctGclids>=2)classification='NEXORA Evidence: Rapid Repeat Pattern (Same IP / Device Profile)';
    else if(peerStats.distinctGclids>=2)classification='NEXORA Evidence: Repeated Ad-Attributed Visits (Same IP / Device Profile)';
    else if(visit?.is_bot===true||risk>=70)classification='NEXORA Evidence: High-Risk / Automated-Behavior Signal';
    else if(peerStats.ipVisits>1)classification='NEXORA Evidence: Repeated IP Activity';

    const details=[];
    const auditTime=audit?dateInZone(audit.created_at,timeZone):'';
    if(audit){
      const gap=(safeDate(visit.created_at)||0)-(safeDate(audit.created_at)||0);
      details.push(`IP exclusion record created at ${auditTime} (${audit.scope_type}${audit.campaign_id?`, campaign ${audit.campaign_id}`:''}).`);
      details.push(`Visit logged ${formatDelay(gap)} after the NEXORA exclusion record; this interval does not establish Google's propagation time.`);
    }
    if(peerStats.distinctGclids>1)details.push(`Distinct GCLIDs sharing this IP and device/browser profile in the selected period: ${peerStats.distinctGclids}.`);
    if(peerStats.rapidDistinctGclids>1)details.push(`At least ${peerStats.rapidDistinctGclids} distinct GCLIDs from the same IP/device profile were recorded within a 15-minute window.`);
    if(peerStats.ipVisits>1)details.push(`Visits sharing this IP in the selected scope: ${peerStats.ipVisits}.`);
    if(visit?.is_bot===true)details.push('NEXORA bot indicator is set for this visit.');
    if(risk>0)details.push(`NEXORA internal risk score: ${risk}/100; this is not a Google invalid-click score.`);
    if(duration!==null&&duration<=3000)details.push(`Observed active/replay duration: ${Math.round(duration/1000)} seconds (short-session signal only).`);
    if(metrics.clicks!==''&&metrics.clicks>0)details.push(`Recorded website interactions in this session/page: ${metrics.clicks}.`);
    if(metrics.formAttempts>metrics.formResponses)details.push('A form-submit attempt was recorded, but no lead-form response-confirmation event was recorded for this session/page.');
    const country=String(visit?.country||visit?.country_code||'').trim();
    const city=String(visit?.city||'').trim();
    const zone=String(visit?.timezone||'').trim();
    if(country||city||zone)details.push(`Context only — IP-derived location: ${[city,country].filter(Boolean).join(', ')||'unknown'}; browser-reported timezone: ${zone||'unknown'}. IP geolocation and browser timezone do not prove VPN use or invalid activity.`);
    if(zone&&timeZone&&zone!==timeZone)details.push(`Browser timezone differs from the Google Ads account timezone (${timeZone}); this is contextual information only.`);
    if(!details.length)details.push('No independent high-risk signal was identified in the available NEXORA first-party records.');
    return {classification,details:details.join(' ')};
  }
  function buildEvidenceRows(options){
    const visits=(options.visits||[]).filter(row=>options.isPaid?options.isPaid(row):!!(row.gclid||row.gbraid||row.wbraid||row.campaign_id));
    const auditRows=options.auditRows||[],events=options.eventRows||[],replays=options.replayRows||[];
    const tz=options.timeZone||'Asia/Riyadh',includeFullIp=options.includeFullIp===true;
    const ipGroups=new Map();
    for(const row of visits){
      const ip=normalizeIp(row.ip_address);if(!ip)continue;
      const group=ipGroups.get(ip)||[];group.push(row);ipGroups.set(ip,group);
    }
    const headers=CORE_HEADERS.map(h=>h.replace('{timeZone}',tz)).concat(EXTRA_HEADERS);
    const output=[];
    for(const row of visits.slice().sort((a,b)=>(safeDate(b.created_at)||0)-(safeDate(a.created_at)||0))){
      const audit=findActiveExclusion(row,auditRows);
      const ip=normalizeIp(row.ip_address),group=ipGroups.get(ip)||[];
      const sig=deviceKey(row);
      const sameProfile=group.filter(other=>deviceKey(other)===sig&&sig!=='');
      const distinctGclids=new Set(sameProfile.map(other=>String(other.gclid||'').trim()).filter(Boolean));
      const when=safeDate(row.created_at)||0;
      const rapidRows=sameProfile.filter(other=>{
        const delta=Math.abs((safeDate(other.created_at)||0)-when);
        return delta<=15*60*1000&&String(other.gclid||'').trim()!=='';
      });
      const rapidDistinctGclids=new Set(rapidRows.map(other=>String(other.gclid||'').trim()));
      const metrics=aggregateSessionMetrics(row,events,replays,options.eventsAvailable===true);
      const peerStats={ipVisits:group.length,distinctGclids:distinctGclids.size,rapidDistinctGclids:rapidDistinctGclids.size};
      const evidence=classify(row,audit,peerStats,metrics,tz);
      const blockGap=audit?when-(safeDate(audit.created_at)||when):null;
      const os=String(row.operating_system||row.device_type||'Unknown').trim();
      const browser=String(row.browser||'Unknown').trim();
      const deviceBrowser=`${os} / ${browser}`;
      const ipValue=includeFullIp?ip:maskIp(ip);
      const values=[
        dateInZone(row.created_at,tz),String(row.gclid||''),ipValue,
        audit?dateInZone(audit.created_at,tz):'-',audit?formatDelay(blockGap):'-',
        String(row.campaign_id||''),String(row.ad_keyword||''),
        metrics.duration_ms===null?'':formatDuration(metrics.duration_ms),
        metrics.clicks, String(row.country||'Unknown'),String(row.city||'Unknown'),
        String(row.timezone||'Unknown'),deviceBrowser,maskSuspicionScore(row),
        evidence.classification,evidence.details,
        String(row.gbraid||''),String(row.wbraid||''),normalizePath(row.landing_path||row.page_url),
        'NEXORA heuristic first-party signal; not a calibrated probability and not a Google invalid-click determination',
        audit?'NEXORA audit row saved after a successful Google Ads API exclusion response; timestamp is not a propagation measurement':'No matching NEXORA exclusion audit record',
        metrics.clicks===''?'Not available':'NEXORA website interaction events; not Google Ads click count',
        metrics.duration_ms===null?'Not available':'Session replay or page-engagement telemetry'
      ];
      output.push(values);
    }
    return {headers,rows:output,meta:{rowCount:output.length,timeZone:tz,includesFullIp:includeFullIp}};
  }
  function csvCell(value){
    let text=String(value??'');
    // Neutralize spreadsheet formula injection in user-controlled text fields.
    const isEvidenceDelay=/^\+\d+(?:\.\d+)?[smh]$/.test(text.trim());
    if(!isEvidenceDelay&&text.trim()!=='-'&&/^[\s\u0000-\u001f]*[=+\-@]/.test(text))text="'"+text;
    return `"${text.replace(/"/g,'""')}"`;
  }
  function toCsv(model){
    const lines=[model.headers,...model.rows].map(row=>row.map(csvCell).join(','));
    return '\uFEFF'+lines.join('\r\n');
  }
  const api=Object.freeze({headersForTimeZone:tz=>CORE_HEADERS.map(h=>h.replace('{timeZone}',tz||'Asia/Riyadh')).concat(EXTRA_HEADERS),buildEvidenceRows,toCsv,formatDelay,dateInZone,maskIp,normalizePath});
  root.NEXORA_CLICK_QUALITY=api;
})(typeof window!=='undefined'?window:globalThis);
