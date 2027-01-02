import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "jsr:@supabase/server@^1";

const API_VERSION = "v26";
const GOOGLE_ADS_SCOPE = "https://www.googleapis.com/auth/adwords";
const TERMINAL = new Set([
  "already_excluded", "skipped_shared_ip", "skipped_in_target", "skipped_unknown_geo",
  "skipped_not_public_ipv4", "skipped_limit", "skipped_unsupported_campaign", "skipped_disabled"
]);

type QueueJob = {
  id: string; visit_id: string; site_id: string; customer_id: string; campaign_id: string;
  visitor_id: string | null; ip_address: string | null; attempts: number;
};

function clean(value: unknown, max = 300): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function normalizeGeo(value: unknown): string {
  return clean(value, 160).toLowerCase().normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[._-]+/g, " ").replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
}
const CITY_ALIASES: Record<string, string> = {
  // Eastern Province
  "dammam":"الدمام", "ad dammam":"الدمام", "دمام":"الدمام", "الدمام":"الدمام",
  "al khobar":"الخبر", "khobar":"الخبر", "alkhobar":"الخبر", "الخبر":"الخبر",
  "dhahran":"الظهران", "ad dhahran":"الظهران", "ظهران":"الظهران", "الظهران":"الظهران",
  "qatif":"القطيف", "al qatif":"القطيف", "القطيف":"القطيف",
  "jubail":"الجبيل", "al jubail":"الجبيل", "الجبيل":"الجبيل",
  "al ahsa":"الاحساء", "alhasa":"الاحساء", "ahsa":"الاحساء", "hofuf":"الاحساء", "الهفوف":"الاحساء", "الاحساء":"الاحساء",
  "eastern province":"المنطقه الشرقيه", "ash sharqiyah":"المنطقه الشرقيه", "eastern region":"المنطقه الشرقيه", "eastern province region":"المنطقه الشرقيه", "المنطقه الشرقيه":"المنطقه الشرقيه", "الشرقيه":"المنطقه الشرقيه",
  // Central and western Saudi Arabia (city aliases; administrative regions stay distinct)
  "riyadh":"الرياض", "ar riyad":"الرياض", "الرياض":"الرياض",
  "riyadh region":"منطقة الرياض", "riyadh province":"منطقة الرياض", "منطقة الرياض":"منطقة الرياض",
  "makkah":"مكه", "mecca":"مكه", "مكه":"مكه", "مكة":"مكه",
  "makkah region":"منطقة مكة المكرمة", "makkah province":"منطقة مكة المكرمة", "منطقة مكة المكرمة":"منطقة مكة المكرمة",
  "madinah":"المدينه", "medina":"المدينه", "al madinah":"المدينه", "المدينه":"المدينه", "المدينة":"المدينه",
  "madinah region":"منطقة المدينة المنورة", "medina region":"منطقة المدينة المنورة", "منطقة المدينة المنورة":"منطقة المدينة المنورة",
  "jeddah":"جده", "jedda":"جده", "جده":"جده", "جدة":"جده",
  "taif":"الطائف", "at taif":"الطائف", "الطائف":"الطائف",
  "yanbu":"ينبع", "ينبع":"ينبع", "rabigh":"رابغ", "رابغ":"رابغ",
  // Common cities in Egypt and nearby markets
  "cairo":"القاهره", "al qahirah":"القاهره", "القاهره":"القاهره", "القاهرة":"القاهره",
  "giza":"الجيزه", "al jizah":"الجيزه", "الجيزه":"الجيزه", "الجيزة":"الجيزه",
  "alexandria":"الاسكندريه", "al iskandariyah":"الاسكندريه", "الاسكندريه":"الاسكندريه", "الإسكندرية":"الاسكندريه",
  "mansoura":"المنصوره", "al mansurah":"المنصوره", "المنصوره":"المنصوره", "المنصورة":"المنصوره",
  "tanta":"طنطا", "طنطا":"طنطا", "new cairo":"القاهره الجديده", "القاهره الجديده":"القاهره الجديده", "القاهرة الجديدة":"القاهره الجديده",
  // UAE, Kuwait, Qatar, Bahrain, Oman and Jordan
  "dubai":"دبي", "دبي":"دبي", "abu dhabi":"ابوظبي", "أبوظبي":"ابوظبي", "ابوظبي":"ابوظبي",
  "sharjah":"الشارقه", "الشارقه":"الشارقه", "الشارقة":"الشارقه", "ajman":"عجمان", "عجمان":"عجمان",
  "al ain":"العين", "العين":"العين", "kuwait city":"مدينة الكويت", "مدينة الكويت":"مدينة الكويت", "الكويت":"مدينة الكويت",
  "doha":"الدوحه", "الدوحه":"الدوحه", "الدوحة":"الدوحه", "manama":"المنامه", "المنامه":"المنامه", "المنامة":"المنامه",
  "muscat":"مسقط", "مسقط":"مسقط", "amman":"عمان", "عمان":"عمان",
  // Additional Saudi cities and administrative regions
  "al qassim":"القصيم", "qassim":"القصيم", "qassim region":"منطقة القصيم", "al qassim province":"منطقة القصيم", "القصيم":"القصيم", "منطقة القصيم":"منطقة القصيم",
  "asir":"عسير", "aseer":"عسير", "عسير":"عسير", "asir region":"منطقة عسير", "منطقة عسير":"منطقة عسير",
  "jazan":"جازان", "jizan":"جازان", "جازان":"جازان", "jazan region":"منطقة جازان", "منطقة جازان":"منطقة جازان",
  "najran":"نجران", "نجران":"نجران", "najran region":"منطقة نجران", "منطقة نجران":"منطقة نجران",
  "tabuk":"تبوك", "تبوك":"تبوك", "tabuk region":"منطقة تبوك", "منطقة تبوك":"منطقة تبوك",
  "hail":"حائل", "ha il":"حائل", "حائل":"حائل", "hail region":"منطقة حائل", "منطقة حائل":"منطقة حائل",
  "al baha":"الباحه", "al bahah":"الباحه", "الباحة":"الباحه", "الباحه":"الباحه", "al baha region":"منطقة الباحة", "منطقة الباحة":"منطقة الباحة",
  // Northern, southern and other Saudi cities
  "buraydah":"بريده", "buraidah":"بريده", "بريده":"بريده", "بريدة":"بريده",
  "unayzah":"عنيزه", "unaizah":"عنيزه", "عنيزه":"عنيزه", "عنيزة":"عنيزه",
  "abha":"ابها", "أبها":"ابها", "ابها":"ابها",
  "khamis mushait":"خميس مشيط", "khamis mushayt":"خميس مشيط", "خميس مشيط":"خميس مشيط",
  "arar":"عرعر", "عرعر":"عرعر", "northern borders":"الحدود الشماليه", "northern border region":"منطقة الحدود الشمالية", "الحدود الشماليه":"الحدود الشماليه", "الحدود الشمالية":"الحدود الشماليه", "منطقة الحدود الشمالية":"منطقة الحدود الشمالية",
  "sakaka":"سكاكا", "al jouf":"الجوف", "al jawf":"الجوف", "الجوف":"الجوف", "سكاكا":"سكاكا",
  "hafr al batin":"حفر الباطن", "hafr al-batin":"حفر الباطن", "حفر الباطن":"حفر الباطن",
  "al ula":"العلا", "العلا":"العلا"
};
function canonicalGeo(value: unknown): string {
  const normalized = normalizeGeo(value);
  return CITY_ALIASES[normalized] || normalized;
}
function validPublicIpv4(input: unknown): string | null {
  const ip = clean(input, 45).replace(/\/32$/, "");
  const parts = ip.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)) return null;
  const [a,b,c,d] = parts.map(Number);
  const reserved = a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) ||
    (a === 255 && b === 255 && c === 255 && d === 255);
  return reserved ? null : ip;
}
function classifyGeo(visit: Record<string, unknown>, setting: Record<string, unknown>) {
  const countryCode = clean(visit.country_code, 2).toUpperCase();
  const country = normalizeGeo(visit.country);
  const allowedCountry = clean(setting.allowed_country_code || "SA", 2).toUpperCase();
  if (countryCode && countryCode !== allowedCountry) {
    return { outside: true, unknown: false, place: clean(visit.city) || clean(visit.country) || countryCode };
  }
  if (!countryCode && !country) return { outside: false, unknown: true, place: "الدولة غير معروفة" };
  const cityRaw = clean(visit.city, 120);
  const regionRaw = clean(visit.region, 120);
  const allowed = Array.isArray(setting.allowed_cities) ? setting.allowed_cities.map(canonicalGeo).filter(Boolean) : [];
  const city = canonicalGeo(cityRaw);
  const region = canonicalGeo(regionRaw);
  const isInAllowedCountry = countryCode === allowedCountry || (!countryCode && (country.includes("saudi") || country.includes("السعوديه"))) || country.includes("السعوديه");
  // Empty allowlist means the advertiser targets the entire selected country.
  // A city lookup is not required when the country itself is the target.
  if (isInAllowedCountry && allowed.length === 0) {
    return { outside: false, unknown: false, place: [cityRaw, regionRaw].filter(Boolean).join(" — ") || clean(visit.country) || allowedCountry };
  }
  if (!cityRaw && !regionRaw) return { outside: false, unknown: true, place: "المدينة والمنطقة غير معروفتين" };
  if ((city && allowed.includes(city)) || (region && allowed.includes(region))) return { outside: false, unknown: false, place: [cityRaw, regionRaw].filter(Boolean).join(" — ") };
  if (isInAllowedCountry) {
    // A region alone is not precise enough when the allowlist is city-based.
    // Never block the whole Eastern Province just because the city lookup is absent.
    if (!cityRaw) return { outside: false, unknown: true, place: regionRaw || "المدينة غير معروفة" };
    return { outside: true, unknown: false, place: [cityRaw, regionRaw].filter(Boolean).join(" — ") };
  }
  return { outside: false, unknown: true, place: [cityRaw, regionRaw].filter(Boolean).join(" — ") };
}
function parseScopes(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") {
    try { const parsed = JSON.parse(value); if (Array.isArray(parsed)) return parsed.map(String); } catch { }
    return value.split(/\s+/).filter(Boolean);
  }
  return [];
}
function statusForSkip(job: QueueJob, status: string, message: string) {
  return { id: job.id, status, result_code: status, result_message: message, processed_at: new Date().toISOString(), updated_at: new Date().toISOString() };
}

async function getGoogleContext(admin: any, siteId: string, expectedCustomerId: string) {
  const { data: site, error: siteError } = await admin.from("sites").select("id,workspace_id,is_active").eq("id", siteId).eq("is_active", true).maybeSingle();
  if (siteError) throw siteError;
  if (!site?.workspace_id) throw new Error("الموقع غير نشط أو غير مرتبط بمساحة عمل.");
  const { data: mapping, error: mappingError } = await admin.from("site_google_ads_accounts").select("google_ads_customer_id").eq("site_id", siteId).eq("is_primary", true).maybeSingle();
  if (mappingError) throw mappingError;
  if (!mapping?.google_ads_customer_id) throw new Error("لا يوجد حساب Google Ads أساسي مرتبط بالموقع.");
  const { data: customer, error: customerError } = await admin.from("google_ads_customers").select("id,customer_id,connection_id").eq("id", mapping.google_ads_customer_id).maybeSingle();
  if (customerError) throw customerError;
  if (!customer || String(customer.customer_id) !== expectedCustomerId) throw new Error("الحساب الموجود في قاعدة الاستبعاد لم يعد الحساب الأساسي للموقع.");
  const { data: connection, error: connectionError } = await admin.from("google_ads_oauth_connections")
    .select("id,workspace_id,refresh_token_secret_id,granted_scopes,connection_status")
    .eq("id", customer.connection_id).eq("workspace_id", site.workspace_id).eq("connection_status", "connected").maybeSingle();
  if (connectionError) throw connectionError;
  if (!connection?.refresh_token_secret_id) throw new Error("اتصال Google Ads غير نشط أو لا يحتوي على Refresh Token.");
  if (!parseScopes(connection.granted_scopes).includes(GOOGLE_ADS_SCOPE)) throw new Error("اتصال Google Ads لا يحتوي على صلاحية adwords؛ أعد ربط الحساب.");

  const clientId = Deno.env.get("GOOGLE_ADS_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_ADS_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("أكمل أسرار GOOGLE_ADS_CLIENT_ID وGOOGLE_ADS_CLIENT_SECRET لإتاحة الاستبعاد الآلي.");
  const { data: refreshToken, error: vaultError } = await admin.rpc("google_ads_vault_read_secret", { p_secret_id: connection.refresh_token_secret_id });
  if (vaultError) throw vaultError;
  if (typeof refreshToken !== "string" || !refreshToken) throw new Error("تعذر قراءة Refresh Token من Supabase Vault.");
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" })
  });
  const tokenPayload = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenPayload.access_token) throw new Error(`Google OAuth refresh failed: ${clean(tokenPayload.error_description || tokenPayload.error || tokenResponse.statusText, 400)}`);
  return { customerId: expectedCustomerId, accessToken: String(tokenPayload.access_token) };
}
async function googleSearch(ctx: any, query: string) {
  const response = await fetch(`https://googleads.googleapis.com/${API_VERSION}/customers/${ctx.customerId}/googleAds:search`, {
    method: "POST", headers: { Authorization: `Bearer ${ctx.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google Ads query failed (${response.status}): ${JSON.stringify(payload).slice(0, 1000)}`);
  return payload;
}
async function googleMutate(ctx: any, campaignId: string, ip: string) {
  const response = await fetch(`https://googleads.googleapis.com/${API_VERSION}/customers/${ctx.customerId}/campaignCriteria:mutate`, {
    method: "POST", headers: { Authorization: `Bearer ${ctx.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ operations: [{ create: {
      campaign: `customers/${ctx.customerId}/campaigns/${campaignId}`,
      negative: true,
      ipBlock: { ipAddress: `${ip}/32` }
    } }], partialFailure: false, validateOnly: false })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google Ads IP exclusion failed (${response.status}): ${JSON.stringify(payload).slice(0, 1200)}`);
  const resourceName = clean(payload?.results?.[0]?.resourceName, 500);
  if (!resourceName) throw new Error(`Google Ads did not return a criterion resource name: ${JSON.stringify(payload).slice(0, 500)}`);
  return resourceName;
}
async function enrichVisitGeo(admin: any, visit: Record<string, any>, ip: string, allowedCountryCode = "SA", allowedCities: unknown = []) {
  const knownCountryCode = clean(visit.country_code, 2).toUpperCase();
  const hasCity = Boolean(clean(visit.city));
  const allowed = Array.isArray(allowedCities) ? allowedCities.map(canonicalGeo) : [];
  const regionAlreadyAllowed = Boolean(clean(visit.region) && allowed.includes(canonicalGeo(visit.region)));
  // A foreign country code is enough to classify the visit as outside. For
  // visitors in the allowed country, require a city unless the exact region
  // itself is explicitly in the allowlist.
  if (knownCountryCode && knownCountryCode !== allowedCountryCode.toUpperCase()) return visit;
  if (knownCountryCode && (hasCity || regionAlreadyAllowed)) return visit;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3200);
  try {
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,region,city`, {
      signal: controller.signal, headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`IP geolocation service returned ${response.status}`);
    const payload = await response.json();
    if (payload?.success !== true || (!payload?.country_code && !payload?.city && !payload?.region)) throw new Error("IP geolocation did not return a usable country or city.");
    const patch = {
      country: clean(payload.country, 120) || null,
      country_code: clean(payload.country_code, 2).toUpperCase() || null,
      region: clean(payload.region, 120) || null,
      city: clean(payload.city, 120) || null
    };
    const { error } = await admin.from("visits").update(patch).eq("id", visit.id);
    if (error) throw error;
    await admin.from("ip_geo_cache").upsert({ ip_address: ip, ...patch, provider: "ipwho.is", updated_at: new Date().toISOString() }, { onConflict: "ip_address" });
    return { ...visit, ...patch };
  } finally {
    clearTimeout(timeout);
  }
}

async function updateQueue(admin: any, job: QueueJob, update: Record<string, unknown>) {
  const { error } = await admin.from("google_ads_geo_exclusion_queue").update({ ...update, updated_at: new Date().toISOString() }).eq("id", job.id);
  if (error) throw error;
}
async function finishSkip(admin: any, job: QueueJob, status: string, message: string) {
  await updateQueue(admin, job, statusForSkip(job, status, message));
}
async function processJob(admin: any, job: QueueJob) {
  try {
    const { data: setting, error: settingError } = await admin.from("google_ads_geo_exclusion_settings")
      .select("id,site_id,customer_id,campaign_id,allowed_country_code,allowed_cities,enabled,campaign_name")
      .eq("site_id", job.site_id).eq("customer_id", job.customer_id).eq("campaign_id", job.campaign_id).maybeSingle();
    if (settingError) throw settingError;
    if (!setting?.enabled) return await finishSkip(admin, job, "skipped_disabled", "قاعدة الاستبعاد متوقفة حاليًا.");

    const { data: visit, error: visitError } = await admin.from("visits")
      .select("id,visitor_id,ip_address,country,country_code,region,city,traffic_source,gclid,gbraid,wbraid,utm_source,utm_medium,campaign_id")
      .eq("id", job.visit_id).eq("site_id", job.site_id).maybeSingle();
    if (visitError) throw visitError;
    if (!visit) return await finishSkip(admin, job, "skipped_unknown_geo", "الزيارة الأصلية غير موجودة.");
    const ip = validPublicIpv4(visit.ip_address || job.ip_address);
    if (!ip) return await finishSkip(admin, job, "skipped_not_public_ipv4", "عنوان IP ليس IPv4 عامًا صالحًا للاستبعاد.");

    const enrichedVisit = await enrichVisitGeo(admin, visit, ip, clean(setting.allowed_country_code || "SA", 2).toUpperCase(), setting.allowed_cities);
    const geo = classifyGeo(enrichedVisit, setting);
    if (geo.unknown) throw new Error(`الموقع غير كافٍ للحكم بعد إعادة التحقق: ${geo.place}. سيتم إعادة المحاولة لاحقًا.`);
    if (!geo.outside) return await finishSkip(admin, job, "skipped_in_target", `الزائر داخل النطاق المسموح: ${geo.place}.`);

    // Shared carrier/NAT IPs are not auto-blocked. If the same IP is associated
    // with multiple browser visitor IDs, leave it for review instead.
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: ipHistory, error: historyError } = await admin.from("visits")
      .select("visitor_id,country_code,country,city,region").eq("site_id", job.site_id).eq("ip_address", ip).gte("created_at", since).order("created_at", { ascending: false }).limit(2000);
    if (historyError) throw historyError;
    if ((ipHistory || []).length >= 2000) return await finishSkip(admin, job, "skipped_shared_ip", "سجل هذا العنوان كبير جدًا لتأكيد هوية واحدة بأمان؛ تم تجاوز الاستبعاد التلقائي للمراجعة.");
    const missingVisitorIdentity = (ipHistory || []).some((row: any) => !clean(row.visitor_id, 200));
    const distinctVisitors = new Set((ipHistory || []).map((row: any) => clean(row.visitor_id, 200)).filter(Boolean));
    if (missingVisitorIdentity || distinctVisitors.size !== 1 || !job.visitor_id || !distinctVisitors.has(clean(job.visitor_id, 200))) {
      return await finishSkip(admin, job, "skipped_shared_ip", `لم يتم الاستبعاد لأن عنوان IP لا يرتبط بمعرّف متصفح واحد مؤكد خلال 30 يومًا (عدد المعرفات: ${distinctVisitors.size}).`);
    }
    for (const seen of ipHistory || []) {
      const seenGeo = classifyGeo(seen, setting);
      if (!seenGeo.unknown && !seenGeo.outside) return await finishSkip(admin, job, "skipped_shared_ip", `تم إيقاف الاستبعاد: العنوان نفسه ظهر أيضًا داخل النطاق المسموح (${seenGeo.place}).`);
    }

    const ctx = await getGoogleContext(admin, job.site_id, job.customer_id);
    const campaignQuery = `SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.advertising_channel_sub_type FROM campaign WHERE campaign.id = ${Number(job.campaign_id)} AND campaign.status != 'REMOVED' LIMIT 1`;
    const campaignPayload = await googleSearch(ctx, campaignQuery);
    const campaign = campaignPayload?.results?.[0]?.campaign;
    if (!campaign) return await finishSkip(admin, job, "skipped_unsupported_campaign", "الحملة غير موجودة أو محذوفة في حساب Google Ads.");
    const channel = String(campaign.advertisingChannelType || "");
    const subType = String(campaign.advertisingChannelSubType || "");
    if (!(channel === "SEARCH" || (channel === "DISPLAY" && subType !== "SMART_DISPLAY"))) {
      return await finishSkip(admin, job, "skipped_unsupported_campaign", `نوع الحملة لا يدعم استبعاد IP (${channel}${subType ? ` / ${subType}` : ""}).`);
    }
    const exclusionsPayload = await googleSearch(ctx,
      `SELECT campaign_criterion.resource_name, campaign_criterion.ip_block.ip_address FROM campaign_criterion WHERE campaign.id = ${Number(job.campaign_id)} AND campaign_criterion.type = IP_BLOCK AND campaign_criterion.status != 'REMOVED' LIMIT 501`);
    const exclusions = exclusionsPayload?.results || [];
    const normalized = (value: unknown) => clean(value, 60).replace(/\/(32|128)$/, "");
    if (exclusions.some((row: any) => normalized(row.campaignCriterion?.ipBlock?.ipAddress) === ip)) {
      return await finishSkip(admin, job, "already_excluded", "عنوان IP مستبعد بالفعل من هذه الحملة.");
    }
    if (exclusions.length >= 500) return await finishSkip(admin, job, "skipped_limit", "وصلت الحملة إلى الحد الأقصى المسموح به وهو 500 عنوان IP.");

    const resourceName = await googleMutate(ctx, job.campaign_id, ip);
    const { error: auditError } = await admin.from("google_ads_ip_exclusion_audit").insert({
      site_id: job.site_id, customer_id: job.customer_id, scope_type: "CAMPAIGN", campaign_id: job.campaign_id,
      campaign_name: clean(campaign.name, 250) || setting.campaign_name || job.campaign_id,
      ip_address: ip, reason: `استبعاد جغرافي تلقائي: ${geo.place}; معرّف الزائر ${clean(visit.visitor_id, 100) || "غير متاح"}`,
      actor_user_id: null, google_resource_name: resourceName, action_type: "EXCLUDE"
    });
    if (auditError) console.error("Geo exclusion succeeded but audit insert failed:", auditError.message);
    await updateQueue(admin, job, {
      status: "excluded", result_code: "excluded", result_message: `تم استبعاد ${ip} من الحملة بسبب الموقع: ${geo.place}.`,
      google_resource_name: resourceName, processed_at: new Date().toISOString()
    });
  } catch (error) {
    const message = clean(error instanceof Error ? error.message : String(error), 1200) || "Unknown worker error";
    const exhausted = Number(job.attempts || 0) >= 8;
    const delayMinutes = Math.min(60, Math.pow(2, Math.max(0, Number(job.attempts || 1) - 1)));
    await updateQueue(admin, job, {
      status: "failed", result_code: exhausted ? "retry_exhausted" : "temporary_error", result_message: message,
      next_attempt_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
      processed_at: exhausted ? new Date().toISOString() : null
    });
    console.error("Geo exclusion worker error", { job_id: job.id, attempt: job.attempts, message });
  }
}

export default {
  fetch: withSupabase({ auth: "secret" }, async (req: Request, ctx: any) => {
    if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
    const body = await req.json().catch(() => ({}));
    const action = clean(body?.action, 40);
    if (!new Set(["process_visit", "process_pending"]).has(action)) return Response.json({ error: "Invalid action" }, { status: 400 });
    const visitId = action === "process_visit" ? clean(body?.visit_id, 64) : "";
    if (action === "process_visit" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitId)) {
      return Response.json({ error: "Invalid visit_id" }, { status: 400 });
    }
    const limit = action === "process_visit" ? 1 : Math.max(1, Math.min(25, Number(body?.limit) || 25));
    const { data: jobs, error } = await ctx.supabaseAdmin.rpc("nexora_claim_geo_exclusion_jobs", {
      p_limit: limit, p_visit_id: action === "process_visit" ? visitId : null
    });
    if (error) {
      console.error("Could not claim geo exclusion jobs:", error.message);
      return Response.json({ error: "Could not claim queue jobs" }, { status: 500 });
    }
    const claimed = (jobs || []) as QueueJob[];
    for (const job of claimed) await processJob(ctx.supabaseAdmin, job);
    return Response.json({ success: true, action, claimed: claimed.length, processed_at: new Date().toISOString() });
  })
};
