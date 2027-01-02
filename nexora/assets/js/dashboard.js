(() => {
  "use strict";
  const SUPABASE_URL = "https://pdyrubccrwjgybhjdtzn.supabase.co";
  const SITE_ID = new URLSearchParams(location.search).get('site_id') || '';
  const SITE_ID_IS_VALID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(SITE_ID);
  const PORTAL_URL = './portal.html';
  let activeSiteContext = null;
  let selectedGoogleAdsAccount = null;
  let workspaceGoogleAdsCustomers = [];
  let pendingGoogleAdsChangeRequest = null;
  let competitorRegistry = [];
  let selectedCompetitorId = '';
  let competitorWorkspaceLoaded = false;
  let competitorLoadPromise = null;
  let competitorAuctionFile = null;
  let competitorMapInstance = null;
  let competitorMapMarker = null;
  let competitorMapLoadPromise = null;
  let competitorSearches = [];
  let activeCompetitorSearch = null;
  let competitorSearchRunToken = 0;
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC";
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  const $ = id => document.getElementById(id);
  function localDateValue(date){
    const y=date.getFullYear(),m=String(date.getMonth()+1).padStart(2,'0'),d=String(date.getDate()).padStart(2,'0');
    return `${y}-${m}-${d}`;
  }
  function riyadhDateValue(date=new Date()){
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }
  function defaultDateRange(){
    const end=riyadhDateValue();
    const endDate=new Date(`${end}T00:00:00Z`);
    endDate.setUTCDate(endDate.getUTCDate()-29);
    return {from:endDate.toISOString().slice(0,10),to:end};
  }
  function setGlobalDateDefaults(){
    const range=defaultDateRange();
    const today=riyadhDateValue();
    if($('globalDateFrom')){$('globalDateFrom').max=today;if(!$('globalDateFrom').value)$('globalDateFrom').value=range.from;$('globalDateFrom').dispatchEvent(new Event('change',{bubbles:true}));}
    if($('globalDateTo')){$('globalDateTo').max=today;if(!$('globalDateTo').value)$('globalDateTo').value=range.to;$('globalDateTo').dispatchEvent(new Event('change',{bubbles:true}));}
    globalFilterApplied={from:$('globalDateFrom')?.value||range.from,to:$('globalDateTo')?.value||range.to};
    updateGlobalPeriodLabels();
  }
  function dateBoundIso(value,endOfDay=false){
    if(!value)return null;
    const suffix=endOfDay?'T23:59:59.999+03:00':'T00:00:00.000+03:00';
    const date=new Date(`${value}${suffix}`);
    return Number.isNaN(date.getTime())?null:date.toISOString();
  }
  function addGlobalDateFilter(query,column){
    const from=dateBoundIso(globalFilterApplied.from,false),to=dateBoundIso(globalFilterApplied.to,true);
    if(from)query=query.gte(column,from);
    if(to)query=query.lte(column,to);
    return query;
  }
  function dateMatchesGlobal(value){
    if(!value)return false;
    const stamp=new Date(value).getTime();if(!Number.isFinite(stamp))return false;
    const from=dateBoundIso(globalFilterApplied.from,false),to=dateBoundIso(globalFilterApplied.to,true);
    return (!from||stamp>=new Date(from).getTime())&&(!to||stamp<=new Date(to).getTime());
  }
  function globalRangeLabel(){
    const from=globalFilterApplied.from,to=globalFilterApplied.to;
    if(!from&&!to)return 'كل الفترات';
    const f=from?new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'short',year:'numeric'}).format(new Date(`${from}T12:00:00`)):'البداية';
    const t=to?new Intl.DateTimeFormat('ar-EG',{day:'numeric',month:'short',year:'numeric'}).format(new Date(`${to}T12:00:00`)):'اليوم';
    return `${f} — ${t}`;
  }
  function updateGlobalPeriodLabels(){
    const label=globalRangeLabel();
    if($('globalPeriodLabel'))$('globalPeriodLabel').textContent=label;
    if($('overviewPeriodLabel'))$('overviewPeriodLabel').textContent=label;
  }
  function setGlobalFilterError(message=''){
    const node=$('globalFilterError');if(!node)return;
    node.textContent=message;node.classList.toggle('show',!!message);
  }
  function updateGoogleAdsConnectionBadge(state){
    googleAdsConnectionState=state;
    const node=$('globalAdsConnectionBadge');if(!node)return;
    node.classList.toggle('connected',state==='connected');
    node.classList.toggle('disconnected',state==='disconnected');
    node.classList.toggle('error',state==='error');
    const label=state==='connected'?'Google Ads متصل':state==='disconnected'?'Google Ads غير متصل':state==='error'?'تعذر التحقق من Google Ads':'Google Ads: جارٍ التحقق';
    const copy=node.querySelector('span');if(copy)copy.textContent=label;
    if(typeof updateGoogleAdsOverview==='function')updateGoogleAdsOverview();
  }
  function updateGoogleAdsOverview(){
    const rows=lastGoogleAdsReport?.campaigns||[];
    const statusText=googleAdsConnectionState==='connected'?'متصل':googleAdsConnectionState==='disconnected'?'غير متصل':googleAdsConnectionState==='error'?'تعذر التحقق':'جارٍ التحقق';
    const statusNode=$('gadsOverviewConnectionStatus');
    if(statusNode)statusNode.textContent=statusText;
    const accountNode=$('gadsOverviewAccountId');if(accountNode)accountNode.textContent=selectedGoogleAdsAccount?.customer_id||'لم يتم ربط حساب';
    const pageAccountPill=$('googleAdsPageAccountPill');
    if(pageAccountPill){pageAccountPill.textContent=selectedGoogleAdsAccount?.customer_id?`الحساب المرتبط · ${selectedGoogleAdsAccount.customer_id}`:'لا يوجد حساب مرتبط';pageAccountPill.title=selectedGoogleAdsAccount?.descriptive_name||'';}
    const dot=$('gadsOverviewLiveDot');
    if(dot){dot.classList.toggle('connected',googleAdsConnectionState==='connected');dot.classList.toggle('disconnected',googleAdsConnectionState==='disconnected'||googleAdsConnectionState==='error');}
    if($('gadsOverviewCampaignCount'))$('gadsOverviewCampaignCount').textContent=lastGoogleAdsReport?reportNumber(rows.length):'—';
    if($('gadsOverviewActiveCount'))$('gadsOverviewActiveCount').textContent=lastGoogleAdsReport?reportNumber(rows.filter(row=>row.status==='ENABLED').length):'—';
    if($('gadsOverviewLastSync'))$('gadsOverviewLastSync').textContent=lastGoogleAdsReport?.synced_at?dateFmt(lastGoogleAdsReport.synced_at):'لم تتم المزامنة';
    const hint=$('gadsOverviewSelectionHint');
    if(hint)hint.textContent=selectedAdsCampaignId==='all'?'لم يتم اختيار حملة محددة. اختر حملة من الفلتر العام بالأعلى لعرض أدائها فقط.':`الحملة المحددة: ${selectedAdsCampaignName||selectedAdsCampaignId}. سيتم عرض مؤشرات هذه الحملة فقط.`;
  }
  function campaignOptionName(row){return String(row?.name||row?.campaign_name||row?.campaign_id||'').trim();}
  function campaignIdOf(row){return String(row?.campaign_id||'').trim();}
  function isCampaignAttributedVisit(visit){
    if(!visit)return false;
    const clickIds=[visit.gclid,visit.gbraid,visit.wbraid].some(value=>String(value||'').trim()!=='');
    const campaignTags=[visit.campaign_id,visit.utm_campaign].some(value=>String(value||'').trim()!=='');
    const adSource=String(visit.ad_source||'').trim().toLowerCase();
    const trafficSource=String(visit.traffic_source||'').trim().toLowerCase().replace(/[\s-]+/g,'_');
    const medium=String(visit.utm_medium||'').trim().toLowerCase().replace(/[\s-]+/g,'_');
    const paidMarkers=new Set(['google_ads','googleadwords','paid','paid_search','paid_social','cpc','ppc','display_ads','paid_display','retargeting','advertising']);
    return clickIds||campaignTags||!!adSource||paidMarkers.has(trafficSource)||paidMarkers.has(medium)||trafficSource.includes('google_ads')||trafficSource.includes('paid_');
  }
  function renderCampaignSelection(){
    const id=String(selectedAdsCampaignId||'all');
    const label=id==='all'?'كل الحملات':(selectedAdsCampaignName||id);
    const badge=$('globalCampaignSelection');
    if(badge)badge.textContent=id==='all'?'كل الحملات':`الحملة: ${label}`;
    if($('globalCampaignFilter')&&[...$('globalCampaignFilter').options].some(option=>option.value===id))$('globalCampaignFilter').value=id;
    if($('adsCampaignFilter')&&[...$('adsCampaignFilter').options].some(option=>option.value===id))$('adsCampaignFilter').value=id;
    document.querySelectorAll('#gadsCampaignRows .campaign-card[data-campaign-id]').forEach(row=>{
      const active=id!=='all'&&String(row.dataset.campaignId||'')===id;
      row.classList.toggle('selected',active);
      row.setAttribute('aria-pressed',String(active));
    });
    if(typeof updateGoogleAdsOverview==='function')updateGoogleAdsOverview();
  }
  function campaignMatchesId(value){
    if(selectedAdsCampaignId==='all')return true;
    let values=[];
    if(Array.isArray(value))values=value;
    else if(value==null)values=[];
    else if(typeof value==='string'){
      try{const parsed=JSON.parse(value);values=Array.isArray(parsed)?parsed:[value];}
      catch{values=value.split(/[\s,;|]+/).filter(Boolean);}
    }else values=[value];
    return values.some(item=>String(item).replace(/[\[\]"']/g,'')===String(selectedAdsCampaignId));
  }
  function updateGlobalCampaignOptions(){
    const select=$('globalCampaignFilter');if(!select)return;
    const campaigns=new Map();
    for(const row of (lastGoogleAdsReport?.campaigns||[])){
      const id=campaignIdOf(row),name=campaignOptionName(row);if(id)campaigns.set(id,name||id);
    }
    for(const row of [...(lastGoogleAdsInsights?.search_terms||[]),...(lastGoogleAdsInsights?.keywords||[])]){
      const id=campaignIdOf(row),name=campaignOptionName(row);if(id&&!campaigns.has(id))campaigns.set(id,name||id);
    }
    const current=String(selectedAdsCampaignId||'all');
    if(current!=='all'&&!campaigns.has(current))campaigns.set(current,selectedAdsCampaignName||current);
    select.innerHTML='<option value="all">كل الحملات</option>'+[...campaigns.entries()].sort((a,b)=>a[1].localeCompare(b[1],'ar')).map(([id,name])=>`<option value="${esc(id)}">${esc(name)}</option>`).join('');
    if([...select.options].some(option=>option.value===current))select.value=current;
  }
  function applyCampaignFilterToSessions(rows){
    if(selectedAdsCampaignId==='all')return rows;
    return rows.filter(row=>campaignMatchesId(row.campaign_ids||row.campaign_id||row.details?.campaign_id));
  }
  function buildScopedProfiles(baseRows,visitRows,presenceRows){
    const baseMap=new Map((baseRows||[]).map(row=>[String(row.visitor_id),row]));
    const grouped=new Map();
    for(const visit of visitRows||[]){
      const id=String(visit.visitor_id||'');if(!id)continue;
      let row=grouped.get(id);
      if(!row){
        row={...(baseMap.get(id)||{}),visitor_id:id,visit_count:0,session_count:0,ip_addresses:[],ip_count:0,device_types:[],operating_systems:[],browsers:[],countries:[],cities:[],isps:[],campaign_ids:[],ad_keywords:[],ad_sources:[],ad_click_visits:0,first_visit_at:null,last_seen_at:null,active_session_count:0};
        row._sessions=new Set();row._ips=new Set();row._devices=new Set();row._oses=new Set();row._browsers=new Set();row._countries=new Set();row._cities=new Set();row._isps=new Set();row._campaigns=new Set();row._keywords=new Set();row._adSources=new Set();
        grouped.set(id,row);
      }
      row.visit_count++;
      if(visit.session_id)row._sessions.add(String(visit.session_id));
      if(visit.ip_address)row._ips.add(normalizedIp(visit.ip_address));
      if(visit.device_type)row._devices.add(visit.device_type);
      if(visit.operating_system)row._oses.add(visit.operating_system);
      if(visit.browser)row._browsers.add(visit.browser);
      if(visit.country)row._countries.add(visit.country);
      if(visit.city)row._cities.add(visit.city);
      if(visit.isp)row._isps.add(visit.isp);
      if(visit.campaign_id)row._campaigns.add(String(visit.campaign_id));
      if(visit.ad_keyword)row._keywords.add(String(visit.ad_keyword));
      if(visit.ad_source)row._adSources.add(String(visit.ad_source));
      if(isCampaignAttributedVisit(visit))row.ad_click_visits++;
      const stamp=visit.created_at?new Date(visit.created_at).getTime():NaN;
      if(Number.isFinite(stamp)){
        if(!row.first_visit_at||stamp<new Date(row.first_visit_at).getTime())row.first_visit_at=visit.created_at;
        if(!row.last_seen_at||stamp>new Date(row.last_seen_at).getTime())row.last_seen_at=visit.created_at;
      }
    }
    const liveRows=(presenceRows||[]).filter(row=>dateMatchesGlobal(row.last_seen_at));
    const liveByVisitor=new Map();
    for(const presence of liveRows){
      const sid=String(presence.session_id||'');
      if((selectedAdsCampaignId!=='all'||selectedTrafficFilter!=='all')&&!scopedSessionIds.has(sid))continue;
      const key=String(presence.visitor_id||'');if(!key)continue;
      liveByVisitor.set(key,(liveByVisitor.get(key)||0)+1);
    }
    return [...grouped.values()].map(row=>{
      row.session_count=row._sessions.size;
      row.ip_addresses=[...row._ips];row.ip_count=row._ips.size;
      row.device_types=[...row._devices];row.operating_systems=[...row._oses];row.browsers=[...row._browsers];
      row.countries=[...row._countries];row.cities=[...row._cities];row.isps=[...row._isps];row.campaign_ids=[...row._campaigns];row.ad_keywords=[...row._keywords];row.ad_sources=[...row._adSources];
      row.active_session_count=liveByVisitor.get(row.visitor_id)||0;
      for(const key of ['_sessions','_ips','_devices','_oses','_browsers','_countries','_cities','_isps','_campaigns','_keywords','_adSources'])delete row[key];
      return row;
    }).sort((a,b)=>new Date(b.last_seen_at||0)-new Date(a.last_seen_at||0));
  }
  function buildScopedIpRows(visitRows,baseRows){
    const baseMap=new Map((baseRows||[]).map(row=>[normalizedIp(row.ip_address),row]));
    const grouped=new Map();
    for(const visit of visitRows||[]){
      const ip=normalizedIp(visit.ip_address);if(!ip)continue;
      let row=grouped.get(ip);
      if(!row){row={...(baseMap.get(ip)||{}),ip_address:ip,visit_count:0,visitor_count:0,visitor_ids:[],session_count:0,ad_visit_count:0,countries:[],cities:[],last_seen_at:null};row._visitors=new Set();row._sessions=new Set();row._countries=new Set();row._cities=new Set();grouped.set(ip,row);}
      row.visit_count++;
      if(visit.visitor_id)row._visitors.add(String(visit.visitor_id));
      if(visit.session_id)row._sessions.add(String(visit.session_id));
      if(visit.country)row._countries.add(visit.country);
      if(visit.city)row._cities.add(visit.city);
      if(isCampaignAttributedVisit(visit))row.ad_visit_count++;
      if(visit.created_at&&(!row.last_seen_at||new Date(visit.created_at)>new Date(row.last_seen_at)))row.last_seen_at=visit.created_at;
    }
    return [...grouped.values()].map(row=>{row.visitor_ids=[...row._visitors];row.visitor_count=row._visitors.size;row.session_count=row._sessions.size;row.countries=[...row._countries];row.cities=[...row._cities];delete row._visitors;delete row._sessions;delete row._countries;delete row._cities;return row;}).sort((a,b)=>Number(b.visit_count||0)-Number(a.visit_count||0));
  }
  const VISIT_PAGE_SIZE = 10, TIMELINE_PAGE_SIZE = 50;
  let profiles = [], selectedVisitorId = null, visitsOffset = 0, timelineOffset = 0, visitsTotal = null, timelineTotal = null;
  let currentVisits = [], currentTimeline = [], ipRows = [], livePresence = [];
  let trackingEvents = [], trackingEventsLoaded = false, trackingEventsError = null;
  let aiVisitorFilterMode = 'all';
  let aiVisitorReviews = [], aiVisitorReviewIndex = new Map(), aiReviewsLoaded = false, aiReviewsLoadError = null, aiReviewSaving = false;
  const AI_REVIEW_OUTCOMES = {
    qualified_lead:'عميل محتمل مؤهل', contacted:'تم التواصل معه', converted_customer:'عميل فعلي / أتم الخدمة',
    not_interested:'غير مهتم', suspicious_activity:'نشاط مشبوه — غير مؤكد', confirmed_spam:'سبام مؤكد',
    confirmed_automation:'أتمتة / بوت مؤكد', unknown:'غير محسوم / معلومات غير كافية'
  };
  const AI_REVIEW_POSITIVE = new Set(['qualified_lead','contacted','converted_customer']);
  const AI_REVIEW_ALERT = new Set(['confirmed_spam','confirmed_automation']);
  const AI_REVIEW_VERSION = 'rules-v4.0';
  const eventsByVisitor = new Map();
  let sessionSummaries = [], sessionSummaryError = null, ipAuditRows = [], currentExclusionIp = null;
  let activeIpExclusions = [], ipExclusionsSynced = false, ipExclusionsLastSyncedAt = null, ipExclusionsSyncInFlight = null;
  let selectedAdsCampaignId = 'all', selectedAdsCampaignName = '', activeAdsInsightsTab = 'terms';
  let selectedTrafficFilter = 'all';
  let scopedVisitRows = [], allProfileRows = [], allIpSummaryRows = [];
  let scopedSessionIds = new Set();
  let globalFilterApplied = { from: '', to: '' };
  let globalFilterApplying = false;
  let clickQualityVisits = [], clickQualityAuditRows = [], clickQualitySummary = null, clickQualityMessage = '';
  let clickQualityLoadedFor = '';
  let crmLeads = [], crmActivities = [], crmLoading = false;
  let googleAdsConnectionState = 'unknown';
  let geoSettingsRows = [], geoSettingsBusy = false;
  const eventCountsByVisitor = new Map(), eventCountsByIp = new Map();
  const blankEventCounts = () => ({ total:0, phone:0, whatsapp:0, forms:0, formResponses:0, pageViews:0, scroll:0, engagement:0, engagementMs:0, buttons:0 });
  const normalizedIp = value => String(value || '').trim().replace(/\/(32|128)$/, '');
  function eventCountsForVisitor(visitorId){ return eventCountsByVisitor.get(String(visitorId || '')) || blankEventCounts(); }
  function eventCountsForIp(ip){ return eventCountsByIp.get(normalizedIp(ip)) || blankEventCounts(); }
  function addEventToMap(map,key,event){
    if(!key)return;
    const summary=map.get(key)||blankEventCounts();
    summary.total++;
    if(event.event_name==='phone_click')summary.phone++;
    if(event.event_name==='whatsapp_click')summary.whatsapp++;
    if(event.event_name==='lead_form_submit_attempt')summary.forms++;
    if(event.event_name==='lead_form_response_received')summary.formResponses++;
    if(event.event_name==='button_click')summary.buttons++;
    if(event.event_name==='page_view')summary.pageViews++;
    if(event.event_name==='scroll_depth')summary.scroll++;
    if(event.event_name==='page_engagement'){
      summary.engagement++;
      summary.engagementMs+=Math.max(0,Number(event.engagement_ms||event.details?.engagement_ms||0));
    }
    map.set(key,summary);
  }
  function rebuildEventAggregates(rows){
    trackingEvents=rows||[];eventCountsByVisitor.clear();eventCountsByIp.clear();eventsByVisitor.clear();
    for(const event of trackingEvents){
      addEventToMap(eventCountsByVisitor,event.visitor_id,event);
      addEventToMap(eventCountsByIp,normalizedIp(event.ip_address),event);
      const visitorKey=String(event.visitor_id||'');
      if(visitorKey){const list=eventsByVisitor.get(visitorKey)||[];list.push(event);eventsByVisitor.set(visitorKey,list);}
    }
    for(const list of eventsByVisitor.values())list.sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0));
    trackingEventsLoaded=true;
    renderActivityEvents();
    renderTrafficIntelligence();
    renderConversionIntelligence();
    renderGrowthCenter();
  }
  async function fetchPagedRows(table,select,filter){
    const result=[];const pageSize=1000;let offset=0;
    for(let page=0;page<100;page++){
      let query=client.from(table).select(select).eq('site_id',SITE_ID).order('created_at',{ascending:false}).range(offset,offset+pageSize-1);
      if(filter)query=filter(query);
      const {data,error}=await query;
      if(error)throw error;
      const rows=data||[];result.push(...rows);
      if(rows.length<pageSize)break;
      offset+=rows.length;
    }
    return result;
  }
  async function loadTrackingEvents(){
    trackingEventsError=null;trackingEventsLoaded=false;
    let rawError=null;
    try{
      const rows=await fetchPagedRows('visit_events','visitor_id,session_id,ip_address,event_name,target_type,target_path,target_label,target_key,page_path,created_at,engagement_ms',query=>addGlobalDateFilter(query,'created_at'));
      const needsSessionScope=selectedAdsCampaignId!=='all'||selectedTrafficFilter!=='all';
      const scoped=needsSessionScope?rows.filter(row=>scopedSessionIds.has(String(row.session_id||''))):rows;
      if(scoped.length||!rows.length){rebuildEventAggregates(scoped);return;}
      rawError=new Error('لا توجد أحداث للحملة والفترة المحددتين.');
    }catch(error){rawError=error;}
    try{
      const timelineRows=await fetchPagedRows('nexora_visitor_activity_timeline_by_site','*',query=>addGlobalDateFilter(query,'created_at'));
      const allowed=new Set(['page_view','phone_click','whatsapp_click','section_navigation','internal_link_click','external_link_click','lead_form_submit_attempt','lead_form_response_received','scroll_depth','page_engagement','button_click']);
      const eventRows=timelineRows.filter(row=>row.activity_type!=='visit'&&allowed.has(row.event_name)&&(
        (selectedAdsCampaignId==='all'&&selectedTrafficFilter==='all')||!!row.session_id&&scopedSessionIds.has(String(row.session_id))
      )).map(row=>({...row,target_label:row.target_label||row.details?.target_label||null,target_key:row.target_key||row.details?.target_key||null,engagement_ms:row.engagement_ms||row.details?.engagement_ms||null}));
      rebuildEventAggregates(eventRows);
    }catch(timelineError){
      trackingEvents=[];eventCountsByVisitor.clear();eventCountsByIp.clear();
      trackingEventsError=timelineError?.message||rawError?.message||'تعذرت قراءة أحداث التفاعل';
      renderActivityEvents();
      console.warn('Could not load tracking events from admin table or timeline:',{rawError,timelineError});
    }
  }
  async function loadSessionSummaries(){
    sessionSummaryError=null;
    let query=client.from('nexora_session_activity_summary_by_site').select('*').eq('site_id',SITE_ID).order('session_started_at',{ascending:false}).limit(5000);
    query=addGlobalDateFilter(query,'session_started_at');
    const {data,error}=await query;
    if(error){sessionSummaries=[];sessionSummaryError=error.message;}
    else{
      const rows=data||[];
      sessionSummaries=(selectedAdsCampaignId==='all'&&selectedTrafficFilter==='all')?rows:rows.filter(row=>scopedSessionIds.has(String(row.session_id||'')));
    }
    renderSessionRows();
  }
  async function loadIpExclusionAudit(){
    let query=client.from('google_ads_ip_exclusion_audit').select('id,customer_id,scope_type,campaign_id,campaign_name,ip_address,reason,actor_user_id,action_type,created_at').eq('site_id',SITE_ID).order('created_at',{ascending:false}).limit(500);
    query=addGlobalDateFilter(query,'created_at');
    const {data,error}=await query;
    if(error){ipAuditRows=[];if($('ipAuditRows'))$('ipAuditRows').innerHTML=`<tr><td colspan="6" class="empty">تعذر تحميل السجل: ${esc(error.message)}</td></tr>`;return;}
    ipAuditRows=(data||[]).filter(row=>selectedAdsCampaignId==='all'||row.scope_type==='ACCOUNT'||String(row.campaign_id||'')===String(selectedAdsCampaignId));
    renderIpAuditRows();
  }
  function clickQualityNormalizePath(visit){
    const raw=String(visit?.landing_path||visit?.page_url||'/').trim();
    let path='/';
    try{path=new URL(raw,activeSiteContext?.base_url||location.origin).pathname||'/';}
    catch{path=(raw.split(/[?#]/)[0]||'/');if(!path.startsWith('/'))path='/'+path;}
    path=path.replace(/\/{2,}/g,'/');
    if(path.length>1)path=path.replace(/\/+$/,'');
    return path||'/';
  }
  const GOOGLE_ADS_PAID_UTM_MEDIUM=new Set(['cpc','ppc','paid','paid_search','paidsearch','paid_display','display_ads','cpm','cpv','retargeting']);
  function clickQualityHasClickId(row){return ['gclid','gbraid','wbraid'].some(key=>String(row?.[key]||'').trim().length>0);}
  function clickQualityIsPaid(row){
    if(clickQualityHasClickId(row))return true;
    const source=String(row?.traffic_source||'').trim().toLowerCase().replace(/[\s-]+/g,'_');
    const adSource=String(row?.ad_source||'').trim().toLowerCase();
    const utmSource=String(row?.utm_source||'').trim().toLowerCase();
    const utmMedium=String(row?.utm_medium||'').trim().toLowerCase().replace(/[\s-]+/g,'_');
    const googleSource=source==='google_ads'||source.includes('google_ads')||source.includes('googleadwords');
    return googleSource||adSource.includes('google')||adSource.includes('adwords')||((utmSource==='google'||utmSource==='google_ads'||utmSource==='googleadwords')&&GOOGLE_ADS_PAID_UTM_MEDIUM.has(utmMedium));
  }
  function clickQualityHighRisk(row){return row?.is_bot===true||Number(row?.risk_score||0)>=70;}
  function clickQualityUniqueValues(rows,key){return new Set(rows.map(row=>String(row?.[key]||'').trim()).filter(Boolean));}
  function clickQualityAuditForVisit(visit){
    const ip=normalizedIp(visit?.ip_address);if(!ip)return null;
    const visitTime=new Date(visit.created_at||0).getTime();if(!Number.isFinite(visitTime))return null;
    const campaign=String(visit.campaign_id||'');
    const eligible=clickQualityAuditRows.filter(audit=>{
      if(normalizedIp(audit.ip_address)!==ip)return false;
      const when=new Date(audit.created_at||0).getTime();
      return Number.isFinite(when)&&when<=visitTime;
    });
    // Account-level and campaign-level exclusions are independent scopes. A later
    // campaign REMOVE must not incorrectly cancel an active account-level EXCLUDE.
    const latestForScope=scopeRows=>scopeRows.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0]||null;
    const accountLatest=latestForScope(eligible.filter(audit=>audit.scope_type==='ACCOUNT'));
    const campaignLatest=campaign?latestForScope(eligible.filter(audit=>audit.scope_type==='CAMPAIGN'&&String(audit.campaign_id||'')===campaign)):null;
    const activeRecords=[accountLatest,campaignLatest].filter(audit=>audit?.action_type==='EXCLUDE');
    return activeRecords.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0]||null;
  }
  function clickQualityGetScopedRows(){
    const path=String($('clickQualityPathFilter')?.value||'');
    return clickQualityVisits.filter(row=>!path||clickQualityNormalizePath(row)===path);
  }
  function clickQualitySetText(id,value){const node=$(id);if(node){const text=String(value??'—');if('value' in node)node.value=text;else node.textContent=text;}}
  function clickQualityStatus(message,type=''){const node=$('clickQualityStatus');if(!node)return;node.textContent=message||'';node.classList.toggle('error',type==='error');node.classList.toggle('success',type==='success');}
  function clickQualityBuildSummary(rows){
    const adRows=rows.filter(clickQualityIsPaid);
    const gclids=clickQualityUniqueValues(adRows,'gclid');
    const otherIds=new Set(adRows.flatMap(row=>[row.gbraid,row.wbraid]).map(value=>String(value||'').trim()).filter(Boolean));
    const ips=new Set(adRows.map(row=>normalizedIp(row.ip_address)).filter(Boolean));
    const adIpCounts=new Map();
    adRows.forEach(row=>{const ip=normalizedIp(row.ip_address);if(ip)adIpCounts.set(ip,(adIpCounts.get(ip)||0)+1);});
    const repeatedIpVisits=adRows.filter(row=>(adIpCounts.get(normalizedIp(row.ip_address))||0)>1).length;
    const afterExclusion=adRows.map(row=>({row,audit:clickQualityAuditForVisit(row)})).filter(item=>item.audit);
    const afterExclusionIps=new Set(afterExclusion.map(item=>normalizedIp(item.row.ip_address)).filter(Boolean));
    const paths=new Set(clickQualityVisits.map(clickQualityNormalizePath));
    const summary={
      site_domain:activeSiteContext?.domain||'',
      site_name:activeSiteContext?.name||'',
      customer_id:selectedGoogleAdsAccount?.customer_id||'',
      date_from:globalFilterApplied.from||'',
      date_to:globalFilterApplied.to||'',
      campaign_id:selectedAdsCampaignId==='all'?null:selectedAdsCampaignId,
      campaign_name:selectedAdsCampaignId==='all'?'':(selectedAdsCampaignName||selectedAdsCampaignId),
      landing_path:$('clickQualityPathFilter')?.value||null,
      total_visits:rows.length,
      ad_attributed_visits:adRows.length,
      high_risk_or_bot_visits:adRows.filter(clickQualityHighRisk).length,
      repeated_ip_visits:repeatedIpVisits,
      unique_gclids:gclids.size,
      unique_other_click_ids:otherIds.size,
      unique_ip_addresses:ips.size,
      visits_after_recorded_exclusion:afterExclusion.length,
      unique_ips_after_recorded_exclusion:afterExclusionIps.size,
      landing_path_count:paths.size,
      evidence_rows:adRows.length
    };
    return {summary,adRows,afterExclusion};
  }
  function clickQualityVisitFlags(row,ipVisitCounts){
    const audit=clickQualityAuditForVisit(row);
    const repeated=(ipVisitCounts.get(normalizedIp(row.ip_address))||0)>1;
    const high=clickQualityHighRisk(row);
    let key='no_signal',label='لا توجد إشارة مرتفعة',tone='muted';
    if(audit){key='after_exclusion';label='زيارة بعد استبعاد مسجل';tone='danger';}
    else if(row?.is_bot===true){key='high_risk';label='سلوك آلي مسجل';tone='danger';}
    else if(high){key='high_risk';label='مؤشر خطورة مرتفع';tone='warning';}
    else if(repeated){key='repeated_ip';label='عنوان IP متكرر';tone='info';}
    return {audit,repeated,high,key,label,tone};
  }
  function renderClickQualityClickRows(){
    const host=$('clickQualityClickRows');if(!host)return;
    const rows=clickQualityGetScopedRows().filter(clickQualityIsPaid).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
    const ipVisitCounts=new Map();
    rows.forEach(row=>{const ip=normalizedIp(row.ip_address);if(ip)ipVisitCounts.set(ip,(ipVisitCounts.get(ip)||0)+1);});
    const counts={all:rows.length,after_exclusion:0,high_risk:0,repeated_ip:0,no_signal:0};
    rows.forEach(row=>{const flags=clickQualityVisitFlags(row,ipVisitCounts);if(flags.audit)counts.after_exclusion++;if(flags.high)counts.high_risk++;if(flags.repeated)counts.repeated_ip++;if(flags.key==='no_signal')counts.no_signal++;});
    clickQualitySetText('clickQualityClickCount',`${reportNumber(rows.length)} زيارة`);
    clickQualitySetText('cqAllChip',`الكل ${reportNumber(counts.all)}`);
    clickQualitySetText('cqExcludedChip',`بعد الاستبعاد ${reportNumber(counts.after_exclusion)}`);
    clickQualitySetText('cqRiskChip',`خطورة مرتفعة ${reportNumber(counts.high_risk)}`);
    clickQualitySetText('cqRepeatedChip',`IP متكرر ${reportNumber(counts.repeated_ip)}`);
    const type=String($('clickQualityTypeFilter')?.value||'all');
    const needle=String($('clickQualitySearch')?.value||'').trim().toLowerCase();
    const filtered=rows.filter(row=>{
      const flags=clickQualityVisitFlags(row,ipVisitCounts);
      if(type==='after_exclusion'&&!flags.audit)return false;
      if(type==='high_risk'&&!flags.high)return false;
      if(type==='repeated_ip'&&!flags.repeated)return false;
      if(type==='no_signal'&&flags.key!=='no_signal')return false;
      if(!needle)return true;
      const clickId=[row.gclid,row.gbraid,row.wbraid].filter(Boolean).join(' ');
      return [row.ip_address,clickId,row.country,row.country_code,row.city,row.region,row.timezone,clickQualityNormalizePath(row),row.campaign_id,row.ad_group_id].some(value=>String(value||'').toLowerCase().includes(needle));
    });
    if(!filtered.length){host.innerHTML='<tr><td colspan="7" class="empty">لا توجد زيارات مطابقة للفلاتر الحالية.</td></tr>';return;}
    host.innerHTML=filtered.slice(0,1000).map(row=>{
      const flags=clickQualityVisitFlags(row,ipVisitCounts);
      const ip=normalizedIp(row.ip_address)||'غير مسجل';
      const clickId=row.gclid||row.gbraid||row.wbraid||'';
      const clickKind=row.gclid?'GCLID':row.gbraid?'GBRAID':row.wbraid?'WBRAID':'بدون معرف';
      const location=[row.city,row.region,row.country].filter(Boolean).join('، ')||row.country_code||'غير محدد';
      const timezone=row.timezone?`<small class="cq-table-sub">${esc(row.timezone)}</small>`:'';
      const auditNote=flags.audit?`<small class="cq-table-sub">استبعاد مسجل: ${esc(dateFmt(flags.audit.created_at))} · ${esc(flags.audit.scope_type==='ACCOUNT'?'الحساب':'الحملة')}</small>`:'';
      const riskLabel=row.is_bot===true?'Bot':`${Math.max(0,Math.min(100,Number(row.risk_score)||0))}/100`;
      const path=clickQualityNormalizePath(row);
      return `<tr><td><strong>${esc(dateFmt(row.created_at))}</strong><small class="cq-table-sub">${esc(row.session_id||'')}</small></td><td><code class="cq-ip-code">${esc(ip)}</code>${auditNote}</td><td>${clickId?`<code class="cq-click-id" title="${esc(clickId)}">${esc(clickId)}</code><small class="cq-table-sub">${clickKind}</small>`:`<span class="cq-table-sub">بدون GCLID / GBRAID / WBRAID</span>`}</td><td><strong>${esc(location)}</strong>${timezone}</td><td><code class="cq-path-code">${esc(path)}</code></td><td><span class="cq-risk-score ${flags.high?'is-high':''}">${esc(riskLabel)}</span></td><td><span class="cq-evidence-badge ${flags.tone}">${esc(flags.label)}</span>${flags.repeated?'<small class="cq-table-sub">تكرار من نفس IP ضمن الفترة</small>':''}</td></tr>`;
    }).join('');
    if(filtered.length>1000)host.insertAdjacentHTML('beforeend',`<tr><td colspan="7" class="empty">يتم عرض أول 1,000 صف من أصل ${reportNumber(filtered.length)}. استخدم البحث أو الفلاتر لتضييق النتائج.</td></tr>`);
  }
  function renderClickQualityPathRows(){
    const host=$('clickQualityPathRows');if(!host)return;
    const grouped=new Map();
    for(const row of clickQualityVisits){
      const path=clickQualityNormalizePath(row),item=grouped.get(path)||{path,visits:0,paid:0,risk:0,gclids:new Set()};
      item.visits++;if(clickQualityIsPaid(row))item.paid++;if(clickQualityIsPaid(row)&&clickQualityHighRisk(row))item.risk++;
      if(String(row.gclid||'').trim())item.gclids.add(String(row.gclid).trim());
      grouped.set(path,item);
    }
    const rows=[...grouped.values()].sort((a,b)=>b.visits-a.visits||a.path.localeCompare(b.path)).slice(0,50);
    $('clickQualityPathCount').textContent=`${reportNumber(grouped.size)} مسارًا`;
    $('navClickQualityCount')?.replaceChildren(document.createTextNode(reportNumber(grouped.size)));
    host.innerHTML=rows.length?rows.map(row=>`<tr><td><code>${esc(row.path)}</code></td><td>${reportNumber(row.visits)}</td><td>${reportNumber(row.paid)}</td><td>${reportNumber(row.risk)}</td><td>${reportNumber(row.gclids.size)}</td></tr>`).join(''):'<tr><td colspan="5" class="empty">لا توجد مسارات مسجلة ضمن الفترة المحددة.</td></tr>';
    const select=$('clickQualityPathFilter');if(select){
      const previous=select.value;
      select.innerHTML='<option value="">كل صفحات الموقع</option>'+[...grouped.keys()].sort((a,b)=>a.localeCompare(b)).map(path=>`<option value="${esc(path)}">${esc(path)}</option>`).join('');
      select.value=grouped.has(previous)?previous:'';
    }
  }
  function renderClickQualitySummary(){
    const rows=clickQualityGetScopedRows(),built=clickQualityBuildSummary(rows),s=built.summary;
    clickQualitySummary=s;
    clickQualitySetText('cqPaidVisits',reportNumber(s.ad_attributed_visits));
    clickQualitySetText('cqRepeatedVisits',reportNumber(s.repeated_ip_visits));
    clickQualitySetText('cqUniqueIps',reportNumber(s.unique_ip_addresses));
    clickQualitySetText('cqAfterExclusion',reportNumber(s.visits_after_recorded_exclusion));
    clickQualitySetText('clickQualityRangeLabel',globalRangeLabel());
    clickQualitySetText('clickQualityDateLabel',`الفترة: ${globalFilterApplied.from||'—'} إلى ${globalFilterApplied.to||'—'}`);
    clickQualitySetText('clickQualityCampaignLabel',s.campaign_id?`الحملة: ${s.campaign_name}`:'الحملة: كل الحملات');
    clickQualitySetText('clickQualityIdMeta',`GCLID: ${reportNumber(s.unique_gclids)} · GBRAID/WBRAID: ${reportNumber(s.unique_other_click_ids)} · IP بعد الاستبعاد: ${reportNumber(s.unique_ips_after_recorded_exclusion)}`);
    renderClickQualityClickRows();
    clickQualityGenerateMessage({silent:true});
    clickQualityLoadedFor=[s.customer_id,s.date_from,s.date_to,s.campaign_id||'all',s.landing_path||'all'].join('|');
    return built;
  }
  async function loadClickQualityReport(){
    const page=$('page-click-quality');if(!page||!page.classList.contains('active'))return;
    clickQualityStatus('جارٍ تحميل بيانات التقرير وسجل الاستبعادات...');
    if($('refreshClickQuality'))$('refreshClickQuality').disabled=true;
    clickQualitySetText('clickQualityWebsite',activeSiteContext?.domain||'—');
    clickQualitySetText('clickQualityCustomer',selectedGoogleAdsAccount?.customer_id||'لا يوجد حساب مرتبط');
    clickQualitySetText('clickQualityAccountLabel',selectedGoogleAdsAccount?.customer_id?`الحساب: ${selectedGoogleAdsAccount.customer_id}`:'لا يوجد حساب Google Ads مرتبط');
    if(!selectedGoogleAdsAccount?.customer_id){
      clickQualityVisits=[];clickQualityAuditRows=[];renderClickQualityPathRows();renderClickQualitySummary();
      clickQualityStatus('اربط حساب Google Ads بهذا الموقع أولًا حتى يمكن تجهيز خطاب خاص بالحساب.', 'error');
      if($('refreshClickQuality'))$('refreshClickQuality').disabled=false;
      return;
    }
    try{
      const visitColumns='id,visitor_id,session_id,ip_address,country,country_code,region,city,isp,timezone,traffic_source,ad_source,utm_source,utm_medium,utm_campaign,campaign_id,ad_group_id,ad_keyword,gclid,gbraid,wbraid,landing_path,page_url,created_at,risk_score,is_bot';
      const visits=await fetchPagedRows('visits',visitColumns,query=>{
        query=addGlobalDateFilter(query,'created_at');
        if(selectedAdsCampaignId!=='all')query=query.eq('campaign_id',selectedAdsCampaignId);
        return query;
      });
      clickQualityVisits=visits.filter(row=>{
        const attributed=clickQualityIsPaid(row);
        if(selectedTrafficFilter==='campaigns'&&!attributed)return false;
        if(selectedTrafficFilter==='non_campaign'&&attributed)return false;
        return true;
      });
      let auditQuery=client.from('google_ads_ip_exclusion_audit').select('id,customer_id,scope_type,campaign_id,campaign_name,ip_address,action_type,created_at').eq('site_id',SITE_ID).eq('customer_id',selectedGoogleAdsAccount.customer_id).order('created_at',{ascending:false}).limit(5000);
      const auditEnd=dateBoundIso(globalFilterApplied.to,true);if(auditEnd)auditQuery=auditQuery.lte('created_at',auditEnd);
      const auditResult=await auditQuery;
      if(auditResult.error)throw auditResult.error;
      clickQualityAuditRows=auditResult.data||[];
      renderClickQualityPathRows();
      renderClickQualitySummary();
      await loadClickQualityHistory();
    }catch(error){
      clickQualityVisits=[];clickQualityAuditRows=[];clickQualitySummary=null;
      clickQualityStatus(`تعذر تحميل بيانات مركز جودة النقرات: ${error?.message||error}`, 'error');
      renderClickQualityPathRows();
    }finally{if($('refreshClickQuality'))$('refreshClickQuality').disabled=false;}
  }
  function clickQualityGenerateMessage(options={}){
    const silent=options.silent===true;
    const fail=message=>{
      clickQualityMessage='';$('clickQualityLetter').value='';
      $('copyClickQualityLetter').disabled=true;$('viewClickQualityLetter').disabled=true;$('copyClickQualityLetterModal').disabled=true;
      $('exportClickQualityEvidence').disabled=true;$('saveClickQualityReport').disabled=true;
      if(!silent)clickQualityStatus(message,'error');
      return '';
    };
    if(!selectedGoogleAdsAccount?.customer_id||!clickQualityVisits.length)return fail('حمّل البيانات أولًا وتأكد من وجود حساب إعلاني مرتبط.');
    const rows=clickQualityGetScopedRows(),built=clickQualityBuildSummary(rows),s=built.summary;
    if(!built.adRows.length)return fail('لا توجد زيارات مرتبطة بالإعلانات لإنشاء طلب أدلة لهذه الفترة.');
    const website=s.site_domain||location.hostname;
    const campaignLine=s.campaign_id?`Campaign: ${s.campaign_name} (${s.campaign_id})\n`:'';
    const pathLine=s.landing_path?`Landing page path: ${s.landing_path}\n`:'';
    const messageLines=[
      'Hello Google Ads Click Quality Team,','',
      `We are requesting an invalid activity investigation and credit review for Google Ads Account ID: ${s.customer_id}.`,
      `Website: ${website}`,
      `Date Range: ${s.date_from} to ${s.date_to}`
    ];
    if(campaignLine)messageLines.push(campaignLine.trimEnd());
    if(pathLine)messageLines.push(pathLine.trimEnd());
    messageLines.push(
      '',
      'Summary of first-party activity and available audit evidence:',
      `- Ad-attributed visits tracked: ${s.ad_attributed_visits}`,
      `- High-risk or automated-behavior signals: ${s.high_risk_or_bot_visits}`,
      `- Unique GCLIDs recorded: ${s.unique_gclids}`,
      `- Unique GBRAID/WBRAID identifiers recorded: ${s.unique_other_click_ids}`,
      `- Unique IP addresses observed: ${s.unique_ip_addresses}`,
      `- Visits from IPs with a prior exclusion record in NEXORA: ${s.visits_after_recorded_exclusion}`,
      '',
      'The attached CSV contains the available click identifiers, visit timestamps, landing paths, campaign metadata, country/timezone details where available, and the corresponding exclusion-audit timestamps.',
      '',
      'These first-party records are provided as supporting evidence and do not independently determine whether an ad interaction is invalid. Please review the identified activity and apply any invalid activity credit that may be appropriate.',
      '',
      'Thank you.'
    );
    const message=messageLines.join('\n');
    $('clickQualityLetter').value=message;clickQualityMessage=message;
    $('copyClickQualityLetter').disabled=false;$('viewClickQualityLetter').disabled=false;$('copyClickQualityLetterModal').disabled=false;
    $('exportClickQualityEvidence').disabled=!built.adRows.length;$('saveClickQualityReport').disabled=false;
    $('clickQualityLetterSiteMeta').textContent=`الموقع: ${website}`;
    $('clickQualityLetterAccountMeta').textContent=`الحساب: ${s.customer_id}`;
    $('clickQualityLetterDateMeta').textContent=`الفترة: ${s.date_from} إلى ${s.date_to}`;
    if(!silent)clickQualityStatus('تم تحديث الرسالة تلقائيًا من بيانات التقرير الحالي.','success');
    return message;
  }
  function clickQualityOpenLetterModal(){
    if(!clickQualityMessage)clickQualityGenerateMessage({silent:true});
    if(!clickQualityMessage){clickQualityStatus('لا توجد زيارات إعلانية كافية لإنشاء الرسالة الحالية.','error');return;}
    $('clickQualityLetterModal')?.classList.remove('hide');
    $('copyClickQualityLetterModal')?.focus();
  }
  function clickQualityCloseLetterModal(){$('clickQualityLetterModal')?.classList.add('hide');}
  async function clickQualityCopyMessage(){
    const text=clickQualityMessage||$('clickQualityLetter')?.value||'';
    if(!text)clickQualityGenerateMessage({silent:true});
    const ready=clickQualityMessage||$('clickQualityLetter')?.value||'';
    if(!ready){clickQualityStatus('لا توجد رسالة جاهزة للنسخ.','error');return;}
    try{
      if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(ready);
      else{const area=$('clickQualityLetter');area.focus();area.select();if(!document.execCommand('copy'))throw new Error('copy failed');}
      clickQualityStatus('تم نسخ رسالة طلب المراجعة.','success');
    }catch{clickQualityStatus('تعذر النسخ تلقائيًا. افتح عرض الرسالة وحدد النص وانسخه يدويًا.','error');}
  }
  function clickQualityCsvCell(value){return '"'+String(value??'').replace(/"/g,'""')+'"';}
  function clickQualityMaskIp(value){
    const ip=normalizedIp(value);if(!ip)return '';
    if(ip.includes(':'))return ip.split(':').slice(0,4).join(':')+'::/64';
    const parts=ip.split('.');return parts.length===4?`${parts[0]}.${parts[1]}.${parts[2]}.x`:ip;
  }
  function exportClickQualityEvidence(){
    if(!clickQualitySummary){clickQualityStatus('ولّد التقرير أولًا.', 'error');return;}
    const rows=clickQualityGetScopedRows().filter(clickQualityIsPaid);
    const fullIp=!!$('clickQualityIncludeFullIp')?.checked;
    const headers=['website','google_ads_customer_id','visit_timestamp_utc','ip_address','gclid','gbraid','wbraid','campaign_id','ad_group_id','ad_keyword','landing_path','country','country_code','city','timezone','isp','risk_score','is_bot','prior_exclusion_recorded','exclusion_timestamp_utc','exclusion_scope'];
    const lines=[headers.map(clickQualityCsvCell).join(',')];
    for(const row of rows){
      const audit=clickQualityAuditForVisit(row);
      const values=[activeSiteContext?.domain||'',selectedGoogleAdsAccount?.customer_id||'',row.created_at||'',fullIp?normalizedIp(row.ip_address):clickQualityMaskIp(row.ip_address),row.gclid||'',row.gbraid||'',row.wbraid||'',row.campaign_id||'',row.ad_group_id||'',row.ad_keyword||'',clickQualityNormalizePath(row),row.country||'',row.country_code||'',row.city||'',row.timezone||'',row.isp||'',row.risk_score??'',row.is_bot===true?'true':'false',audit?'true':'false',audit?.created_at||'',audit?.scope_type||''];
      lines.push(values.map(clickQualityCsvCell).join(','));
    }
    const blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob),anchor=document.createElement('a');
    const start=clickQualitySummary.date_from||'start',end=clickQualitySummary.date_to||'end';
    anchor.href=url;anchor.download=`NEXORA-click-evidence-${start}-to-${end}.csv`;
    document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
    clickQualityStatus(fullIp?'تم تصدير الأدلة مع عناوين IP كاملة. تعامل مع الملف كبيانات حساسة.':'تم تصدير الأدلة مع إخفاء الجزء الأخير من عناوين IP. فعّل خيار IP الكامل عند الحاجة لمشاركته مع Google.', 'success');
  }
  async function saveClickQualityReport(){
    if(!clickQualitySummary||!clickQualityMessage){clickQualityStatus('ولّد الرسالة أولًا قبل حفظ التقرير.', 'error');return;}
    $('saveClickQualityReport').disabled=true;
    const s=clickQualitySummary;
    const payload={site_id:SITE_ID,customer_id:s.customer_id,campaign_id:s.campaign_id,landing_path:s.landing_path,start_date:s.date_from,end_date:s.date_to,summary:s,generated_message:clickQualityMessage};
    const {error}=await client.from('click_quality_reports').insert(payload);
    if(error){clickQualityStatus(`تعذر حفظ التقرير. تأكد من تطبيق Migration المرفق وأن صلاحية حسابك تسمح بالحفظ. التفاصيل: ${error.message}`, 'error');$('saveClickQualityReport').disabled=false;return;}
    clickQualityStatus('تم حفظ التقرير بنجاح.', 'success');
    await loadClickQualityHistory();
  }
  async function loadClickQualityHistory(){
    const host=$('clickQualityHistoryRows');if(!host)return;
    const {data,error}=await client.from('click_quality_reports').select('id,customer_id,start_date,end_date,summary,created_at').eq('site_id',SITE_ID).order('created_at',{ascending:false}).limit(20);
    if(error){host.innerHTML='<tr><td colspan="5" class="empty">سجل التقارير غير متاح بعد. طبّق Migration المرحلة الأولى لتمكين الحفظ.</td></tr>';clickQualitySetText('clickQualityHistoryCount','قاعدة البيانات تحتاج تحديثًا');return;}
    const rows=data||[];clickQualitySetText('clickQualityHistoryCount',`${reportNumber(rows.length)} تقرير`);
    host.innerHTML=rows.length?rows.map(row=>`<tr><td>${esc(dateFmt(row.created_at))}</td><td>${esc(row.start_date||'—')} إلى ${esc(row.end_date||'—')}</td><td><code>${esc(row.customer_id||'—')}</code></td><td>${reportNumber(row.summary?.ad_attributed_visits||0)}</td><td><button class="btn small" type="button" data-copy-click-report="${esc(row.id)}">نسخ الرسالة</button></td></tr>`).join(''):'<tr><td colspan="5" class="empty">لا توجد تقارير محفوظة لهذا الموقع بعد.</td></tr>';
    host.querySelectorAll('[data-copy-click-report]').forEach(button=>button.addEventListener('click',async()=>{
      const record=rows.find(item=>item.id===button.getAttribute('data-copy-click-report'));if(!record)return;
      const result=await client.from('click_quality_reports').select('generated_message').eq('id',record.id).eq('site_id',SITE_ID).maybeSingle();
      if(result.error||!result.data?.generated_message){clickQualityStatus('تعذر استرجاع الرسالة المحفوظة.', 'error');return;}
      $('clickQualityLetter').value=result.data.generated_message;$('copyClickQualityLetter').disabled=false;clickQualityMessage=result.data.generated_message;
      clickQualityStatus('تم تحميل الرسالة المحفوظة إلى مربع المعاينة.', 'success');
    }));
  }

  const CRM_STATUS_LABELS={new:'جديد',qualified:'مؤهل',contacted:'تم التواصل',won:'تم البيع',lost:'لم تتم الصفقة',spam:'سبام'};
  function crmStatusText(id,message,type=''){const node=$(id);if(!node)return;node.textContent=message||'';node.classList.toggle('error',type==='error');node.classList.toggle('success',type==='success');}
  function crmEscapeStatus(value){return CRM_STATUS_LABELS[value]||'غير محدد';}
  async function loadCrmLeads(){
    if(!$('page-crm')?.classList.contains('active')||crmLoading)return;
    crmLoading=true;crmStatusText('crmStatusMessage','جارٍ تحميل سجل العملاء...');
    try{
      const [leadResult,activityResult]=await Promise.all([
        client.from('crm_leads').select('id,site_id,visitor_id,source_visit_id,source_landing_page_id,landing_path,source_campaign_id,source_campaign_name,full_name,phone,email,status,qualification_status,deal_value,currency_code,notes,assigned_user_id,created_at,updated_at').eq('site_id',SITE_ID).order('updated_at',{ascending:false}).limit(1000),
        client.from('crm_lead_activities').select('id,lead_id,activity_type,description,occurred_at,created_at').eq('site_id',SITE_ID).order('occurred_at',{ascending:false}).limit(1500)
      ]);
      if(leadResult.error)throw leadResult.error;
      if(activityResult.error)throw activityResult.error;
      crmLeads=leadResult.data||[];crmActivities=activityResult.data||[];
      crmStatusText('crmStatusMessage',crmLeads.length?'تم تحميل سجل العملاء من مساحة العمل الحالية.':'لا توجد سجلات عملاء حتى الآن. أضف أول عميل لبدء متابعة الـCRM.','success');
      renderCrmLeads();
    }catch(error){
      crmLeads=[];crmActivities=[];
      $('crmRows').innerHTML=`<tr><td colspan="6" class="empty">تعذر تحميل CRM: ${esc(error?.message||error)}. تأكد من تنفيذ Migration المرحلة الأولى وأن دور حسابك owner أو admin أو analyst.</td></tr>`;
      ['crmNewCount','crmQualifiedCount','crmContactedCount','crmWonCount','crmClosedCount','crmRowsCount','navCrmCount'].forEach(id=>crmStatusText(id,'—'));
      crmStatusText('crmStatusMessage','تعذر الوصول إلى قاعدة CRM.','error');
    }finally{crmLoading=false;}
  }
  function renderCrmLeads(){
    const host=$('crmRows');if(!host)return;
    const counts={new:0,qualified:0,contacted:0,won:0,closed:0};
    crmLeads.forEach(lead=>{if(counts[lead.status]!==undefined)counts[lead.status]++;else if(['lost','spam'].includes(lead.status))counts.closed++;});
    crmStatusText('crmNewCount',reportNumber(counts.new));
    crmStatusText('crmQualifiedCount',reportNumber(counts.qualified));
    crmStatusText('crmContactedCount',reportNumber(counts.contacted));
    crmStatusText('crmWonCount',reportNumber(counts.won));
    crmStatusText('crmClosedCount',reportNumber(counts.closed));
    crmStatusText('navCrmCount',reportNumber(crmLeads.length));
    const needle=String($('crmSearch')?.value||'').trim().toLowerCase();
    const status=String($('crmStatusFilter')?.value||'all');
    const rows=crmLeads.filter(lead=>{
      if(status!=='all'&&lead.status!==status)return false;
      if(!needle)return true;
      return [lead.full_name,lead.phone,lead.email,lead.visitor_id].some(value=>String(value||'').toLowerCase().includes(needle));
    });
    crmStatusText('crmRowsCount',`${reportNumber(rows.length)} من ${reportNumber(crmLeads.length)} عميل`);
    if(!rows.length){host.innerHTML='<tr><td colspan="6" class="empty">لا توجد نتائج مطابقة للفلاتر الحالية.</td></tr>';return;}
    host.innerHTML=rows.map(lead=>{
      const activity=crmActivities.find(item=>String(item.lead_id)===String(lead.id));
      const customer=lead.full_name||lead.phone||lead.email||'عميل بدون اسم';
      const contact=[lead.phone,lead.email].filter(Boolean).map(value=>`<span>${esc(value)}</span>`).join('');
      const options=Object.entries(CRM_STATUS_LABELS).map(([key,label])=>`<option value="${key}" ${lead.status===key?'selected':''}>${label}</option>`).join('');
      const value=lead.deal_value!=null?`<small class="crm-deal-value">${esc(reportMoney(lead.deal_value,lead.currency_code||'SAR'))}</small>`:'';
      return `<tr data-crm-lead-row="${esc(lead.id)}"><td><strong>${esc(customer)}</strong>${value}${lead.notes?`<small class="crm-lead-note">${esc(lead.notes)}</small>`:''}</td><td class="crm-contact-cell">${contact||'—'}</td><td><select class="filter crm-status-select" data-crm-status>${options}</select></td><td>${lead.landing_path?`<strong>${esc(lead.landing_path)}</strong>`:'—'}${lead.source_campaign_name?`<small class="crm-lead-note">${esc(lead.source_campaign_name)}</small>`:''}<small class="crm-lead-note"><code>${esc(lead.visitor_id||'غير مربوط')}</code></small></td><td><strong>${esc(dateFmt(activity?.occurred_at||lead.updated_at||lead.created_at))}</strong>${activity?`<small class="crm-lead-note">${esc(activity.description)}</small>`:'<small class="crm-lead-note">لا توجد متابعة مسجلة</small>'}</td><td><div class="crm-row-actions"><button class="btn small" type="button" data-crm-save-status="${esc(lead.id)}">حفظ المرحلة</button><div class="crm-note-entry"><input class="filter" type="text" maxlength="1000" placeholder="ملاحظة متابعة..." data-crm-note><button class="btn small" type="button" data-crm-add-note="${esc(lead.id)}">إضافة</button></div></div></td></tr>`;
    }).join('');
  }
  async function openCrmLeadModal(){
    $('crmLeadForm')?.reset();crmStatusText('crmLeadFormStatus','');
    const picker=$('crmLeadLandingPage');
    if(picker){picker.innerHTML='<option value="">بدون ربط صفحة</option>';try{const result=await client.from('landing_pages').select('id,page_title,slug,campaign_id,campaign_name').eq('site_id',SITE_ID).order('updated_at',{ascending:false}).limit(200);if(result.error)throw result.error;(result.data||[]).forEach(page=>{const option=document.createElement('option');option.value=page.id;option.textContent=`${page.page_title||page.slug} — /${page.slug}`;option.dataset.slug=page.slug||'';option.dataset.campaignId=page.campaign_id||'';option.dataset.campaignName=page.campaign_name||'';picker.appendChild(option);});}catch(error){crmStatusText('crmLeadFormStatus',`تعذر تحميل صفحات المصدر: ${error.message}`,'error');}}
    $('crmLeadModal')?.classList.remove('hide');$('crmLeadName')?.focus();
  }
  function closeCrmLeadModal(){$('crmLeadModal')?.classList.add('hide');}
  async function submitCrmLead(event){
    event.preventDefault();
    const payload={
      site_id:SITE_ID,
      full_name:$('crmLeadName').value.trim()||null,
      phone:$('crmLeadPhone').value.trim()||null,
      email:$('crmLeadEmail').value.trim().toLowerCase()||null,
      visitor_id:$('crmLeadVisitorId').value.trim()||null,
      status:$('crmLeadStatus').value,
      qualification_status:$('crmLeadStatus').value==='qualified'?'qualified':$('crmLeadStatus').value==='spam'?'spam':'unreviewed',
      deal_value:$('crmLeadValue').value===''?null:Number($('crmLeadValue').value),
      currency_code:'SAR',
      notes:$('crmLeadNotes').value.trim()||null
    };
    if(!payload.full_name&&!payload.phone&&!payload.email&&!payload.visitor_id){crmStatusText('crmLeadFormStatus','أدخل اسمًا أو رقم هاتف أو بريدًا أو Visitor ID على الأقل.','error');return;}
    if(payload.deal_value!==null&&(!Number.isFinite(payload.deal_value)||payload.deal_value<0)){crmStatusText('crmLeadFormStatus','قيمة الصفقة يجب أن تكون رقمًا صفرًا أو أكبر.','error');return;}
    const selectedPageId=$('crmLeadLandingPage')?.value||'';
    const save=$('crmLeadSave');save.disabled=true;crmStatusText('crmLeadFormStatus','جارٍ حفظ العميل...');
    try{
      if(selectedPageId){
        const pageResult=await client.from('landing_pages').select('id,slug,campaign_id,campaign_name').eq('id',selectedPageId).eq('site_id',SITE_ID).maybeSingle();
        if(pageResult.error)throw pageResult.error;
        if(pageResult.data){payload.source_landing_page_id=pageResult.data.id;payload.landing_path=`/${pageResult.data.slug}`;payload.source_campaign_id=pageResult.data.campaign_id||null;payload.source_campaign_name=pageResult.data.campaign_name||null;}
      }
      if(payload.visitor_id){
        let visitQuery=client.from('visits').select('id,landing_path,utm_campaign,campaign_id').eq('site_id',SITE_ID).eq('visitor_id',payload.visitor_id);
        if(payload.landing_path)visitQuery=visitQuery.or(`landing_path.eq.${payload.landing_path},landing_path.like.${payload.landing_path}#%`);
        const visitResult=await visitQuery.order('created_at',{ascending:false}).limit(1).maybeSingle();
        if(!visitResult.error&&visitResult.data){payload.source_visit_id=visitResult.data.id;if(!payload.landing_path&&visitResult.data.landing_path)payload.landing_path=visitResult.data.landing_path;if(!payload.source_campaign_id&&visitResult.data.campaign_id)payload.source_campaign_id=visitResult.data.campaign_id;if(!payload.source_campaign_name&&visitResult.data.utm_campaign)payload.source_campaign_name=visitResult.data.utm_campaign;}
      }
      let duplicate=false;
      if(payload.phone){const result=await client.from('crm_leads').select('id,full_name').eq('site_id',SITE_ID).eq('phone',payload.phone).limit(1);if(result.error)throw result.error;duplicate=duplicate||!!result.data?.length;}
      if(payload.email){const result=await client.from('crm_leads').select('id,full_name').eq('site_id',SITE_ID).eq('email',payload.email).limit(1);if(result.error)throw result.error;duplicate=duplicate||!!result.data?.length;}
      if(duplicate&&!window.confirm('يوجد عميل بنفس رقم الهاتف أو البريد في CRM. هل تريد إنشاء سجل إضافي رغم احتمال التكرار؟'))return;
      const {error}=await client.from('crm_leads').insert(payload);
      if(error)throw error;
      closeCrmLeadModal();await loadCrmLeads();crmStatusText('crmStatusMessage','تمت إضافة العميل إلى CRM.','success');
    }catch(error){crmStatusText('crmLeadFormStatus',`تعذر حفظ العميل: ${error?.message||error}`,'error');}
    finally{save.disabled=false;}
  }
  async function updateCrmLeadStatus(leadId,button){
    const row=button.closest('tr'),select=row?.querySelector('[data-crm-status]'),status=select?.value;
    if(!leadId||!CRM_STATUS_LABELS[status])return;
    button.disabled=true;
    const lead=crmLeads.find(item=>String(item.id)===String(leadId));
    const previousQualification=lead?.qualification_status||'unreviewed';
    const qualification=status==='qualified'?'qualified':status==='spam'?'spam':status==='lost'?'unqualified':(['spam','unqualified'].includes(previousQualification)?'unreviewed':previousQualification);
    const previousStatus=CRM_STATUS_LABELS[lead?.status]||'غير محدد';
    const {error}=await client.from('crm_leads').update({status,qualification_status:qualification}).eq('id',leadId).eq('site_id',SITE_ID);
    if(error){crmStatusText('crmStatusMessage',`تعذر تحديث المرحلة: ${error.message}`,'error');button.disabled=false;return;}
    const activityResult=await client.from('crm_lead_activities').insert({site_id:SITE_ID,lead_id:leadId,activity_type:'status_change',description:`تم تغيير مرحلة العميل من ${previousStatus} إلى ${CRM_STATUS_LABELS[status]}.`});
    await loadCrmLeads();
    crmStatusText('crmStatusMessage',activityResult.error?'تم تحديث المرحلة، لكن تعذر حفظ حدث تغيير المرحلة في سجل المتابعة.':'تم تحديث مرحلة العميل وتسجيل التغيير في سجل المتابعة.',activityResult.error?'error':'success');
  }
  async function addCrmLeadNote(leadId,button){
    const row=button.closest('tr'),input=row?.querySelector('[data-crm-note]'),description=String(input?.value||'').trim();
    if(!description){crmStatusText('crmStatusMessage','اكتب الملاحظة قبل إضافتها.','error');return;}
    button.disabled=true;
    const {error}=await client.from('crm_lead_activities').insert({site_id:SITE_ID,lead_id:leadId,activity_type:'note',description});
    if(error){crmStatusText('crmStatusMessage',`تعذر حفظ المتابعة: ${error.message}`,'error');button.disabled=false;return;}
    await loadCrmLeads();crmStatusText('crmStatusMessage','تم حفظ الملاحظة في سجل المتابعة.','success');
  }

  const fmt = value => value == null ? "—" : new Intl.NumberFormat("ar-SA").format(Number(value));
  function reportNumber(value, maximumFractionDigits=0){
    const number=Number(value);
    return new Intl.NumberFormat('ar-EG',{maximumFractionDigits}).format(Number.isFinite(number)?number:0);
  }
  function reportMoney(value,currency='SAR'){
    const amount=Number(value||0);
    try{return new Intl.NumberFormat('ar-EG',{style:'currency',currency:currency||'SAR',maximumFractionDigits:2}).format(Number.isFinite(amount)?amount:0);}
    catch{return `${fmt(Number.isFinite(amount)?amount:0)} ${currency||''}`.trim();}
  }
  function reportStatusLabel(value){
    return ({ENABLED:'مفعّلة',PAUSED:'متوقفة مؤقتًا',REMOVED:'محذوفة',UNKNOWN:'غير معروفة',UNSPECIFIED:'غير محددة'})[value]||value||'غير معروف';
  }
  function reportChannelLabel(value){
    return ({SEARCH:'بحث',DISPLAY:'شبكة عرض',SHOPPING:'تسوّق',VIDEO:'فيديو',MULTI_CHANNEL:'متعددة القنوات',PERFORMANCE_MAX:'Performance Max',DEMAND_GEN:'Demand Gen',LOCAL:'محلية',SMART:'ذكية',HOTEL:'فنادق',UNKNOWN:'غير معروف',UNSPECIFIED:'غير محدد'})[value]||value||'—';
  }
  const dateFmt = value => value ? new Intl.DateTimeFormat("ar-SA",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Riyadh"}).format(new Date(value)) : "—";
  const arr = value => Array.isArray(value) && value.length ? value.filter(Boolean).join("، ") : "—";
  const esc = value => String(value ?? "—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const setStatus = (message, isError=false) => {
    const node=$('status');
    node.textContent=isError?(message||'حدث خطأ أثناء تنفيذ العملية.') : '';
    node.classList.toggle('error',!!isError);
    node.classList.toggle('is-visible',!!isError);
    if(!isError)node.removeAttribute('title');else node.title=message||'';
  };
  const clip = async value => {try{await navigator.clipboard.writeText(String(value));setStatus("تم النسخ.");}catch{setStatus("تعذر النسخ من المتصفح.",true);}};
  const shortId = value => {const s=String(value||"");return s.length>25?s.slice(0,13)+"…"+s.slice(-8):s;};
  const pathOnly = value => {try{const u=new URL(value,location.origin);return u.pathname||"/";}catch{return String(value||"/").split("?")[0];}};
  const urlParams = value => {try{return new URL(value,location.origin).searchParams;}catch{return new URLSearchParams();}};
  const googleAdsOAuthResult = new URLSearchParams(location.search).get('google_ads_oauth');
  if (googleAdsOAuthResult) {
    // Remove only the one-time OAuth status; keep the selected site_id and #overview.
    const cleanedUrl = new URL(location.href);
    cleanedUrl.searchParams.delete('google_ads_oauth');
    history.replaceState({}, document.title, cleanedUrl.pathname + cleanedUrl.search + cleanedUrl.hash);
  }
  function showGoogleAdsOAuthResult() {
    if (!googleAdsOAuthResult) return;
    const messages = {
      connected: ['تم ربط حساب Google بنجاح، وتم الرجوع إلى لوحة التحكم. يمكنك الآن مزامنة الحسابات الإعلانية.', 'success'],
      state_expired: ['انتهت مهلة عملية الربط. اضغط «ربط حساب Google Ads» لبدء محاولة جديدة؛ لا تستخدم رابط الرجوع القديم.', 'error'],
      state_used: ['تم استخدام رابط الربط من قبل. اضغط «ربط حساب Google Ads» لبدء محاولة جديدة.', 'error'],
      access_changed: ['تغيّرت صلاحيات المستخدم أو حالة الاشتراك أثناء ربط Google. افتح الموقع من البوابة وتأكد من الاشتراك ثم أعد المحاولة.', 'error'],
      state_not_found: ['تعذر العثور على حالة عملية الربط. ابدأ الربط من جديد من هذه اللوحة.', 'error'],
      invalid_return: ['بيانات الرجوع من Google غير مكتملة. ابدأ الربط من جديد من هذه اللوحة.', 'error'],
      cancelled: ['تم إلغاء عملية الربط من Google. يمكنك المحاولة مرة أخرى من اللوحة.', 'error'],
      google_error: ['أعادت Google خطأ أثناء التفويض. ابدأ الربط مرة أخرى، وإذا تكرر الخطأ راجع سجلات الدالة.', 'error'],
      refresh_token_missing: ['لم تُرجع Google رمز Refresh Token. أزل وصول التطبيق من إعدادات حساب Google ثم أعد الربط مع الموافقة على الوصول دون اتصال.', 'error'],
      scope_missing: ['لم يتم منح صلاحية Google Ads. راجع Google Auth Platform → Data Access وأعد الموافقة على نطاق adwords.', 'error'],
      callback_failed: ['تعذر إكمال ربط Google Ads. افتح Supabase → Edge Functions → google-ads-oauth-callback → Logs لمعرفة السبب.', 'error']
    };
    const [message, kind] = messages[googleAdsOAuthResult] || ['رجعت من Google إلى لوحة التحكم، لكن حالة الربط غير معروفة. حدّث الاتصالات للتحقق.', 'error'];
    setGoogleAdsStatus(message, kind);
    if (googleAdsOAuthResult === 'connected') {
      const node = $('googleAdsStatus');
      if (node) node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  function sourceInfo(v){
    const src=v.traffic_source||'';
    if(src==='google_ads'||v.gclid||v.gbraid||v.wbraid)return {label:'Google Ads · معرّف نقرة',kind:'ads'};
    if(src==='utm'||v.utm_source)return {label:`${v.utm_source||'UTM'}${v.utm_medium?' / '+v.utm_medium:''}`,kind:'utm'};
    if(src==='google_referral')return {label:'إحالة Google · غير مؤكدة كإعلان',kind:'google'};
    if(src==='referral')return {label:'إحالة خارجية',kind:'referral'};
    return {label:'مباشر / غير محدد',kind:'direct'};
  }
  function adMeta(v){
    return {
      campaignId:v.campaign_id||null,
      adGroupId:v.ad_group_id||null,
      keyword:v.ad_keyword||v.utm_term||null,
      creative:v.ad_creative_id||null,
      matchType:v.ad_match_type||null,
      device:v.ad_device||null,
      network:v.ad_network||null,
      placement:v.ad_placement||null,
      targetId:v.ad_target_id||null,
      utmCampaign:v.utm_campaign||null,
      adSource:v.ad_source||null,
      utmContent:v.utm_content||null
    };
  }
  function eventLabel(name){return ({page_visit:"زيارة صفحة",page_view:"مشاهدة صفحة",phone_click:"ضغط اتصال",whatsapp_click:"ضغط واتساب",section_navigation:"تنقل لقسم",internal_link_click:"ضغط رابط داخلي",external_link_click:"ضغط رابط خارجي",lead_form_submit_attempt:"محاولة إرسال نموذج",lead_form_response_received:"استجابة نموذج",scroll_depth:"عمق التمرير",page_engagement:"وقت التفاعل",button_click:"ضغط زر"})[name]||name||"نشاط";}

  const DASHBOARD_PAGES = {
    overview: ['نظرة عامة','ملخص أداء مساحة العمل.'],
    'google-ads': ['Google Ads','الحساب المرتبط وأداء الحملات وعبارات البحث.'],
    competitors: ['تحليل المنافسين','مقارنة المواقع والأدلة الإعلانية ومؤشرات المزاد للمنافسين.'],
    visitors: ['ملفات الزوار','استكشف الزوار والزيارات والبيانات التقريبية.'],
    'ai-intelligence': ['ذكاء الزيارات','الخطورة السلوكية واهتمام العميل المحتمل.'],
    sessions: ['الجلسات','توقيت الجلسات ووقت التفاعل ومسار التصفح.'],
    activity: ['النشاط والأحداث','الأزرار والتفاعلات المسجلة بالترتيب الزمني.'],
    conversions: ['التحويلات والعملاء','إشارات التواصل ونتائج العملاء المؤكدة ومصدر الزيارة.'],
    'ip-review': ['جودة الزيارات','مراجعة IP وإدارة الاستبعادات يدويًا.'],
    'click-quality': ['مركز جودة النقرات','تجميع أدلة النقرات وإنشاء طلب مراجعة حسب الفترة المختارة.'],
    crm: ['إدارة العملاء CRM','إدارة بيانات العملاء ومراحل التأهيل والمتابعات.'],
    'landing-pages': ['منشئ صفحات الهبوط','إنشاء صفحات خدمات وحملات على نفس الدومين وربطها بالعملاء والإعلانات.']
  };
  function switchDashboardPage(page, updateUrl=true){
    if(!DASHBOARD_PAGES[page]) page='overview';
    const previousPage=document.querySelector('.dashboard-page.active')?.dataset.page||'';
    if(previousPage==='competitors'&&page!=='competitors')clearCompetitorSearchSession();
    document.querySelectorAll('.dashboard-page').forEach(node=>node.classList.toggle('active',node.dataset.page===page));
    document.querySelectorAll('[data-page-link]').forEach(node=>{const active=node.dataset.pageLink===page;node.classList.toggle('active',active);if(active)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current');});
    $('currentPageTitle').textContent=DASHBOARD_PAGES[page][0];
    $('currentBreadcrumb').textContent=DASHBOARD_PAGES[page][0];
    $('currentPageSubtitle').textContent=DASHBOARD_PAGES[page][1];
    if(page!=='visitors' && !$('detail').classList.contains('hide')){
      $('detail').classList.add('hide');$('visitorDetailBackdrop').classList.remove('show');document.body.classList.remove('visitor-drawer-open');selectedVisitorId=null;
    }
    $('dashboardSidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('show');
    if(updateUrl && location.hash !== '#'+page) history.pushState({},'',location.pathname+location.search+'#'+page);
    if(page==='activity') renderActivityEvents();
    if(page==='ai-intelligence') renderTrafficIntelligence();
    if(page==='conversions') renderConversionIntelligence();
    if(page==='sessions') renderSessionRows();
    if(page==='ip-review'){renderIpAuditRows();void loadGeoExclusionSettings();}
    if(page==='click-quality') void loadClickQualityReport();
    if(page==='crm') void loadCrmLeads();
    if(page==='landing-pages') window.NEXORA_LANDING_BUILDER?.load?.();
    if(page==='google-ads'&&!lastGoogleAdsInsights)void loadGoogleAdsSearchInsights();
    if(page==='competitors'){void loadCompetitorWorkspace();void initCompetitorMap();}
    // Visitor details are shown in a fixed side drawer; no long-page scrolling needed.
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function targetTypeLabel(value){return ({phone:'اتصال',whatsapp:'واتساب',form:'نموذج',section:'قسم',internal:'رابط داخلي',external:'رابط خارجي',button:'زر'})[value]||'—';}
  function eventGroupLabel(name){
    if(name==='phone_click')return 'اتصال';
    if(name==='whatsapp_click')return 'واتساب';
    if(name==='lead_form_submit_attempt'||name==='lead_form_response_received')return 'نموذج';
    if(name==='page_view')return 'مشاهدة';
    if(name==='scroll_depth')return 'تمرير';
    if(name==='page_engagement')return 'تفاعل';
    if(name==='button_click')return 'زر / إجراء';
    return 'تنقل';
  }
  function renderActivityEvents(){
    if(!$('activityRows'))return;
    const q=($('eventSearch')?.value||'').trim().toLowerCase();
    const type=$('eventTypeFilter')?.value||'all';
    const allowed=['phone_click','whatsapp_click','lead_form_submit_attempt','lead_form_response_received','page_view','scroll_depth','page_engagement','button_click'];
    const filtered=trackingEvents.filter(event=>{
      const matchesType=type==='all'||(type==='other'?!allowed.includes(event.event_name):event.event_name===type);
      const haystack=[event.visitor_id,event.ip_address,event.event_name,event.target_type,event.target_label,event.target_key,event.activity_type].join(' ').toLowerCase();
      return matchesType&&(!q||haystack.includes(q));
    });
    $('activityRowsCount').textContent=`عرض ${fmt(filtered.length)} من ${fmt(trackingEvents.length)} حدث`;
    $('activityPageCount').textContent=`${fmt(trackingEvents.length)} حدث`;
    $('navEventCount').textContent=fmt(trackingEvents.length);
    const counts={phone:trackingEvents.filter(e=>e.event_name==='phone_click').length,whatsapp:trackingEvents.filter(e=>e.event_name==='whatsapp_click').length,forms:trackingEvents.filter(e=>e.event_name==='lead_form_submit_attempt').length,responses:trackingEvents.filter(e=>e.event_name==='lead_form_response_received').length};
    $('activitySummary').innerHTML=`<span class="pill">${fmt(trackingEvents.length)} إجمالي الأحداث</span><span class="pill green">${fmt(counts.phone)} ضغطات اتصال</span><span class="pill green">${fmt(counts.whatsapp)} ضغطات واتساب</span><span class="pill gold">${fmt(counts.forms)} محاولات نماذج</span><span class="pill">${fmt(counts.responses)} استجابات نماذج</span>`;
    if(!trackingEventsLoaded && trackingEventsError){$('activityRows').innerHTML=`<div class="empty">${esc(trackingEventsError)}</div>`;return;}
    if(!filtered.length){$('activityRows').innerHTML='<div class="empty">لا توجد أحداث مطابقة للبحث أو الفلتر.</div>';return;}
    $('activityRows').innerHTML=filtered.map(event=>{
      const visitor=event.visitor_id||'';
      const typeClass=event.event_name==='phone_click'||event.event_name==='whatsapp_click'?'green':(['lead_form_submit_attempt','lead_form_response_received'].includes(event.event_name))?'gold':'gray';
      const target=event.target_label||event.target_path||event.target_key||'—';
      return `<article class="activity-card"><div class="activity-card-head"><span class="pill ${typeClass}">${esc(eventLabel(event.event_name))}</span><time>${esc(dateFmt(event.created_at))}</time></div><strong class="activity-card-target">${esc(target)}</strong><div class="activity-card-meta"><span>${esc(targetTypeLabel(event.target_type))}</span><span>${esc(eventGroupLabel(event.event_name))}</span>${event.ip_address?`<span class="id">${esc(event.ip_address)}</span>`:''}</div><div class="activity-card-foot"><span class="id">${esc(shortId(visitor||''))}</span>${visitor?`<button class="btn small" type="button" data-open-event-visitor="${esc(visitor)}">ملف الزائر</button>`:''}</div></article>`;
    }).join('');
  }

  function durationLabel(value){
    const seconds=Math.max(0,Math.floor(Number(value||0)));
    if(seconds<60)return `${fmt(seconds)} ث`;
    const minutes=Math.floor(seconds/60),remain=seconds%60;
    if(minutes<60)return `${fmt(minutes)} د ${fmt(remain)} ث`;
    return `${fmt(Math.floor(minutes/60))} س ${fmt(minutes%60)} د`;
  }
  function renderSessionRows(){
    if(!$('sessionRows'))return;
    const q=($('sessionSearch')?.value||'').trim().toLowerCase();
    const source=$('sessionSourceFilter')?.value||'all';
    const rows=sessionSummaries.filter(s=>{
      const haystack=[s.visitor_id,s.session_id,s.ip_addresses,s.source_labels,s.campaign_ids,s.keyword_terms,s.clicked_targets].join(' ').toLowerCase();
      const sourceMatches=source==='all'||(source==='google_ads'&&(String(s.source_labels||'').includes('google_ads')||String(s.campaign_ids||'').trim()))||(source==='utm'&&String(s.source_labels||'').includes('utm'))||(source==='direct_or_unknown'&&String(s.source_labels||'').includes('direct_or_unknown'))||(source==='referral'&&String(s.source_labels||'').includes('referral'));
      return sourceMatches&&(!q||haystack.includes(q));
    });
    $('sessionPageCount').textContent=`${fmt(sessionSummaries.length)} جلسة`;
    $('sessionRowsCount').textContent=`عرض ${fmt(rows.length)} من ${fmt(sessionSummaries.length)} جلسة`;
    $('navSessionCount').textContent=fmt(sessionSummaries.length);
    $('sessionUpdatedAt').textContent=`آخر تحديث: ${dateFmt(new Date().toISOString())}`;
    if(sessionSummaryError){$('sessionRows').innerHTML=`<div class="empty">تعذر قراءة ملخص الجلسات: ${esc(sessionSummaryError)}. راجع إعدادات الوصول.</div>`;return;}
    if(!rows.length){$('sessionRows').innerHTML='<div class="empty">لا توجد جلسات تطابق البحث أو الفلتر.</div>';return;}
    $('sessionRows').innerHTML=rows.map(s=>{
      const sourceLabel=(s.source_labels||'مباشر / غير محدد').replaceAll('google_ads','Google Ads').replaceAll('google_referral','إحالة Google').replaceAll('direct_or_unknown','مباشر');
      const interactions=Number(s.phone_clicks||0)+Number(s.whatsapp_clicks||0);
      const actions=Number(s.button_clicks||0)+Number(s.form_attempts||0);
      return `<article class="session-card">
        <div class="session-card-head"><div><span class="session-card-date">${esc(dateFmt(s.session_started_at))}</span><strong class="session-card-visitor">${esc(shortId(s.visitor_id||''))}</strong></div><span class="session-source">${esc(sourceLabel)}</span></div>
        <div class="session-card-meta">${s.campaign_ids?`<span>الحملة: ${esc(s.campaign_ids)}</span>`:''}${s.keyword_terms?`<span>الكلمات: ${esc(s.keyword_terms)}</span>`:''}<span class="session-id-sub">Session ID: ${esc(shortId(s.session_id||''))}</span></div>
        <div class="session-card-stats"><div><small>المدة المرصودة</small><b>${esc(durationLabel(s.observed_span_seconds))}</b></div><div><small>وقت التفاعل</small><b>${esc(durationLabel(s.engaged_seconds))}</b></div><div><small>الصفحات</small><b>${fmt(s.page_views)}</b></div><div><small>الزيارات</small><b>${fmt(s.visits_count)}</b></div></div>
        <div class="session-card-actions"><span class="pill green">${fmt(s.phone_clicks)} اتصال</span><span class="pill green">${fmt(s.whatsapp_clicks)} واتساب</span><span class="pill">${fmt(s.button_clicks)} أزرار</span><span class="pill gold">${fmt(s.form_attempts)} نماذج</span><span class="session-card-spacer"></span><button class="btn small primary" type="button" data-open-session-detail="${esc(s.session_id||'')}" data-session-visitor="${esc(s.visitor_id||'')}">عرض الجلسة</button><button class="btn small" type="button" data-open-session-visitor="${esc(s.visitor_id||'')}">ملف الزائر</button></div>
      </article>`;
    }).join('');
  }
  function geoNormalizePlace(value){
    return String(value||'').trim().toLocaleLowerCase().normalize('NFKC')
      .replace(/[\u064B-\u065F\u0670]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
      .replace(/[._-]+/g,' ').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim();
  }
  function geoCampaignRows(){
    return (lastGoogleAdsReport?.campaigns||[]).filter(row=>
      ['SEARCH','DISPLAY'].includes(String(row.channel_type||'').toUpperCase()) &&
      String(row.channel_sub_type||'').toUpperCase()!=='SMART_DISPLAY' &&
      String(row.status||'').toUpperCase()!=='REMOVED' && campaignIdOf(row)
    );
  }
  function geoSetStatus(message='',kind=''){
    const node=$('geoSettingsStatus');if(!node)return;
    node.textContent=message;node.classList.toggle('error',kind==='error');node.classList.toggle('success',kind==='success');node.classList.toggle('loading',kind==='loading');
  }
  function geoParsePlaces(value){
    return [...new Set(String(value||'').split(/[\n\r,،;؛|]+/).map(item=>item.trim()).filter(Boolean))].slice(0,80);
  }
  function geoSelectedCampaign(){
    const id=String($('geoCampaignSelect')?.value||'');
    return geoCampaignRows().find(row=>campaignIdOf(row)===id)||null;
  }
  function renderGeoSettingsSummary(){
    const host=$('geoRulesRows');if(!host)return;
    const rows=geoSettingsRows.slice().sort((a,b)=>String(a.campaign_name||a.campaign_id).localeCompare(String(b.campaign_name||b.campaign_id),'ar'));
    if($('geoRulesCount'))$('geoRulesCount').textContent=`${fmt(rows.length)} قاعدة`;
    if(!rows.length){host.innerHTML='<tr><td colspan="5" class="empty">لا توجد قواعد محفوظة لهذا الحساب حتى الآن.</td></tr>';return;}
    host.innerHTML=rows.map(row=>{
      const scope=Array.isArray(row.allowed_cities)&&row.allowed_cities.length?row.allowed_cities.join('، '):'كل مدن الدولة';
      return `<tr><td>${esc(row.campaign_name||row.campaign_id)}</td><td dir="ltr">${esc(row.allowed_country_code||'SA')}</td><td>${esc(scope)}</td><td><span class="pill ${row.enabled?'green':'gray'}">${row.enabled?'مفعّلة':'متوقفة'}</span></td><td>${esc(dateFmt(row.updated_at||row.created_at))}</td></tr>`;
    }).join('');
  }
  function renderGeoSettingsForm(){
    const campaign=geoSelectedCampaign();
    const mode=$('geoAllowMode')?.value||'country';
    $('geoPlacesField')?.classList.toggle('hide',mode!=='places');
    const saved=geoSettingsRows.find(row=>String(row.campaign_id)===String(campaign?campaignIdOf(campaign):''));
    if(saved){
      $('geoCountryCode').value=String(saved.allowed_country_code||'SA').toUpperCase();
      $('geoAllowMode').value=Array.isArray(saved.allowed_cities)&&saved.allowed_cities.length?'places':'country';
      $('geoAllowedPlaces').value=Array.isArray(saved.allowed_cities)?saved.allowed_cities.join('\n'):'';
      $('geoRuleEnabled').checked=!!saved.enabled;
    }else{
      $('geoCountryCode').value='SA';$('geoAllowMode').value='country';$('geoAllowedPlaces').value='';$('geoRuleEnabled').checked=false;
    }
    $('geoPlacesField')?.classList.toggle('hide',$('geoAllowMode')?.value!=='places');
    $('geoSaveSettings').disabled=!campaign||!selectedGoogleAdsAccount||geoSettingsBusy;
    if(campaign)geoSetStatus(saved?'تم تحميل إعدادات هذه الحملة.':'لم تُحفظ قاعدة لهذه الحملة بعد. اختر النطاق ثم احفظ.');
    else geoSetStatus(selectedGoogleAdsAccount?'حمّل تقرير الحملات، ثم اختر حملة مدعومة.':'اربط حساب Google Ads بهذا الموقع أولًا.');
  }
  async function loadGeoExclusionSettings(){
    if(!$('geoCampaignSelect'))return;
    if(!SITE_ID_IS_VALID||!selectedGoogleAdsAccount){
      geoSettingsRows=[];
      $('geoAccountLabel').value='لا يوجد حساب مرتبط';
      $('geoCampaignSelect').innerHTML='<option value="">اربط حساب Google Ads أولًا</option>';
      $('geoSaveSettings').disabled=true;renderGeoSettingsSummary();renderGeoSettingsForm();return;
    }
    $('geoAccountLabel').value=`${selectedGoogleAdsAccount.descriptive_name||'Google Ads'} · ${selectedGoogleAdsAccount.customer_id}`;
    const campaigns=geoCampaignRows();
    const current=String($('geoCampaignSelect').value||'');
    $('geoCampaignSelect').innerHTML=campaigns.length?campaigns.map(row=>`<option value="${esc(campaignIdOf(row))}">${esc(campaignOptionName(row))} · ${esc(reportChannelLabel(row.channel_type))}</option>`).join(''):'<option value="">لا توجد حملات Search أو Display مدعومة في التقرير الحالي</option>';
    if(campaigns.some(row=>campaignIdOf(row)===current))$('geoCampaignSelect').value=current;
    else if(campaigns.length)$('geoCampaignSelect').value=campaignIdOf(campaigns[0]);
    if(!campaigns.length){geoSettingsRows=[];renderGeoSettingsSummary();renderGeoSettingsForm();return;}
    geoSettingsBusy=true;$('geoSaveSettings').disabled=true;geoSetStatus('جارٍ تحميل قواعد هذا الحساب...','loading');
    try{
      const customerId=String(selectedGoogleAdsAccount.customer_id||'').replace(/\D/g,'');
      const {data,error}=await client.from('google_ads_geo_exclusion_settings')
        .select('id,site_id,customer_id,campaign_id,campaign_name,allowed_country_code,allowed_cities,enabled,created_at,updated_at')
        .eq('site_id',SITE_ID).eq('customer_id',customerId).order('updated_at',{ascending:false});
      if(error)throw error;
      geoSettingsRows=data||[];renderGeoSettingsSummary();renderGeoSettingsForm();
    }catch(error){
      geoSettingsRows=[];renderGeoSettingsSummary();renderGeoSettingsForm();geoSetStatus(`تعذر تحميل القواعد: ${error.message}`,'error');
    }finally{geoSettingsBusy=false;$('geoSaveSettings').disabled=!geoSelectedCampaign()||!selectedGoogleAdsAccount;}
  }
  async function saveGeoExclusionSettings(){
    const campaign=geoSelectedCampaign();
    if(!campaign||!selectedGoogleAdsAccount){geoSetStatus('اختر حملة واربط حساب Google Ads أولًا.','error');return;}
    const countryCode=String($('geoCountryCode').value||'').trim().toUpperCase();
    if(!/^[A-Z]{2}$/.test(countryCode)){geoSetStatus('اكتب رمز دولة صحيحًا من حرفين، مثل SA أو EG أو AE.','error');return;}
    const mode=$('geoAllowMode').value;
    const places=mode==='places'?geoParsePlaces($('geoAllowedPlaces').value):[];
    if(mode==='places'&&!places.length){geoSetStatus('اكتب مدينة أو منطقة واحدة على الأقل، أو اختر كل مدن الدولة.','error');return;}
    const {data:userResult,error:userError}=await client.auth.getUser();
    if(userError||!userResult?.user?.id){geoSetStatus('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.','error');return;}
    const customerId=String(selectedGoogleAdsAccount.customer_id||'').replace(/\D/g,'');
    if(!/^\d{10}$/.test(customerId)){geoSetStatus('رقم حساب Google Ads غير صالح في إعدادات الموقع.','error');return;}
    const campaignId=campaignIdOf(campaign);
    const existing=geoSettingsRows.find(row=>String(row.campaign_id)===campaignId);
    const payload={
      site_id:SITE_ID,customer_id:customerId,campaign_id:campaignId,campaign_name:campaignOptionName(campaign),
      allowed_country_code:countryCode,allowed_cities:places,enabled:!!$('geoRuleEnabled').checked,
      updated_by_user_id:userResult.user.id,updated_at:new Date().toISOString()
    };
    geoSettingsBusy=true;$('geoSaveSettings').disabled=true;geoSetStatus('جارٍ حفظ قاعدة الحملة...','loading');
    try{
      let result;
      if(existing){
        result=await client.from('google_ads_geo_exclusion_settings').update(payload).eq('id',existing.id).eq('site_id',SITE_ID).select('id').single();
      }else{
        result=await client.from('google_ads_geo_exclusion_settings').insert({...payload,created_by_user_id:userResult.user.id}).select('id').single();
      }
      if(result.error)throw result.error;
      await loadGeoExclusionSettings();
      geoSetStatus(payload.enabled?'تم حفظ القاعدة وتفعيلها. الزيارات الجديدة والزيارات القابلة للربط من آخر 7 أيام دخلت طابور المراجعة.':'تم حفظ القاعدة وهي متوقفة؛ لن يحدث استبعاد حتى تفعيلها.','success');
    }catch(error){
      const message=String(error?.message||'تعذر حفظ إعدادات الحملة.');
      geoSetStatus(message.includes('row-level security')||message.includes('permission')?'حسابك لا يملك صلاحية مالك أو مدير لحفظ قواعد الاستبعاد.':`تعذر الحفظ: ${message}`,'error');
    }finally{geoSettingsBusy=false;$('geoSaveSettings').disabled=!geoSelectedCampaign()||!selectedGoogleAdsAccount;}
  }
  function renderIpAuditRows(){
    if(!$('ipAuditRows'))return;
    $('ipAuditCount').textContent=`${fmt(ipAuditRows.length)} عملية`;
    if(!ipAuditRows.length){$('ipAuditRows').innerHTML='<tr><td colspan="6" class="empty">لا توجد عمليات مسجلة.</td></tr>';return;}
    $('ipAuditRows').innerHTML=ipAuditRows.map(row=>{
      const removed=(row.action_type||'EXCLUDE')==='REMOVE';
      return `<tr><td>${esc(dateFmt(row.created_at))}</td><td class="id">${esc(row.ip_address)}</td><td><span class="pill ${removed?'gray':'green'}">${removed?'إلغاء الاستبعاد':'استبعاد'}</span></td><td><span class="pill ${row.scope_type==='ACCOUNT'?'gold':'gray'}">${row.scope_type==='ACCOUNT'?'كل الحساب':'حملة محددة'}</span></td><td>${esc(row.campaign_name||row.campaign_id||'—')}</td><td class="id">${esc(shortId(row.actor_user_id||''))}</td></tr>`;
    }).join('');
    if($('ipExclusionSyncStatus'))$('ipExclusionSyncStatus').textContent=ipExclusionsLastSyncedAt?`آخر تحقق ${dateFmt(ipExclusionsLastSyncedAt)}`:'لم تتم المزامنة';
  }
  function setIpExclusionStatus(message,kind=''){
    const node=$('ipExclusionStatus');if(!node)return;node.textContent=message||'';node.classList.toggle('error',kind==='error');node.classList.toggle('success',kind==='success');
  }
  function activeExclusionsForIp(ip){return activeIpExclusions.filter(row=>normalizedIp(row.ip_address)===normalizedIp(ip));}
  function ipExclusionState(ip){
    const rows=activeExclusionsForIp(ip);
    if(!ipExclusionsSynced)return {label:'تعذر التحقق',account:false,campaigns:[],unknown:true};
    if(rows.some(row=>row.scope_type==='ACCOUNT'))return {label:'مستبعد من الحساب',account:true,campaigns:rows};
    if(rows.length)return {label:`مستبعد من ${fmt(rows.length)} حملة`,account:false,campaigns:rows};
    return {label:'غير مستبعد',account:false,campaigns:[]};
  }
  async function syncGoogleAdsIpExclusions(force=false){
    if(!selectedGoogleAdsAccount){
      activeIpExclusions=[];ipExclusionsSynced=false;
      if($('ipExclusionSyncStatus'))$('ipExclusionSyncStatus').textContent='اربط حساب Google Ads بهذا الموقع أولًا';
      renderIpRows();
      return false;
    }
    const lastSyncMs=ipExclusionsLastSyncedAt?new Date(ipExclusionsLastSyncedAt).getTime():0;
    if(!force&&ipExclusionsSynced&&lastSyncMs&&Date.now()-lastSyncMs<5*60*1000)return true;
    if(ipExclusionsSyncInFlight)return ipExclusionsSyncInFlight;
    ipExclusionsSyncInFlight=(async()=>{
      ipExclusionsSynced=false;
      if($('ipExclusionSyncStatus'))$('ipExclusionSyncStatus').textContent='جارٍ التحقق';
      try{
        const {data,error}=await client.functions.invoke('google-ads-ip-exclusion',{body:{action:'sync',site_id:SITE_ID}});
        if(error)throw new Error(await functionErrorMessage(error));
        if(!data?.success||!Array.isArray(data.exclusions))throw new Error(data?.error||'تعذر قراءة الاستبعادات الفعلية من Google Ads.');
        activeIpExclusions=data.exclusions;
        ipExclusionsSynced=true;ipExclusionsLastSyncedAt=new Date().toISOString();
        if($('ipExclusionSyncStatus'))$('ipExclusionSyncStatus').textContent=`تم التحقق ${dateFmt(ipExclusionsLastSyncedAt)}`;
        renderIpRows();
        return true;
      }catch(error){
        activeIpExclusions=[];ipExclusionsSynced=false;
        if($('ipExclusionSyncStatus'))$('ipExclusionSyncStatus').textContent='فشل التحقق';
        console.warn('Google Ads IP exclusion sync failed:',error);
        renderIpRows();
        return false;
      }finally{ipExclusionsSyncInFlight=null;}
    })();
    return ipExclusionsSyncInFlight;
  }
  function eligibleIpCampaigns(){
    const existing=activeExclusionsForIp(currentExclusionIp);
    if(existing.some(row=>row.scope_type==='ACCOUNT'))return [];
    const excluded=new Set(existing.filter(row=>row.scope_type==='CAMPAIGN').map(row=>String(row.campaign_id||'')));
    return (lastGoogleAdsReport?.campaigns||[]).filter(c=>['SEARCH','DISPLAY'].includes(c.channel_type)&&c.channel_sub_type!=='SMART_DISPLAY'&&c.status!=='REMOVED'&&!excluded.has(String(c.campaign_id||'')));
  }
  function renderIpExclusionManager(){
    if(!currentExclusionIp)return;
    const rules=activeExclusionsForIp(currentExclusionIp);
    const accountRule=rules.find(row=>row.scope_type==='ACCOUNT');
    $('ipActiveExclusions').innerHTML=rules.length?rules.map(rule=>{
      const account=rule.scope_type==='ACCOUNT';
      const scope=account?'كل حساب Google Ads':`حملة: ${esc(rule.campaign_name||rule.campaign_id||'—')}`;
      return `<article class="ip-active-rule"><div><strong><span class="pill green">مستبعد حاليًا</span> ${account?'استبعاد على مستوى الحساب':'استبعاد على مستوى الحملة'}</strong><small>${scope}</small></div><button class="btn small" type="button" data-remove-ip-exclusion data-scope="${esc(rule.scope_type)}" data-campaign-id="${esc(rule.campaign_id||'')}">إلغاء الاستبعاد</button></article>`;
    }).join(''):'<div class="empty" style="padding:8px">هذا العنوان غير مستبعد حاليًا في Google Ads.</div>';
    $('ipAddExclusionPanel').classList.toggle('hide',!!accountRule);
    if(accountRule){$('applyIpExclusion').disabled=true;return;}
    if($('ipExclusionScope').value==='ACCOUNT')$('ipExclusionScope').value='CAMPAIGN';
    $('ipCampaignWrap').classList.remove('hide');
    $('applyIpExclusion').disabled=!ipExclusionsSynced||!$('ipExclusionCampaign').value;
  }
  async function populateIpCampaigns(){
    const select=$('ipExclusionCampaign');
    if(!lastGoogleAdsReport){await loadGoogleAdsCampaignReport();}
    const campaigns=eligibleIpCampaigns();
    select.innerHTML=campaigns.length?campaigns.map(c=>`<option value="${esc(c.campaign_id)}">${esc(c.name)} · ${esc(reportChannelLabel(c.channel_type))}</option>`).join(''):'<option value="">لا توجد حملات متاحة</option>';
    const accountScope=$('ipExclusionScope').value==='ACCOUNT';
    const accountAlready=activeExclusionsForIp(currentExclusionIp).some(row=>row.scope_type==='ACCOUNT');
    $('applyIpExclusion').disabled=!ipExclusionsSynced||accountAlready||(accountScope?false:!campaigns.length);
    renderIpExclusionManager();
  }
  async function openIpExclusionModal(ip){
    currentExclusionIp=String(ip||'').replace(/\/(32|128)$/,'');
    $('ipExclusionAddress').textContent=currentExclusionIp;
    $('ipExclusionScope').value='CAMPAIGN';$('ipCampaignWrap').classList.remove('hide');
    $('ipExclusionModal').classList.remove('hide');
    $('ipActiveExclusions').innerHTML='<div class="empty">جارٍ التحقق من Google Ads...</div>';
    $('applyIpExclusion').disabled=true;setIpExclusionStatus('');
    const synced=await syncGoogleAdsIpExclusions();
    if(!synced){$('ipActiveExclusions').innerHTML='<div class="empty">تعذر التحقق من الحالة الحالية. حدّث الاتصال ثم أعد المحاولة.</div>';setIpExclusionStatus('تعذر الاتصال بـ Google Ads للتحقق من الحالة.','error');return;}
    await populateIpCampaigns();
  }
  async function applyIpExclusion(){
    const button=$('applyIpExclusion');
    if(!currentExclusionIp||!ipExclusionsSynced)return;
    const scope=$('ipExclusionScope').value;
    const campaignId=$('ipExclusionCampaign').value;
    if(scope==='CAMPAIGN'&&!campaignId){setIpExclusionStatus('اختر حملة أولًا.','error');return;}
    if(activeExclusionsForIp(currentExclusionIp).some(row=>row.scope_type==='ACCOUNT')){setIpExclusionStatus('العنوان مستبعد على مستوى الحساب بالفعل.','error');return;}
    button.disabled=true;setIpExclusionStatus('جارٍ تنفيذ الاستبعاد...');
    try{
      const body={action:'exclude',site_id:SITE_ID,ip_address:currentExclusionIp,scope_type:scope,confirmation:true,reason:null};
      if(scope==='CAMPAIGN')body.campaign_id=campaignId;
      const {data,error}=await client.functions.invoke('google-ads-ip-exclusion',{body});
      if(error)throw new Error(await functionErrorMessage(error));
      if(!data?.success)throw new Error(data?.error||'لم يؤكد Google Ads تنفيذ الاستبعاد.');
      setIpExclusionStatus('تم الاستبعاد.','success');
      await Promise.all([syncGoogleAdsIpExclusions(true),loadIpExclusionAudit()]);
      renderIpRows();await populateIpCampaigns();
    }catch(error){setIpExclusionStatus(error instanceof Error?error.message:'تعذر تنفيذ الاستبعاد.','error');button.disabled=false;}
  }
  async function removeIpExclusion(scopeType,campaignId){
    if(!currentExclusionIp)return;
    setIpExclusionStatus('جارٍ إلغاء الاستبعاد...');
    const ruleButton=$('ipActiveExclusions').querySelector(`[data-remove-ip-exclusion][data-scope="${scopeType}"][data-campaign-id="${campaignId||''}"]`);
    if(ruleButton)ruleButton.disabled=true;
    try{
      const {data,error}=await client.functions.invoke('google-ads-ip-exclusion',{body:{action:'remove',site_id:SITE_ID,ip_address:currentExclusionIp,scope_type:scopeType,campaign_id:campaignId||null,confirmation:true}});
      if(error)throw new Error(await functionErrorMessage(error));
      if(!data?.success)throw new Error(data?.error||'لم يؤكد Google Ads إلغاء الاستبعاد.');
      setIpExclusionStatus('تم إلغاء الاستبعاد.','success');
      await Promise.all([syncGoogleAdsIpExclusions(true),loadIpExclusionAudit()]);
      renderIpRows();await populateIpCampaigns();
    }catch(error){setIpExclusionStatus(error instanceof Error?error.message:'تعذر إلغاء الاستبعاد.','error');if(ruleButton)ruleButton.disabled=false;}
  }

  let sessionReplayPlayer = null;
  let sessionReplayPlayerModule = null;
  function destroySessionReplayPlayer(){
    try{if(sessionReplayPlayer&&typeof sessionReplayPlayer.$destroy==='function')sessionReplayPlayer.$destroy();}catch(_){}
    sessionReplayPlayer=null;
    if($('sessionReplayPlayer'))$('sessionReplayPlayer').innerHTML='';
    $('sessionReplayViewer')?.classList.add('hide');
  }
  function loadReplayStyles(){
    if(document.getElementById('rrwebPlayerStyles'))return Promise.resolve();
    return new Promise(resolve=>{
      const link=document.createElement('link');link.id='rrwebPlayerStyles';link.rel='stylesheet';link.href='https://cdn.rrweb.com/rrweb-player/current/style.css';
      let settled=false;
      const finish=()=>{if(settled)return;settled=true;resolve();};
      link.onload=finish;
      link.onerror=()=>{console.warn('[NEXORA Replay] rrweb-player stylesheet could not load; continuing with player fallback.');finish();};
      window.setTimeout(finish,5000);
      document.head.appendChild(link);
    });
  }
  function loadReplayUmd(){
    if(typeof window.rrwebPlayer==='function')return Promise.resolve(window.rrwebPlayer);
    if(window.__nexoraRrwebPlayerUmdPromise)return window.__nexoraRrwebPlayerUmdPromise;
    window.__nexoraRrwebPlayerUmdPromise=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='https://cdn.rrweb.com/rrweb-player/current/rrweb-player.umd.cjs';script.async=true;
      script.onload=()=>{const candidate=window.rrwebPlayer?.default||window.rrwebPlayer;if(typeof candidate==='function')resolve(candidate);else reject(new Error('ملف UMD تم تحميله لكن لم يظهر rrwebPlayer على window.'));};
      script.onerror=()=>reject(new Error('تعذر تحميل بديل UMD لمشغل الجلسات.'));
      document.head.appendChild(script);
    }).catch(error=>{window.__nexoraRrwebPlayerUmdPromise=null;throw error;});
    return window.__nexoraRrwebPlayerUmdPromise;
  }
  async function getSessionReplayPlayerModule(){
    await loadReplayStyles();
    if(sessionReplayPlayerModule)return sessionReplayPlayerModule;
    try{
      const module=await import('https://cdn.rrweb.com/rrweb-player/current/rrweb-player.js');
      const Player=module.default||module.rrwebPlayer;
      if(typeof Player!=='function')throw new Error('ESM rrweb-player did not expose a default player constructor.');
      sessionReplayPlayerModule=Player;
      return Player;
    }catch(esmError){
      console.warn('[NEXORA Replay] ESM player failed; trying the official UMD fallback.',esmError);
      sessionReplayPlayerModule=await loadReplayUmd();
      return sessionReplayPlayerModule;
    }
  }
  function renderSessionReplayRecordings(rows,error){
    const node=$('sessionReplayList');if(!node)return;
    destroySessionReplayPlayer();
    if(error){node.innerHTML=`<div class="empty">تعذر تحميل تسجيلات الجلسة. تأكد من تنفيذ Migration الخاصة بـ Session Replay وسياسات القراءة.</div>`;return;}
    if(!rows.length){node.innerHTML='<div class="empty">لا يوجد تسجيل مرئي لهذه الجلسة بعد. تظهر التسجيلات الجديدة بعد بدء تسجيل الجلسة.</div>';return;}
    node.innerHTML=rows.map((row,index)=>{
      const duration=durationLabel(Math.round(Number(row.duration_ms||0)/1000));
      const status=row.recording_status==='completed'?'مكتمل':'تسجيل جزئي';
      return `<article class="session-replay-recording"><div><strong>${esc(row.page_path||`صفحة ${index+1}`)}</strong><small>${esc(dateFmt(row.started_at))} · ${esc(duration)} · ${fmt(row.event_count||0)} حدث · ${esc(status)}</small></div><button class="btn small primary" type="button" data-open-session-replay="${esc(row.id)}" data-replay-path="${esc(row.page_path||'/')}">مشاهدة</button></article>`;
    }).join('');
  }
  async function openSessionReplayRecording(recordingId,pagePath){
    const viewer=$('sessionReplayViewer'),target=$('sessionReplayPlayer');
    if(!recordingId||!viewer||!target)return;
    destroySessionReplayPlayer();
    viewer.classList.remove('hide');
    $('sessionReplayViewerTitle').textContent=`مشاهدة الصفحة ${pagePath||''}`;
    target.innerHTML='<div class="empty" style="color:#526176;padding:24px">جارٍ تحميل التسجيل...</div>';
    try{
      const {data,error}=await client.from('session_replay_chunks').select('chunk_index,events').eq('recording_id',recordingId).order('chunk_index',{ascending:true}).limit(5000);
      if(error)throw error;
      const rawEvents=(data||[]).flatMap(row=>Array.isArray(row.events)?row.events:[]);
      const events=rawEvents.map((event,index)=>({event,index})).filter(({event})=>event&&typeof event==='object'&&Number.isFinite(Number(event.type))&&Number.isFinite(Number(event.timestamp))).sort((a,b)=>Number(a.event.timestamp)-Number(b.event.timestamp)||a.index-b.index).map(item=>item.event);
      if(!events.length){target.innerHTML='<div class="empty" style="color:#526176;padding:24px">التسجيل لا يحتوي أحداث rrweb صالحة. جرّب جلسة جديدة بعد التأكد من اكتمال رفع التسجيل.</div>';return;}
      const typeCounts=events.reduce((acc,event)=>{const type=String(event.type);acc[type]=(acc[type]||0)+1;return acc;},{});
      const hasFullSnapshot=events.some(event=>Number(event.type)===2);
      if(!hasFullSnapshot){target.innerHTML=`<div class="replay-diagnostic"><strong>هذا التسجيل لا يحتوي على لقطة الصفحة الأساسية (Full Snapshot).</strong><p>عدد الأحداث المحفوظة: ${events.length} · أنواع الأحداث: ${esc(JSON.stringify(typeCounts))}.</p><p>لا يمكن إعادة بناء هذا التسجيل. بعد تحديث كود NEXORA على الموقع، افتح زيارة جديدة وانتظر حتى يكتمل التسجيل ثم أعد المحاولة. التسجيلات الناقصة السابقة ستظل غير قابلة للاستعادة.</p></div>`;return;}
      const Player=await getSessionReplayPlayerModule();
      if(typeof Player!=='function')throw new Error('لم يتم العثور على مُنشئ rrweb-player بعد تجربة ESM وUMD.');

      // Render rrweb without its built-in controller. NEXORA owns a separate
      // toolbar below the replay stage so its controls never get clipped.
      target.innerHTML=`
        <div class="nx-replay-stage" id="nxReplayStage"></div>
        <div class="nx-replay-toolbar" id="nxReplayToolbar" dir="rtl">
          <div class="nx-replay-toolbar-main">
            <div class="nx-replay-controls-left">
              <button class="nx-replay-primary" type="button" id="nxReplayToggle" aria-label="تشغيل التسجيل">▶ تشغيل</button>
              <span class="nx-replay-clock"><span id="nxReplayCurrent">00:00</span> / <span id="nxReplayDuration">00:00</span></span>
            </div>
            <div class="nx-replay-controls-right">
              <label class="nx-replay-speed-wrap" for="nxReplaySpeed">السرعة
                <select class="nx-replay-speed" id="nxReplaySpeed">
                  <option value="0.5">0.5×</option>
                  <option value="1" selected>1×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2×</option>
                  <option value="4">4×</option>
                </select>
              </label>
              <button type="button" id="nxReplaySkipInactive" aria-pressed="false">تخطي الخمول: لا</button>
              <button type="button" id="nxReplayFullscreen">⛶ تكبير</button>
            </div>
          </div>
          <input class="nx-replay-timeline" id="nxReplayTimeline" type="range" min="0" max="1000" step="10" value="0" aria-label="موضع التسجيل">
          <div class="nx-replay-hint">استخدم شريط التقدم للانتقال إلى أي لحظة في الجلسة.</div>
        </div>`;

      const stage=$('nxReplayStage');
      const width=Math.max(320,Math.min(1400,stage.clientWidth||target.clientWidth||900));
      const height=Math.max(360,Math.min(600,Math.floor(window.innerHeight*0.58)));
      sessionReplayPlayer=new Player({target:stage,props:{events,width,height,autoPlay:false,showController:false,speed:1,maxScale:1}});
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      sessionReplayPlayer?.triggerResize?.();
      if(!stage.querySelector('.rr-player')){
        target.innerHTML='<div class="empty" style="color:#526176;padding:24px">تم تحميل بيانات الجلسة لكن المشغّل لم ينشئ واجهة العرض. حدّث الصفحة وجرب مرة أخرى؛ إذا استمرت المشكلة أرسل Console Error.</div>';
        sessionReplayPlayer?.$destroy?.();sessionReplayPlayer=null;return;
      }

      const toggle=$('nxReplayToggle');
      const current=$('nxReplayCurrent');
      const durationNode=$('nxReplayDuration');
      const timeline=$('nxReplayTimeline');
      const speed=$('nxReplaySpeed');
      const skip=$('nxReplaySkipInactive');
      const fullscreen=$('nxReplayFullscreen');
      const meta=sessionReplayPlayer.getMetaData?.()||{};
      const totalTime=Math.max(0,Number(meta.totalTime)||0);
      let playing=false;
      let skipInactive=false;
      let currentOffset=0;

      const clock=value=>{
        const seconds=Math.max(0,Math.floor((Number(value)||0)/1000));
        const minutes=Math.floor(seconds/60);
        const remainder=seconds%60;
        return `${String(minutes).padStart(2,'0')}:${String(remainder).padStart(2,'0')}`;
      };
      const setPlaying=value=>{
        playing=!!value;
        toggle.textContent=playing?'❚❚ إيقاف مؤقت':'▶ تشغيل';
        toggle.setAttribute('aria-label',playing?'إيقاف مؤقت':'تشغيل التسجيل');
      };
      const setOffset=value=>{
        const bounded=Math.max(0,Math.min(totalTime,Number(value)||0));
        currentOffset=bounded;
        timeline.value=String(bounded);
        current.textContent=clock(bounded);
      };
      const normalizedTime=value=>{
        let number=Number(value);
        if(!Number.isFinite(number))return 0;
        const startTime=Number(meta.startTime)||0;
        const endTime=Number(meta.endTime)||0;
        if(startTime&&number>=startTime&&(!endTime||number<=endTime+1000))number-=startTime;
        return Math.max(0,Math.min(totalTime,number));
      };

      timeline.max=String(Math.max(1,totalTime));
      timeline.step='100';
      durationNode.textContent=clock(totalTime);
      setOffset(0);

      toggle.addEventListener('click',()=>{
        if(playing){sessionReplayPlayer.pause();setPlaying(false);}
        else{sessionReplayPlayer.play();setPlaying(true);}
      });
      speed.addEventListener('change',()=>sessionReplayPlayer?.setSpeed(Number(speed.value)||1));
      timeline.addEventListener('input',()=>{
        current.textContent=clock(Number(timeline.value));
      });
      timeline.addEventListener('change',()=>{
        const seekTo=Number(timeline.value)||0;
        sessionReplayPlayer?.goto(seekTo,false);
        setOffset(seekTo);
        setPlaying(false);
      });
      skip.addEventListener('click',()=>{
        sessionReplayPlayer?.toggleSkipInactive();
        skipInactive=!skipInactive;
        skip.textContent=`تخطي الخمول: ${skipInactive?'نعم':'لا'}`;
        skip.setAttribute('aria-pressed',String(skipInactive));
      });
      fullscreen.addEventListener('click',async()=>{
        try{
          if(!document.fullscreenElement){await viewer.requestFullscreen?.();}
          else{await document.exitFullscreen?.();}
        }catch(error){console.warn('Replay fullscreen unavailable',error);}
        window.setTimeout(()=>sessionReplayPlayer?.triggerResize?.(),150);
      });
      if(!window.__nexoraReplayFullscreenListener){
        window.__nexoraReplayFullscreenListener=true;
        document.addEventListener('fullscreenchange',()=>{
          const button=$('nxReplayFullscreen');
          if(button)button.textContent=document.fullscreenElement?'⛶ تصغير':'⛶ تكبير';
          window.setTimeout(()=>sessionReplayPlayer?.triggerResize?.(),120);
        });
      }
      sessionReplayPlayer.addEventListener('ui-update-current-time',event=>{
        const payload=event?.payload;
        const time=typeof payload==='number'?payload:(payload?.currentTime??payload?.time??0);
        setOffset(normalizedTime(time));
      });
      sessionReplayPlayer.addEventListener('ui-update-progress',event=>{
        const progress=Number(event?.payload);
        if(Number.isFinite(progress)&&progress>=0&&progress<=1&&totalTime>0){
          const fromProgress=progress*totalTime;
          if(Math.abs(fromProgress-currentOffset)>1200)setOffset(fromProgress);
        }
      });
      sessionReplayPlayer.addEventListener('ui-update-player-state',event=>{
        const payload=event?.payload;
        const state=typeof payload==='string'?payload:(payload?.state??payload?.status??'');
        if(state==='playing'||state==='paused'||state==='live')setPlaying(state==='playing'||state==='live');
      });
      sessionReplayPlayer.addEventListener('finish',()=>setPlaying(false));
    }catch(error){console.error('[NEXORA Replay] playback error',error);target.innerHTML=`<div class="empty" style="color:#526176;padding:24px">تعذر تشغيل التسجيل: ${esc(error.message||'خطأ غير معروف')}<br><small>تحقق من تحميل rrweb-player وحالة شبكة CDN، ثم افتح Console للحصول على تفاصيل الخطأ.</small></div>`;}
  }
  async function openSessionDetail(visitorId,sessionId){
    if(!visitorId||!sessionId)return;
    destroySessionReplayPlayer();
    $('sessionReplayList').innerHTML='<div class="empty">جارٍ البحث عن تسجيلات الجلسة...</div>';
    $('sessionDetailTitle').textContent='تفاصيل الجلسة';
    $('sessionDetailMeta').textContent=`${shortId(visitorId)} · ${shortId(sessionId)}`;
    $('sessionDetailSummary').innerHTML='';
    $('sessionDetailRows').innerHTML='<div class="empty">جارٍ تحميل تفاصيل الجلسة...</div>';
    $('sessionDetailModal').classList.remove('hide');
    try{
      const [eventResult,visitResult,replayResult]=await Promise.all([
        client.from('visit_events').select('created_at,event_name,page_path,target_type,target_path,target_label,target_key,scroll_percent,engagement_ms,ip_address').eq('site_id',SITE_ID).eq('visitor_id',visitorId).eq('session_id',sessionId).order('created_at',{ascending:true}).limit(500),
        client.from('visits').select('created_at,page_url,landing_path,traffic_source,campaign_id,ad_group_id,ad_keyword,ad_match_type,device_type,browser,operating_system,country,city').eq('site_id',SITE_ID).eq('visitor_id',visitorId).eq('session_id',sessionId).order('created_at',{ascending:true}).limit(500),
        client.from('session_replay_recordings').select('id,page_path,started_at,ended_at,duration_ms,event_count,chunk_count,recording_status').eq('site_id',SITE_ID).eq('visitor_id',visitorId).eq('session_id',sessionId).order('started_at',{ascending:true}).limit(100)
      ]);
      if(eventResult.error)throw eventResult.error;
      if(visitResult.error)throw visitResult.error;
      renderSessionReplayRecordings(replayResult.data||[],replayResult.error);
      const events=(eventResult.data||[]).map(row=>({...row,record_type:'event'}));
      const visits=(visitResult.data||[]).map(row=>({...row,record_type:'visit',event_name:'page_visit',page_path:row.landing_path||pathOnly(row.page_url),target_label:'دخول صفحة'}));
      const rows=[...visits,...events].sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
      const engaged=(eventResult.data||[]).filter(x=>x.event_name==='page_engagement').reduce((sum,x)=>sum+Number(x.engagement_ms||0),0);
      const clicks=(eventResult.data||[]).filter(x=>['phone_click','whatsapp_click','button_click','lead_form_submit_attempt'].includes(x.event_name)).length;
      const first=rows[0]?.created_at||null,last=rows[rows.length-1]?.created_at||null;
      const observed=first&&last?Math.max(0,Math.round((new Date(last)-new Date(first))/1000)):0;
      $('sessionDetailSummary').innerHTML=[
        ['الفترة المرصودة',durationLabel(observed)],['وقت الصفحة المرئي',durationLabel(Math.round(engaged/1000))],['عدد الأحداث',fmt(events.length)],['الضغطات ومحاولات النماذج',fmt(clicks)],['الزيارات',fmt(visits.length)],['الجهاز',arr((visitResult.data||[]).map(x=>x.device_type))],['الدولة / المدينة',arr((visitResult.data||[]).flatMap(x=>[x.country,x.city]))],['مصدر الزيارة',arr((visitResult.data||[]).map(x=>x.traffic_source))]
      ].map(([k,v])=>`<div class="mini"><span>${esc(k)}</span><b>${esc(v||'—')}</b></div>`).join('');
      $('sessionDetailRows').innerHTML=rows.length?rows.map((row,index)=>{
        const label=row.record_type==='visit'?'زيارة صفحة':eventLabel(row.event_name);
        const target=row.target_label||row.target_path||row.target_key||(row.scroll_percent!=null?`وصل التمرير إلى ${row.scroll_percent}%`:row.engagement_ms!=null?`${Math.round(row.engagement_ms/1000)} ثانية تفاعل`:'تفاعل مسجل');
        const source=row.record_type==='visit'?[row.traffic_source,row.campaign_id,row.ad_group_id,row.ad_keyword].filter(Boolean).join(' · '):row.ip_address||'';
        const typeClass=row.record_type==='visit'?'visit':(['phone_click','whatsapp_click'].includes(row.event_name)?'conversion':'event');
        return `<article class="session-timeline-item"><span class="session-timeline-index">${fmt(index+1)}</span><div class="session-timeline-content"><div class="session-timeline-top"><strong>${esc(label)}</strong><time>${esc(dateFmt(row.created_at))}</time></div><div class="session-timeline-page">${esc(row.page_path||'/')}</div><p>${esc(target)}</p>${source?`<small>${esc(source)}</small>`:''}</div><span class="session-event-mark ${typeClass}"></span></article>`;
      }).join(''):'<div class="empty">لا توجد أحداث أو زيارات لهذه الجلسة.</div>';
    }catch(error){
      $('sessionDetailRows').innerHTML=`<div class="empty">تعذر قراءة تفاصيل الجلسة: ${esc(error.message||'خطأ غير معروف')}</div>`;
    }
  }

  function setPageTab(tabId){
    document.querySelectorAll('[data-tab]').forEach(b=>{const active=b.dataset.tab===tabId;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});
    $('visitsPane').classList.toggle('hide',tabId!=='visitsPane');
    $('timelinePane').classList.toggle('hide',tabId!=='timelinePane');
  }
  async function showSession(session){
    document.body.classList.toggle('is-authenticated', !!session);
    if(!session){
      $('login').classList.add('hide');$('app').classList.add('hide');
      const next = new URL('./dashboard.html', window.location.href);
      if (SITE_ID_IS_VALID) next.searchParams.set('site_id', SITE_ID);
      next.hash = 'overview';
      const portal = new URL(PORTAL_URL, window.location.href);
      portal.searchParams.set('next', next.pathname + next.search + next.hash);
      window.location.replace(portal.toString());
      return;
    }
    const analyticsEntryStartedAt = Date.now();
    if(!SITE_ID_IS_VALID){
      window.location.replace(PORTAL_URL + '?access=site_required');
      return;
    }

    // A site id in the URL is only a selector, never authorization. Supabase checks
    // membership, active workspace/site and active subscription on every entry.
    // Resolve membership/subscription permission and site metadata in parallel.
    // The site row is still protected by RLS; the RPC remains the authoritative gate.
    const [accessResult, siteResult] = await Promise.all([
      client.rpc('can_access_site_dashboard',{p_site_id:SITE_ID}),
      client.from('sites').select('id,name,domain,is_active,workspace_id').eq('id',SITE_ID).maybeSingle()
    ]);
    const allowed = accessResult.data;
    const accessError = accessResult.error;
    const site = siteResult.data;
    const siteError = siteResult.error;
    if(accessError || allowed !== true){
      window.location.replace(PORTAL_URL + '?access=denied');
      return;
    }
    if(siteError || !site || site.is_active !== true){
      window.location.replace(PORTAL_URL + '?access=site_unavailable');
      return;
    }
    activeSiteContext=site;
    const siteName=site.name||site.domain||'الموقع';
    const siteDomain=site.domain||'—';
    document.title=`${siteName} | NEXORA Growth Intelligence`;
    if($('currentSiteName'))$('currentSiteName').textContent=siteName;
    if($('currentSiteDomain'))$('currentSiteDomain').textContent=siteDomain;
    if($('currentSiteBreadcrumb'))$('currentSiteBreadcrumb').textContent=siteName;
    if($('overviewSiteName'))$('overviewSiteName').textContent=siteName;
    if($('overviewSiteDomain'))$('overviewSiteDomain').textContent=siteDomain;
    if($('gadsOverviewSiteName'))$('gadsOverviewSiteName').textContent=siteName;

    // Keep the branded entry animation visible for at least three seconds, including auth/site checks.
    const bootRemaining = Math.max(0, 3000 - (Date.now() - analyticsEntryStartedAt));
    if (bootRemaining) await new Promise(resolve => window.setTimeout(resolve, bootRemaining));
    $('dashboardBoot')?.classList.add('hide');$('login').classList.add('hide');$('app').classList.remove('hide');$('backToPortal').classList.remove('hide');$('refresh').classList.remove('hide');$('signOut').classList.remove('hide');$('adminLabel').textContent=session.user.email||"حساب NEXORA";
    // Each portal entry starts from the Overview page with unfiltered traffic.
    selectedAdsCampaignId='all';selectedAdsCampaignName='';selectedTrafficFilter='all';
    if($('globalCampaignFilter'))$('globalCampaignFilter').value='all';
    if($('globalTrafficFilter'))$('globalTrafficFilter').value='all';
    if($('adsCampaignFilter'))$('adsCampaignFilter').value='all';
    switchDashboardPage('overview',false);
    setGlobalDateDefaults();
    updateGoogleAdsScopeUI();
    await Promise.all([loadProfiles(), loadGoogleAdsConnections()]);
    if (selectedGoogleAdsAccount) {
      await syncGoogleAdsIpExclusions();
      await loadGoogleAdsCampaignReport();
    } else {
      lastGoogleAdsReport = null;
      setGoogleAdsReportStatus('اربط حساب Google Ads بهذا الموقع لعرض بيانات الحملات.');
      if ($('gadsCampaignCount')) $('gadsCampaignCount').textContent = 'لا يوجد حساب مرتبط';
      if ($('gadsCampaignRows')) $('gadsCampaignRows').innerHTML = '<div class="gads-report-empty">لم يتم اختيار حساب Google Ads لهذا الموقع بعد.</div>';
      updateGoogleAdsOverview();
    }
    showGoogleAdsOAuthResult();
  }

  async function loadProfiles(){
    $('refresh').classList.add('loading');
    setStatus('جارٍ تحميل البيانات للفترة المحددة...');
    const visitColumns='visitor_id,session_id,ip_address,device_type,operating_system,browser,country,city,isp,traffic_source,ad_source,ad_keyword,utm_source,utm_medium,utm_campaign,gclid,gbraid,wbraid,campaign_id,created_at';
    const [profileResult,presenceResult,ipResult,visitsResult] = await Promise.all([
      client.from('nexora_visitor_profiles_by_site').select('*').eq('site_id',SITE_ID).order('last_seen_at',{ascending:false}).limit(1000),
      client.from('visitor_presence').select('site_id,visitor_id,session_id,last_seen_at').eq('site_id',SITE_ID).gte('last_seen_at',new Date(Date.now()-120000).toISOString()).limit(2000),
      client.from('nexora_ip_activity_summary_by_site').select('*').eq('site_id',SITE_ID).order('visit_count',{ascending:false}).limit(1000),
      fetchPagedRows('visits',visitColumns,query=>{
        query=addGlobalDateFilter(query,'created_at');
        if(selectedAdsCampaignId!=='all')query=query.eq('campaign_id',selectedAdsCampaignId);
        return query;
      })
    ]).then(values=>values.map(value=>value),error=>{throw error;}).catch(error=>[null,null,null,{error}]);
    if(visitsResult?.error){
      $('refresh').classList.remove('loading');
      setStatus(`تعذر تطبيق الفلتر على الزيارات: ${visitsResult.error.message||visitsResult.error}`,true);
      return;
    }
    if(profileResult?.error){
      $('refresh').classList.remove('loading');
      profiles=[];renderStats();
      $('visitorRows').innerHTML=`<tr><td colspan="12" class="empty">تعذر تحميل البيانات: ${esc(profileResult.error.message)}<br>تحقق من صلاحيات الإدارة وسياسات RLS.</td></tr>`;
      setStatus('فشل تحميل ملفات الزوار',true);return;
    }
    allProfileRows=profileResult?.data||[];
    allIpSummaryRows=ipResult?.data||[];
    livePresence=presenceResult?.error?[]:(presenceResult?.data||[]);
    scopedVisitRows=(visitsResult||[]).filter(visit=>{
      const attributed=isCampaignAttributedVisit(visit);
      if(selectedTrafficFilter==='campaigns'&&!attributed)return false;
      if(selectedTrafficFilter==='non_campaign'&&attributed)return false;
      return true;
    });
    scopedSessionIds=new Set(scopedVisitRows.map(row=>String(row.session_id||'')).filter(Boolean));
    profiles=buildScopedProfiles(allProfileRows,scopedVisitRows,livePresence);
    ipRows=buildScopedIpRows(scopedVisitRows,allIpSummaryRows);
    await Promise.all([loadTrackingEvents(),loadSessionSummaries(),loadIpExclusionAudit(),syncGoogleAdsIpExclusions(),loadAiVisitorReviews()]);
    $('refresh').classList.remove('loading');
    renderStats();renderProfiles();renderIpRows();renderTrafficIntelligence();renderConversionIntelligence();renderGrowthCenter();
    if(presenceResult?.error)console.warn('Presence query unavailable:',presenceResult.error.message);
    if(ipResult?.error)console.warn('IP summary metadata unavailable:',ipResult.error.message);
    setStatus(trackingEventsError?`تعذرت قراءة أحداث التفاعل: ${trackingEventsError}`:'',!!trackingEventsError);
    $('updatedAt').textContent=`آخر تحديث: ${dateFmt(new Date().toISOString())}`;
    if(selectedVisitorId&&profiles.some(p=>p.visitor_id===selectedVisitorId))await openVisitor(selectedVisitorId);
    else if(selectedVisitorId){$('detail').classList.add('hide');$('visitorDetailBackdrop').classList.remove('show');document.body.classList.remove('visitor-drawer-open');selectedVisitorId=null;}
  }
  // Prefer raw recorded events; use view aggregates only if both event sources are unavailable.
  function phoneCountFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).phone : Number(profile?.phone_click_count || 0));
  }
  function whatsappCountFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).whatsapp : Number(profile?.whatsapp_click_count || 0));
  }
  function totalEventsFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).total : Number(profile?.event_count || 0));
  }
  function leadFormsFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).forms : Number(profile?.lead_form_attempt_count || 0));
  }
  function leadFormResponsesFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).formResponses : 0);
  }
  function scrollEventsFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).scroll : Number(profile?.scroll_event_count || 0));
  }
  function engagementMsFor(profile){
    return Math.max(0, trackingEventsLoaded ? eventCountsForVisitor(profile?.visitor_id).engagementMs : Number(profile?.total_engagement_ms || 0));
  }
  function ipPhoneCountFor(row){
    return Math.max(0, trackingEventsLoaded ? eventCountsForIp(row?.ip_address).phone : Number(row?.phone_click_count || 0));
  }
  function ipWhatsappCountFor(row){
    return Math.max(0, trackingEventsLoaded ? eventCountsForIp(row?.ip_address).whatsapp : Number(row?.whatsapp_click_count || 0));
  }

  function behaviorEventsFor(profile){return eventsByVisitor.get(String(profile?.visitor_id||''))||[];}
  function behaviorAssessment(profile){
    const events=behaviorEventsFor(profile);
    const unavailable={
      version:'rules-v4.0',trackingAvailable:false,dataAdequate:false,
      risk:null,lead:null,coverage:'منخفضة',coverageScore:0,
      riskLabel:'غير متاح',leadLabel:'غير متاح',
      riskReasons:['مصدر أحداث التفاعل غير متاح؛ لا يمكن حساب درجة موثوقة.'],
      leadReasons:['لا يتم إصدار درجة اهتمام عند تعذر تحميل الأحداث.'],
      eventCount:0,phone:0,whatsapp:0,forms:0,responses:0,
      pageViews:0,uniquePages:0,scrolls:0,engagementMs:0,
      phoneSessions:0,whatsappSessions:0,formSessions:0,riskSignals:0
    };
    if(!trackingEventsLoaded||!window.NEXORA_INTELLIGENCE||typeof window.NEXORA_INTELLIGENCE.evaluate!=='function')return unavailable;
    return window.NEXORA_INTELLIGENCE.evaluate({profile,events,trackingAvailable:true});
  }
  function scoreBar(value,type){return `<div class="ai-score-track"><div class="ai-score-fill ${type}" style="width:${Math.max(0,Math.min(100,Number(value)||0))}%"></div></div>`;}
  function rebuildAiVisitorReviewIndex(){
    const index=new Map();
    for(const review of aiVisitorReviews){
      const key=String(review.visitor_id||'');
      if(key&&!index.has(key))index.set(key,review);
    }
    aiVisitorReviewIndex=index;
  }
  async function loadAiVisitorReviews(){
    aiReviewsLoaded=false;aiReviewsLoadError=null;
    const {data,error}=await client.from('ai_visitor_reviews')
      .select('id,visitor_id,review_outcome,review_notes,reviewer_user_id,risk_score,lead_score,data_coverage,risk_reasons,lead_reasons,algorithm_version,created_at')
      .eq('site_id',SITE_ID).order('created_at',{ascending:false}).limit(5000);
    if(error){aiVisitorReviews=[];aiVisitorReviewIndex=new Map();aiReviewsLoadError=error.message||'تعذر تحميل سجل المراجعات';return;}
    aiVisitorReviews=data||[];rebuildAiVisitorReviewIndex();aiReviewsLoaded=true;
  }
  function aiReviewForVisitor(visitorId){return aiVisitorReviewIndex.get(String(visitorId||''))||null;}
  function reviewOutcomeLabel(value){return AI_REVIEW_OUTCOMES[value]||'غير مصنف';}
  function reviewBadgeTone(value){return AI_REVIEW_ALERT.has(value)?'alert':AI_REVIEW_POSITIVE.has(value)?'positive':value==='suspicious_activity'?'neutral':'';}
  function renderDetailReviewPanel(profile){
    const panel=$('detailReviewPanel');if(!panel)return;
    const visitorId=String(profile?.visitor_id||'');
    const latest=aiReviewForVisitor(visitorId);
    const select=$('detailReviewOutcome'),notes=$('detailReviewNotes'),status=$('detailReviewStatus');
    if(select)select.value=latest?.review_outcome||'';
    if(notes)notes.value='';
    if(status){status.textContent='';status.classList.remove('error');}
    const save=$('saveVisitorReview');if(save)save.disabled=aiReviewSaving||!aiReviewsLoaded;
    if(!aiReviewsLoaded){
      $('detailReviewHistoryCount').textContent='غير متاح';
      $('detailReviewHistory').innerHTML=`<div class="empty">${esc(aiReviewsLoadError||'تعذر تحميل سجل المراجعات. تأكد من تنفيذ ملف SQL المرفق أولًا.')}</div>`;
      if(status)status.textContent='يلزم إنشاء جدول المراجعات في Supabase قبل الحفظ.';
      return;
    }
    const history=aiVisitorReviews.filter(row=>String(row.visitor_id)===visitorId).slice(0,8);
    $('detailReviewHistoryCount').textContent=`${fmt(history.length)} مراجعة`;
    $('detailReviewHistory').innerHTML=history.length?history.map(row=>{
      const scoreParts=[];
      if(row.risk_score!==null&&row.risk_score!==undefined)scoreParts.push(`خطر ${row.risk_score}%`);
      if(row.lead_score!==null&&row.lead_score!==undefined)scoreParts.push(`اهتمام ${row.lead_score}%`);
      return `<article class="visitor-review-entry"><div><strong>${esc(reviewOutcomeLabel(row.review_outcome))}</strong><br><small>${esc(dateFmt(row.created_at))} · ${esc(row.algorithm_version||'نسخة تقييم غير محددة')}</small></div><span class="visitor-review-score">${esc(scoreParts.join(' / ')||'—')}</span>${row.review_notes?`<p>${esc(row.review_notes)}</p>`:''}</article>`;
    }).join(''):'<div class="empty">لا توجد مراجعات محفوظة لهذا الزائر حتى الآن.</div>';
  }
  async function saveCurrentVisitorReview(){
    if(aiReviewSaving)return;
    const visitorId=String(selectedVisitorId||'');
    const profile=profiles.find(item=>String(item.visitor_id)===visitorId);
    const outcome=$('detailReviewOutcome')?.value||'';
    const notes=String($('detailReviewNotes')?.value||'').trim();
    const button=$('saveVisitorReview'),status=$('detailReviewStatus');
    if(!profile||!visitorId){status.textContent='تعذر تحديد ملف الزائر المفتوح.';status.classList.add('error');return;}
    if(!Object.prototype.hasOwnProperty.call(AI_REVIEW_OUTCOMES,outcome)){status.textContent='اختر نتيجة المراجعة أولًا.';status.classList.add('error');return;}
    if(notes.length>1000){status.textContent='الملاحظات أطول من الحد المسموح.';status.classList.add('error');return;}
    if(!aiReviewsLoaded){status.textContent='سجل المراجعات غير متاح. نفّذ ملف SQL أولًا.';status.classList.add('error');return;}
    aiReviewSaving=true;button.disabled=true;status.classList.remove('error');status.textContent='جارٍ حفظ نتيجة المراجعة...';
    try{
      const {data:userData,error:userError}=await client.auth.getUser();
      if(userError||!userData?.user)throw new Error('انتهت جلسة الدخول أو تعذر التحقق من حساب المراجع. سجّل الدخول مجددًا.');
      const assessment=behaviorAssessment(profile);
      const record={
        site_id:SITE_ID,visitor_id:visitorId,reviewer_user_id:userData.user.id,review_outcome:outcome,
        review_notes:notes||null,
        risk_score:assessment.trackingAvailable&&assessment.dataAdequate?assessment.risk:null,
        lead_score:assessment.trackingAvailable&&assessment.dataAdequate?assessment.lead:null,data_coverage:assessment.coverage,
        risk_reasons:assessment.riskReasons,lead_reasons:assessment.leadReasons,
        algorithm_version:AI_REVIEW_VERSION
      };
      const {data,error}=await client.from('ai_visitor_reviews').insert(record)
        .select('id,visitor_id,review_outcome,review_notes,reviewer_user_id,risk_score,lead_score,data_coverage,risk_reasons,lead_reasons,algorithm_version,created_at').single();
      if(error)throw error;
      aiVisitorReviews.unshift(data);rebuildAiVisitorReviewIndex();
      status.textContent='تم حفظ المراجعة وسجل درجات التقييم بنجاح.';
      $('detailReviewNotes').value='';
      renderTrafficIntelligence();renderConversionIntelligence();renderDetailReviewPanel(profile);
      $('detailReviewStatus').textContent='تم حفظ المراجعة وسجل درجات التقييم بنجاح.';
    }catch(error){
      status.textContent=`تعذر الحفظ: ${error?.message||error}`;status.classList.add('error');
    }finally{
      aiReviewSaving=false;button.disabled=!aiReviewsLoaded;
    }
  }
  function renderTrafficIntelligence(){
    if(!$('aiVisitorCards'))return;
    const assessed=profiles.map(profile=>({profile,assessment:behaviorAssessment(profile),review:aiReviewForVisitor(profile.visitor_id)}));
    const enough=item=>item.assessment.trackingAvailable&&item.assessment.dataAdequate&&item.assessment.coverageScore>=30;
    const highRisk=assessed.filter(item=>enough(item)&&item.assessment.risk>=65).length;
    const highIntent=assessed.filter(item=>enough(item)&&item.assessment.lead>=65).length;
    const limited=assessed.filter(item=>!enough(item)||item.assessment.coverage==='منخفضة').length;
    const reviewed=assessed.filter(item=>!!item.review).length;
    const confirmed=assessed.filter(item=>item.review&&AI_REVIEW_ALERT.has(item.review.review_outcome)).length;
    $('aiAnalyzedCount').textContent=fmt(assessed.length);
    $('aiHighRiskCount').textContent=fmt(highRisk);
    $('aiHighIntentCount').textContent=fmt(highIntent);
    $('aiLimitedDataCount').textContent=fmt(limited);
    if($('aiReviewedCount'))$('aiReviewedCount').textContent=fmt(reviewed);
    if($('aiConfirmedCount'))$('aiConfirmedCount').textContent=fmt(confirmed);
    if($('navAiRiskCount'))$('navAiRiskCount').textContent=fmt(highRisk);
    const query=($('aiVisitorSearch')?.value||'').trim().toLowerCase();
    const mode=$('aiVisitorFilter')?.value||aiVisitorFilterMode;
    aiVisitorFilterMode=mode;
    const filtered=assessed.filter(({profile,assessment,review})=>{
      const adequate=assessment.trackingAvailable&&assessment.dataAdequate&&assessment.coverageScore>=30;
      if(query&&!String(profile.visitor_id||'').toLowerCase().includes(query))return false;
      if(mode==='risk'&&!(adequate&&assessment.risk>=65))return false;
      if(mode==='monitor'&&!(adequate&&assessment.risk>=35&&assessment.risk<65))return false;
      if(mode==='lead'&&!(adequate&&assessment.lead!==null&&assessment.lead>=65))return false;
      if(mode==='limited'&&adequate&&assessment.coverage!=='منخفضة')return false;
      if(mode==='unreviewed'&&review)return false;
      if(Object.prototype.hasOwnProperty.call(AI_REVIEW_OUTCOMES,mode)&&(!review||review.review_outcome!==mode))return false;
      return true;
    }).sort((a,b)=>{
      const ar=a.assessment.trackingAvailable&&a.assessment.risk!==null?a.assessment.risk:-1;
      const br=b.assessment.trackingAvailable&&b.assessment.risk!==null?b.assessment.risk:-1;
      const al=a.assessment.lead===null?-1:a.assessment.lead;
      const bl=b.assessment.lead===null?-1:b.assessment.lead;
      return br-ar||bl-al||new Date(b.profile.last_seen_at||0)-new Date(a.profile.last_seen_at||0);
    });
    $('aiResultsCount').textContent=`عرض ${fmt(filtered.length)} من ${fmt(assessed.length)} زائر`;
    if(!trackingEventsLoaded){$('aiVisitorCards').innerHTML=`<div class="empty">مصدر أحداث التفاعل غير متاح حاليًا؛ لا يمكن حساب درجة الخطورة السلوكية. ${esc(trackingEventsError||'تحقق من صلاحية تحميل الأحداث ثم حدّث البيانات.')}</div>`;return;}
    if(!filtered.length){$('aiVisitorCards').innerHTML='<div class="empty">لا توجد نتائج مطابقة لهذا الفلتر.</div>';return;}
    $('aiVisitorCards').innerHTML=filtered.map(({profile:p,assessment:a,review})=>{
      const adequate=a.dataAdequate&&a.coverageScore>=30;
      const riskValue=adequate&&a.risk!==null?`${a.risk}%`:'—';
      const leadValue=adequate&&a.lead!==null?`${a.lead}%`:'—';
      const riskClass=!adequate?'score-unavailable':a.risk>=65?'risk-high':a.risk>=35?'risk-medium':'risk-low';
      const leadClass=!adequate?'score-unavailable':a.lead>=65?'lead-high':a.lead>=35?'lead-medium':'lead-low';
      const reasons=a.riskReasons.length?a.riskReasons.slice(0,2):['لا توجد إشارات احتيال سلوكية قوية في البيانات المتاحة.'];
      const intent=a.leadReasons.length?a.leadReasons.slice(0,3):['لا توجد بعد إشارات كافية على اهتمام واضح.'];
      const reviewBadge=review?`<span class="ai-review-badge ${reviewBadgeTone(review.review_outcome)}">مراجعة: ${esc(reviewOutcomeLabel(review.review_outcome))}</span>`:'<span class="ai-review-badge">لم تتم المراجعة البشرية</span>';
      const scoreHtml=`<div class="ai-score-pair"><div class="ai-score-block"><div class="ai-score-top"><small>درجة الخطورة</small><strong>${riskValue}</strong></div>${adequate?scoreBar(a.risk,'risk'):'<div class="ai-score-unavailable"><small class="count">بيانات غير كافية للتقييم</small></div>'}</div><div class="ai-score-block"><div class="ai-score-top"><small>اهتمام العميل</small><strong>${leadValue}</strong></div>${adequate?scoreBar(a.lead,'lead'):'<div class="ai-score-unavailable"><small class="count">بيانات غير كافية للتقييم</small></div>'}</div></div>`;
      return `<article class="ai-visitor-card"><div class="ai-visitor-head"><div><span class="ai-visitor-id">${esc(p.visitor_id||'—')}</span><small class="ai-visitor-date">آخر ظهور: ${esc(dateFmt(p.last_seen_at))}</small></div><div class="ai-visitor-badges"><span class="ai-badge ${riskClass}">${esc(a.riskLabel)} · ${riskValue}</span><span class="ai-badge ${leadClass}">${esc(a.leadLabel)} · ${leadValue}</span></div></div>${scoreHtml}<div class="ai-card-meta"><span>${fmt(p.visit_count)} زيارة</span><span>${fmt(p.session_count)} جلسة</span><span>${fmt(a.eventCount)} حدث</span><span>${fmt(a.responses)} استجابة نموذج</span><span>${fmt(Math.round(a.engagementMs/1000))} ثانية تفاعل</span></div><div class="ai-reasons"><b>إشارات الخطورة:</b> ${esc(reasons.join(' · '))}<br><b>إشارات الاهتمام:</b> ${esc(intent.join(' · '))}</div><div class="ai-review-state">${reviewBadge}</div><div class="ai-card-actions"><span class="ai-confidence">كفاية البيانات: ${esc(a.coverage)} · ${fmt(a.coverageScore)}%</span><button class="btn small primary" type="button" data-open-ai-visitor="${esc(p.visitor_id)}">فتح ملف الزائر</button></div></article>`;
    }).join('');
  }
  function renderDetailBehaviorAssessment(profile){
    const host=$('detailAiAssessment');if(!host)return;
    const a=behaviorAssessment(profile);
    const adequate=a.trackingAvailable&&a.dataAdequate&&a.coverageScore>=30;
    const riskText=adequate&&a.risk!==null?`${a.risk}%`:a.trackingAvailable?'—':'غير متاح';
    const leadText=adequate&&a.lead!==null?`${a.lead}%`:a.trackingAvailable?'—':'غير متاح';
    const riskDescription=adequate?a.riskLabel:'البيانات المتاحة لا تكفي لإصدار تقييم؛ لا نستنتج أن الزائر آمن أو محتال.';
    const riskReasons=a.riskReasons.length?a.riskReasons:['لا توجد مؤشرات مراجعة قابلة للاعتماد حاليًا.'];
    const leadReasons=a.leadReasons.length?a.leadReasons:['لم تتوفر بيانات كافية لإصدار درجة اهتمام.'];
    host.innerHTML=`<article class="detail-ai-score"><header><span>درجة الخطورة</span><strong>${riskText}</strong></header>${adequate?scoreBar(a.risk,'risk'):''}<p>${esc(riskDescription)}</p></article><article class="detail-ai-score"><header><span>اهتمام العميل المحتمل</span><strong>${leadText}</strong></header>${adequate?scoreBar(a.lead,'lead'):''}<p>${esc(adequate?a.leadLabel:'بيانات غير كافية')}</p></article><div class="detail-ai-reasons"><b>لماذا ظهرت هذه النتيجة؟</b><ul>${riskReasons.map(x=>`<li>${esc(x)}</li>`).join('')}${leadReasons.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div><div class="detail-ai-coverage">كفاية البيانات: ${esc(a.coverage)} (${fmt(a.coverageScore)}%) · ${fmt(a.eventCount)} حدث متاح. التقييم تجريبي وقابل للتفسير، وليس إثباتًا للاحتيال أو لكون الزائر عميلًا فعليًا. رد iframe لا يثبت حفظ الطلب. لا يتم الحظر تلقائيًا.</div>`;
  }

  const CONVERSION_EVENT_NAMES = new Set(['phone_click','whatsapp_click','lead_form_submit_attempt','lead_form_response_received']);
  function latestScopedReviews(){
    const visible=new Set(profiles.map(profile=>String(profile.visitor_id||'')));
    const latest=new Map();
    for(const review of aiVisitorReviews){
      const key=String(review.visitor_id||'');
      if(key&&visible.has(key)&&!latest.has(key))latest.set(key,review);
    }
    return latest;
  }
  function conversionAttributionBySession(){
    const map=new Map();
    const rows=[...(scopedVisitRows||[])].sort((a,b)=>new Date(a.created_at||0)-new Date(b.created_at||0));
    for(const visit of rows){if(visit.session_id)map.set(String(visit.session_id),visit);}
    return map;
  }
  function renderConversionIntelligence(){
    if(!$('conversionEvents'))return;
    const events=(trackingEvents||[]).filter(event=>CONVERSION_EVENT_NAMES.has(event.event_name));
    const count=name=>events.filter(event=>event.event_name===name).length;
    const visitors=name=>new Set(events.filter(event=>event.event_name===name).map(event=>String(event.visitor_id||'')).filter(Boolean)).size;
    const phone=count('phone_click'),wa=count('whatsapp_click'),forms=count('lead_form_submit_attempt'),responses=count('lead_form_response_received');
    $('convPhoneCount').textContent=fmt(phone);$('convPhoneVisitors').textContent=`${fmt(visitors('phone_click'))} زائرًا مميزًا`;
    $('convWhatsappCount').textContent=fmt(wa);$('convWhatsappVisitors').textContent=`${fmt(visitors('whatsapp_click'))} زائرًا مميزًا`;
    $('convFormAttempts').textContent=fmt(forms);$('convFormResponses').textContent=fmt(responses);
    const latest=latestScopedReviews();
    const outcomeCounts={qualified_lead:0,contacted:0,converted_customer:0,not_interested:0,suspicious_activity:0,confirmed_spam:0,confirmed_automation:0,unknown:0};
    for(const review of latest.values())if(Object.prototype.hasOwnProperty.call(outcomeCounts,review.review_outcome))outcomeCounts[review.review_outcome]++;
    $('convQualifiedLeads').textContent=fmt(outcomeCounts.qualified_lead);
    $('convConvertedCustomers').textContent=fmt(outcomeCounts.converted_customer);
    const sessionMap=conversionAttributionBySession();
    const ordered=[...events].sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
    $('conversionEventCount').textContent=`${fmt(ordered.length)} إشارة`;
    $('navConversionCount').textContent=fmt(ordered.length);
    if(!trackingEventsLoaded&&trackingEventsError){$('conversionEvents').innerHTML=`<div class="conversion-empty">تعذر تحميل الأحداث: ${esc(trackingEventsError)}</div>`;}
    else if(!ordered.length){$('conversionEvents').innerHTML='<div class="conversion-empty">لا توجد إشارات تواصل في الفترة والفلاتر الحالية.</div>';}
    else $('conversionEvents').innerHTML=ordered.slice(0,45).map(event=>{
      const visit=sessionMap.get(String(event.session_id||''));
      const source=visit?.traffic_source||visit?.utm_source||visit?.ad_source||'مصدر غير محدد';
      const campaign=visit?.campaign_id||visit?.utm_campaign||'';
      const sourceLabel=String(source).replaceAll('google_ads','Google Ads').replaceAll('direct_or_unknown','مباشر / غير محدد');
      const state=aiReviewForVisitor(event.visitor_id);
      const eventName=eventLabel(event.event_name);
      const target=event.target_label||event.target_key||event.page_path||'تفاعل مسجل';
      return `<article class="conversion-event-card"><div class="conversion-event-main"><div class="conversion-event-top"><strong>${esc(eventName)}</strong><span class="conversion-source-pill">${esc(sourceLabel)}</span>${campaign?`<span class="conversion-source-pill">حملة: ${esc(campaign)}</span>`:''}</div><small>${esc(target)} · ${esc(dateFmt(event.created_at))}</small><div class="conversion-event-meta"><span>الزائر: <b class="id">${esc(shortId(event.visitor_id||''))}</b></span><span>المراجعة: ${esc(state?reviewOutcomeLabel(state.review_outcome):'لم تتم المراجعة')}</span></div></div><div class="conversion-event-actions">${event.visitor_id?`<button class="btn small" type="button" data-open-conversion-visitor="${esc(event.visitor_id)}">فتح ملف الزائر</button>`:''}</div></article>`;
    }).join('');
    const reviewList=[...latest.entries()].map(([visitorId,review])=>({visitorId,review})).filter(item=>['qualified_lead','contacted','converted_customer','not_interested','suspicious_activity','confirmed_spam','confirmed_automation'].includes(item.review.review_outcome)).sort((a,b)=>new Date(b.review.created_at||0)-new Date(a.review.created_at||0));
    $('conversionLeadCount').textContent=`${fmt(reviewList.length)} نتيجة بشرية`;
    $('conversionLeadCounts').innerHTML=[
      ['عميل محتمل',outcomeCounts.qualified_lead],['تم التواصل',outcomeCounts.contacted],['عميل فعلي',outcomeCounts.converted_customer],['غير مهتم',outcomeCounts.not_interested]
    ].map(([label,value])=>`<div class="conversion-count-item"><small>${esc(label)}</small><b>${fmt(value)}</b></div>`).join('');
    $('conversionLeadRows').innerHTML=reviewList.length?reviewList.slice(0,18).map(({visitorId,review})=>{
      const profile=profiles.find(item=>String(item.visitor_id)===visitorId);
      const assessment=profile?behaviorAssessment(profile):null;
      return `<article class="conversion-lead-card"><div class="conversion-lead-main"><strong>${esc(reviewOutcomeLabel(review.review_outcome))}</strong><small>${esc(shortId(visitorId))} · ${esc(dateFmt(review.created_at))}${assessment&&assessment.lead!==null?` · اهتمام ${fmt(assessment.lead)}%` : ''}</small>${review.review_notes?`<small>${esc(review.review_notes)}</small>`:''}</div><button class="btn small" type="button" data-open-conversion-visitor="${esc(visitorId)}">ملف الزائر</button></article>`;
    }).join(''):'<div class="conversion-empty">لا توجد نتائج مراجعة بشرية ضمن الزوار الحاليين. راجع الزوار من قسم ذكاء الزيارات.</div>';
  }

  function renderGrowthCenter(){
    const signals=$('journeySignals'),recommendations=$('growthRecommendations'),leadQueue=$('growthLeadQueue');
    if(!signals||!recommendations||!leadQueue)return;
    if(!trackingEventsLoaded){
      $('growthDataStatus').textContent='أحداث التفاعل غير متاحة';
      signals.innerHTML=[['زوار ضغطوا اتصال','—','غير متاح'],['زوار فتحوا واتساب','—','غير متاح'],['محاولات النماذج','—','غير متاح'],['استجابات النموذج','—','غير متاح']].map(([label,value,note])=>`<article class="growth-signal"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`).join('');
      recommendations.innerHTML=`<article class="growth-recommendation is-warning"><span class="growth-recommendation-icon">!</span><div><strong>تعذر تحليل رحلة الزوار</strong><p>${esc(trackingEventsError||'مصدر أحداث التفاعل غير متاح. لا تعتمد على درجات الخطورة أو الاهتمام قبل عودة البيانات.')}</p><button class="btn small" type="button" data-growth-page="activity">مراجعة الأحداث</button></div></article>`;
      leadQueue.innerHTML='<div class="growth-empty">لا يمكن ترتيب العملاء المحتملين دون سجل أحداث متاح.</div>';
      recommendations.querySelectorAll('[data-growth-page]').forEach(button=>button.addEventListener('click',()=>switchDashboardPage(button.dataset.growthPage)));
      return;
    }
    const count=name=>trackingEvents.filter(event=>event.event_name===name).length;
    const unique=name=>new Set(trackingEvents.filter(event=>event.event_name===name).map(event=>String(event.visitor_id||'')).filter(Boolean)).size;
    const phone=count('phone_click'),wa=count('whatsapp_click'),forms=count('lead_form_submit_attempt'),responses=count('lead_form_response_received');
    $('growthDataStatus').textContent=`${fmt(trackingEvents.length)} حدث ضمن الفلاتر الحالية`;
    signals.innerHTML=[
      ['زوار ضغطوا اتصال',fmt(unique('phone_click')),`${fmt(phone)} ضغطات مسجلة`],
      ['زوار فتحوا واتساب',fmt(unique('whatsapp_click')),`${fmt(wa)} ضغطات مسجلة`],
      ['محاولات النماذج',fmt(forms),'محاولات إرسال مرصودة'],
      ['استجابات النموذج',fmt(responses),'إطار النموذج ردّ — تحقق من الحفظ']
    ].map(([label,value,note])=>`<article class="growth-signal"><span>${label}</span><strong>${value}</strong><small>${note}</small></article>`).join('');

    const assessed=profiles.map(profile=>({profile,assessment:behaviorAssessment(profile),review:aiReviewForVisitor(profile.visitor_id)}));
    const highRisk=assessed.filter(item=>item.assessment.trackingAvailable&&item.assessment.dataAdequate&&item.assessment.risk!==null&&item.assessment.risk>=65&&!['confirmed_spam','confirmed_automation'].includes(item.review?.review_outcome));
    const highIntent=assessed.filter(item=>item.assessment.dataAdequate&&item.assessment.lead!==null&&item.assessment.lead>=65&&!['not_interested','confirmed_spam','confirmed_automation'].includes(item.review?.review_outcome));
    const reviewedLeads=assessed.filter(item=>['qualified_lead','contacted'].includes(item.review?.review_outcome));
    const actions=[];
    if(highRisk.length)actions.push({tone:'warning',icon:'⌕',title:`راجع ${fmt(highRisk.length)} زائرًا لديهم إشارات سلوكية مرتفعة`,body:'هذه أولوية مراجعة فقط وليست دليلًا على الاحتيال. افتح سجل الأحداث وتأكد من وجود أكثر من إشارة مستقلة قبل أي إجراء.',page:'ai-intelligence',cta:'مراجعة الزوار'});
    if(highIntent.length)actions.push({tone:'positive',icon:'↗',title:`ابدأ بالمتابعة مع ${fmt(highIntent.length)} زائر ذوي اهتمام مرتفع`,body:'الترتيب مبني على إشارات التفاعل والعودة للنشاط. افتح الملف وسجّل نتيجة التواصل يدويًا لتكوين سجل عملاء موثوق.',page:'ai-intelligence',cta:'فتح قائمة العملاء'});
    if(forms>0&&responses<forms)actions.push({tone:'info',icon:'▤',title:'راجع اكتمال رحلة إرسال النموذج',body:`هناك ${fmt(forms)} محاولة مقابل ${fmt(responses)} استجابة مرصودة. قد تكون هناك محاولات لم يصل بعدها رد إلى إطار النموذج؛ هذا لا يثبت فشل الحفظ أو نجاحه.`,page:'conversions',cta:'مراجعة إشارات النماذج'});
    if(phone+wa>0&&reviewedLeads.length===0)actions.push({tone:'info',icon:'☎',title:'حوّل إشارات التواصل إلى نتائج موثقة',body:'سجل نتيجة كل تواصل داخل ملف الزائر: عميل محتمل، تم التواصل، عميل فعلي، أو غير مهتم. هكذا تتحسن قراءة جودة الحملات بدل الاعتماد على النقرات وحدها.',page:'conversions',cta:'تسجيل نتائج العملاء'});
    const selectedAdsCampaign=(lastGoogleAdsReport?.campaigns||[]).find(row=>String(row.campaign_id||'')===String(selectedAdsCampaignId));
    const adClicks=Number(selectedAdsCampaign?.clicks||0);
    const adConversions=Number(selectedAdsCampaign?.conversions||0);
    if(selectedAdsCampaignId!=='all'&&selectedAdsCampaign&&adClicks>0&&adConversions===0)actions.push({tone:'warning',icon:'↗',title:'الحملة المختارة لديها نقرات دون تحويلات مسجلة',body:'تحقق من إعدادات التحويل وربط الأحداث والفترة المحددة قبل الحكم على أداء الحملة. عدم ظهور تحويل لا يعني بالضرورة عدم وجود مكالمات أو طلبات.',page:'google-ads',cta:'مراجعة تقرير الحملة'});
    if(!actions.length){
      if(!trackingEvents.length)actions.push({tone:'info',icon:'◎',title:'لا توجد أحداث تفاعل ضمن الفلاتر الحالية',body:'جرّب فترة زمنية أوسع أو تأكد من أن كود التتبع يعمل على النسخة المنشورة من الموقع.',page:'activity',cta:'مراجعة النشاط'});
      else actions.push({tone:'positive',icon:'✓',title:'لا توجد أولوية استثنائية الآن',body:'استمر في مراجعة العملاء المحتملين وتسجيل النتائج البشرية. استخدم فلتر التاريخ والحملة لمقارنة الفترات بنفس المعايير.',page:'conversions',cta:'متابعة العملاء'});
    }
    recommendations.innerHTML=actions.slice(0,4).map(item=>`<article class="growth-recommendation ${item.tone==='warning'?'is-warning':item.tone==='positive'?'is-positive':''}"><span class="growth-recommendation-icon">${item.icon}</span><div><strong>${esc(item.title)}</strong><p>${esc(item.body)}</p><button class="btn small" type="button" data-growth-page="${esc(item.page)}">${esc(item.cta)}</button></div></article>`).join('');

    const ranked=assessed.filter(item=>item.assessment.dataAdequate&&item.assessment.lead!==null&&item.assessment.lead>=35&&!['not_interested','confirmed_spam','confirmed_automation'].includes(item.review?.review_outcome))
      .sort((a,b)=>b.assessment.lead-a.assessment.lead||new Date(b.profile.last_seen_at||0)-new Date(a.profile.last_seen_at||0)).slice(0,5);
    leadQueue.innerHTML=ranked.length?ranked.map(({profile,assessment,review})=>`<button type="button" class="growth-lead-row" data-open-growth-visitor="${esc(profile.visitor_id)}"><span class="growth-lead-score">${assessment.lead}<small>%</small></span><span class="growth-lead-copy"><strong>${esc(shortId(profile.visitor_id))}</strong><small>${fmt(profile.visit_count)} زيارة · ${fmt(assessment.phone)} اتصال · ${fmt(assessment.whatsapp)} واتساب</small><small>${esc(review?reviewOutcomeLabel(review.review_outcome):'بانتظار مراجعة بشرية')}</small></span><span class="growth-lead-arrow">←</span></button>`).join(''):'<div class="growth-empty">لا توجد ملفات ذات اهتمام كافٍ ضمن الفترة الحالية. ستظهر هنا عند تسجيل إشارات تفاعل مناسبة.</div>';
    leadQueue.querySelectorAll('[data-open-growth-visitor]').forEach(button=>button.addEventListener('click',()=>openVisitor(button.dataset.openGrowthVisitor)));
    recommendations.querySelectorAll('[data-growth-page]').forEach(button=>button.addEventListener('click',()=>switchDashboardPage(button.dataset.growthPage)));
  }
  function exportAiAssessmentCsv(){
    const headers=['visitor_id','risk_score','risk_status','lead_score','lead_status','data_coverage','visits','sessions','events','phone_clicks','whatsapp_clicks','form_attempts','form_frame_responses','human_review','risk_reasons','lead_reasons','last_seen_at'];
    const rows=profiles.map(profile=>{
      const a=behaviorAssessment(profile),review=aiReviewForVisitor(profile.visitor_id);
      return [profile.visitor_id,a.trackingAvailable&&a.dataAdequate?a.risk:'',a.trackingAvailable?a.riskLabel:'unavailable',a.trackingAvailable&&a.dataAdequate?a.lead:'',a.leadLabel,a.coverage,profile.visit_count,profile.session_count,a.eventCount,a.phone,a.whatsapp,a.forms,a.responses,review?reviewOutcomeLabel(review.review_outcome):'unreviewed',a.riskReasons.join(' | '),a.leadReasons.join(' | '),profile.last_seen_at||''];
    });
    const csv='\uFEFF'+[headers,...rows].map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='nexora-visitor-intelligence.csv';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function renderStats(){
    $('totalVisitors').textContent=fmt(profiles.length);
    $('totalVisits').textContent=fmt(scopedVisitRows.length);
    $('totalSessions').textContent=fmt(scopedSessionIds.size);
    $('phoneClicks').textContent=fmt(trackingEventsLoaded ? trackingEvents.filter(e=>e.event_name==='phone_click').length : profiles.reduce((sum,p)=>sum+phoneCountFor(p),0));
    $('waClicks').textContent=fmt(trackingEventsLoaded ? trackingEvents.filter(e=>e.event_name==='whatsapp_click').length : profiles.reduce((sum,p)=>sum+whatsappCountFor(p),0));
    $('eventTotal').textContent=fmt(trackingEventsLoaded ? trackingEvents.length : profiles.reduce((s,p)=>s+Number(p.event_count||0),0));
    $('leadFormAttempts').textContent=fmt(trackingEventsLoaded ? trackingEvents.filter(e=>e.event_name==='lead_form_submit_attempt').length : profiles.reduce((s,p)=>s+Number(p.lead_form_attempt_count||0),0));
    const nowInRange=dateMatchesGlobal(new Date().toISOString());
    const activeIds=new Set(livePresence.filter(row=>nowInRange&&((selectedAdsCampaignId==='all'&&selectedTrafficFilter==='all')||scopedSessionIds.has(String(row.session_id||'')))).map(row=>row.visitor_id));
    $('activeVisitors').textContent=fmt(activeIds.size);
    if($('navVisitorCount'))$('navVisitorCount').textContent=fmt(profiles.length);
    if($('visitorPageCount'))$('visitorPageCount').textContent=`${fmt(profiles.length)} ملف زائر`;
    if($('navIpCount'))$('navIpCount').textContent=fmt(ipRows.length);
    if($('ipPageCount'))$('ipPageCount').textContent=`${fmt(ipRows.length)} عنوان`;
    renderActivityEvents();
  }
  function profileIsActive(p){return dateMatchesGlobal(new Date().toISOString())&&Number(p.active_session_count||0)>0;}
  function renderProfiles(){
    const q=$('search').value.trim().toLowerCase(),mode=$('filter').value;
    const filtered=profiles.filter(p=>{
      const text=[p.visitor_id,...(p.ip_addresses||[]),...(p.device_types||[]),...(p.operating_systems||[]),...(p.browsers||[]),...(p.countries||[]),...(p.cities||[]),...(p.campaign_ids||[]),...(p.ad_keywords||[])].join(' ').toLowerCase();
      if(q&&!text.includes(q))return false;
      if(mode==='returning'&&Number(p.visit_count||0)<2)return false;
      if(mode==='ads'&&Number(p.ad_click_visits||0)<1)return false;
      if(mode==='multiip'&&Number(p.ip_count||0)<2)return false;
      if(mode==='phone'&&phoneCountFor(p)<1)return false;
      if(mode==='whatsapp'&&whatsappCountFor(p)<1)return false;
      if(mode==='active'&&!profileIsActive(p))return false;
      if(mode==='risk'){const assessment=behaviorAssessment(p);if(!assessment.trackingAvailable||!assessment.dataAdequate||assessment.risk===null||assessment.risk<35)return false;}
      return true;
    });
    $('rowsCount').textContent=`${fmt(filtered.length)} من ${fmt(profiles.length)} زائر`;
    if(!filtered.length){$('visitorRows').innerHTML='<tr><td colspan="12" class="empty">لا توجد نتائج مطابقة للفلاتر.</td></tr>';renderTrafficIntelligence();return;}
    $('visitorRows').innerHTML=filtered.map(p=>{
      const assessment=behaviorAssessment(p),risk=assessment.trackingAvailable?assessment.risk:null;
      const riskLabel=risk===null?(assessment.trackingAvailable?'بيانات غير كافية':'غير متاح'):risk>=65?'مرتفع':risk>=35?'مراجعة':'لا توجد إشارات قوية';
      const active=profileIsActive(p);
      return `<tr data-visitor="${esc(p.visitor_id)}"><td class="id">${esc(p.visitor_id)}</td><td>${fmt(p.visit_count)}</td><td>${fmt(p.session_count)}</td><td>${esc(arr(p.device_types))}</td><td>${esc(arr([...(p.countries||[]),...(p.cities||[])]))}</td><td><span class="pill">${fmt(p.ip_count)}</span></td><td><span class="pill green">${fmt(p.ad_click_visits)}</span></td><td>${fmt(phoneCountFor(p))}</td><td>${fmt(whatsappCountFor(p))}</td><td><span class="pill ${risk===null?'gray':risk>=65?'gold':risk>=35?'gray':'green'}">${riskLabel}${risk===null?'':` · ${fmt(risk)}`}</span></td><td><span class="pill ${active?'green':'gray'}">${active?'نشط':'غير نشط'}</span></td><td>${esc(dateFmt(p.last_seen_at))}</td></tr>`;
    }).join('');
    document.querySelectorAll('tr[data-visitor]').forEach(row=>row.addEventListener('click',()=>openVisitor(row.dataset.visitor)));
    renderTrafficIntelligence();
  }
  function renderIpRows(){
    $('ipRowsCount').textContent=`${fmt(ipRows.length)} عنوان`;
    if(!ipRows.length){$('ipRows').innerHTML='<tr><td colspan="11" class="empty">لا توجد عناوين IP مسجلة بعد.</td></tr>';return;}
    $('ipRows').innerHTML=ipRows.map(x=>{
      const geo=[...(x.countries||[]),...(x.cities||[])].filter(Boolean).join(' / ')||'غير متاح';
      const exclusion=ipExclusionState(x.ip_address);
      const stateClass=exclusion.unknown?'gray':(exclusion.account||exclusion.campaigns.length)?'green':'gray';
      const actionLabel=exclusion.unknown?'إعادة التحقق':(exclusion.account||exclusion.campaigns.length)?'إدارة الاستبعاد':'استبعاد';
      return `<tr><td><button type="button" class="ip-table-link" data-ip-visitor-picker="${esc(x.ip_address)}" title="فتح ملفات الزوار المرتبطة بهذا العنوان">${esc(x.ip_address)}</button></td><td>${fmt(x.visit_count)}</td><td><button type="button" class="ip-table-link visitor-count" data-ip-visitor-picker="${esc(x.ip_address)}" title="عرض ملفات الزوار المرتبطة بهذا العنوان">${fmt(x.visitor_count)} زائر</button></td><td>${fmt(x.session_count)}</td><td>${fmt(x.ad_visit_count)}</td><td>${fmt(ipPhoneCountFor(x))}</td><td>${fmt(ipWhatsappCountFor(x))}</td><td>${esc(geo)}</td><td>${esc(dateFmt(x.last_seen_at))}</td><td><span class="pill ${stateClass}">${esc(exclusion.label)}</span><button class="btn small" data-copy-ip-summary="${esc(x.ip_address)}">نسخ</button></td><td><button class="btn small ip-action-btn" type="button" data-manage-ip-exclusion="${esc(x.ip_address)}">${actionLabel}</button></td></tr>`;
    }).join('');
    document.querySelectorAll('[data-copy-ip-summary]').forEach(btn=>btn.addEventListener('click',()=>clip(btn.dataset.copyIpSummary)));
    document.querySelectorAll('#ipRows [data-ip-visitor-picker]').forEach(btn=>btn.addEventListener('click',event=>{
      event.stopPropagation();const ip=btn.dataset.ipVisitorPicker;const row=ipRows.find(item=>String(item.ip_address)===String(ip));openIpVisitorPicker(ip,row?.visitor_ids||[]);
    }));
  }
  function openIpVisitorPicker(ip,visitorIds=[]){
     const candidates=(visitorIds||[]).map(id=>profiles.find(profile=>String(profile.visitor_id)===String(id))).filter(Boolean).sort((a,b)=>new Date(b.last_seen_at||0)-new Date(a.last_seen_at||0));
     if(!candidates.length){setStatus(`لم يتم العثور على ملف زائر مرتبط بعنوان ${ip} ضمن الفلاتر الحالية.`,true);return;}
     if(candidates.length===1){void openVisitor(candidates[0].visitor_id);return;}
     $('ipVisitorPickerTitle').textContent=`زوار عنوان IP: ${ip}`;
     $('ipVisitorPickerMeta').textContent=`${fmt(candidates.length)} ملفات زوار مرتبطة بهذا العنوان — اختر الملف المطلوب`;
     $('ipVisitorPickerRows').innerHTML=candidates.map(profile=>`<button type="button" class="ip-visitor-choice" data-open-ip-visitor="${esc(profile.visitor_id)}"><span><strong>${esc(profile.visitor_id)}</strong><small>${fmt(profile.visit_count)} زيارة · ${fmt(profile.session_count)} جلسة · آخر ظهور ${esc(dateFmt(profile.last_seen_at))}</small></span><span class="btn small primary">فتح ملف الزائر</span></button>`).join('');
     $('ipVisitorPicker').classList.remove('hide');
   }
   function closeIpVisitorPicker(){$('ipVisitorPicker')?.classList.add('hide');}
   function exportIpCsv(){
    const headers=['ip_address','visit_count','visitor_count','session_count','ad_visit_count','phone_click_count','whatsapp_click_count','countries','cities','last_seen_at','needs_manual_review'];
    const rows=ipRows.map(x=>headers.map(k=>k==='phone_click_count'?ipPhoneCountFor(x):k==='whatsapp_click_count'?ipWhatsappCountFor(x):Array.isArray(x[k])?x[k].join(' | '):(x[k]??'')));
    const csv='\uFEFF'+[headers,...rows].map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='visitor-ip-review.csv';a.click();URL.revokeObjectURL(url);
  }
  function renderDetail(p){
    renderDetailBehaviorAssessment(p);
    renderDetailReviewPanel(p);
    const visitorId=String(p.visitor_id||'');
    const assessment=behaviorAssessment(p),risk=assessment.trackingAvailable?assessment.risk:null;
    const riskLabel=risk===null?(assessment.trackingAvailable?'بيانات غير كافية':'بيانات الخطورة غير متاحة'):risk>=65?'مراجعة مرتفعة':risk>=35?'تحتاج مراجعة':'لا توجد إشارات قوية';
    $('detailTitle').textContent='ملف الزائر';
    $('detailSubtitle').innerHTML=`<span class="visitor-id-code">${esc(visitorId)}</span><span class="visitor-status-pill ${risk===null?'':risk>=65?'high':risk>=35?'review':'normal'}">${esc(riskLabel)}${risk===null?'':` · ${fmt(risk)}%`}</span><span class="visitor-last-seen">آخر ظهور: ${esc(dateFmt(p.last_seen_at))}</span>`;

    const metrics=[
      ['الزيارات',fmt(p.visit_count),'▤','blue'],
      ['الجلسات',fmt(p.session_count),'◷','violet'],
      ['الأحداث',fmt(totalEventsFor(p)),'⌁','cyan'],
      ['ضغطات الاتصال',fmt(phoneCountFor(p)),'☎','green'],
      ['ضغطات واتساب',fmt(whatsappCountFor(p)),'◉','green'],
      ['وقت التفاعل',`${fmt(Math.round(engagementMsFor(p)/60000))} دقيقة`,'◴','amber']
    ];
    $('detailMetrics').innerHTML=metrics.map(([label,value,icon,tone])=>`<article class="visitor-metric-card ${tone}"><span class="visitor-metric-icon" aria-hidden="true">${icon}</span><div><small>${esc(label)}</small><strong>${esc(value)}</strong></div></article>`).join('');

    const reasons=assessment.trackingAvailable?assessment.riskReasons:(Array.isArray(p.risk_reasons)?p.risk_reasons:[]);
    const groups=[
      {title:'الجهاز والموقع',icon:'⌖',items:[
        ['الأجهزة',arr(p.device_types)],['أنظمة التشغيل',arr(p.operating_systems)],['المتصفحات',arr(p.browsers)],['الدول',arr(p.countries)],['المدن',arr(p.cities)],['مزودو الإنترنت',arr(p.isps)],['عدد عناوين IP',fmt(p.ip_count)]
      ]},
      {title:'مصدر الزيارة والإعلانات',icon:'↗',items:[
        ['أول زيارة',dateFmt(p.first_visit_at)],['زيارات مرتبطة بحملة / إعلان',fmt(p.ad_click_visits)],['مصادر الإعلان',arr(p.ad_sources)],['الحملات',arr(p.campaign_ids)],['الكلمات',arr(p.ad_keywords)]
      ]},
      {title:'التفاعل والتحويلات',icon:'⌁',items:[
        ['محاولات إرسال النماذج',fmt(leadFormsFor(p))],['أحداث التمرير',fmt(scrollEventsFor(p))],['استجابات إطار النموذج',fmt(leadFormResponsesFor(p))],['جلسات نشطة الآن',fmt(p.active_session_count)]
      ]},
      {title:'مؤشرات جودة الزيارة',icon:'◇',items:[
        ['درجة المراجعة',fmt(risk)],['الحالة',riskLabel],['ملاحظات المراجعة',reasons.length?reasons.join(' · '):'لا توجد مؤشرات مراجعة حالية']
      ]}
    ];
    $('detailGrid').innerHTML=groups.map(group=>`<section class="visitor-info-group"><div class="visitor-info-group-heading"><span aria-hidden="true">${group.icon}</span><h4>${esc(group.title)}</h4></div><div class="visitor-info-items">${group.items.map(([label,value])=>`<div class="visitor-info-item"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div></section>`).join('');

    const ips=Array.isArray(p.ip_addresses)?p.ip_addresses:[];
    $('ipList').innerHTML=ips.length?ips.map(ip=>{
      const state=ipExclusionState(ip),excluded=state.account||state.campaigns.length;
      const label=state.unknown?'إعادة التحقق':excluded?'إدارة الاستبعاد':'استبعاد من Google Ads';
      const statusClass=state.unknown?'unknown':excluded?'excluded':'not-excluded';
      return `<article class="visitor-ip-card"><div class="visitor-ip-main"><span class="visitor-ip-eyebrow">IP ADDRESS</span><strong class="visitor-ip-value">${esc(ip)}</strong><span class="visitor-ip-state ${statusClass}"><i></i>${esc(state.label)}</span></div><div class="visitor-ip-actions"><button class="btn small" type="button" data-copy-ip="${esc(ip)}">نسخ</button><button class="btn small ${excluded?'':'primary'}" type="button" data-manage-ip-exclusion="${esc(ip)}">${label}</button></div></article>`;
    }).join(''):'<div class="visitor-empty-state">لا توجد عناوين IP مسجلة لهذا الزائر.</div>';

    $('detailGrid').querySelectorAll('.visitor-info-item').forEach(item=>{
      const strong=item.querySelector('strong');
      if(strong && strong.textContent.length>90)strong.classList.add('long-value');
    });
    $('ipList').querySelectorAll('[data-copy-ip]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();clip(btn.dataset.copyIp);}));
    $('ipList').querySelectorAll('[data-manage-ip-exclusion]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();openIpExclusionModal(btn.dataset.manageIpExclusion);}));
  }
  async function openVisitor(visitorId){
    const p=profiles.find(x=>x.visitor_id===visitorId);if(!p)return;
    switchDashboardPage('visitors');selectedVisitorId=visitorId;
    $('detail').classList.remove('hide');$('visitorDetailBackdrop').classList.add('show');
    document.body.classList.add('visitor-drawer-open');
    if($('visitorDetailScroll'))$('visitorDetailScroll').scrollTop=0;
    await syncGoogleAdsIpExclusions();
    renderDetail(p);setPageTab('visitsPane');
    visitsOffset=0;timelineOffset=0;visitsTotal=null;timelineTotal=null;currentVisits=[];currentTimeline=[];
    $('visitList').innerHTML='<div class="empty">جارٍ تحميل الزيارات...</div>';
    $('timeline').innerHTML='<div class="empty">جارٍ تحميل السجل...</div>';
    await Promise.all([loadVisits(true),loadTimeline(true)]);
  }
  async function loadVisits(reset=false){
    if(!selectedVisitorId)return;
    if(reset){visitsOffset=0;currentVisits=[];}
    const from=visitsOffset,to=from+VISIT_PAGE_SIZE-1;
    $('moreVisits').disabled=true;
    const cols='id,visitor_id,session_id,ip_address,country,country_code,region,city,isp,timezone,device_type,operating_system,browser,page_url,landing_path,referrer,traffic_source,ad_source,utm_source,utm_medium,utm_campaign,utm_term,utm_content,gclid,gbraid,wbraid,campaign_id,ad_group_id,ad_keyword,ad_match_type,ad_creative_id,ad_device,ad_network,ad_placement,ad_target_id,ad_feed_item_id,ad_extension_id,search_term_match_type,created_at';
    let visitQuery=client.from('visits').select(cols,{count:'exact'}).eq('site_id',SITE_ID).eq('visitor_id',selectedVisitorId).order('created_at',{ascending:false}).order('id',{ascending:false});
    visitQuery=addGlobalDateFilter(visitQuery,'created_at');
    if(selectedAdsCampaignId!=='all')visitQuery=visitQuery.eq('campaign_id',selectedAdsCampaignId);
    const {data,error,count}=await visitQuery.range(from,to);
    if(error){if(reset)$('visitList').innerHTML=`<div class="empty">تعذر تحميل الزيارات: ${esc(error.message)}</div>`;$('moreVisits').disabled=true;$('visitsCount').textContent='';return;}
    const rawRows=data||[];
    const rows=rawRows.filter(visit=>selectedTrafficFilter==='all'||(selectedTrafficFilter==='campaigns'?isCampaignAttributedVisit(visit):!isCampaignAttributedVisit(visit)));
    currentVisits=reset?rows:currentVisits.concat(rows);
    const clientSourceFilter=selectedTrafficFilter!=='all'&&selectedAdsCampaignId==='all';
    visitsTotal=clientSourceFilter?null:(count??(visitsTotal??currentVisits.length));
    visitsOffset+=rawRows.length;
    $('visitsCount').textContent=clientSourceFilter?`${fmt(currentVisits.length)} زيارة مطابقة`:`${fmt(visitsTotal)} زيارة مسجلة`;
    $('visitsPageStatus').textContent=clientSourceFilter?`تم تحميل ${fmt(currentVisits.length)} زيارة مطابقة ضمن الفلاتر`:`تم عرض ${fmt(currentVisits.length)} من ${fmt(visitsTotal)}`;
    $('moreVisits').disabled=rawRows.length<VISIT_PAGE_SIZE||(!clientSourceFilter&&currentVisits.length>=visitsTotal);
    renderVisits();
  }
  function renderVisits(){
    if(!currentVisits.length){$('visitList').innerHTML='<div class="empty">لا توجد زيارات مسجلة لهذا الزائر.</div>';return;}
    $('visitList').innerHTML=currentVisits.map(v=>{
      const source=sourceInfo(v),meta=adMeta(v),clickId=v.gclid||v.gbraid||v.wbraid||null;
      const fields=[['IP',v.ip_address],['الدولة',v.country],['المنطقة',v.region],['المدينة',v.city],['مزود الإنترنت',v.isp],['المنطقة الزمنية',v.timezone],['الجهاز',v.device_type],['نظام التشغيل',v.operating_system],['المتصفح',v.browser],['الصفحة',pathOnly(v.page_url)],['المصدر',source.label],['Referrer',v.referrer?(()=>{try{return new URL(v.referrer).hostname;}catch{return 'إحالة';}})():'—'],['معرف الحملة',meta.campaignId],['المجموعة الإعلانية',meta.adGroupId],['الكلمة المفتاحية',meta.keyword],['نوع المطابقة',meta.matchType],['Creative ID',meta.creative],['جهاز الإعلان',meta.device],['شبكة الإعلان',meta.network],['موضع الإعلان',meta.placement],['معرف الاستهداف',meta.targetId],['مصدر الإعلان',meta.adSource],['UTM Campaign',meta.utmCampaign],['UTM Content',meta.utmContent]];
      const clickHtml=clickId?`<div class="visit-field"><span>معرّف النقرة</span><div class="id-row"><b class="id-value">${esc(shortId(clickId))}</b><button class="btn small" data-copy-click="${esc(clickId)}">نسخ</button></div></div>`:'';
      return `<article class="visit-card"><div class="visit-top"><div><strong>${esc(dateFmt(v.created_at))}</strong> <span class="pill ${source.kind==='ads'?'green':'gray'}">${esc(source.kind==='ads'?'إعلان Google':source.kind==='utm'?'UTM':source.kind==='google'?'إحالة Google':source.kind==='referral'?'إحالة':'مباشر / غير محدد')}</span></div><span class="count">Session: <span class="id-value">${esc(shortId(v.session_id))}</span></span></div><div class="visit-grid">${fields.map(([k,val])=>`<div class="visit-field"><span>${esc(k)}</span><b>${esc(val||'—')}</b></div>`).join('')}${clickHtml}</div></article>`;
    }).join('');
    document.querySelectorAll('[data-copy-click]').forEach(btn=>btn.addEventListener('click',()=>clip(btn.dataset.copyClick)));
  }
  async function loadTimeline(reset=false){
    if(!selectedVisitorId)return;
    if(reset){timelineOffset=0;currentTimeline=[];}
    const from=timelineOffset,to=from+TIMELINE_PAGE_SIZE-1;
    $('moreTimeline').disabled=true;
    let timelineQuery=client.from('nexora_visitor_activity_timeline_by_site').select('*',{count:'exact'}).eq('site_id',SITE_ID).eq('visitor_id',selectedVisitorId).order('created_at',{ascending:false}).order('activity_id',{ascending:false});
    timelineQuery=addGlobalDateFilter(timelineQuery,'created_at');
    const {data,error,count}=await timelineQuery.range(from,to);

    if(error){if(reset)$('timeline').innerHTML=`<div class="empty">تعذر تحميل السجل: ${esc(error.message)}</div>`;$('moreTimeline').disabled=true;$('timelineCount').textContent='';return;}
    let rows=data||[];
    const needsSessionScope=selectedAdsCampaignId!=='all'||selectedTrafficFilter!=='all';
    if(needsSessionScope)rows=rows.filter(item=>{
      const sid=String(item.session_id||item.details?.session_id||'');
      if(sid)return scopedSessionIds.has(sid);
      return selectedAdsCampaignId==='all'&&selectedTrafficFilter==='all';
    });
    currentTimeline=reset?rows:currentTimeline.concat(rows);
    timelineTotal=needsSessionScope?currentTimeline.length:(count??(timelineTotal??currentTimeline.length));
    timelineOffset+=(data||[]).length;
    $('timelineCount').textContent=needsSessionScope?`${fmt(currentTimeline.length)} سجل ضمن الفلاتر`:`${fmt(timelineTotal)} سجل نشاط`;
    $('timelinePageStatus').textContent=needsSessionScope?`تم تحميل ${fmt(currentTimeline.length)} سجل ضمن الفلاتر`:`تم عرض ${fmt(currentTimeline.length)} من ${fmt(timelineTotal)}`;
    $('moreTimeline').disabled=(data||[]).length<TIMELINE_PAGE_SIZE||(!needsSessionScope&&currentTimeline.length>=timelineTotal);
    renderTimeline();
  }
  function renderTimeline(){
    if(!currentTimeline.length){$('timeline').innerHTML='<div class="empty">لا توجد زيارات أو تفاعلات مسجلة لهذا الملف.</div>';return;}
    $('timeline').innerHTML=currentTimeline.map(item=>{
      const d=item.details||{};const extra=[];
      if(d.device_type)extra.push(d.device_type);if(d.operating_system)extra.push(d.operating_system);if(d.browser)extra.push(d.browser);
      if(d.scroll_percent!=null)extra.push(`تمرير ${d.scroll_percent}%`);if(d.engagement_ms!=null)extra.push(`${Math.round(d.engagement_ms/1000)} ثانية تفاعل`);if(d.country)extra.push(d.country);if(d.city)extra.push(d.city);if(d.campaign_id)extra.push(`حملة ${d.campaign_id}`);
      if(item.target_type)extra.push(`نوع الهدف: ${item.target_type}`);if(item.target_path)extra.push(`المسار: ${item.target_path}`);
      return `<div class="timeline-item"><span class="dot"></span><div><strong>${esc(eventLabel(item.event_name))} ${item.activity_type==='visit'?'<span class="pill">زيارة</span>':'<span class="pill gold">تفاعل</span>'}</strong><small>${esc(dateFmt(item.created_at))} · ${esc(item.page_path||'/')} · IP: ${esc(item.ip_address||'—')}${extra.length?' · '+esc(extra.join(' / ')):''}</small></div></div>`;
    }).join('');
  }
  function setGoogleAdsStatus(message, kind=''){
    const node=$('googleAdsStatus');
    node.classList.toggle('error',kind==='error');
    node.classList.toggle('success',kind==='success');
    node.classList.toggle('loading',kind==='loading');
    node.title=message||'';
    node.innerHTML=kind==='error'?`<span class="sync-dot"></span><span>${esc(message||'تعذر الاتصال بحساب Google Ads')}</span>`:kind?'<span class="sync-dot"></span>':'';
    node.setAttribute('aria-label',message||'حالة اتصال Google Ads');
  }
  async function functionErrorMessage(error){
    let message=error?.message||'تعذر تنفيذ طلب Google Ads.';
    try{
      const context=error?.context;
      if(context && typeof context.clone==='function'){
        const payload=await context.clone().json();
        if(payload?.error){
        message=payload.error;
        if(payload.google_response) message+='\nGoogle details: '+payload.google_response;
        if(payload.request_id) message+='\nRequest ID: '+payload.request_id;
      }
      }
    }catch{}
    return message;
  }
  async function loadGoogleAdsConnections(){
    const host=$('googleAdsConnections');
    if(!host)return;
    host.innerHTML='';
    selectedGoogleAdsAccount=null;
    workspaceGoogleAdsCustomers=[];
    pendingGoogleAdsChangeRequest=null;
    if(!activeSiteContext?.workspace_id || !SITE_ID_IS_VALID){
      updateGoogleAdsConnectionBadge('disconnected');
      setGoogleAdsStatus('تعذر تحديد مساحة العمل أو الموقع الحالي. ارجع إلى بوابة NEXORA وافتح الموقع من هناك.');
      updateGoogleAdsOverview();
      return;
    }
    setGoogleAdsStatus('جارٍ تحميل الحساب الإعلاني المرتبط بهذا الموقع...','loading');
    const [connectionsResult, mappingResult, requestResult] = await Promise.all([
      client.from('google_ads_oauth_connections')
        .select('id,workspace_id,google_email,connection_status,created_at')
        .eq('workspace_id',activeSiteContext.workspace_id)
        .order('created_at',{ascending:false}),
      client.from('site_google_ads_accounts')
        .select('id,site_id,google_ads_customer_id,is_primary')
        .eq('site_id',SITE_ID),
      client.from('google_ads_account_change_requests')
        .select('id,requested_customer_id,requested_customer_name,status,created_at')
        .eq('site_id',SITE_ID).eq('status','pending').order('created_at',{ascending:false}).limit(1).maybeSingle()
    ]);
    if(connectionsResult.error || mappingResult.error){
      const message=connectionsResult.error?.message||mappingResult.error?.message||'تعذر قراءة ربط الحسابات.';
      setGoogleAdsStatus('تعذر قراءة ربط Google Ads: '+message,'error');
      updateGoogleAdsConnectionBadge('error');
      updateGoogleAdsOverview();
      return;
    }
    if(requestResult.error){
      console.warn('[NEXORA Google Ads] Could not read account change request:',requestResult.error.message);
    }else pendingGoogleAdsChangeRequest=requestResult.data||null;
    const connections=connectionsResult.data||[];
    const mappings=mappingResult.data||[];
    const primaryMapping=mappings.find(row=>row.is_primary)||null;
    const customerResults=await Promise.all(connections.map(async connection=>{
      const result=await client.from('google_ads_customers')
        .select('id,connection_id,customer_id,descriptive_name,is_manager,last_synced_at')
        .eq('connection_id',connection.id)
        .order('customer_id');
      return {connection,customers:result.data||[],error:result.error};
    }));
    workspaceGoogleAdsCustomers=customerResults.flatMap(item=>item.customers);
    selectedGoogleAdsAccount=primaryMapping ? workspaceGoogleAdsCustomers.find(customer=>customer.id===primaryMapping.google_ads_customer_id)||null : null;
    const connected=connections.filter(connection=>connection.connection_status==='connected');
    updateGoogleAdsConnectionBadge(connected.length?'connected':connections.length?'error':'disconnected');
    if(selectedGoogleAdsAccount){
      const connection=connections.find(item=>item.id===selectedGoogleAdsAccount.connection_id);
      const status=connection?.connection_status==='connected'?'متصل':'تحتاج وصلة Google إلى إعادة التفويض';
      const connectionSync=selectedGoogleAdsAccount.last_synced_at?`آخر مزامنة: ${esc(dateFmt(selectedGoogleAdsAccount.last_synced_at))}`:'لم تتم المزامنة بعد';
      const pendingHtml=pendingGoogleAdsChangeRequest
        ? `<div class="gads-change-pending"><strong>طلب تغيير الحساب قيد المراجعة</strong><span dir="ltr">${esc(pendingGoogleAdsChangeRequest.requested_customer_id)}</span><small>لن يتغير الحساب الحالي حتى تعتمد الإدارة الطلب.</small></div>`
        : `<button class="btn small" type="button" data-request-google-ads-change>طلب تغيير الحساب الإعلاني</button>`;
      host.innerHTML=`<article class="gads-card gads-current-account-card"><div class="gads-current-account-head"><div><span class="eyebrow">الحساب الوحيد المرتبط بهذا الموقع</span><h3>${esc(selectedGoogleAdsAccount.descriptive_name||'حساب Google Ads')}</h3></div><span class="gads-connected-mark">● متصل</span></div><div class="gads-current-account-id"><small>Customer ID</small><strong dir="ltr">${esc(selectedGoogleAdsAccount.customer_id)}</strong></div><p>حساب Google: ${esc(connection?.google_email||'—')} · ${esc(status)}</p><p>${connectionSync}</p><div class="gads-current-account-actions">${pendingHtml}${connection?`<button class="btn small" type="button" data-sync-google-connection="${esc(connection.id)}">تحديث الاتصال</button>`:''}</div></article>`;
      setGoogleAdsStatus(pendingGoogleAdsChangeRequest
        ? 'يوجد طلب تغيير حساب قيد المراجعة. سيظل الحساب الحالي مستخدمًا حتى اعتماد الطلب.'
        : `هذا هو الحساب الإعلاني الوحيد المرتبط بالموقع: ${selectedGoogleAdsAccount.customer_id}. لتغييره أرسل طلبًا إلى إدارة NEXORA.`);
    }else if(!connections.length){
      host.innerHTML='<div class="gads-status">لا يوجد حساب Google متصل حتى الآن. ابدأ بربط حساب Google الذي يملك الحساب الإعلاني الخاص بالموقع.</div>';
      setGoogleAdsStatus('اربط حساب Google أولًا، ثم أدخل رقم Customer ID للحساب الذي تريد تخصيصه لهذا الموقع.');
    }else{
      const connectedConnection=connected[0]||connections[0];
      const syncNote=customerResults.some(item=>item.error)?'تعذر قراءة حسابات Google المحفوظة؛ حدّث الاتصال ثم حاول مرة أخرى.':'بعد المزامنة، أدخل رقم Customer ID للحساب المطلوب. لن نعرض قائمة الحسابات أو نسمح بربط أكثر من حساب واحد.';
      host.innerHTML=`<article class="gads-card gads-single-account-setup"><div class="gads-current-account-head"><div><span class="eyebrow">اختيار الحساب الأول</span><h3>${esc(connectedConnection.google_email||'حساب Google المتصل')}</h3><p>الحالة: ${esc(connectedConnection.connection_status||'غير معروف')}</p></div><span class="gads-connected-mark">● ${connectedConnection.connection_status==='connected'?'متصل':'غير متصل'}</span></div><label class="gads-change-field" for="initialGoogleAdsCustomerId">رقم حساب Google Ads (Customer ID)<input id="initialGoogleAdsCustomerId" class="filter" inputmode="numeric" maxlength="12" placeholder="123-456-7890" autocomplete="off"></label><p class="gads-change-hint">${esc(syncNote)} رقم الحساب مكوّن من 10 أرقام وتستطيع نسخه من أعلى واجهة Google Ads.</p><div class="gads-current-account-actions"><button class="btn small primary" type="button" data-link-initial-google-customer>ربط هذا الحساب بالموقع</button><button class="btn small" type="button" data-sync-google-connection="${esc(connectedConnection.id)}">مزامنة الحسابات في الخلفية</button></div></article>`;
      setGoogleAdsStatus('لم يتم تخصيص حساب إعلاني لهذا الموقع بعد. أدخل رقم حساب واحد فقط من حساب Google المتصل.');
    }
    updateGoogleAdsOverview();
  }
  function openGoogleAdsChangeModal(){
    const modal=$('googleAdsChangeModal');
    if(!modal)return;
    $('googleAdsRequestedCustomerId').value='';
    $('googleAdsChangeNote').value='';
    $('googleAdsChangeStatus').textContent='سيتم التحقق من أن الحساب الجديد موجود داخل حساب Google المتصل بمساحة عملك.';
    modal.classList.remove('hide');
  }
  function closeGoogleAdsChangeModal(){$('googleAdsChangeModal')?.classList.add('hide');}
  async function linkInitialGoogleAdsCustomer(button){
    const entered=String($('initialGoogleAdsCustomerId')?.value||'').replace(/\D/g,'');
    if(!/^\d{10}$/.test(entered)){setGoogleAdsStatus('اكتب رقم Customer ID صحيحًا مكوّنًا من 10 أرقام.','error');return;}
    const customer=workspaceGoogleAdsCustomers.find(item=>String(item.customer_id)===entered);
    if(!customer){setGoogleAdsStatus('لم نعثر على هذا الرقم ضمن الحسابات التي تم التحقق منها في Google المتصل. اضغط مزامنة الحسابات أو اربط حساب Google الصحيح.','error');return;}
    await selectGoogleAdsCustomer(customer.id,button);
  }
  async function submitGoogleAdsAccountChange(){
    const input=$('googleAdsRequestedCustomerId');
    const customerId=String(input?.value||'').replace(/\D/g,'');
    const note=String($('googleAdsChangeNote')?.value||'').trim();
    const status=$('googleAdsChangeStatus');
    if(!/^\d{10}$/.test(customerId)){status.textContent='رقم Customer ID يجب أن يتكون من 10 أرقام.';status.classList.add('error');return;}
    const button=$('submitGoogleAdsChange');button.disabled=true;status.classList.remove('error');status.textContent='جارٍ إرسال الطلب والتحقق من الحساب...';
    try{
      const {data,error}=await client.rpc('request_google_ads_account_change',{p_site_id:SITE_ID,p_customer_id:customerId,p_note:note||null});
      if(error)throw error;
      status.textContent='تم إرسال طلب تغيير الحساب إلى الإدارة.';
      closeGoogleAdsChangeModal();
      await loadGoogleAdsConnections();
      setGoogleAdsStatus('تم إرسال طلب تغيير الحساب. سيظل الحساب الحالي فعالًا حتى اعتماد الإدارة.','success');
    }catch(error){status.textContent=error?.message||'تعذر إرسال الطلب.';status.classList.add('error');}
    finally{button.disabled=false;}
  }
  async function connectGoogleAds(){
    const button=$('connectGoogleAds');
    button.disabled=true;
    setGoogleAdsStatus('جارٍ تجهيز رابط الربط الآمن مع Google...');
    try{
      if(!SITE_ID_IS_VALID)throw new Error('افتح لوحة التحليلات من بوابة NEXORA أولًا.');
      const {data,error}=await client.functions.invoke('google-ads-oauth-start',{body:{site_id:SITE_ID}});
      if(error) throw new Error(await functionErrorMessage(error));
      if(!data?.auth_url || typeof data.auth_url!=='string') throw new Error(data?.error||'لم يرجع الخادم رابط Google OAuth.');
      setGoogleAdsStatus('تم تجهيز الرابط. سجّل الدخول بحساب Google الذي يملك أو يدير حساب الإعلانات الخاص بهذا الموقع.', 'success');
      window.location.assign(data.auth_url);
    }catch(error){
      setGoogleAdsStatus(error instanceof Error?error.message:'حدث خطأ غير متوقع أثناء بدء الربط.', 'error');
      button.disabled=false;
    }
  }
  async function syncGoogleAdsConnection(connectionId,button){
    if(!connectionId)return;
    if(button)button.disabled=true;
    setGoogleAdsStatus('جارٍ جلب الحسابات الإعلانية من Google...');
    try{
      const {data,error}=await client.functions.invoke('google-ads-list-customers',{body:{connection_id:connectionId,site_id:SITE_ID}});
      if(error) throw new Error(await functionErrorMessage(error));
      if(!data || data.error) throw new Error(data?.error||'لم ترجع الدالة نتيجة صالحة.');
      await loadGoogleAdsConnections();
      setGoogleAdsStatus(`اكتملت المزامنة. تم العثور على ${fmt(data.count||0)} حساب إعلاني في مساحة العمل الحالية.`, 'success');
    }catch(error){
      setGoogleAdsStatus(error instanceof Error?error.message:'حدث خطأ أثناء مزامنة الحسابات.', 'error');
    }finally{
      if(button)button.disabled=false;
    }
  }
  async function selectGoogleAdsCustomer(customerId,button){
    if(!customerId || !SITE_ID_IS_VALID)return;
    if(button)button.disabled=true;
    setGoogleAdsStatus('جارٍ ربط حساب Google Ads بالموقع الحالي...','loading');
    try{
      const {data,error}=await client.rpc('set_site_google_ads_primary_account',{
        p_site_id:SITE_ID,
        p_google_ads_customer_id:customerId
      });
      if(error)throw error;
      await loadGoogleAdsConnections();
      await loadGoogleAdsCampaignReport();
      setGoogleAdsStatus('تم ربط الحساب بهذا الموقع فقط.','success');
    }catch(error){
      setGoogleAdsStatus(error?.message||'تعذر ربط الحساب بهذا الموقع.','error');
    }finally{if(button)button.disabled=false;}
  }
  let lastGoogleAdsReport=null;
  function setGoogleAdsReportStatus(message,kind=''){
    const node=$('googleAdsReportStatus');
    const copy=node.querySelector('.sync-copy');
    node.classList.toggle('error',kind==='error');node.classList.toggle('success',kind==='success');node.classList.toggle('loading',kind==='loading');
    if(copy)copy.textContent=kind==='success'?'تم التحديث':kind==='loading'?'جارٍ التحديث':kind==='error'?(message||'تعذر التحديث'):'لم يتم التحديث بعد';
    node.title=message||'';node.setAttribute('aria-label',message||'حالة مزامنة تقارير Google Ads');
  }
  function campaignRowsForGlobalFilter(rows){return selectedAdsCampaignId==='all'?(rows||[]):(rows||[]).filter(row=>String(row.campaign_id||'')===String(selectedAdsCampaignId));}
  function calculateCampaignTotals(rows){
    const totals=(rows||[]).reduce((sum,c)=>{sum.impressions+=Number(c.impressions||0);sum.clicks+=Number(c.clicks||0);sum.cost_micros+=Number(c.cost_micros||0);sum.conversions+=Number(c.conversions||0);sum.conversions_value+=Number(c.conversions_value||0);return sum;},{impressions:0,clicks:0,cost_micros:0,conversions:0,conversions_value:0});
    totals.ctr=totals.impressions?totals.clicks/totals.impressions:0;totals.average_cpc_micros=totals.clicks?String(Math.round(totals.cost_micros/totals.clicks)):'0';return totals;
  }
  function filterCampaignRows(){
    const host=$('gadsCampaignRows');
    if(!host)return;

    const search=String($('gadsCampaignSearch')?.value||'').trim().toLocaleLowerCase();
    const status=String($('gadsCampaignStatusFilter')?.value||'all');
    host.querySelector('[data-campaign-filter-empty]')?.remove();

    const cards=[...host.querySelectorAll('.campaign-card[data-campaign-id]')];
    if(!cards.length)return;

    let visible=0;
    cards.forEach(card=>{
      const haystack=[card.dataset.campaignName||'',card.dataset.campaignId||'',card.textContent||'']
        .join(' ').toLocaleLowerCase();
      const matchesSearch=!search||haystack.includes(search);
      const matchesStatus=status==='all'||String(card.dataset.campaignStatus||'')===status;
      const show=matchesSearch&&matchesStatus;
      card.hidden=!show;
      card.style.display=show?'':'none';
      if(show)visible++;
    });

    if(!visible){
      const empty=document.createElement('div');
      empty.dataset.campaignFilterEmpty='true';
      empty.className='gads-report-empty';
      empty.textContent='لا توجد حملات مطابقة للبحث أو الحالة المحددة.';
      host.appendChild(empty);
    }
  }

  function renderGoogleAdsReport(report){
    lastGoogleAdsReport=report;
    void loadGeoExclusionSettings();
    renderGrowthCenter();
    updateGlobalCampaignOptions();
    updateGoogleAdsOverview();
    const allRows=report.campaigns||[];
    const selectedId=String(selectedAdsCampaignId||'all');
    const selectedCampaign=selectedId==='all'?null:allRows.find(row=>String(row.campaign_id||'')===selectedId);
    const reportPanel=$('googleAdsReportPanel');
    const reportData=$('googleAdsReportData');

    if(selectedId==='all'){
      if(reportPanel)reportPanel.classList.add('hide');
      if(reportData)reportData.classList.add('hide');
      $('gadsCampaignRows').innerHTML='';
      $('gadsCampaignCount').textContent=`${reportNumber(allRows.length)} حملة متاحة`;
      setGoogleAdsReportStatus(`تم تحميل ${reportNumber(allRows.length)} حملة. اختر حملة محددة من الفلتر العام لعرض أدائها.`,'success');
      updateGoogleAdsOverview();
      renderCampaignFilters();
      updateGoogleAdsScopeUI();
      return;
    }

    if(!selectedCampaign){
      if(reportPanel)reportPanel.classList.remove('hide');
      if(reportData)reportData.classList.remove('hide');
      $('gadsCampaignRows').innerHTML='<div class="gads-report-empty">لم يتم العثور على الحملة المحددة ضمن التقرير الحالي. حدّث التقرير أو اختر حملة أخرى.</div>';
      $('gadsCampaignCount').textContent='الحملة غير متاحة';
      setGoogleAdsReportStatus('الحملة المحددة غير موجودة في التقرير الحالي.','error');
      updateGoogleAdsScopeUI();
      return;
    }

    const currency=report.customer?.currency_code||'SAR';
    const totals=calculateCampaignTotals([selectedCampaign]);
    $('gadsImpressions').textContent=reportNumber(totals.impressions);
    $('gadsClicks').textContent=reportNumber(totals.clicks);
    $('gadsCtr').textContent=reportNumber(Number(totals.ctr||0)*100,2)+'%';
    $('gadsCost').textContent=reportMoney(Number(totals.cost_micros||0)/1000000,currency);
    $('gadsAverageCpc').textContent=reportMoney(Number(totals.average_cpc_micros||0)/1000000,currency);
    $('gadsConversions').textContent=reportNumber(totals.conversions,2);
    $('gadsConversionValue').textContent=reportMoney(totals.conversions_value,currency);
    $('gadsCampaignCount').textContent='حملة واحدة محددة';
    const customer=report.customer||{};
    $('googleAdsReportMeta').textContent=`الحساب الأساسي: ${customer.customer_id||''} · العملة: ${currency}${customer.time_zone?' · المنطقة الزمنية: '+customer.time_zone:''} · الفترة: ${globalRangeLabel()} · آخر تحديث: ${dateFmt(report.synced_at)}`;
    const statusClass=selectedCampaign.status==='ENABLED'?'green':selectedCampaign.status==='PAUSED'?'gold':'gray';
    const budget=Number(selectedCampaign.budget_micros||0)/1000000;
    $('gadsCampaignRows').innerHTML=`<article class="gads-selected-campaign"><div class="gads-selected-campaign-main"><div><small>اسم الحملة</small><strong>${esc(selectedCampaign.name||'حملة بدون اسم')}</strong><span class="gads-selected-campaign-id">${esc(selectedCampaign.campaign_id||selectedId)} · ${esc(reportChannelLabel(selectedCampaign.channel_type))}</span></div><span class="pill ${statusClass}">${esc(reportStatusLabel(selectedCampaign.status))}</span></div><div class="gads-selected-campaign-budget"><span>الميزانية اليومية</span><strong>${budget?esc(reportMoney(budget,currency)):'غير محددة'}</strong></div></article>`;
    if(reportPanel)reportPanel.classList.remove('hide');
    if(reportData)reportData.classList.remove('hide');
    setGoogleAdsReportStatus(`تم تحميل أداء الحملة «${selectedCampaign.name||selectedId}» للفترة ${globalRangeLabel()}`,'success');
    renderCampaignFilters();
    updateGoogleAdsScopeUI();
    updateGoogleAdsOverview();
  }
  function selectAdsCampaign(campaignId,campaignName){
    selectedAdsCampaignId=String(campaignId||'all');
    selectedAdsCampaignName=String(campaignName||'');
    if(selectedAdsCampaignId!=='all'){selectedTrafficFilter='campaigns';if($('globalTrafficFilter'))$('globalTrafficFilter').value='campaigns';}
    if($('globalCampaignFilter'))$('globalCampaignFilter').value=selectedAdsCampaignId;
    if($('adsCampaignFilter'))$('adsCampaignFilter').value=selectedAdsCampaignId;
    renderCampaignSelection();
    updateGoogleAdsScopeUI();
    if(lastGoogleAdsReport)renderGoogleAdsReport(lastGoogleAdsReport);
    if(lastGoogleAdsInsights){setAdsInsightsTab('terms');renderFilteredGoogleAdsInsights();}
    void loadProfiles();
    void loadGoogleAdsSearchInsights();
    $('googleAdsInsightsPanel').scrollIntoView({behavior:'smooth',block:'start'});
  }
  function updateGoogleAdsScopeUI(){
    const nonCampaign=selectedTrafficFilter==='non_campaign';
    const campaignOnly=selectedTrafficFilter==='campaigns';
    const hasSpecificCampaign=selectedAdsCampaignId!=='all';
    const reportPanel=$('googleAdsReportPanel');
    const reportData=$('googleAdsReportData');
    const reportNotice=$('googleAdsReportScopeNotice');
    const insightsContent=$('adsInsightsContent');
    const insightsNotice=$('googleAdsInsightsScopeNotice');
    const reportRefresh=$('refreshGoogleAdsReport');
    const insightsRefresh=$('refreshGoogleAdsInsights');

    if(reportPanel)reportPanel.classList.toggle('hide',nonCampaign||!hasSpecificCampaign);
    if(reportData)reportData.classList.toggle('hide',nonCampaign||!hasSpecificCampaign);
    if(reportNotice){reportNotice.classList.toggle('hide',!nonCampaign);reportNotice.textContent=nonCampaign?'أنت تعرض الزيارات غير الإعلانية فقط؛ لذلك لا يتم عرض أي أداء أو تكلفة أو تحويلات من Google Ads.':'';}
    if(reportRefresh){reportRefresh.disabled=nonCampaign||!hasSpecificCampaign;reportRefresh.title=nonCampaign?'غيّر مصدر الزيارات إلى زيارات الإعلانات لعرض تقارير Google Ads.':!hasSpecificCampaign?'اختر حملة محددة من الفلتر العام أولاً.':'';}

    if(insightsContent)insightsContent.classList.toggle('hide',!campaignOnly);
    if(insightsNotice){
      insightsNotice.classList.toggle('hide',campaignOnly);
      insightsNotice.textContent=nonCampaign
        ?'لا توجد كلمات أو عبارات بحث إعلانية في عرض الزيارات غير الإعلانية. تم إخفاء بيانات Google Ads بالكامل عن هذا العرض.'
        :'بيانات الكلمات وعبارات البحث مصدرها Google Ads وعلى مستوى الحملات، لذلك لن تظهر مع «كل مصادر الزيارات». اختر «زيارات الإعلانات والحملات فقط» لعرضها.';
    }
    if(insightsRefresh){insightsRefresh.disabled=!campaignOnly;insightsRefresh.title=campaignOnly?'تحديث بيانات Google Ads':'اختر زيارات الإعلانات والحملات فقط لعرض كلمات وعبارات البحث.';}
    updateGoogleAdsOverview();
  }

  async function loadGoogleAdsCampaignReport(){
    if(selectedTrafficFilter==='non_campaign'){updateGoogleAdsScopeUI();return;}
    if(!selectedGoogleAdsAccount){
      lastGoogleAdsReport=null;
      setGoogleAdsReportStatus('اربط حساب Google Ads بهذا الموقع أولًا.');
      if($('gadsCampaignCount'))$('gadsCampaignCount').textContent='لا يوجد حساب مرتبط';
      if($('gadsCampaignRows'))$('gadsCampaignRows').innerHTML='<div class="gads-report-empty">اختر حسابًا إعلانيًا من قسم ربط Google Ads لعرض الحملات.</div>';
      updateGoogleAdsOverview();
      return;
    }
    const button=$('refreshGoogleAdsReport');button.disabled=true;
    const {from:start_date,to:end_date}=globalFilterApplied;
    setGoogleAdsReportStatus('جارٍ تحديث تقرير الحملات من Google Ads للفترة المحددة...','loading');
    try{
      const {data,error}=await client.functions.invoke('google-ads-campaign-report',{body:{site_id:SITE_ID,start_date,end_date}});
      if(error)throw new Error(await functionErrorMessage(error));
      if(!data||data.error)throw new Error(data?.error||'لم يرجع خادم التقارير نتيجة صالحة.');
      renderGoogleAdsReport(data);
    }catch(error){
      const message=error instanceof Error?error.message:'حدث خطأ أثناء تحميل تقرير Google Ads.';
      setGoogleAdsReportStatus(message,'error');
      $('gadsCampaignCount').textContent='تعذر تحميل التقرير';
      $('gadsCampaignRows').innerHTML=`<div class="gads-report-empty">${esc(message)}</div>`;
      if(selectedAdsCampaignId!=='all'&&selectedTrafficFilter!=='non_campaign'){$('googleAdsReportPanel').classList.remove('hide');$('googleAdsReportData').classList.remove('hide');}else{$('googleAdsReportPanel').classList.add('hide');}
      updateGoogleAdsOverview();
    }finally{button.disabled=false;}
  }
  let lastGoogleAdsInsights=null;
  function matchTypeLabel(value){return ({EXACT:'تامة',PHRASE:'عبارة',BROAD:'واسعة',NEAR_EXACT:'تامة قريبة',NEAR_PHRASE:'عبارة قريبة',AI_MAX:'مطابقة AI Max',PERFORMANCE_MAX:'Performance Max',UNKNOWN:'غير معروف',UNSPECIFIED:'غير محدد'})[value]||value||'—';}
  function matchSourceLabel(value){return ({ADVERTISER_PROVIDED_KEYWORD:'كلمة مستهدفة',AI_MAX_BROAD_MATCH:'مطابقة واسعة عبر AI Max',AI_MAX_KEYWORDLESS:'AI Max دون كلمة مستهدفة',DYNAMIC_SEARCH_ADS:'إعلان بحث ديناميكي',PERFORMANCE_MAX:'Performance Max',VERTICAL_ADS_DATA_FEED:'خلاصة بيانات',UNKNOWN:'غير معروف',UNSPECIFIED:'غير محدد'})[value]||value||'—';}
  function renderCampaignFilters(){
    const select=$('adsCampaignFilter');if(!select)return;
    const fromReport=lastGoogleAdsReport?.campaigns||[];
    const fromInsights=[...(lastGoogleAdsInsights?.search_terms||[]),...(lastGoogleAdsInsights?.keywords||[])];
    const byKey=new Map();
    [...fromReport,...fromInsights].forEach(c=>{
      const id=String(c.campaign_id||'');
      const name=String(c.name||c.campaign_name||'');
      const key=id||`name:${name}`;
      if(name||id){
        const existing=byKey.get(key)||{};
        byKey.set(key,{campaign_id:id||existing.campaign_id||'',name:name||existing.name||id});
      }
    });
    const campaigns=[...byKey.values()];
    const current=String(selectedAdsCampaignId||'all');
    if(current!=='all'&&!campaigns.some(c=>String(c.campaign_id||c.name)===current))campaigns.push({campaign_id:current,name:selectedAdsCampaignName||current});
    select.innerHTML='<option value="all">كل الحملات</option>'+campaigns.map(c=>`<option value="${esc(c.campaign_id||c.name)}">${esc(c.name||c.campaign_id)}</option>`).join('');
    if([...select.options].some(option=>option.value===current))select.value=current;
    updateGlobalCampaignOptions();
  }
  function setAdsInsightsTab(tab){
    activeAdsInsightsTab=tab==='keywords'?'keywords':'terms';
    $('adsTermsPane').classList.toggle('hide',activeAdsInsightsTab!=='terms');
    $('adsKeywordsPane').classList.toggle('hide',activeAdsInsightsTab!=='keywords');
    $('adsTermsTab').classList.toggle('active',activeAdsInsightsTab==='terms');
    $('adsKeywordsTab').classList.toggle('active',activeAdsInsightsTab==='keywords');
    $('adsTermsTab').setAttribute('aria-selected',String(activeAdsInsightsTab==='terms'));
    $('adsKeywordsTab').setAttribute('aria-selected',String(activeAdsInsightsTab==='keywords'));
    renderFilteredGoogleAdsInsights();
  }
  function selectedCampaignMatches(row){
    if(selectedAdsCampaignId==='all')return true;
    return String(row.campaign_id||'')===String(selectedAdsCampaignId)||String(row.campaign_name||'')===String(selectedAdsCampaignName||selectedAdsCampaignId);
  }
  function renderFilteredGoogleAdsInsights(){
    if(selectedTrafficFilter!=='campaigns'){
      if($('searchTermsCount'))$('searchTermsCount').textContent='—';
      if($('targetKeywordsCount'))$('targetKeywordsCount').textContent='—';
      if($('searchTermsRows'))$('searchTermsRows').innerHTML='<tr><td colspan="11" class="gads-report-empty">اختر زيارات الإعلانات والحملات فقط لعرض بيانات البحث.</td></tr>';
      if($('targetKeywordsRows'))$('targetKeywordsRows').innerHTML='<tr><td colspan="9" class="gads-report-empty">اختر زيارات الإعلانات والحملات فقط لعرض الكلمات المستهدفة.</td></tr>';
      return;
    }
    if(!lastGoogleAdsInsights)return;
    const currency=lastGoogleAdsInsights.customer?.currency_code||'SAR';
    const q=($('adsInsightsSearch')?.value||'').trim().toLowerCase();
    const terms=(lastGoogleAdsInsights.search_terms||[]).filter(row=>selectedCampaignMatches(row)&&(!q||[row.search_term,row.campaign_name,row.ad_group_name,row.matched_keyword,row.search_term_match_type].join(' ').toLowerCase().includes(q)));
    const keywords=(lastGoogleAdsInsights.keywords||[]).filter(row=>selectedCampaignMatches(row)&&(!q||[row.keyword,row.campaign_name,row.ad_group_name,row.match_type,row.status].join(' ').toLowerCase().includes(q)));
    $('searchTermsCount').textContent=`${reportNumber(terms.length)} / ${reportNumber((lastGoogleAdsInsights.search_terms||[]).length)}`;
    $('targetKeywordsCount').textContent=`${reportNumber(keywords.length)} / ${reportNumber((lastGoogleAdsInsights.keywords||[]).length)}`;
    $('searchTermsRows').innerHTML=terms.length?terms.map(row=>`<tr><td><strong>${esc(row.search_term||'—')}</strong></td><td>${esc(row.campaign_name||'—')}</td><td>${esc(reportChannelLabel(row.campaign_type))}</td><td>${esc(row.ad_group_name||'—')}</td><td>${esc(row.matched_keyword||'—')}</td><td>${esc(matchTypeLabel(row.search_term_match_type||row.keyword_match_type))}</td><td>${esc(matchSourceLabel(row.search_term_match_source))}</td><td>${reportNumber(row.impressions)}</td><td>${reportNumber(row.clicks)}</td><td>${esc(reportMoney(Number(row.cost_micros||0)/1000000,currency))}</td><td>${reportNumber(row.conversions,2)}</td></tr>`).join(''):'<tr><td colspan="11" class="gads-report-empty">لا توجد عبارات بحث مطابقة للحملة والبحث المحددين.</td></tr>';
    $('targetKeywordsRows').innerHTML=keywords.length?keywords.map(row=>`<tr><td><strong>${esc(row.keyword||'—')}</strong></td><td>${esc(matchTypeLabel(row.match_type))}</td><td>${esc(row.status||'—')}</td><td>${esc(row.campaign_name||'—')}</td><td>${esc(row.ad_group_name||'—')}</td><td>${reportNumber(row.impressions)}</td><td>${reportNumber(row.clicks)}</td><td>${esc(reportMoney(Number(row.cost_micros||0)/1000000,currency))}</td><td>${reportNumber(row.conversions,2)}</td></tr>`).join(''):'<tr><td colspan="9" class="gads-report-empty">لا توجد كلمات مستهدفة مطابقة للحملة والبحث المحددين.</td></tr>';
  }
  function renderGoogleAdsInsights(data){
    lastGoogleAdsInsights=data;
    renderCampaignFilters();
    renderFilteredGoogleAdsInsights();
    updateGoogleAdsScopeUI();
    const warnings=(data.warnings||[]).filter(Boolean);
    const message=`اكتمل تحديث بيانات البحث للحساب ${data.customer?.customer_id||'الأساسي'} · الفترة ${globalRangeLabel()}${warnings.length?' · '+warnings.join(' '):''}`;
    const node=$('googleAdsInsightsStatus'),copy=node.querySelector('.sync-copy');
    node.classList.remove('error','loading');node.classList.add('success');
    if(copy)copy.textContent='تم التحديث';node.title=message;node.setAttribute('aria-label',message);
  }
  async function loadGoogleAdsSearchInsights(){
    if(selectedTrafficFilter!=='campaigns'){updateGoogleAdsScopeUI();return;}
    if(!selectedGoogleAdsAccount){
      const insightStatus=$('googleAdsInsightsStatus'),copy=insightStatus?.querySelector('.sync-copy');
      if(copy)copy.textContent='اربط حساب Google Ads أولًا';
      return;
    }
    const button=$('refreshGoogleAdsInsights');button.disabled=true;
    const insightStatus=$('googleAdsInsightsStatus'),insightCopy=insightStatus.querySelector('.sync-copy');
    if(insightCopy)insightCopy.textContent='جارٍ التحديث';
    insightStatus.title='جارٍ جلب عبارات البحث والكلمات من Google Ads...';
    insightStatus.classList.remove('error','success');insightStatus.classList.add('loading');
    try{
      const {data,error}=await client.functions.invoke('google-ads-search-insights',{body:{site_id:SITE_ID,start_date:globalFilterApplied.from,end_date:globalFilterApplied.to}});
      if(error)throw new Error(await functionErrorMessage(error));
      if(!data||data.error)throw new Error(data?.error||'لم يرجع خادم بيانات البحث نتيجة صالحة.');
      renderGoogleAdsInsights(data);
    }catch(error){
      const insightStatus=$('googleAdsInsightsStatus'),message=error instanceof Error?error.message:'تعذر تحميل بيانات البحث.';
      const insightCopy=insightStatus.querySelector('.sync-copy');if(insightCopy)insightCopy.textContent='تعذر التحديث';
      insightStatus.title=message;insightStatus.classList.remove('success','loading');insightStatus.classList.add('error');
    }finally{button.disabled=false;}
  }

  const COMPETITOR_CHECK_LABELS = {
    title:'عنوان SEO واضح',description:'وصف نتائج البحث',h1:'عنوان رئيسي واضح',mobile_viewport:'تهيئة عرض الجوال',
    direct_phone:'اتصال مباشر',whatsapp:'رابط واتساب',form:'نموذج تواصل',structured_data:'بيانات منظمة',
    trust_signals:'إشارات ثقة',offer_signal:'سعر أو عرض منشور',content_depth:'محتوى تفصيلي'
  };
  const COMPETITOR_EVIDENCE_LABELS = {
    website_scan:'فحص الموقع',ad_observation:'إعلان تمت ملاحظته',keyword_observation:'عبارة بحث مرصودة',
    price_observation:'سعر أو عرض',location_observation:'مدينة أو موقع',budget_signal:'مؤشر نشاط إعلاني',
    auction_insights_import:'تقرير Auction Insights'
  };
  function competitorDate(value){
    if(!value)return '—';
    const date=new Date(value);if(Number.isNaN(date.getTime()))return '—';
    return new Intl.DateTimeFormat('ar-EG',{dateStyle:'medium',timeStyle:'short'}).format(date);
  }
  function competitorSafeLink(value){
    try{const url=new URL(String(value||''));return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}
  }
  function setCompetitorStatus(id,message,kind=''){
    const node=$(id);if(!node)return;
    node.textContent=message||'';
    node.classList.toggle('error',kind==='error');
    node.classList.toggle('success',kind==='success');
    node.classList.toggle('loading',kind==='loading');
  }
  async function competitorRequest(action,payload={}){
    if(!SITE_ID_IS_VALID)throw new Error('تعذر تحديد الموقع الحالي. افتح الموقع من بوابة NEXORA.');
    const {data,error}=await client.functions.invoke('nexora-competitor-intelligence',{body:{action,site_id:SITE_ID,...payload}});
    if(error)throw new Error(await functionErrorMessage(error));
    if(!data?.ok)throw new Error(data?.error||'تعذر تنفيذ طلب تحليل المنافسين.');
    return data;
  }
  function getSelectedCompetitor(){return competitorRegistry.find(item=>item.id===selectedCompetitorId)||competitorRegistry[0]||null;}
  function latestCompetitorScan(competitor){return (competitor?.scans||[]).find(scan=>scan.scan_type==='website_scan')||null;}
  function renderCompetitorSelects(){
    const select=$('competitorEvidenceTarget');if(!select)return;
    const current=select.value||selectedCompetitorId;
    select.innerHTML='<option value="">اختر منافسًا</option>'+competitorRegistry.map(item=>`<option value="${esc(item.id)}">${esc(item.name)} — ${esc(item.domain)}</option>`).join('');
    if(competitorRegistry.some(item=>item.id===current))select.value=current;
    else if(selectedCompetitorId)select.value=selectedCompetitorId;
  }
  function renderCompetitorCards(){
    const host=$('competitorCards');if(!host)return;
    $('competitorCount').textContent=`${competitorRegistry.length} منافس`;
    if(!competitorRegistry.length){
      host.innerHTML='<div class="competitor-empty"><span>◎</span><strong>لم تتم إضافة منافسين بعد</strong><p>أضف رابط أول منافس لبدء مقارنة الموقع والعروض والأدلة الإعلانية.</p></div>';
      return;
    }
    host.innerHTML=competitorRegistry.map(item=>{
      const latest=latestCompetitorScan(item);
      const summary=latest?.scan_result?.website?.summary;
      const score=Number.isFinite(Number(summary?.score))?`${Math.round(Number(summary.score))}%`:'—';
      const scans=(item.scans||[]).length;
      return `<article class="competitor-card ${item.id===selectedCompetitorId?'is-active':''}">
        <button type="button" class="competitor-card-main" data-competitor-select="${esc(item.id)}" aria-pressed="${item.id===selectedCompetitorId?'true':'false'}">
          <span class="competitor-card-name">${esc(item.name)}</span><span class="competitor-card-domain">${esc(item.domain)}</span>
          <span class="competitor-card-meta"><span>${esc(item.primary_service||'خدمة غير محددة')}</span><span>·</span><span>${scans} سجل</span><span>·</span><span>آخر فحص: ${esc(latest?competitorDate(latest.captured_at):'لم يُفحص')}</span></span>
        </button>
        <div class="competitor-card-score">${score}<small>مؤشر الموقع</small></div>
        <div class="competitor-card-actions"><button type="button" class="btn small" data-competitor-scan="${esc(item.id)}">فحص الآن</button><button type="button" class="btn small" data-competitor-archive="${esc(item.id)}">أرشفة</button></div>
      </article>`;
    }).join('');
  }
  function renderCompetitorDetail(){
    const competitor=getSelectedCompetitor();
    const title=$('competitorDetailTitle'),meta=$('competitorDetailMeta'),link=$('competitorWebsiteLink'),scanButton=$('scanSelectedCompetitor'),host=$('competitorAnalysisContent');
    if(!competitor){
      title.textContent='اختر منافسًا لعرض التحليل';meta.textContent='سيظهر هنا سجل الفحوصات والأدلة والمقارنة.';
      link.hidden=true;scanButton.disabled=true;
      host.innerHTML='<div class="competitor-empty competitor-empty-detail"><span>⌕</span><strong>لا يوجد تحليل محدد</strong><p>اختر منافسًا من القائمة أو أضف منافسًا جديدًا لبدء الفحص.</p></div>';
      return;
    }
    title.textContent=competitor.name;
    meta.textContent=`${competitor.domain} · ${competitor.primary_service||'الخدمة غير محددة'} · ${competitorDate(competitor.updated_at)}`;
    const websiteHref=competitorSafeLink(competitor.website_url);link.href=websiteHref;link.hidden=!websiteHref;scanButton.disabled=false;
    const latest=latestCompetitorScan(competitor);
    if(!latest){
      host.innerHTML='<div class="competitor-empty competitor-empty-detail"><span>⌕</span><strong>لم يتم فحص الموقع بعد</strong><p>اضغط «فحص الآن» لمراجعة الصفحة الرئيسية وأبرز صفحات الخدمات والعروض العامة.</p></div>';
      return;
    }
    const result=latest.scan_result||{},website=result.website||{},summary=website.summary||{},comparison=result.comparison||{};
    const score=Number(summary.score)||0,hasOwnScore=comparison.own_score!==null&&comparison.own_score!==undefined&&Number.isFinite(Number(comparison.own_score)),ownScore=hasOwnScore?Number(comparison.own_score):NaN,diff=hasOwnScore?(Number(comparison.score_difference)||Number(comparison.competitor_score)-ownScore):NaN;
    const checks=summary.checks||{};
    const checkRows=Object.entries(COMPETITOR_CHECK_LABELS).map(([key,label])=>{
      const ok=checks[key]===true;
      return `<li><span class="competitor-check-mark ${ok?'ok':'no'}">${ok?'✓':'×'}</span><span>${esc(label)}</span></li>`;
    }).join('');
    const ownChecks=result.own_site?.summary?.checks||null;
    const directCompareRows=Object.entries(COMPETITOR_CHECK_LABELS).map(([key,label])=>{
      const comp=checks[key],own=ownChecks?ownChecks[key]:undefined;
      const state=comp===true&&own===false?{text:'أفضلية للمنافس',cls:'competitor-compare-competitor'}
        :comp===false&&own===true?{text:'أفضلية لك',cls:'competitor-compare-own'}
        :comp===true&&own===true?{text:'موجود عند الطرفين',cls:'competitor-compare-both'}
        :comp===false&&own===false?{text:'غير موجود عند الطرفين',cls:'competitor-compare-neither'}
        :{text:'غير متاح للمقارنة',cls:'competitor-compare-unknown'};
      return `<tr><td>${esc(label)}</td><td>${comp===true?'متوفر':comp===false?'غير متوفر':'—'}</td><td>${own===true?'متوفر':own===false?'غير متوفر':'—'}</td><td><span class="competitor-compare-state ${state.cls}">${state.text}</span></td></tr>`;
    }).join('');
    const competitorAdvantages=ownChecks?Object.entries(COMPETITOR_CHECK_LABELS).filter(([key])=>checks[key]===true&&ownChecks[key]===false).length:null;
    const ownAdvantages=ownChecks?Object.entries(COMPETITOR_CHECK_LABELS).filter(([key])=>checks[key]===false&&ownChecks[key]===true).length:null;
    const gaps=Array.isArray(comparison.gaps)?comparison.gaps:[];
    const gapHtml=gaps.length?gaps.map(gap=>`<div class="competitor-opportunity"><span class="priority">${gap.priority==='high'?'أولوية عالية':'أولوية متوسطة'}</span><strong>${esc(gap.title||'فرصة تحسين')}</strong><p>هذا العنصر ظاهر في موقع المنافس ولم يظهر في الفحص الأخير لموقعك. راجع أثره على تجربة العميل قبل تطبيقه.</p></div>`).join(''):'<div class="competitor-empty compact"><strong>لا توجد فجوات ظاهرة في عناصر الفحص</strong><p>لا يعني ذلك أن الموقعين متساويان في الإعلانات أو الأداء التجاري.</p></div>';
    const prices=Array.isArray(summary.visible_prices)?summary.visible_prices:(Array.isArray(summary.offer_signals)?summary.offer_signals:[]);
    const topics=Array.isArray(summary.page_topics)?summary.page_topics:[];
    const cities=Array.isArray(summary.cities_mentioned)?summary.cities_mentioned:[];
    const pages=Array.isArray(website.pages)?website.pages:[];
    const savedAdObservations=(competitor.scans||[]).filter(scan=>scan.scan_type==='ad_observation').sort((a,b)=>new Date(b.captured_at||0)-new Date(a.captured_at||0));
    const latestAdObservation=savedAdObservations[0]?.scan_result||null;
    const currentSerpRows=Array.isArray(activeCompetitorSearch?.results)?activeCompetitorSearch.results:[];
    const ownDomainForAd=String(activeSiteContext?.domain||'').toLowerCase().replace(/^www\\./,'').split('/')[0];
    const competitorAdInCurrentSearch=currentSerpRows.find(row=>row.result_type==='ad'&&String(row.domain||'').toLowerCase().replace(/^www\\./,'')===String(competitor.domain||'').toLowerCase().replace(/^www\\./,''));
    const ownAdInCurrentSearch=currentSerpRows.find(row=>row.result_type==='ad'&&String(row.domain||'').toLowerCase().replace(/^www\\./,'')===ownDomainForAd);
    const adToShow=competitorAdInCurrentSearch||latestAdObservation;
    const adCompareHtml=adToShow?`<section class="competitor-ad-creative-compare">
      <div class="competitor-analysis-box-head"><strong>مقارنة الإعلان المدفوع</strong><span class="count">${esc(adToShow.query||activeCompetitorSearch?.query_text||'رصد من Google Search')}</span></div>
      <div class="competitor-ad-creative-grid">
        <article><span class="competitor-ad-side-label">إعلان المنافس</span><strong>${esc(adToShow.title||'عنوان غير متاح')}</strong><p>${esc(adToShow.snippet||'وصف الإعلان غير متاح في هذه اللقطة.')}</p><small>${esc(competitor.domain)} · ${adToShow.position?'الترتيب #'+Number(adToShow.position):'ترتيب غير متاح'}</small></article>
        <article class="is-own-ad"><span class="competitor-ad-side-label">إعلان موقعك</span>${ownAdInCurrentSearch?`<strong>${esc(ownAdInCurrentSearch.title||'عنوان غير متاح')}</strong><p>${esc(ownAdInCurrentSearch.snippet||'الوصف غير متاح.')}</p><small>${esc(ownDomainForAd)} · الترتيب #${Number(ownAdInCurrentSearch.position)||'—'}</small>`:'<strong>لم يظهر إعلان نطاقك في لقطة البحث الحالية</strong><p>لا يعني ذلك أن حملتك متوقفة؛ هذه لقطة واحدة لكلمة وموقع وجهاز ووقت محددين.</p><small>راجع بيانات Google Ads الخاصة بحملتك في قسم المقارنة.</small>'}</article>
      </div><p class="competitor-compare-note">تعتمد المقارنة على نص الإعلان الذي رُصد علنًا. لا يمكن استنتاج ميزانية المنافس أو CPC أو إعدادات حملته من هذه اللقطة.</p>
    </section>`:'';

    const pageRows=pages.map(page=>{
      let displayUrl=page.url||'';try{displayUrl=new URL(displayUrl).pathname||'/';}catch{}
      return `<tr><td>${esc(displayUrl)}</td><td>${esc(page.title||'—')}</td><td>${(page.h1||[]).length+(page.h2||[]).length}</td><td>${Number(page.text_length)||0}</td></tr>`;
    }).join('');
    const differenceText=Number.isFinite(diff)?`${diff>0?'+':''}${Math.round(diff)} نقطة`:'—';
    const ownText=Number.isFinite(ownScore)?`${Math.round(ownScore)}%`:'غير متاح';
    host.innerHTML=`
      <div class="competitor-metric-grid">
        <div class="competitor-metric"><span>مؤشر عناصر الموقع العامة</span><strong>${Math.round(score)}%</strong><small>قائمة تحقق داخلية وليست Google Quality Score</small></div>
        <div class="competitor-metric"><span>مؤشر موقعك في الفحص</span><strong>${ownText}</strong><small>${esc(comparison.available?'من فحص الموقع نفسه':'تعذر فحص موقعك')}</small></div>
        <div class="competitor-metric"><span>الفارق لصالح المنافس</span><strong>${esc(differenceText)}</strong><small>في عناصر الصفحة التي أمكن فحصها فقط</small></div>
        <div class="competitor-metric"><span>الصفحات التي تم فحصها</span><strong>${Number(summary.page_count)||pages.length}</strong><small>الرئيسية وما أمكن الوصول إليه من صفحات مهمة</small></div>
      </div>
      ${adCompareHtml}
      <section class="competitor-direct-comparison">
        <div class="competitor-analysis-box-head"><strong>المقارنة المباشرة: موقعك مقابل المنافس</strong><span class="count">${ownChecks?'مقارنة نفس عناصر الفحص':'فحص موقعك غير متاح'}</span></div>
        <div class="competitor-compare-summary"><span>عناصر يتفوق فيها المنافس: <strong>${competitorAdvantages===null?'—':competitorAdvantages}</strong></span><span>عناصر يتفوق فيها موقعك: <strong>${ownAdvantages===null?'—':ownAdvantages}</strong></span><span>عناصر متاحة للمراجعة: <strong>${Object.keys(COMPETITOR_CHECK_LABELS).length}</strong></span></div>
        <div class="table-wrap"><table class="competitor-pages-table competitor-direct-comparison-table"><thead><tr><th>عنصر المقارنة</th><th>المنافس</th><th>موقعك</th><th>النتيجة</th></tr></thead><tbody>${directCompareRows}</tbody></table></div>
        <p class="competitor-compare-note">هذه مقارنة تقنية ومحتوى للمواقع العامة التي أمكن فحصها، وليست مقارنة مباشرة لميزانيات أو إعدادات حملات المنافس.</p>
      </section>
      <div class="competitor-analysis-columns">
        <section class="competitor-analysis-box"><div class="competitor-analysis-box-head"><strong>فحص الموقع العام</strong><span class="count">${esc(competitorDate(latest.captured_at))}</span></div><div class="competitor-analysis-box-body"><div class="competitor-score-track"><span style="width:${Math.max(0,Math.min(100,score))}%"></span></div><ul class="competitor-check-list">${checkRows}</ul></div></section>
        <section class="competitor-analysis-box"><div class="competitor-analysis-box-head"><strong>فرص يمكن مراجعتها عندك</strong><span class="count">${gaps.length} فرصة</span></div><div class="competitor-analysis-box-body"><div class="competitor-opportunity-list">${gapHtml}</div></div></section>
        <section class="competitor-analysis-box"><div class="competitor-analysis-box-head"><strong>محتوى وعروض مرصودة</strong><span class="count">${prices.length} سعر/عرض</span></div><div class="competitor-analysis-box-body"><p>${prices.length?prices.map(item=>`<span class="pill">${esc(item)}</span>`).join(' '):'لم نعثر على سعر منشور نصيًا في الصفحات التي فُحصت.'}</p><p><strong>مدن مذكورة في المحتوى:</strong> ${esc(cities.join('، ')||'لم تُرصد')}</p><p><strong>عناوين ومحتوى ظاهر (ليست كلمات Google Ads):</strong> ${esc(topics.slice(0,12).join(' · ')||'لا توجد بيانات')}</p></div></section>
        <section class="competitor-analysis-box"><div class="competitor-analysis-box-head"><strong>قنوات التواصل والثقة</strong><span class="count">عناصر ظاهرة علنًا</span></div><div class="competitor-analysis-box-body"><p><strong>الهاتف:</strong> ${esc((summary.contact?.phone||[]).join('، ')||'غير مرصود')}</p><p><strong>واتساب:</strong> ${esc((summary.contact?.whatsapp||[]).join('، ')||'غير مرصود')}</p><p><strong>نماذج تواصل:</strong> ${summary.contact?.forms?'موجود':'لم تُرصد'}</p><p><strong>إشارات الثقة:</strong> ${esc((summary.trust_signals||[]).join(' · ')||'لم تُرصد')}</p></div></section>
      </div>
      <div class="competitor-analysis-box" style="margin-top:12px"><div class="competitor-analysis-box-head"><strong>الصفحات التي فُحصت</strong><span class="count">${pages.length} صفحة</span></div><div class="table-wrap"><table class="competitor-pages-table"><thead><tr><th>المسار</th><th>عنوان الصفحة</th><th>عناوين H1/H2</th><th>طول النص</th></tr></thead><tbody>${pageRows||'<tr><td colspan="4">لا توجد تفاصيل صفحات.</td></tr>'}</tbody></table></div></div>
      <p class="count" style="margin:12px 0 0">${esc(comparison.note||'الفحص يعتمد على المحتوى العام وقت الرصد. لا يستنتج ميزانية المنافس أو CPC أو الكلمات المستهدفة الحقيقية.')}</p>`;
  }
  function renderCompetitorEvidenceHistory(){
    const host=$('competitorEvidenceHistory');if(!host)return;
    const rows=competitorRegistry.flatMap(competitor=>(competitor.scans||[]).filter(scan=>scan.scan_type!=='website_scan').map(scan=>({competitor,scan})))
      .sort((a,b)=>new Date(b.scan.captured_at)-new Date(a.scan.captured_at)).slice(0,25);
    if(!rows.length){host.innerHTML='<div class="competitor-empty compact"><strong>لم يتم تسجيل أدلة حتى الآن</strong><p>ستظهر الملاحظات والاستيرادات السابقة هنا مع تاريخ ومصدر كل دليل.</p></div>';return;}
    host.innerHTML=`<div class="table-wrap"><table class="competitor-pages-table"><thead><tr><th>التاريخ</th><th>المنافس</th><th>نوع الدليل</th><th>الملخص</th><th>المصدر</th></tr></thead><tbody>${rows.map(({competitor,scan})=>{
      const item=scan.scan_result||{};const details=[item.ad_headline,item.keyword,item.location,item.price_or_offer,item.notes,item.file_name].filter(Boolean).join(' · ')||`${(item.rows||[]).length} صف مزاد مستورد`;
      const source=competitorSafeLink(scan.source_url||item.source_url||'');
      return `<tr><td>${esc(competitorDate(scan.captured_at))}</td><td>${esc(competitor.name)}</td><td>${esc(COMPETITOR_EVIDENCE_LABELS[scan.scan_type]||scan.scan_type)}</td><td>${esc(details)}</td><td>${source?`<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">فتح ↗</a>`:'—'}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function renderCompetitorAuctionEvidence(){
    const host=$('competitorAuctionRows');if(!host)return;
    const imports=competitorRegistry.flatMap(competitor=>(competitor.scans||[]).filter(scan=>scan.scan_type==='auction_insights_import').map(scan=>({competitor,scan})));
    if(!imports.length){host.innerHTML='<div class="competitor-empty compact"><strong>لا توجد بيانات مزاد مستوردة</strong><p>استورد تقرير Auction Insights من حسابك لعرض المؤشرات المتاحة للمنافسين المشاركين في المزاد.</p></div>';return;}
    const rows=imports.flatMap(({competitor,scan})=>(scan.scan_result?.rows||[]).map(row=>({competitor,scan,row})));
    const columns=[['domain','النطاق'],['impression_share','حصة الظهور'],['overlap_rate','معدل التداخل'],['position_above_rate','الظهور فوقك'],['top_of_page_rate','أعلى الصفحة'],['absolute_top_rate','أعلى الصفحة مطلقًا'],['outranking_share','معدل التفوق']];
    host.innerHTML=`<div class="table-wrap"><table class="competitor-pages-table"><thead><tr><th>المنافس</th>${columns.map(([,label])=>`<th>${label}</th>`).join('')}</tr></thead><tbody>${rows.map(({competitor,row})=>`<tr><td>${esc(competitor.name)}</td>${columns.map(([key])=>`<td>${esc(row[key]||'—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  async function loadCompetitorWorkspace(force=false){
    if(competitorLoadPromise)return competitorLoadPromise;
    if(competitorWorkspaceLoaded&&!force){renderCompetitorCards();renderCompetitorDetail();renderCompetitorSearchResults(activeCompetitorSearch);renderCompetitorAccountBenchmark();return;}
    const host=$('competitorCards');if(host)host.innerHTML='<div class="competitor-empty"><strong>جارٍ تحميل قائمة المنافسين…</strong><p>نقرأ السجل الخاص بالموقع الحالي فقط.</p></div>';
    competitorLoadPromise=(async()=>{
      try{
        const data=await competitorRequest('list');
        competitorRegistry=Array.isArray(data.competitors)?data.competitors:[];
        competitorSearches=Array.isArray(data.searches)?data.searches:[];
        if(activeCompetitorSearch&&Number.isFinite(Number(activeCompetitorSearch.latitude))&&Number.isFinite(Number(activeCompetitorSearch.longitude))){setCompetitorCoordinates(Number(activeCompetitorSearch.latitude),Number(activeCompetitorSearch.longitude));}
        if(!competitorRegistry.some(item=>item.id===selectedCompetitorId))selectedCompetitorId=competitorRegistry[0]?.id||'';
        competitorWorkspaceLoaded=true;
        $('competitorWorkspaceLabel').textContent=activeSiteContext?.domain||'الموقع الحالي';
        renderCompetitorSearchResults(activeCompetitorSearch);
        renderCompetitorCards();renderCompetitorSelects();renderCompetitorDetail();renderCompetitorEvidenceHistory();renderCompetitorAuctionEvidence();renderCompetitorAccountBenchmark();
      }catch(error){
        competitorWorkspaceLoaded=false;
        if(host)host.innerHTML=`<div class="competitor-empty"><strong>تعذر تحميل المنافسين</strong><p>${esc(error.message||'تحقق من صلاحيات الموقع وتطبيق Migration الخاصة بالأداة.')}</p></div>`;
        setCompetitorStatus('competitorFormStatus',error.message||'تعذر تحميل المنافسين.','error');
      }finally{competitorLoadPromise=null;}
    })();
    return competitorLoadPromise;
  }
  async function scanCompetitor(competitorId){
    const competitor=competitorRegistry.find(item=>item.id===competitorId);if(!competitor)return;
    selectedCompetitorId=competitorId;renderCompetitorCards();renderCompetitorDetail();
    let scanSucceeded=false;
    setCompetitorStatus('competitorFormStatus',`جارٍ فحص ${competitor.name} ومقارنته بموقعك… قد يستغرق الفحص وقتًا حسب استجابة المواقع.`,'loading');
    const button=$('scanSelectedCompetitor');if(button)button.disabled=true;
    try{
      await competitorRequest('scan',{competitor_id:competitorId});
      competitorWorkspaceLoaded=false;
      await loadCompetitorWorkspace(true);
      selectedCompetitorId=competitorId;renderCompetitorCards();renderCompetitorDetail();
      scanSucceeded=true;
      setCompetitorStatus('competitorFormStatus',`اكتمل فحص ${competitor.name} وحُفظت نتيجته.`,'success');
    }catch(error){setCompetitorStatus('competitorFormStatus',error.message||'تعذر فحص الموقع.','error');}
    finally{if(button)button.disabled=!getSelectedCompetitor();}
    return scanSucceeded;
  }
  const COMPETITOR_DEFAULT_POINT={lat:26.3739690,lng:50.0316410};
  function competitorCoordinates(){
    const latNode=$('competitorSearchLat'),lngNode=$('competitorSearchLng');
    if(!latNode||!lngNode)throw new Error('تعذر تحميل حقول نقطة البحث. أعد فتح صفحة تحليل المنافسين.');
    const rawLat=String(latNode.value??'').trim(),rawLng=String(lngNode.value??'').trim();
    if(rawLat===''||rawLng==='')throw new Error('حرّك الدبوس إلى موقع البحث أولًا.');
    const lat=Number(rawLat.replace(',','.')),lng=Number(rawLng.replace(',','.'));
    if(!Number.isFinite(lat)||lat < -90||lat > 90)throw new Error('خط العرض غير صالح. اختر نقطة صحيحة على الخريطة.');
    if(!Number.isFinite(lng)||lng < -180||lng > 180)throw new Error('خط الطول غير صالح. اختر نقطة صحيحة على الخريطة.');
    return {lat,lng};
  }
  function setCompetitorCoordinates(lat,lng,moveMap=true){
    const safeLat=Number(lat),safeLng=Number(lng);
    if(!Number.isFinite(safeLat)||safeLat < -90||safeLat > 90||!Number.isFinite(safeLng)||safeLng < -180||safeLng > 180)return;
    if($('competitorSearchLat'))$('competitorSearchLat').value=safeLat.toFixed(7);
    if($('competitorSearchLng'))$('competitorSearchLng').value=safeLng.toFixed(7);
    if(moveMap&&competitorMapInstance&&competitorMapMarker){const point=[safeLat,safeLng];competitorMapMarker.setLatLng(point);competitorMapInstance.panTo(point);}
  }
  function loadCompetitorMapLibrary(){
    if(window.L)return Promise.resolve(window.L);
    if(competitorMapLoadPromise)return competitorMapLoadPromise;
    competitorMapLoadPromise=new Promise((resolve,reject)=>{
      if(!document.querySelector('link[data-nexora-leaflet]')){const link=document.createElement('link');link.rel='stylesheet';link.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';link.dataset.nexoraLeaflet='1';document.head.appendChild(link);}
      const existing=document.querySelector('script[data-nexora-leaflet]');
      if(existing){if(window.L){resolve(window.L);return;}existing.addEventListener('load',()=>resolve(window.L),{once:true});existing.addEventListener('error',()=>reject(new Error('تعذر تحميل مكتبة الخريطة.')),{once:true});return;}
      const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.async=true;script.dataset.nexoraLeaflet='1';script.onload=()=>window.L?resolve(window.L):reject(new Error('مكتبة الخريطة لم تكتمل.'));script.onerror=()=>reject(new Error('تعذر تحميل مكتبة الخريطة.'));document.head.appendChild(script);
    }).catch(error=>{competitorMapLoadPromise=null;throw error;});
    return competitorMapLoadPromise;
  }
  async function initCompetitorMap(){
    const host=$('competitorMap');if(!host||competitorMapInstance||host.dataset.initializing==='true')return;
    host.dataset.initializing='true';
    try{
      const L=await loadCompetitorMapLibrary();if(!document.body.contains(host))return;
      let point;try{point=competitorCoordinates();}catch{point=COMPETITOR_DEFAULT_POINT;setCompetitorCoordinates(point.lat,point.lng,false);}
      host.innerHTML='';
      competitorMapInstance=L.map(host,{scrollWheelZoom:false,zoomControl:true}).setView([point.lat,point.lng],14);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(competitorMapInstance);
      competitorMapMarker=L.marker([point.lat,point.lng],{draggable:true,autoPan:true}).addTo(competitorMapInstance);
      competitorMapMarker.bindPopup('موقع محاكاة بحث Google');
      competitorMapMarker.on('dragend',()=>{const p=competitorMapMarker.getLatLng();setCompetitorCoordinates(p.lat,p.lng,false);});
      competitorMapInstance.on('click',event=>{setCompetitorCoordinates(event.latlng.lat,event.latlng.lng);});
      setTimeout(()=>competitorMapInstance?.invalidateSize(),160);
    }catch(error){
      host.innerHTML='<div class="competitor-map-fallback"><strong>تعذر تحميل الخريطة التفاعلية</strong><span>يمكنك إدخال الإحداثيات يدويًا لحين عودة اتصال الخريطة.</span><a href="https://www.openstreetmap.org/" target="_blank" rel="noopener noreferrer">فتح خريطة تحديد الموقع ↗</a></div>';
    }finally{host.dataset.initializing='false';}
  }
  function encodeCompetitorUule(lat,lng){
    const payload=`role:1\nproducer:12\nprovenance:0\ntimestamp:${Date.now()*1000}\nlatlng{\nlatitude_e7:${Math.round(lat*1e7)}\nlongitude_e7:${Math.round(lng*1e7)}\n}\nradius:-1\n`;
    return 'a+'+btoa(payload).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function competitorGoogleUserAgent(){
    return $('competitorSearchDevice').value==='mobile'
      ?'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      :'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  }
  function buildCompetitorGooglePreviewUrl(){
    const {lat,lng}=competitorCoordinates(),q=$('competitorSearchQuery').value.trim();if(!q)throw new Error('اكتب كلمة البحث أولًا.');
    const params=new URLSearchParams({ip:'0.0.0.0',hl:$('competitorSearchLanguage').value,gl:$('competitorSearchCountry').value,adtest:'on',igu:'1',uule:encodeCompetitorUule(lat,lng),q});
    params.set('adtest-useragent',competitorGoogleUserAgent());
    return `https://www.google.com/search?${params.toString()}`;
  }
  function renderCompetitorSearchResults(search){
    const host=$('competitorSearchResults');if(!host)return;
    if(!search){host.innerHTML='<div class="competitor-empty compact"><span>⌖</span><strong>حدد نقطة البحث واكتب كلمة</strong><p>ستظهر الإعلانات المدفوعة ثم النتائج الطبيعية من Google Search، كما تظهر في صفحة البحث التي أرسلتها.</p></div>';return;}
    const results=Array.isArray(search.results)?search.results:[];
    const lat=Number(search.latitude),lng=Number(search.longitude);
    $('competitorSearchMeta').textContent=`${results.length} نتيجة · ${search.query_text||''} · ${Number.isFinite(lat)&&Number.isFinite(lng)?`${lat.toFixed(5)}, ${lng.toFixed(5)}`:'موقع غير محفوظ'} · Google Search`;
    $('competitorSearchTimestamp').textContent=competitorDate(search.created_at||search.searched_at);
    const ownDomain=String(activeSiteContext?.domain||'').toLowerCase().replace(/^www\./,'').split('/')[0];
    const resultKind=row=>String(row?.result_type||row?.type||'').trim().toLowerCase();
    const ads=results.filter(row=>resultKind(row)==='ad'||row?.is_ad===true);
    const organic=results.filter(row=>resultKind(row)==='organic');
    const legacyMapResults=results.some(row=>row.result_type==='maps');
    const searchMetadata=search.provider_metadata&&typeof search.provider_metadata==='object'?search.provider_metadata:{};
    const adsFallback=searchMetadata.ads_fallback&&typeof searchMetadata.ads_fallback==='object'?searchMetadata.ads_fallback:{};
    const adsFetchFailed=adsFallback.status==='fallback_error';
    const adsFetchError=String(adsFallback.error||'تعذر الوصول إلى مصدر الإعلانات المدفوعة.');
    const adsSearchLocation=String(adsFallback.location||adsFallback.location_used||'');
    const sourceAdsCount=Math.max(0,Number(adsFallback.raw_ads_count||searchMetadata.raw_google_ads_count||0));
    const parsedAdsCount=Math.max(0,Number(searchMetadata.parsed_ads_count||0));
    const adsPayloadMismatch=ads.length===0&&(sourceAdsCount>0||parsedAdsCount>0);
    const card=(row,index)=>{
      const url=competitorSafeLink(row.link);
      const domain=String(row.domain||(()=>{try{return new URL(url).hostname.replace(/^www\\./,'');}catch{return '';}})()).toLowerCase().replace(/^www\\./,'');
      const isAd=resultKind(row)==='ad'||row?.is_ad===true,position=Number(row.position)||index+1,isOwn=!!ownDomain&&domain===ownDomain;
      const favicon=competitorSafeLink(row.favicon),display=String(row.displayed_link||domain||'Google result');
      const extensions=Array.isArray(row.extensions)?row.extensions.slice(0,4):[];
      const sitelinksRaw=row.sitelinks?.inline||row.sitelinks?.expanded||[];
      const sitelinks=Array.isArray(sitelinksRaw)?sitelinksRaw.slice(0,4):[];
      const analyzeAttrs=isOwn?'':`data-analyze-serp-competitor="${index}" role="button" tabindex="0" aria-label="${isAd?'تحليل المعلن ومقارنة إعلانه':'تحليل موقع المنافس ومقارنته بموقعك'}"`;
      return `<article class="competitor-google-result ${isAd?'is-ad':''} ${isOwn?'is-own':''} ${isOwn?'':'is-analyzable'}" ${analyzeAttrs}>
        <div class="competitor-google-result-top"><span class="competitor-google-favicon">${favicon?`<img src="${esc(favicon)}" alt="" loading="lazy" onerror="this.hidden=true">`:'G'}</span><div class="competitor-google-site"><strong>${esc(domain||display)}</strong><small>${esc(display)}</small></div><span class="competitor-google-position">${isAd?'إعلان مدفوع':'نتيجة '+position}</span></div>
        <a class="competitor-google-title" href="${isOwn?esc(url||'#'):'#'}" ${isOwn?'target="_blank" rel="noopener noreferrer"':'data-serp-analyze-link'}>${esc(row.title||domain||'نتيجة بدون عنوان')}</a>
        <p class="competitor-google-snippet">${esc(row.snippet||'لا يوجد وصف متاح لهذه النتيجة.')}</p>
        ${extensions.length?`<div class="competitor-google-extensions">${extensions.map(item=>`<span>${esc(item)}</span>`).join('')}</div>`:''}
        ${sitelinks.length?`<div class="competitor-google-sitelinks">${sitelinks.map(item=>{const t=typeof item==='string'?item:item.title||item.link||'';return t?`<span>${esc(t)}</span>`:'';}).join('')}</div>`:''}
        <div class="competitor-google-result-footer"><span class="competitor-tag">${isOwn?'موقعك':isAd?'إعلان منافس':'نتيجة طبيعية'}</span>${isOwn?'<span class="competitor-own-result-note">ظهور موقعك في هذه اللقطة</span>':`<span class="competitor-result-action-hint">${isAd?'اضغط لتحليل الإعلان والمنافس':'اضغط لتحليل الموقع ومقارنته'}</span><button class="btn small" type="button" data-add-serp-competitor="${index}">${isAd?'حلّل المعلن وقارن الإعلان':'حلّل المنافس'}</button>`}</div>
      </article>`;
    };
    const makeGroup=(kind,title,rows,emptyMessage='')=>{
      const isPaid=kind==='ads';
      const content=rows.length?rows.map(row=>card(row,results.indexOf(row))).join(''):`<div class="competitor-empty compact"><strong>${emptyMessage}</strong></div>`;
      const countLabel=rows.length?(isPaid?`${rows.length} إعلان مدفوع`:`${rows.length} نتيجة طبيعية`):'لا توجد نتائج في هذه اللقطة';
      return `<details class="competitor-google-result-group ${isPaid?'is-paid-group':'is-organic-group'}" open>
        <summary class="competitor-google-group-title"><span class="competitor-google-group-heading"><strong>${title}</strong><small>${countLabel}${isPaid&&adsSearchLocation?' · '+esc(adsSearchLocation):''}</small></span><span class="competitor-google-group-toggle">إخفاء / عرض</span></summary>
        <div class="competitor-google-group-content">${content}</div>
      </details>`;
    };
    const adEmptyMessage=adsFetchFailed
      ?`تعذّر جلب الإعلانات المدفوعة: ${esc(adsFetchError)}. لا يمكن اعتبار اللقطة خالية من الإعلانات.`
      :adsPayloadMismatch
        ?`المصدر رجّع ${sourceAdsCount||parsedAdsCount} إعلانًا، لكن بطاقات الإعلانات لم تصل للواجهة. أعد البحث حتى تظهر البطاقات نفسها.`
        :adsFallback.status==='no_ads_returned'
          ?`محرك الإعلانات لم يُرجع إعلانًا لهذه اللقطة${adsSearchLocation?` في ${esc(adsSearchLocation)}`:''}.`
          :'لم يُرجع مصدر الإعلانات المدفوعة إعلانات لهذه اللقطة.';
    const adSection=makeGroup('ads','الإعلانات المدفوعة على Google',ads,adEmptyMessage);
    const organicSection=makeGroup('organic','النتائج الطبيعية',organic,'لم تُرجع اللقطة نتائج طبيعية.');
    const adsFetchNotice=(adsFetchFailed||adsPayloadMismatch)?`<div class="competitor-legacy-search-notice"><strong>${adsFetchFailed?'تعذّر جلب الإعلانات المدفوعة':'اختلاف بين المصدر والبطاقات المعروضة'}</strong><br>${adsFetchFailed?esc(adsFetchError):`المصدر: ${sourceAdsCount||parsedAdsCount} · البطاقات: ${ads.length}`}<br>لن يتم احتساب إعلان ظاهر إلا بعد وصول بطاقته.</div>`:''; 
    const legacyNotice=legacyMapResults?'<div class="competitor-legacy-search-notice">هذا سجل بحث قديم من مصدر محلي مختلف؛ أعد البحث من الدبوس لتوليد نتائج Google Search العادية بدل بيانات النشاطات المحلية.</div>':'';
    host.innerHTML=legacyNotice+adsFetchNotice+adSection+organicSection;
    const analyzeResult=(index,trigger)=>{
      const row=results[Number(index)];
      if(!row||String(row.domain||'').toLowerCase().replace(/^www\\./,'')===ownDomain)return;
      void addSerpCompetitor(row,search,trigger);
    };
    host.querySelectorAll('[data-add-serp-competitor]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();analyzeResult(button.dataset.addSerpCompetitor,button);}));
    host.querySelectorAll('[data-analyze-serp-competitor]').forEach(cardNode=>{
      cardNode.addEventListener('click',event=>{
        if(event.target.closest('button'))return;
        if(event.target.closest('[data-serp-analyze-link]'))event.preventDefault();
        analyzeResult(cardNode.dataset.analyzeSerpCompetitor,cardNode);
      });
      cardNode.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();analyzeResult(cardNode.dataset.analyzeSerpCompetitor,cardNode);}
      });
    });
  }
  function clearCompetitorSearchSession(){
    competitorSearchRunToken++;
    activeCompetitorSearch=null;
    renderCompetitorSearchResults(null);
    const meta=$('competitorSearchMeta');if(meta)meta.textContent='لم يتم تنفيذ بحث في الجلسة الحالية';
    const stamp=$('competitorSearchTimestamp');if(stamp)stamp.textContent='—';
    setCompetitorStatus('competitorSearchStatus','','');
  }

  function competitorSearchPhrase(){
    if(activeCompetitorSearch?.query_text)return String(activeCompetitorSearch.query_text);
    const competitor=getSelectedCompetitor();
    const evidence=(competitor?.scans||[]).find(scan=>scan.scan_result?.source==='google_serp_search');
    return String(evidence?.scan_result?.query||$('competitorSearchQuery')?.value||'').trim();
  }
  function renderCompetitorAccountBenchmark(){
    const host=$('competitorAccountBenchmarkContent');if(!host)return;
    const currency=lastGoogleAdsReport?.customer?.currency_code||lastGoogleAdsInsights?.customer?.currency_code||'SAR';
    const campaigns=lastGoogleAdsReport?.campaigns||[];
    const totals=calculateCampaignTotals(campaigns);
    const terms=lastGoogleAdsInsights?.search_terms||[],keywords=lastGoogleAdsInsights?.keywords||[];
    const phrase=competitorSearchPhrase().toLocaleLowerCase('ar').trim();
    const tokens=phrase.split(/\s+/).filter(token=>token.length>2);
    const matches=row=>{const hay=String(row.search_term||row.keyword||'').toLocaleLowerCase('ar');return !!hay&&(phrase&&hay.includes(phrase)||tokens.length&&tokens.some(token=>hay.includes(token)));};
    const matchingTerms=terms.filter(matches).slice(0,8),matchingKeywords=keywords.filter(matches).slice(0,8);
    const reportDate=lastGoogleAdsReport?.date_from&&lastGoogleAdsReport?.date_to?`${lastGoogleAdsReport.date_from} — ${lastGoogleAdsReport.date_to}`:'الفترة المحددة في فلاتر NEXORA';
    $('competitorBenchmarkMeta').textContent=selectedGoogleAdsAccount?.customer_id?`الحساب ${selectedGoogleAdsAccount.customer_id} · ${reportDate}`:'لا يوجد حساب Google Ads أساسي مرتبط بهذا الموقع.';
    if(!selectedGoogleAdsAccount?.customer_id){host.innerHTML='<div class="competitor-empty compact"><strong>لا يوجد حساب Google Ads مرتبط</strong><p>اربط حساب Google Ads بالموقع أولًا لعرض أداء حملاتك.</p></div>';return;}
    if(!lastGoogleAdsReport&&!lastGoogleAdsInsights){host.innerHTML='<div class="competitor-empty compact"><strong>بيانات حسابك لم تُحمّل بعد</strong><p>اضغط «تحميل بيانات حسابي» لقراءة التقرير وعبارات البحث من Google Ads.</p></div>';return;}
    const number=v=>reportNumber(Number(v)||0);
    const cost=Number(totals.cost_micros||0)/1000000,avgCpc=Number(totals.average_cpc_micros||0)/1000000;
    const ownDomain=String(activeSiteContext?.domain||'').toLowerCase().replace(/^www\./,'').split('/')[0];
    const serpRows=Array.isArray(activeCompetitorSearch?.results)?activeCompetitorSearch.results:[];
    const ownAds=serpRows.filter(row=>row.result_type==='ad'&&String(row.domain||'').toLowerCase().replace(/^www\./,'')===ownDomain).sort((a,b)=>Number(a.position)-Number(b.position));
    const ownOrganic=serpRows.filter(row=>row.result_type==='organic'&&String(row.domain||'').toLowerCase().replace(/^www\./,'')===ownDomain).sort((a,b)=>Number(a.position)-Number(b.position));
    const ownPresence=!activeCompetitorSearch?'لم يتم تنفيذ بحث Google Search بعد':(ownAds.length||ownOrganic.length)?`إعلانك: ${ownAds.length?'#'+ownAds[0].position:'غير ظاهر'} · طبيعي: ${ownOrganic.length?'#'+ownOrganic[0].position:'غير ظاهر'}`:'موقعك لم يظهر في عينة البحث الحالية';
    const pct=value=>value==null?'غير متاح':`${(Math.max(0,Number(value))*100).toFixed(1)}%`;
    const searchCampaigns=campaigns.filter(row=>String(row.channel_type||'').toUpperCase()==='SEARCH'&&[row.search_impression_share,row.search_budget_lost_impression_share,row.search_rank_lost_impression_share].some(value=>value!==null&&value!==undefined)).slice(0,8);
    const recommendations=[];
    for(const campaign of searchCampaigns){
      const budgetLoss=Number(campaign.search_budget_lost_impression_share),rankLoss=Number(campaign.search_rank_lost_impression_share);
      if(Number.isFinite(budgetLoss)&&budgetLoss>=0.2)recommendations.push({title:`${campaign.name}: خسارة ظهور مرتبطة بالميزانية`,detail:`Google Ads يقدّر أن ${pct(budgetLoss)} من فرص الظهور المؤهلة ضاعت بسبب الميزانية. اختبر الميزانية على الكلمات الأعلى تحويلًا قبل التوسّع.`,kind:'budget'});
      if(Number.isFinite(rankLoss)&&rankLoss>=0.2)recommendations.push({title:`${campaign.name}: خسارة ظهور مرتبطة بترتيب الإعلان`,detail:`Google Ads يقدّر أن ${pct(rankLoss)} من فرص الظهور ضاعت بسبب Ad Rank. راجع الصلة بين البحث والإعلان والصفحة وجودة التجربة وعروض الأسعار.`,kind:'rank'});
    }
    const matchHtml=(rows,key)=>rows.length?`<ul class="competitor-benchmark-terms">${rows.map(row=>`<li><strong>${esc(row[key]||'—')}</strong><span>${number(row.clicks)} نقرة · ${number(row.impressions)} ظهور · ${esc(reportMoney(Number(row.cost_micros||0)/1000000,currency))}</span></li>`).join('')}</ul>`:'<p class="competitor-benchmark-empty">لا توجد عبارة مطابقة في البيانات المحمّلة لهذه الفترة.</p>';
    const campaignShareHtml=searchCampaigns.length?`<div class="table-wrap"><table class="competitor-pages-table"><thead><tr><th>الحملة</th><th>حصة الظهور</th><th>مفقود بسبب الميزانية</th><th>مفقود بسبب الترتيب</th></tr></thead><tbody>${searchCampaigns.map(row=>`<tr><td>${esc(row.name||'حملة بحث')}</td><td>${pct(row.search_impression_share)}</td><td>${pct(row.search_budget_lost_impression_share)}</td><td>${pct(row.search_rank_lost_impression_share)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="competitor-benchmark-empty">حقول حصة الظهور والخسارة غير متاحة حاليًا لحملات البحث في التقرير المحمّل.</p>';
    const recommendationHtml=recommendations.length?recommendations.slice(0,6).map(item=>`<article class="competitor-recommendation ${item.kind}"><strong>${esc(item.title)}</strong><p>${esc(item.detail)}</p></article>`).join(''):'<p class="competitor-benchmark-empty">لا توجد حاليًا إشارة مرتفعة إلى خسارة ظهور بسبب الميزانية أو Ad Rank في حقول التقرير المتاحة. راجع عبارات البحث ونتائج Google Search معًا.</p>';
    const serpPresence=new Map();
    for(const row of serpRows){
      const domain=String(row.domain||'').toLowerCase().replace(/^www\./,'');if(!domain)continue;
      const item=serpPresence.get(domain)||{domain,title:row.title||domain,ads:0,organic:0,firstAd:null,firstOrganic:null};
      if(row.result_type==='ad'){item.ads++;item.firstAd=item.firstAd===null?Number(row.position)||null:Math.min(item.firstAd,Number(row.position)||99);}
      if(row.result_type==='organic'){item.organic++;item.firstOrganic=item.firstOrganic===null?Number(row.position)||null:Math.min(item.firstOrganic,Number(row.position)||99);}
      serpPresence.set(domain,item);
    }
    if(ownDomain&&!serpPresence.has(ownDomain))serpPresence.set(ownDomain,{domain:ownDomain,title:ownDomain,ads:0,organic:0,firstAd:null,firstOrganic:null});
    const serpPresenceRows=[...serpPresence.values()].sort((a,b)=>(b.ads+b.organic)-(a.ads+a.organic)||((a.firstAd??99)+(a.firstOrganic??99))-((b.firstAd??99)+(b.firstOrganic??99))).slice(0,8);
    const serpVisibilityHtml=serpPresenceRows.length?`<section class="competitor-serp-presence-table"><h4>مقارنة الظهور داخل لقطة Google الحالية</h4><div class="table-wrap"><table class="competitor-pages-table"><thead><tr><th>النطاق</th><th>عدد الإعلانات</th><th>أول إعلان</th><th>النتائج الطبيعية</th><th>أول ترتيب طبيعي</th></tr></thead><tbody>${serpPresenceRows.map(item=>`<tr class="${item.domain===ownDomain?'is-own-domain':''}"><td>${esc(item.domain)}${item.domain===ownDomain?' <strong>(موقعك)</strong>':''}</td><td>${item.ads}</td><td>${item.firstAd===null?'—':'#'+item.firstAd}</td><td>${item.organic}</td><td>${item.firstOrganic===null?'—':'#'+item.firstOrganic}</td></tr>`).join('')}</tbody></table></div><p>هذا رصد لنتائج صفحة بحث واحدة للكلمة والموقع والجهاز والوقت المحددين، وليس تقريرًا كاملًا عن كل ظهورات المنافس.</p></section>`:'<section class="competitor-serp-presence-table"><h4>مقارنة الظهور داخل لقطة Google الحالية</h4><p>نفّذ بحثًا أولًا حتى نعرض نطاقك والمنافسين الذين ظهروا في النتائج.</p></section>';
    host.innerHTML=`<div class="competitor-benchmark-presence"><strong>ظهور نطاقك في عينة Google Search</strong><span>${esc(ownPresence)}</span><small>العينة الحالية: ${esc(activeCompetitorSearch?.query_text||'لا يوجد بحث')}${Number.isFinite(Number(activeCompetitorSearch?.latitude))&&Number.isFinite(Number(activeCompetitorSearch?.longitude))?' · دبوس '+Number(activeCompetitorSearch.latitude).toFixed(5)+', '+Number(activeCompetitorSearch.longitude).toFixed(5):''}</small></div><div class="competitor-benchmark-metrics">
      <div class="competitor-metric"><span>مرات الظهور</span><strong>${number(totals.impressions)}</strong><small>حسابك المرتبط</small></div>
      <div class="competitor-metric"><span>النقرات</span><strong>${number(totals.clicks)}</strong><small>حسابك المرتبط</small></div>
      <div class="competitor-metric"><span>متوسط CPC</span><strong>${esc(reportMoney(avgCpc,currency))}</strong><small>تكلفتك أنت، وليست تكلفة المنافس</small></div>
      <div class="competitor-metric"><span>الإنفاق</span><strong>${esc(reportMoney(cost,currency))}</strong><small>الفترة المحددة</small></div>
      <div class="competitor-metric"><span>التحويلات</span><strong>${number(totals.conversions)}</strong><small>حسب إعداد التحويلات</small></div>
    </div>
    ${serpVisibilityHtml}
    <div class="competitor-benchmark-columns"><section><h4>عبارات البحث في حسابك المتقاطعة مع «${esc(phrase||'كلمة البحث')}»</h4>${matchHtml(matchingTerms,'search_term')}</section><section><h4>الكلمات المستهدفة المطابقة</h4>${matchHtml(matchingKeywords,'keyword')}</section></div>
    <section class="competitor-benchmark-share"><h4>أين تخسر فرص الظهور في حملات البحث؟</h4>${campaignShareHtml}</section>
    <section class="competitor-benchmark-recommendations"><h4>مقترحات مستندة إلى أرقام حسابك</h4>${recommendationHtml}</section>
    <p class="competitor-benchmark-disclaimer">حصة الظهور والخسائر مؤشرات يقدّرها Google Ads لحسابك وحملاتك، وليست قياسًا لميزانية المنافس. أما ترتيب موقعك في هذه الصفحة فهو لقطة واحدة من النقطة والكلمة والجهاز والتوقيت المحددين، ولا يضمن نفس الترتيب لكل المستخدمين.</p>`;
  }
  async function refreshCompetitorAccountBenchmark(){
    const button=$('refreshCompetitorBenchmark');if(!button)return;
    if(!selectedGoogleAdsAccount?.customer_id){renderCompetitorAccountBenchmark();return;}
    button.disabled=true;button.textContent='جارٍ تحميل بيانات Google Ads…';
    try{
      const tasks=[];if(!lastGoogleAdsReport)tasks.push(loadGoogleAdsCampaignReport());if(!lastGoogleAdsInsights)tasks.push(loadGoogleAdsSearchInsights());
      if(!tasks.length){lastGoogleAdsReport=null;lastGoogleAdsInsights=null;tasks.push(loadGoogleAdsCampaignReport(),loadGoogleAdsSearchInsights());}
      await Promise.all(tasks);renderCompetitorAccountBenchmark();
    }catch(error){setCompetitorStatus('competitorSearchStatus',error.message||'تعذر تحميل بيانات حساب Google Ads.','error');}
    finally{button.disabled=false;button.textContent='تحديث بيانات حسابي';}
  }

  async function runCompetitorSearch(event){
    event?.preventDefault();const button=$('runCompetitorSearch');if(!button||button.disabled)return;
    let q,point;
    try{q=$('competitorSearchQuery').value.trim();if(q.length<2)throw new Error('اكتب كلمة بحث من حرفين على الأقل.');point=competitorCoordinates();}
    catch(error){setCompetitorStatus('competitorSearchStatus',error.message,'error');return;}
    const runToken=++competitorSearchRunToken;
    button.disabled=true;setCompetitorStatus('competitorSearchStatus','جارٍ تنفيذ بحث Google Search من إحداثيات الدبوس…','loading');
    try{
      const response=await competitorRequest('search',{query:q,latitude:point.lat,longitude:point.lng,country:$('competitorSearchCountry').value,language:$('competitorSearchLanguage').value,device:$('competitorSearchDevice').value});
      if(runToken!==competitorSearchRunToken||document.querySelector('.dashboard-page.active')?.dataset.page!=='competitors')return;
      activeCompetitorSearch=response.search||null;
      if(activeCompetitorSearch){
        activeCompetitorSearch.results=Array.isArray(response.search.results)?response.search.results:[];
        renderCompetitorSearchResults(activeCompetitorSearch);renderCompetitorAccountBenchmark();
        if(selectedGoogleAdsAccount?.customer_id&&(!lastGoogleAdsReport||!lastGoogleAdsInsights))void refreshCompetitorAccountBenchmark();
        const adCount=activeCompetitorSearch.results.filter(row=>String(row?.result_type||row?.type||'').trim().toLowerCase()==='ad'||row?.is_ad===true).length;
        const organicCount=activeCompetitorSearch.results.filter(row=>String(row?.result_type||row?.type||'').trim().toLowerCase()==='organic').length;
        const metadata=activeCompetitorSearch.provider_metadata||{};
        const fallback=metadata.ads_fallback||{};
        const sourceAdCount=Number(fallback.raw_ads_count||metadata.raw_google_ads_count||metadata.parsed_ads_count||0);
        const statusMessage=fallback.status==='fallback_error'
          ?`تم جلب ${organicCount} نتيجة طبيعية، لكن تعذّر جلب الإعلانات المدفوعة: ${fallback.error||'خطأ غير محدد'}`
          :adCount===0&&sourceAdCount>0
            ?`مصدر الإعلانات رجّع ${sourceAdCount} إعلانًا، لكن بطاقات الإعلانات لم تصل للواجهة؛ لم يتم احتسابها كإعلانات ظاهرة.`
            :`اكتمل بحث Google Search من الدبوس: ${adCount} إعلان مدفوع ظاهر و${organicCount} نتيجة طبيعية.`;
        setCompetitorStatus('competitorSearchStatus',statusMessage,(fallback.status==='fallback_error'||(adCount===0&&sourceAdCount>0))?'error':'success');
      }
      else throw new Error('اكتمل الطلب دون أن يرجع سجل نتائج.');
      competitorWorkspaceLoaded=false;await loadCompetitorWorkspace(true);
    }catch(error){
      const message=error.message||'تعذر تنفيذ بحث Google Search.';
      if(/SERPAPI_API_KEY|محرك نتائج البحث|تهيئة البحث/i.test(message))setCompetitorSearchRunTokenSafe(runToken,'محرك Google Search داخل NEXORA يحتاج مفتاح SERPAPI_API_KEY على Supabase. يمكنك فتح معاينة Google من الزر المجاور.');
      else setCompetitorSearchRunTokenSafe(runToken,message);
    }finally{button.disabled=false;}
  }
  function setCompetitorSearchRunTokenSafe(runToken,message){
    if(runToken===competitorSearchRunToken&&document.querySelector('.dashboard-page.active')?.dataset.page==='competitors')setCompetitorStatus('competitorSearchStatus',message,'error');
  }
  function competitorDomainFromSerpResult(row){
    const candidates=[row?.domain,row?.displayed_link,row?.displayed_url,row?.link].map(value=>String(value||'').trim()).filter(Boolean);
    for(const candidate of candidates){
      try{
        const normalized=/^https?:\/\//i.test(candidate)?candidate:'https://'+candidate.split(/[›\\s]/,1)[0];
        const host=new URL(normalized).hostname.toLowerCase().replace(/^www\\./,'');
        if(!host||!host.includes('.')||/(^|\\.)google\\.(com|com\\.sa|com\\.eg|ae|co\\.[a-z]{2})$/i.test(host)||host.includes('googleadservices.com'))continue;
        return host;
      }catch{}
    }
    return '';
  }
  async function addSerpCompetitor(row,search,trigger){
    const domain=competitorDomainFromSerpResult(row);
    if(!domain){setCompetitorStatus('competitorSearchStatus','لم أتمكن من تحديد نطاق المعلن الحقيقي من هذه النتيجة؛ لم تتم إضافة رابط Google الوسيط كمنافس.','error');return;}
    const directUrl=(()=>{
      const candidate=competitorSafeLink(row.link);
      try{const parsed=new URL(candidate);if(parsed.hostname.toLowerCase().replace(/^www\\./,'')===domain)return parsed.href;}catch{}
      return `https://${domain}/`;
    })();
    const title=String(row.title||row.ad_source||domain||'منافس من نتائج البحث').slice(0,160);
    if(trigger){trigger.disabled=true;trigger.setAttribute('aria-busy','true');trigger.classList.add('is-analyzing');}
    try{
      setCompetitorStatus('competitorSearchStatus',`جارٍ فتح تحليل ${domain} ومقارنته بموقعك…`,'loading');
      const data=await competitorRequest('add_search_competitor',{name:title,website_url:directUrl,primary_service:search.query_text||'',target_locations:[`${Number(search.latitude).toFixed(5)}, ${Number(search.longitude).toFixed(5)}`],search_id:search.id,result:{result_type:row.result_type,position:row.position,title:row.title,snippet:row.snippet,displayed_link:row.displayed_link,link:row.link,domain,query:search.query_text,latitude:search.latitude,longitude:search.longitude,device:search.device,country:search.country_code,language:search.language_code}});
      selectedCompetitorId=data.competitor?.id||'';competitorWorkspaceLoaded=false;await loadCompetitorWorkspace(true);
      if(selectedCompetitorId){
        const scanned=await scanCompetitor(selectedCompetitorId);
        $('competitorDetailPanel')?.scrollIntoView({behavior:'smooth',block:'start'});
        setCompetitorStatus('competitorSearchStatus',scanned?`اكتمل تحليل ${domain}. راجع المقارنة بين موقعك والمنافس.`:`تم ربط ${domain}، لكن تعذّر إكمال فحص الموقع. ستجد ملفه في قائمة المنافسين ويمكنك إعادة الفحص.`,scanned?'success':'error');
      }else throw new Error('تم حفظ المنافس لكن تعذر فتح ملف تحليله.');
    }catch(error){setCompetitorStatus('competitorSearchStatus',error.message||'تعذر إضافة المنافس وبدء تحليله.','error');}
    finally{if(trigger){trigger.disabled=false;trigger.removeAttribute('aria-busy');trigger.classList.remove('is-analyzing');}}
  }

  async function submitCompetitorForm(event){
    event.preventDefault();
    const button=$('addCompetitorButton');button.disabled=true;
    setCompetitorStatus('competitorFormStatus','جارٍ حفظ المنافس…','loading');
    try{
      const url=$('competitorUrl').value.trim();
      const data=await competitorRequest('create',{
        name:$('competitorName').value.trim(),website_url:url,primary_service:$('competitorService').value.trim(),
        target_locations:$('competitorLocations').value.split(/[،,;]/).map(value=>value.trim()).filter(Boolean),notes:$('competitorNotes').value.trim()
      });
      selectedCompetitorId=data.competitor?.id||'';competitorWorkspaceLoaded=false;
      $('competitorAddForm').reset();await loadCompetitorWorkspace(true);
      if(selectedCompetitorId)await scanCompetitor(selectedCompetitorId);
      else setCompetitorStatus('competitorFormStatus','تم حفظ المنافس.','success');
    }catch(error){setCompetitorStatus('competitorFormStatus',error.message||'تعذر حفظ المنافس.','error');}
    finally{button.disabled=false;}
  }
  async function archiveCompetitor(competitorId){
    const competitor=competitorRegistry.find(item=>item.id===competitorId);if(!competitor)return;
    if(!window.confirm(`أرشفة المنافس «${competitor.name}» وإخفاؤه من القائمة؟`))return;
    try{await competitorRequest('archive',{competitor_id:competitorId});if(selectedCompetitorId===competitorId)selectedCompetitorId='';competitorWorkspaceLoaded=false;await loadCompetitorWorkspace(true);setCompetitorStatus('competitorFormStatus','تمت أرشفة المنافس.','success');}
    catch(error){setCompetitorStatus('competitorFormStatus',error.message||'تعذرت أرشفة المنافس.','error');}
  }
  function parseCompetitorCsv(text){
    const source=String(text||'').replace(/^\uFEFF/,'');
    const firstLine=source.split(/\r?\n/,1)[0]||'';
    const semicolons=(firstLine.match(/;/g)||[]).length,commas=(firstLine.match(/,/g)||[]).length,delimiter=semicolons>commas?';':',';
    const records=[];let row=[],field='',quoted=false;
    for(let i=0;i<source.length;i++){
      const char=source[i];
      if(char==='"'){
        if(quoted&&source[i+1]==='"'){field+='"';i++;}
        else quoted=!quoted;
      }else if(char===delimiter&&!quoted){row.push(field.trim());field='';}
      else if((char==='\n'||char==='\r')&&!quoted){if(char==='\r'&&source[i+1]==='\n')i++;row.push(field.trim());field='';if(row.some(cell=>cell!==''))records.push(row);row=[];}
      else field+=char;
    }
    row.push(field.trim());if(row.some(cell=>cell!==''))records.push(row);
    if(records.length<2)throw new Error('ملف CSV لا يحتوي على صفوف بيانات.');
    const normalize=value=>String(value||'').toLowerCase().replace(/[.\s_()%-]+/g,' ').replace(/[^\p{L}\p{N} ]/gu,'').trim();
    const headers=records[0].map(normalize);
    const aliases={
      domain:['display url domain','display url','domain','website domain','النطاق','نطاق عنوان url المعروض'],
      impression_share:['impr share','impression share','حصة الظهور','نسبة ظهورك'],
      overlap_rate:['overlap rate','معدل التداخل','معدل التراكب'],
      position_above_rate:['position above rate','معدل الظهور فوقك','معدل ظهور المنافس فوقك'],
      top_of_page_rate:['top of page rate','معدل اعلى الصفحة','معدل أعلى الصفحة'],
      absolute_top_rate:['abs top of page rate','absolute top rate','معدل اعلى الصفحة مطلقا','معدل أعلى الصفحة مطلقًا'],
      outranking_share:['outranking share','معدل التفوق','حصة التفوق']
    };
    const indexes={};for(const [key,names] of Object.entries(aliases)){indexes[key]=headers.findIndex(header=>names.some(name=>normalize(name)===header));}
    if(indexes.domain<0)throw new Error('لم أجد عمود Display URL domain أو Domain في الملف. نزّل التقرير بصيغة CSV من Auction Insights.');
    return records.slice(1,201).map(cells=>{
      const row={};for(const key of Object.keys(aliases)){const index=indexes[key];row[key]=index>=0?(cells[index]||'').trim():'';}
      row.domain=row.domain.toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0].trim();return row;
    }).filter(row=>row.domain);
  }
  async function importCompetitorAuction(){
    const file=competitorAuctionFile;if(!file){setCompetitorStatus('competitorAuctionStatus','اختر ملف CSV أولًا.','error');return;}
    const button=$('importCompetitorAuction');button.disabled=true;setCompetitorStatus('competitorAuctionStatus','جارٍ قراءة تقرير Auction Insights…','loading');
    try{
      const rows=parseCompetitorCsv(await file.text());
      const mapped=new Map();
      for(const row of rows){const competitor=competitorRegistry.find(item=>item.domain?.toLowerCase().replace(/^www\./,'')===row.domain);if(competitor){const bucket=mapped.get(competitor.id)||[];bucket.push(row);mapped.set(competitor.id,bucket);}}
      if(!mapped.size)throw new Error('لم أجد نطاقًا في التقرير يطابق نطاق أي منافس محفوظ. أضف المنافسين أولًا أو راجع عمود Domain في CSV.');
      let total=0;for(const [competitorId,matchedRows] of mapped){
        await competitorRequest('save_evidence',{competitor_id:competitorId,evidence_type:'auction_insights_import',observation:{file_name:file.name,rows:matchedRows}});total+=matchedRows.length;
      }
      competitorAuctionFile=null;$('competitorAuctionCsv').value='';competitorWorkspaceLoaded=false;await loadCompetitorWorkspace(true);
      setCompetitorStatus('competitorAuctionStatus',`تم استيراد ${total} صف مزاد وتوزيعها على ${mapped.size} منافس مطابق.`,'success');
    }catch(error){setCompetitorStatus('competitorAuctionStatus',error.message||'تعذر استيراد التقرير.','error');}
    finally{button.disabled=!competitorAuctionFile;}
  }
  async function submitCompetitorEvidence(event){
    event.preventDefault();const competitorId=$('competitorEvidenceTarget').value;if(!competitorId){setCompetitorStatus('competitorEvidenceStatus','اختر المنافس أولًا.','error');return;}
    const button=$('saveCompetitorEvidence');button.disabled=true;
    const source=$('competitorEvidenceSource').value.trim();
    try{
      await competitorRequest('save_evidence',{competitor_id:competitorId,evidence_type:$('competitorEvidenceType').value,observation:{
        keyword:$('competitorEvidenceKeyword').value.trim(),location:$('competitorEvidenceLocation').value.trim(),price_or_offer:$('competitorEvidencePrice').value.trim(),
        ad_headline:$('competitorEvidenceHeadline').value.trim(),source_url:source,notes:$('competitorEvidenceNotes').value.trim(),observed_at:new Date().toISOString()
      }});
      $('competitorEvidenceForm').reset();competitorWorkspaceLoaded=false;await loadCompetitorWorkspace(true);
      $('competitorEvidenceTarget').value=competitorId;setCompetitorStatus('competitorEvidenceStatus','تم حفظ الدليل وإضافته إلى سجل المنافس.','success');
    }catch(error){setCompetitorStatus('competitorEvidenceStatus',error.message||'تعذر حفظ الدليل.','error');}
    finally{button.disabled=false;}
  }

  async function applyGlobalFilters(){
    const from=$('globalDateFrom')?.value||'',to=$('globalDateTo')?.value||'';
    if(!from||!to){setGlobalFilterError('حدد تاريخ البداية وتاريخ النهاية لتطبيق الفترة.');return;}
    if(from>to){setGlobalFilterError('تاريخ البداية يجب أن يكون قبل تاريخ النهاية أو مساويًا له.');return;}
    if((new Date(`${to}T12:00:00`).getTime()-new Date(`${from}T12:00:00`).getTime())>1826*86400000){setGlobalFilterError('اختر فترة لا تتجاوز خمس سنوات.');return;}
    setGlobalFilterError('');
    globalFilterApplied={from,to};selectedAdsCampaignId=$('globalCampaignFilter')?.value||'all';selectedTrafficFilter=$('globalTrafficFilter')?.value||'all';
    if(selectedTrafficFilter==='non_campaign'&&selectedAdsCampaignId!=='all'){
      selectedAdsCampaignId='all';$('globalCampaignFilter').value='all';if($('adsCampaignFilter'))$('adsCampaignFilter').value='all';
    }else if(selectedAdsCampaignId!=='all'&&selectedTrafficFilter==='all'){
      selectedTrafficFilter='campaigns';$('globalTrafficFilter').value='campaigns';
    }
    const chosen=[...(lastGoogleAdsReport?.campaigns||[]),...(lastGoogleAdsInsights?.search_terms||[]),...(lastGoogleAdsInsights?.keywords||[])].find(row=>String(row.campaign_id||'')===String(selectedAdsCampaignId));
    selectedAdsCampaignName=selectedAdsCampaignId==='all'?'':campaignOptionName(chosen);
    if($('adsCampaignFilter'))$('adsCampaignFilter').value=selectedAdsCampaignId;
    renderCampaignSelection();
    updateGlobalPeriodLabels();
    updateGoogleAdsScopeUI();
    $('applyGlobalFilters').disabled=true;
    try{
      const reportTask=selectedTrafficFilter==='non_campaign'?Promise.resolve():loadGoogleAdsCampaignReport();
      const insightsTask=selectedTrafficFilter==='campaigns'?loadGoogleAdsSearchInsights():Promise.resolve();
      await Promise.all([loadProfiles(),reportTask,insightsTask]);
      if($('page-click-quality')?.classList.contains('active'))await loadClickQualityReport();
    }finally{
      $('applyGlobalFilters').disabled=false;
      if (window.matchMedia('(max-width: 1100px)').matches) {
        $('globalFilterBar')?.classList.remove('is-expanded');
        $('globalFilterBar')?.classList.add('is-collapsed');
        $('globalFilterToggle')?.setAttribute('aria-expanded','false');
      }
    }
  }
  async function resetGlobalFilters(){
    const range=defaultDateRange();
    $('globalDateFrom').value=range.from;$('globalDateTo').value=range.to;$('globalDateFrom').dispatchEvent(new Event('change',{bubbles:true}));$('globalDateTo').dispatchEvent(new Event('change',{bubbles:true}));
    $('globalCampaignFilter').value='all';$('globalTrafficFilter').value='all';selectedAdsCampaignId='all';selectedAdsCampaignName='';selectedTrafficFilter='all';
    await applyGlobalFilters();
  }
  $('connectGoogleAds').addEventListener('click',connectGoogleAds);
  $('refreshGoogleAds').addEventListener('click',async()=>{await loadGoogleAdsConnections();await syncGoogleAdsIpExclusions(true);});
  $('refreshGoogleAdsReport').addEventListener('click',loadGoogleAdsCampaignReport);
  $('focusGlobalCampaignFilter').addEventListener('click',()=>{const filter=$('globalCampaignFilter');if(!filter)return;filter.scrollIntoView({behavior:'smooth',block:'center'});filter.focus();});
  $('gadsCampaignSearch').addEventListener('input',filterCampaignRows);
  $('gadsCampaignStatusFilter').addEventListener('change',filterCampaignRows);
  $('gadsCampaignRows').addEventListener('click',event=>{
    const row=event.target instanceof Element?event.target.closest('[data-campaign-id]'):null;
    if(!row)return;
    selectAdsCampaign(row.dataset.campaignId,row.dataset.campaignName);
  });
  $('gadsCampaignRows').addEventListener('keydown',event=>{
    if(event.key!=='Enter'&&event.key!==' ')return;
    const row=event.target instanceof Element?event.target.closest('[data-campaign-id]'):null;
    if(row){event.preventDefault();selectAdsCampaign(row.dataset.campaignId,row.dataset.campaignName);}
  });
  $('googleAdsConnections').addEventListener('click',event=>{
    const target=event.target instanceof Element?event.target:null;
    const syncButton=target?.closest('[data-sync-google-connection]');
    const requestButton=target?.closest('[data-request-google-ads-change]');
    const initialButton=target?.closest('[data-link-initial-google-customer]');
    if(syncButton)syncGoogleAdsConnection(syncButton.getAttribute('data-sync-google-connection'),syncButton);
    else if(requestButton)openGoogleAdsChangeModal();
    else if(initialButton)linkInitialGoogleAdsCustomer(initialButton);
  });
  $('submitGoogleAdsChange').addEventListener('click',submitGoogleAdsAccountChange);
  $('googleAdsChangeModal').addEventListener('click',event=>{if(event.target===$('googleAdsChangeModal'))closeGoogleAdsChangeModal();});
  document.querySelectorAll('[data-close-google-ads-change]').forEach(button=>button.addEventListener('click',closeGoogleAdsChangeModal));


  window.NEXORA_DASHBOARD_CONTEXT = {
    get siteId(){ return SITE_ID; },
    get siteDomain(){ return activeSiteContext?.domain || ''; },
    get siteName(){ return activeSiteContext?.name || ''; },
    get supabase(){ return client; },
    get campaignRows(){ return lastGoogleAdsReport?.campaigns || []; },
    escape: esc,
    notify(message, isError=false){ if(typeof setStatus==='function')setStatus(message,isError); }
  };
  $('crmRefresh')?.addEventListener('click',loadCrmLeads);
  $('crmAddLead')?.addEventListener('click',openCrmLeadModal);
  $('crmLeadForm')?.addEventListener('submit',submitCrmLead);
  document.querySelectorAll('[data-close-crm-modal]').forEach(button=>button.addEventListener('click',closeCrmLeadModal));
  $('crmSearch')?.addEventListener('input',renderCrmLeads);
  $('crmStatusFilter')?.addEventListener('change',renderCrmLeads);
  $('crmRows')?.addEventListener('click',event=>{
    const target=event.target instanceof Element?event.target:null;
    const statusButton=target?.closest('[data-crm-save-status]');
    const noteButton=target?.closest('[data-crm-add-note]');
    if(statusButton)void updateCrmLeadStatus(statusButton.getAttribute('data-crm-save-status'),statusButton);
    else if(noteButton)void addCrmLeadNote(noteButton.getAttribute('data-crm-add-note'),noteButton);
  });
  $('refreshClickQuality')?.addEventListener('click',loadClickQualityReport);
  $('clickQualityPathFilter')?.addEventListener('change',renderClickQualitySummary);
  $('clickQualitySearch')?.addEventListener('input',renderClickQualityClickRows);
  $('clickQualityTypeFilter')?.addEventListener('change',renderClickQualityClickRows);
  $('copyClickQualityLetter')?.addEventListener('click',clickQualityCopyMessage);
  $('copyClickQualityLetterModal')?.addEventListener('click',clickQualityCopyMessage);
  $('viewClickQualityLetter')?.addEventListener('click',clickQualityOpenLetterModal);
  document.querySelectorAll('[data-close-click-quality-letter]').forEach(button=>button.addEventListener('click',clickQualityCloseLetterModal));
  $('clickQualityLetterModal')?.addEventListener('click',event=>{if(event.target===$('clickQualityLetterModal'))clickQualityCloseLetterModal();});
  $('exportClickQualityEvidence')?.addEventListener('click',exportClickQualityEvidence);
  $('saveClickQualityReport')?.addEventListener('click',saveClickQualityReport);
  $('refreshCompetitors')?.addEventListener('click',()=>{competitorWorkspaceLoaded=false;void loadCompetitorWorkspace(true);});
  $('competitorSearchForm')?.addEventListener('submit',runCompetitorSearch);
  $('competitorSearchLat')?.addEventListener('change',()=>{try{const p=competitorCoordinates();setCompetitorCoordinates(p.lat,p.lng);}catch(error){setCompetitorStatus('competitorSearchStatus',error.message,'error');}});
  $('competitorSearchLng')?.addEventListener('change',()=>{try{const p=competitorCoordinates();setCompetitorCoordinates(p.lat,p.lng);}catch(error){setCompetitorStatus('competitorSearchStatus',error.message,'error');}});
  $('refreshCompetitorBenchmark')?.addEventListener('click',refreshCompetitorAccountBenchmark);
  $('openCompetitorGooglePreview')?.addEventListener('click',()=>{try{const url=buildCompetitorGooglePreviewUrl();const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.referrerPolicy='no-referrer';link.style.display='none';document.body.appendChild(link);link.click();link.remove();setCompetitorStatus('competitorSearchStatus','تم إرسال معاينة Google إلى تبويب جديد.','success');}catch(error){setCompetitorStatus('competitorSearchStatus',error.message,'error');}});
  $('competitorAddForm')?.addEventListener('submit',submitCompetitorForm);
  $('scanSelectedCompetitor')?.addEventListener('click',()=>{const competitor=getSelectedCompetitor();if(competitor)void scanCompetitor(competitor.id);});
  $('competitorCards')?.addEventListener('click',event=>{
    const target=event.target instanceof Element?event.target:null;
    const select=target?.closest('[data-competitor-select]'),scan=target?.closest('[data-competitor-scan]'),archive=target?.closest('[data-competitor-archive]');
    if(scan)void scanCompetitor(scan.getAttribute('data-competitor-scan'));
    else if(archive)void archiveCompetitor(archive.getAttribute('data-competitor-archive'));
    else if(select){selectedCompetitorId=select.getAttribute('data-competitor-select')||'';renderCompetitorCards();renderCompetitorDetail();renderCompetitorSelects();}
  });
  $('competitorCards')?.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&event.target instanceof Element){const select=event.target.closest('[data-competitor-select]');if(select){event.preventDefault();selectedCompetitorId=select.getAttribute('data-competitor-select')||'';renderCompetitorCards();renderCompetitorDetail();renderCompetitorSelects();}}});
  $('competitorAuctionCsv')?.addEventListener('change',event=>{competitorAuctionFile=event.target.files?.[0]||null;$('importCompetitorAuction').disabled=!competitorAuctionFile;if(competitorAuctionFile)setCompetitorStatus('competitorAuctionStatus',`تم اختيار ${competitorAuctionFile.name}`);});
  $('importCompetitorAuction')?.addEventListener('click',importCompetitorAuction);
  $('competitorEvidenceForm')?.addEventListener('submit',submitCompetitorEvidence);
  $('competitorEvidenceTarget')?.addEventListener('change',event=>{selectedCompetitorId=event.target.value||selectedCompetitorId;renderCompetitorCards();renderCompetitorDetail();});
  document.querySelectorAll('[data-page-link]').forEach(button=>button.addEventListener('click',()=>switchDashboardPage(button.dataset.pageLink)));
  document.querySelectorAll('[data-page-go]').forEach(button=>button.addEventListener('click',()=>switchDashboardPage(button.dataset.pageGo)));
  $('sidebarToggle').addEventListener('click',()=>{const open=$('dashboardSidebar').classList.toggle('open');$('sidebarBackdrop').classList.toggle('show',open);$('sidebarToggle').setAttribute('aria-expanded',String(open));});
  $('sidebarBackdrop').addEventListener('click',()=>{$('dashboardSidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('show');$('sidebarToggle').setAttribute('aria-expanded','false');});
  window.addEventListener('hashchange',()=>switchDashboardPage(location.hash.slice(1),false));
  $('eventSearch').addEventListener('input',renderActivityEvents);
  $('aiVisitorSearch').addEventListener('input',renderTrafficIntelligence);
  $('exportAiReport').addEventListener('click',exportAiAssessmentCsv);
  $('aiVisitorFilter').addEventListener('change',renderTrafficIntelligence);
  $('saveVisitorReview').addEventListener('click',saveCurrentVisitorReview);
  $('aiVisitorCards').addEventListener('click',event=>{const button=event.target instanceof Element?event.target.closest('[data-open-ai-visitor]'):null;if(button)openVisitor(button.getAttribute('data-open-ai-visitor'));});
  $('eventTypeFilter').addEventListener('change',renderActivityEvents);
  $('conversionEvents').addEventListener('click',event=>{const button=event.target instanceof Element?event.target.closest('[data-open-conversion-visitor]'):null;if(button)openVisitor(button.getAttribute('data-open-conversion-visitor'));});
  $('conversionLeadRows').addEventListener('click',event=>{const button=event.target instanceof Element?event.target.closest('[data-open-conversion-visitor]'):null;if(button)openVisitor(button.getAttribute('data-open-conversion-visitor'));});
  $('activityRows').addEventListener('click',event=>{
    const button=event.target instanceof Element?event.target.closest('[data-open-event-visitor]'):null;
    if(button)openVisitor(button.getAttribute('data-open-event-visitor'));
  });
  $('refreshGoogleAdsInsights').addEventListener('click',loadGoogleAdsSearchInsights);
  $('adsCampaignFilter').addEventListener('change',()=>{
    selectedAdsCampaignId=$('adsCampaignFilter').value||'all';
    if($('globalCampaignFilter'))$('globalCampaignFilter').value=selectedAdsCampaignId;
    const chosen=(lastGoogleAdsReport?.campaigns||[]).find(c=>String(c.campaign_id||c.name)===String(selectedAdsCampaignId));
    selectedAdsCampaignName=chosen?.name||(selectedAdsCampaignId==='all'?'':selectedAdsCampaignId);
    renderCampaignSelection();
    if(lastGoogleAdsReport)renderGoogleAdsReport(lastGoogleAdsReport);
    renderFilteredGoogleAdsInsights();void loadProfiles();
  });
  $('globalFilterToggle')?.addEventListener('click', () => {
    const bar = $('globalFilterBar');
    if (!bar) return;
    const expanded = bar.classList.toggle('is-expanded');
    bar.classList.toggle('is-collapsed', !expanded);
    $('globalFilterToggle')?.setAttribute('aria-expanded', String(expanded));
  });
  $('applyGlobalFilters').addEventListener('click',applyGlobalFilters);
  $('resetGlobalFilters').addEventListener('click',resetGlobalFilters);
  $('globalCampaignFilter').addEventListener('change',()=>{
    selectedAdsCampaignId=$('globalCampaignFilter').value||'all';
    $('globalTrafficFilter').value='campaigns';selectedTrafficFilter='campaigns';
    const chosen=(lastGoogleAdsReport?.campaigns||[]).find(c=>String(c.campaign_id||'')===String(selectedAdsCampaignId));
    selectedAdsCampaignName=chosen?.name||(selectedAdsCampaignId==='all'?'':selectedAdsCampaignId);
    if($('adsCampaignFilter'))$('adsCampaignFilter').value=selectedAdsCampaignId;
    renderCampaignSelection();
    updateGoogleAdsScopeUI();
    if(lastGoogleAdsReport)renderGoogleAdsReport(lastGoogleAdsReport);
    renderFilteredGoogleAdsInsights();
    updateGoogleAdsOverview();
    void loadProfiles();
    void loadGoogleAdsSearchInsights();
  });
  $('globalTrafficFilter').addEventListener('change',()=>{
    selectedTrafficFilter=$('globalTrafficFilter').value||'all';
    if(selectedTrafficFilter==='non_campaign'){
      selectedAdsCampaignId='all';selectedAdsCampaignName='';$('globalCampaignFilter').value='all';if($('adsCampaignFilter'))$('adsCampaignFilter').value='all';
    }else if(selectedTrafficFilter==='all'&&selectedAdsCampaignId!=='all'){
      selectedTrafficFilter='campaigns';$('globalTrafficFilter').value='campaigns';
    }
    renderCampaignSelection();
    updateGoogleAdsScopeUI();
    if(lastGoogleAdsReport)renderGoogleAdsReport(lastGoogleAdsReport);
    renderFilteredGoogleAdsInsights();
    void loadProfiles();
    if(selectedTrafficFilter!=='non_campaign'&&!lastGoogleAdsReport)void loadGoogleAdsCampaignReport();
    if(selectedTrafficFilter==='campaigns'&&!lastGoogleAdsInsights)void loadGoogleAdsSearchInsights();
  });
  $('adsInsightsSearch').addEventListener('input',renderFilteredGoogleAdsInsights);
  document.querySelectorAll('[data-ads-tab]').forEach(button=>button.addEventListener('click',()=>setAdsInsightsTab(button.dataset.adsTab)));
  $('ipVisitorPickerRows').addEventListener('click',event=>{
    const button=event.target instanceof Element?event.target.closest('[data-open-ip-visitor]'):null;
    if(!button)return;const visitorId=button.dataset.openIpVisitor;closeIpVisitorPicker();void openVisitor(visitorId);
  });
  document.querySelectorAll('[data-close-ip-visitor-picker]').forEach(button=>button.addEventListener('click',closeIpVisitorPicker));
  $('ipVisitorPicker').addEventListener('click',event=>{if(event.target===$('ipVisitorPicker'))closeIpVisitorPicker();});
  $('sessionSearch').addEventListener('input',renderSessionRows);
  $('sessionSourceFilter').addEventListener('change',renderSessionRows);
  $('refreshSessions').addEventListener('click',loadSessionSummaries);
  $('sessionRows').addEventListener('click',event=>{
    const detail=event.target instanceof Element?event.target.closest('[data-open-session-detail]'):null;
    if(detail){openSessionDetail(detail.dataset.sessionVisitor,detail.dataset.openSessionDetail);return;}
    const button=event.target instanceof Element?event.target.closest('[data-open-session-visitor]'):null;
    if(button && button.dataset.openSessionVisitor)openVisitor(button.dataset.openSessionVisitor);
  });
  $('sessionReplayList').addEventListener('click',event=>{
    const button=event.target instanceof Element?event.target.closest('[data-open-session-replay]'):null;
    if(button)openSessionReplayRecording(button.dataset.openSessionReplay,button.dataset.replayPath||'/');
  });
  $('closeSessionReplay').addEventListener('click',destroySessionReplayPlayer);
  document.querySelectorAll('[data-close-session-modal]').forEach(node=>node.addEventListener('click',()=>{destroySessionReplayPlayer();$('sessionDetailModal').classList.add('hide');}));
  $('ipRows').addEventListener('click',event=>{
    const button=event.target instanceof Element?event.target.closest('[data-manage-ip-exclusion]'):null;
    if(button)openIpExclusionModal(button.getAttribute('data-manage-ip-exclusion'));
  });
  $('ipActiveExclusions').addEventListener('click',event=>{
    const button=event.target instanceof Element?event.target.closest('[data-remove-ip-exclusion]'):null;
    if(button)removeIpExclusion(button.dataset.scope,button.dataset.campaignId||null);
  });
  $('refreshIpExclusions').addEventListener('click',async()=>{await syncGoogleAdsIpExclusions(true);await loadIpExclusionAudit();});
  $('geoCampaignSelect')?.addEventListener('change',renderGeoSettingsForm);
  $('geoAllowMode')?.addEventListener('change',()=>{$('geoPlacesField')?.classList.toggle('hide',$('geoAllowMode').value!=='places');});
  $('geoSaveSettings')?.addEventListener('click',saveGeoExclusionSettings);
  $('geoReloadSettings')?.addEventListener('click',loadGeoExclusionSettings);
  $('ipExclusionScope').addEventListener('change',()=>{
    const account=$('ipExclusionScope').value==='ACCOUNT';
    $('ipCampaignWrap').classList.toggle('hide',account);
    const alreadyExcluded=activeExclusionsForIp(currentExclusionIp).some(row=>row.scope_type==='ACCOUNT');
    $('applyIpExclusion').disabled=!ipExclusionsSynced||alreadyExcluded||(!account&&!$('ipExclusionCampaign').value);
  });
  $('ipExclusionCampaign').addEventListener('change',()=>{
    $('applyIpExclusion').disabled=!ipExclusionsSynced||activeExclusionsForIp(currentExclusionIp).some(row=>row.scope_type==='ACCOUNT')||!$('ipExclusionCampaign').value;
  });
  $('applyIpExclusion').addEventListener('click',applyIpExclusion);
  document.querySelectorAll('[data-close-ip-modal]').forEach(node=>node.addEventListener('click',()=>{$('ipExclusionModal').classList.add('hide');currentExclusionIp=null;}));


    $('loginForm').addEventListener('submit',async e=>{e.preventDefault();window.location.assign(PORTAL_URL);});
  $('togglePassword').addEventListener('click',()=>{const input=$('password');const visible=input.type==='password';input.type=visible?'text':'password';$('togglePassword').textContent=visible?'إخفاء':'إظهار';$('togglePassword').setAttribute('aria-pressed',String(visible));$('togglePassword').setAttribute('aria-label',visible?'إخفاء كلمة المرور':'إظهار كلمة المرور');});
  $('sidebarCollapse').addEventListener('click',()=>{const shell=document.querySelector('.dashboard-shell');const collapsed=shell.classList.toggle('sidebar-mini');$('sidebarCollapse').setAttribute('aria-label',collapsed?'توسيع القائمة':'طي القائمة');$('sidebarCollapse').title=collapsed?'توسيع القائمة':'طي القائمة';});
  $('backToPortal').addEventListener('click',()=>{window.location.assign(PORTAL_URL);});
  $('signOut').addEventListener('click',async()=>{await client.auth.signOut();window.location.replace(PORTAL_URL);});
  $('refresh').addEventListener('click',()=>{loadProfiles();loadGoogleAdsConnections();});
  $('search').addEventListener('input',renderProfiles);
  $('filter').addEventListener('change',()=>{
    const mode=$('filter').value;
    renderProfiles();
    if(mode==='phone' || mode==='whatsapp'){
      const count=profiles.filter(p=>mode==='phone'?phoneCountFor(p)>0:whatsappCountFor(p)>0).length;
      setStatus('');
    }
  });
  $('resetFilters').addEventListener('click',()=>{$('search').value='';$('filter').value='all';renderProfiles();setStatus('');});
  const closeVisitorDetail=()=>{$('detail').classList.add('hide');$('visitorDetailBackdrop').classList.remove('show');document.body.classList.remove('visitor-drawer-open');selectedVisitorId=null;};
  $('closeDetail').addEventListener('click',closeVisitorDetail);
  $('visitorDetailBackdrop').addEventListener('click',closeVisitorDetail);
  window.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    if(!$('detail').classList.contains('hide'))closeVisitorDetail();
    destroySessionReplayPlayer();$('sessionDetailModal').classList.add('hide');$('ipExclusionModal').classList.add('hide');$('crmLeadModal')?.classList.add('hide');clickQualityCloseLetterModal();closeIpVisitorPicker();closeGoogleAdsChangeModal();
  });
  $('copyVisitor').addEventListener('click',()=>selectedVisitorId&&clip(selectedVisitorId));
  $('viewVisitorSessions').addEventListener('click',async()=>{
    const visitorId=selectedVisitorId;
    if(!visitorId)return;
    closeVisitorDetail();
    switchDashboardPage('sessions');
    $('sessionSearch').value=visitorId;
    $('sessionSourceFilter').value='all';
    await loadSessionSummaries();
    if(!sessionSummaries.some(row=>String(row.visitor_id||'')===String(visitorId)))setStatus('لا توجد جلسات ظاهرة لهذا الزائر ضمن الفترة المحددة. جرّب توسيع الفترة من الفلتر العام.');
  });
  $('moreVisits').addEventListener('click',()=>loadVisits(false));
  $('moreTimeline').addEventListener('click',()=>loadTimeline(false));
  $('exportIps').addEventListener('click',exportIpCsv);
  document.querySelectorAll('[data-tab]').forEach(btn=>btn.addEventListener('click',()=>setPageTab(btn.dataset.tab)));
  setGlobalDateDefaults();
  client.auth.getSession().then(({data,error})=>{if(error){window.location.replace(PORTAL_URL+'?access=session_error');return null;}return showSession(data?.session||null);}).catch(()=>window.location.replace(PORTAL_URL+'?access=session_error'));
  client.auth.onAuthStateChange((_event,session)=>{if(!session && SITE_ID_IS_VALID)window.location.replace(PORTAL_URL);});
  window.setInterval(()=>{if(document.visibilityState==='visible' && !$('app').classList.contains('hide')) loadProfiles();},60000);
})();
