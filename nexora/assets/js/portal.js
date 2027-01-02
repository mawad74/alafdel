(() => {
  'use strict';

  // Browser-safe Supabase configuration. Never put a Supabase secret/service-role key here.
  const SUPABASE_URL = 'https://pdyrubccrwjgybhjdtzn.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC';
  const NEXORA_TRACKER_BASE = 'https://alafdel.vercel.app'; // Change this base URL when NEXORA moves to its own domain.
  const DEFAULT_SUPPORT_WHATSAPP = '201206198973';
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  const $ = (id) => document.getElementById(id);
  const PORTAL_BOOT_MIN_DURATION_MS = 3000;

  function showPortalBoot() {
    const overlay = $('portalEntryBoot');
    if (!overlay) return 0;
    overlay.classList.remove('hide');
    overlay.setAttribute('aria-hidden', 'false');
    return Date.now();
  }

  async function hidePortalBoot(startedAt) {
    const remaining = Math.max(0, PORTAL_BOOT_MIN_DURATION_MS - (Date.now() - startedAt));
    if (remaining) await new Promise((resolve) => window.setTimeout(resolve, remaining));
    const overlay = $('portalEntryBoot');
    if (overlay) {
      overlay.classList.add('hide');
      overlay.setAttribute('aria-hidden', 'true');
    }
  }
  // A missing optional control must never stop the rest of the portal from wiring up.
  function bind(id, eventName, handler) {
    const element = $(id);
    if (!element) {
      console.error(`[NEXORA] Missing #${id}; skipped its ${eventName} handler.`);
      return false;
    }
    element.addEventListener(eventName, handler);
    return true;
  }
  const state = { user: null, workspaces: [], workspace: null, role: null, isPlatformAdmin: false, adminSites: [], plans: [], adminPlans: [], activePlan: null, sites: [], requests: [], memberCount: 1, adminSubscriptions: [], selectedSubscription: null, selectedUpgradePlanCode: '', adminWorkspaces: [], adminAuditRows: [], adminRequestsChannel: null };
  state.supportWhatsapp = '';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }
  function toast(message) {
    const el = $('toast');
    if (!el) { console.warn('[NEXORA]', message); return; }
    el.textContent = message;
    el.classList.add('show');
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => el.classList.remove('show'), 3200);
  }
  function setMessage(message, isError = false) {
    const el = $('authMessage');
    if (!el) { if (message) console.warn('[NEXORA]', message); return; }
    el.textContent = message;
    el.classList.toggle('hidden', !message);
    el.classList.toggle('error', isError);
  }
  function setConnection(online, label) {
    const el = $('connectionStatus');
    if (!el) return;
    el.classList.toggle('online', !!online);
    el.innerHTML = `<i></i>${escapeHtml(label)}`;
  }
  function showNotice(id, message) {
    const element = $(id);
    if (!element) { console.warn(`[NEXORA] Missing notice container #${id}:`, message); return; }
    element.textContent = message;
    element.className = 'notice warning';
    element.classList.remove('hidden');
  }
  function showAuth(tab = 'login') {
    $('portalEntryBoot')?.classList.add('hide');
    $('portalEntryBoot')?.setAttribute('aria-hidden', 'true');
    $('authView').classList.remove('hidden');
    $('appView').classList.add('hidden');
    $('signOutBtn').classList.add('hidden');
    switchAuthTab(tab);
  }
  function showApp() {
    $('authView').classList.add('hidden');
    $('appView').classList.remove('hidden');
    $('signOutBtn').classList.remove('hidden');
  }
  function switchAuthTab(tab) {
    document.querySelectorAll('[data-auth-tab]').forEach((button) => button.classList.toggle('active', button.dataset.authTab === tab));
    $('loginForm').classList.toggle('hidden', tab !== 'login');
    $('signupForm').classList.toggle('hidden', tab !== 'signup');
    $('recoveryForm').classList.add('hidden');
    document.querySelector('.auth-tabs').classList.remove('hidden');
    setMessage('');
  }
  function showRecovery() {
    $('authView').classList.remove('hidden');
    $('appView').classList.add('hidden');
    $('signOutBtn').classList.add('hidden');
    document.querySelector('.auth-tabs').classList.add('hidden');
    $('loginForm').classList.add('hidden');
    $('signupForm').classList.add('hidden');
    $('recoveryForm').classList.remove('hidden');
    setMessage('تم التحقق من رابط الاستعادة. عيّن كلمة مرور جديدة.');
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeZone: 'Africa/Cairo' }).format(date);
  }
  function statusText(status) {
    return ({ active:'نشط', pending:'قيد المراجعة', past_due:'متأخر', cancelled:'ملغي', expired:'منتهي', rejected:'مرفوض', approved:'تمت الموافقة', suspended:'موقوف', closed:'مؤرشف' })[status] || status || '—';
  }
  function normalizeWhatsappPhone(value) {
    let phone = String(value || '').replace(/\D/g, '');
    if (phone.startsWith('00')) phone = phone.slice(2);
    if (/^01[0-9]{9}$/.test(phone)) phone = '20' + phone.slice(1);
    return phone;
  }

  function updateSupportWhatsappSummary() {
    const button = $('supportWhatsappBtn');
    const value = button?.closest('.admin-setting')?.querySelector('strong');
    if (value) value.textContent = state.supportWhatsapp ? '+' + state.supportWhatsapp : 'غير مضبوط';
  }

  function updateSupportWhatsappLink() {
    const supportLink = $('supportLink');
    if (!supportLink) return;
    if (state.supportWhatsapp) {
      supportLink.href = `https://wa.me/${state.supportWhatsapp}?text=${encodeURIComponent('مرحبًا، أحتاج مساعدة بخصوص NEXORA.')}`;
      supportLink.classList.remove('hidden');
    } else {
      supportLink.classList.add('hidden');
      supportLink.removeAttribute('href');
    }
  }

  function formatPlanPrice(plan) {
    const price = Number(plan?.price_monthly || 0);
    if (!Number.isFinite(price) || price <= 0) return 'حسب الاتفاق';
    const currency = String(plan.currency || 'SAR').toUpperCase();
    try { return `${new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 }).format(price)} ${currency} / شهر`; }
    catch (_) { return `${price} ${currency} / شهر`; }
  }

  function friendlyError(error) {
    const message = String(error?.message || error || 'حدث خطأ غير متوقع');
    if (/already has an active subscription/i.test(message)) return 'مساحة العمل لديها اشتراك نشط بالفعل.';
    if (/already a pending subscription request/i.test(message)) return 'لديك طلب اشتراك قيد المراجعة بالفعل.';
    if (/active subscription is required/i.test(message)) return 'لازم يكون عندك اشتراك نشط قبل إضافة موقع.';
    if (/website limit has been reached/i.test(message)) return 'وصلت للحد الأقصى لعدد المواقع في باقتك.';
    if (/monthly site event limit reached/i.test(message)) return 'وصل الموقع إلى حد الأحداث الشهري في الباقة.';
    if (/site key, subscription or verified domain is invalid/i.test(message)) return 'مفتاح الموقع أو الاشتراك أو الدومين غير صالح. راجع إعدادات الموقع.';
    if (/Invalid login credentials/i.test(message)) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    if (/Email not confirmed/i.test(message)) return 'أكد بريدك الإلكتروني أولًا ثم سجّل الدخول.';
    if (/over_email_send_rate_limit|email rate limit exceeded|email.*rate.?limit/i.test(message) || error?.code === 'over_email_send_rate_limit') return 'Supabase أوقف رسالة التأكيد بسبب الحد المجاني. في مرحلة التجربة بدون SMTP: عطّل Confirm Email مؤقتًا من Authentication → Sign In / Providers → Email، ثم جرّب إنشاء الحساب مرة أخرى. لا تكرر الضغط بسرعة.';
    if (/cannot archive a workspace with an active subscription/i.test(message)) return 'لا يمكن أرشفة مساحة لديها اشتراك نشط. أوقف الاشتراك أو أنهِه أولًا.';
    if (/cannot archive a workspace with a pending subscription request|one or more workspaces have pending subscription requests/i.test(message)) return 'لا يمكن أرشفة مساحة لديها طلب اشتراك قيد المراجعة. عالج الطلب أولًا.';
    if (/one or more workspaces have an active subscription/i.test(message)) return 'واحدة أو أكثر من المساحات لديها اشتراك نشط؛ ألغِ الاشتراك أو أنهِه أولًا ثم أعد الأرشفة.';
    if (/duplicate key|already exists/i.test(message)) return 'هذا السجل موجود بالفعل.';
    return message;
  }

  function renderWorkspaceSwitcher() {
    const select = $('workspaceSelect');
    if (!select) return;
    const rows = state.workspaces || [];
    select.replaceChildren();
    rows.forEach((workspace) => {
      const option = document.createElement('option');
      option.value = workspace.workspace_id;
      option.textContent = workspace.workspace_name;
      select.appendChild(option);
    });
    select.value = state.workspace?.workspace_id || '';
    select.classList.toggle('hidden', rows.length <= 1);
    $('workspaceName').textContent = state.workspace?.workspace_name || '—';
    $('workspaceRole').textContent = ({ owner:'مالك المساحة', admin:'مدير', analyst:'محلل', viewer:'مشاهد' })[state.role] || state.role || '—';
    const hint = $('workspaceCountHint');
    if (hint) hint.textContent = rows.length > 1 ? `${rows.length} مساحات عمل مرتبطة بحسابك` : 'مساحة عمل مستقلة لهذا الحساب';
  }

  async function loadWorkspace() {
    const { data, error } = await client.rpc('get_my_workspaces');
    if (error) throw error;
    if (!Array.isArray(data) || data.length === 0) throw new Error('لم يتم العثور على مساحة عمل لحسابك. تواصل مع إدارة NEXORA.');
    state.workspaces = data;
    let preferredId = '';
    try { preferredId = localStorage.getItem(`nexora.active-workspace.${state.user?.id || ''}`) || ''; } catch (_) {}
    const selected = data.find(row => row.workspace_id === preferredId) || data.find(row => row.workspace_id === state.workspace?.workspace_id) || data[0];
    state.workspace = selected;
    state.role = selected.member_role;
    renderWorkspaceSwitcher();
  }

  async function switchWorkspace(workspaceId) {
    const selected = state.workspaces.find(row => row.workspace_id === workspaceId);
    if (!selected || selected.workspace_id === state.workspace?.workspace_id) return;
    const previous = state.workspace;
    const previousRole = state.role;
    state.workspace = selected;
    state.role = selected.member_role;
    state.sites = [];
    state.requests = [];
    renderWorkspaceSwitcher();
    $('sitesList').innerHTML = '<div class="empty-state">جارٍ تحميل مواقع مساحة العمل...</div>';
    $('subscriptionStatus').textContent = 'جارٍ التحديث';
    try {
      await loadWorkspaceData();
      try { localStorage.setItem(`nexora.active-workspace.${state.user?.id || ''}`, selected.workspace_id); } catch (_) {}
      toast(`تم الانتقال إلى مساحة ${selected.workspace_name}.`);
    } catch (error) {
      state.workspace = previous;
      state.role = previousRole;
      renderWorkspaceSwitcher();
      await loadWorkspaceData().catch(() => {});
      toast(friendlyError(error));
    }
  }

  async function loadPlatformSettings() {
    const { data, error } = await client.rpc('get_platform_support_whatsapp');
    if (error) throw error;
    state.supportWhatsapp = normalizeWhatsappPhone(data || DEFAULT_SUPPORT_WHATSAPP);
    updateSupportWhatsappSummary();
    updateSupportWhatsappLink();
  }

  async function saveSupportWhatsapp() {
    const current = state.supportWhatsapp || '';
    const entered = window.prompt('رقم واتساب دعم NEXORA بالصيغة الدولية (مثال مصر: +201206198973، السعودية: +9665XXXXXXXX):', current);
    if (entered === null) return;
    const phone = normalizeWhatsappPhone(entered);
    if (phone && (phone.length < 8 || phone.length > 15)) { toast('رقم واتساب غير صحيح. استخدم الصيغة الدولية مثل +201206198973.'); return; }
    const { error } = await client.rpc('admin_set_platform_setting', { p_setting_key: 'support_whatsapp', p_setting_value: phone || null });
    if (error) throw error;
    state.supportWhatsapp = phone;
    updateSupportWhatsappSummary();
    updateSupportWhatsappLink();
    toast(phone ? 'تم حفظ رقم واتساب الدعم.' : 'تم حذف رقم واتساب الدعم.');
  }

  async function loadPlans() {
    const { data, error } = await client.from('plans').select('id,code,name,description,price_monthly,currency,max_sites,max_members,max_monthly_events,replay_enabled,google_ads_enabled,ai_enabled,features,sort_order').eq('is_active', true).eq('is_public', true).order('sort_order');
    if (error) throw error;
    state.plans = data || [];
    renderPlans();
  }
  async function loadWorkspaceData() {
    const wid = state.workspace.workspace_id;
    const [subResult, sitesResult, requestResult, memberResult] = await Promise.all([
      client.from('subscriptions').select('id,plan_id,status,starts_at,ends_at,created_at,limits_override,features_override,plan:plans(id,code,name,max_sites,max_members,max_monthly_events,replay_enabled,google_ads_enabled,ai_enabled,features)').eq('workspace_id', wid).order('created_at', { ascending: false }).limit(5),
      client.from('sites').select('id,name,domain,is_active,tracking_status,domain_verified_at,tracking_key_issued,session_replay_enabled,created_at').eq('workspace_id', wid).order('created_at', { ascending: false }),
      client.from('subscription_requests').select('id,plan_id,status,created_at,contact_phone,admin_note,request_type').eq('workspace_id', wid).order('created_at', { ascending: false }).limit(5),
      client.from('workspace_members').select('id', { count: 'exact', head: true }).eq('workspace_id', wid)
    ]);
    if (subResult.error) throw subResult.error;
    if (sitesResult.error) throw sitesResult.error;
    if (requestResult.error) throw requestResult.error;
    if (memberResult.error) throw memberResult.error;
    state.sites = sitesResult.data || [];
    state.memberCount = memberResult.count || 1;
    const plansById = Object.fromEntries(state.plans.map((plan) => [plan.id, plan]));
    state.requests = (requestResult.data || []).map((request) => ({ ...request, plan: plansById[request.plan_id] || null }));
    const subscriptions = subResult.data || [];
    state.activePlan = subscriptions.find((sub) => sub.status === 'active' && (!sub.ends_at || new Date(sub.ends_at).getTime() > Date.now()) && new Date(sub.starts_at || 0).getTime() <= Date.now()) || null;
    renderWorkspace();
  }

  function renderPlans() {
    const grid = $('planGrid');
    if (!state.plans.length) {
      grid.innerHTML = '<div class="empty-state">لا توجد باقات متاحة حاليًا. تواصل مع إدارة NEXORA.</div>';
      return;
    }
    const pendingRequest = state.requests.some((request) => request.status === 'pending');
    grid.innerHTML = state.plans.map((plan) => `
      <article class="plan-card ${plan.code === 'growth' ? 'featured' : ''}">
        <div><span class="mini-label">${escapeHtml(plan.code.toUpperCase())}</span><h3>${escapeHtml(plan.name)}</h3></div>
        <div class="plan-limit">${Number(plan.max_sites)} <small>مواقع</small></div>
        <p>${escapeHtml(plan.description || '')}</p>
        <div class="plan-features"><span>حتى ${Number(plan.max_members)} أعضاء</span><span>${plan.google_ads_enabled ? 'Google Ads' : 'بدون Google Ads'}</span><span>${plan.replay_enabled ? 'Session Replay' : 'بدون Replay'}</span><span>${plan.ai_enabled ? 'AI Insights' : 'بدون AI Insights'}</span></div>
        <button class="btn btn-secondary plan-request" data-plan-code="${escapeHtml(plan.code)}" type="button" ${state.activePlan || pendingRequest ? 'disabled' : ''}>${state.activePlan ? 'لديك اشتراك نشط' : pendingRequest ? 'طلبك قيد المراجعة' : 'اطلب الاشتراك'}</button>
      </article>`).join('');
  }

  function renderUpgradePlans() {
    const grid = $('upgradePlanGrid');
    if (!grid) return;
    const currentPlanId = state.activePlan?.plan_id || state.activePlan?.plan?.id;
    const available = state.plans.filter((plan) => plan.id !== currentPlanId);
    if (!available.length) {
      grid.innerHTML = '<div class="empty-state">لا توجد باقات أخرى متاحة حاليًا. تواصل مع إدارة NEXORA.</div>';
      return;
    }
    const pending = state.requests.find((request) => request.status === 'pending');
    const pendingUpgrade = pending?.request_type === 'upgrade';
    grid.innerHTML = available.map((plan, index) => {
      const tone = ['blue','violet','teal','amber'][index % 4];
      const featureRows = [
        `<span>${Number(plan.max_sites || 0)} مواقع</span>`,
        `<span>${Number(plan.max_members || 0)} أعضاء</span>`,
        `<span>${Number(plan.max_monthly_events || 0).toLocaleString('en-US')} حدث شهري</span>`,
        `<span>${plan.google_ads_enabled ? 'Google Ads مفعّل' : 'Google Ads غير متاح'}</span>`,
        `<span>${plan.replay_enabled ? 'إعادة مشاهدة الجلسات' : 'بدون إعادة مشاهدة'}</span>`,
        `<span>${plan.ai_enabled ? 'ذكاء وتحليلات AI' : 'بدون مزايا AI'}</span>`
      ].join('');
      return `
        <article class="upgrade-offer-card tone-${tone}">
          <div class="upgrade-offer-top"><span class="upgrade-offer-code">${escapeHtml(plan.code.toUpperCase())}</span><span class="upgrade-offer-price">${escapeHtml(formatPlanPrice(plan))}</span></div>
          <h3>${escapeHtml(plan.name)}</h3>
          <p class="upgrade-offer-description">${escapeHtml(plan.description || 'باقة NEXORA لخدمات التحليل والنمو.')}</p>
          <div class="upgrade-offer-features">${featureRows}</div>
          <button class="btn upgrade-offer-action" type="button" data-request-upgrade="${escapeHtml(plan.code)}" ${pending ? 'disabled' : ''}>
            ${pendingUpgrade ? 'طلب ترقية قيد المراجعة' : pending ? 'يوجد طلب قيد المراجعة' : 'اختيار الباقة وفتح واتساب'}
            <span aria-hidden="true">↗</span>
          </button>
        </article>`;
    }).join('');
  }

  function openUpgradePlans() {
    if (!state.activePlan || !state.workspace) { toast('لا يوجد اشتراك نشط يمكن ترقيته.'); return; }
    if (!['owner','admin'].includes(state.role)) { toast('تغيير الباقة متاح لمالك مساحة العمل والمدير فقط.'); return; }
    const pending = state.requests.find((request) => request.status === 'pending');
    if (pending) { toast(`لديك ${pending.request_type === 'upgrade' ? 'طلب ترقية' : 'طلب اشتراك'} قيد المراجعة بالفعل.`); return; }
    const panel = $('upgradePlansPanel');
    const button = $('upgradePlanBtn');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    button?.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      $('upgradeCurrentPlan').textContent = `باقتك الحالية: ${state.activePlan.plan?.name || '—'} · اختر الباقة الجديدة، وسيتم تسجيل الطلب لدى الإدارة ثم فتح واتساب برسالة جاهزة.`;
      renderUpgradePlans();
      window.requestAnimationFrame(() => panel.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  async function submitUpgradeRequest(planCode, button) {
    const code = String(planCode || '').trim();
    const plan = state.plans.find((item) => item.code === code);
    if (!plan) { toast('الباقة المختارة غير متاحة حاليًا.'); return; }
    if (!state.activePlan || !state.workspace) { toast('تعذر تحديد اشتراك مساحة العمل الحالي.'); return; }
    if (!['owner','admin'].includes(state.role)) { toast('تغيير الباقة متاح لمالك مساحة العمل والمدير فقط.'); return; }
    if (state.requests.some((request) => request.status === 'pending')) { toast('لديك طلب اشتراك أو ترقية قيد المراجعة بالفعل.'); renderUpgradePlans(); return; }

    const supportPhone = normalizeWhatsappPhone(state.supportWhatsapp || DEFAULT_SUPPORT_WHATSAPP);
    if (!supportPhone) { toast('رقم واتساب دعم NEXORA غير مضبوط. تواصل مع الإدارة.'); return; }
    const oldText = button?.innerHTML || '';
    if (button) { button.disabled = true; button.innerHTML = '<span class="upgrade-button-spinner" aria-hidden="true"></span> جارٍ تسجيل الطلب...'; }
    document.querySelectorAll('[data-request-upgrade]').forEach((node) => { node.disabled = true; });

    try {
      const { data: requestId, error } = await client.rpc('request_workspace_plan_upgrade', {
        p_workspace_id: state.workspace.workspace_id,
        p_plan_code: code,
        p_contact_phone: null,
        p_customer_note: null
      });
      if (error) throw error;

      const currentName = state.activePlan.plan?.name || 'الباقة الحالية';
      const message = `مرحبًا NEXORA، أريد تغيير باقة اشتراكي.\nالباقة الحالية: ${currentName}\nالباقة المطلوبة: ${plan.name}\nمساحة العمل: ${state.workspace.workspace_name}\nالبريد الإلكتروني: ${state.user?.email || '—'}\nرقم الطلب: ${requestId}`;
      toast('تم تسجيل طلبك لدى إدارة NEXORA. جارٍ فتح واتساب لإكمال التواصل.');
      // Same-tab navigation is deliberate: it avoids popup blockers and the unreliable window.open API.
      const whatsappUrl = `https://wa.me/${supportPhone}?text=${encodeURIComponent(message)}`;
      window.location.assign(whatsappUrl);
    } catch (error) {
      if (button) { button.disabled = false; button.innerHTML = oldText; }
      document.querySelectorAll('[data-request-upgrade]').forEach((node) => { node.disabled = false; });
      throw error;
    }
  }

  function renderSetupGuide() {
    const host = $('setupGuideSteps');
    if (!host) return;
    const hasPlan = !!state.activePlan;
    const hasSite = (state.sites || []).length > 0;
    const trackedSite = (state.sites || []).find((site) => site.tracking_status === 'active' || !!site.domain_verified_at);
    const firstSite = trackedSite || (state.sites || []).find((site) => site.is_active) || (state.sites || [])[0] || null;
    const steps = [
      {
        key: 'plan', done: hasPlan, number: '01', title: 'فعّل باقتك',
        description: hasPlan ? `باقتك الحالية: ${state.activePlan.plan?.name || 'نشطة'}` : 'اختار الباقة المناسبة لعدد المواقع والزيارات عندك.',
        href: '#subscriptionPanel', action: hasPlan ? 'تم التفعيل' : 'استعراض الباقات'
      },
      {
        key: 'site', done: hasSite, number: '02', title: 'أضف موقعك',
        description: hasSite ? `${state.sites.length} موقع مرتبط بمساحة العمل الحالية.` : 'سجّل الدومين مرة واحدة علشان نخصص له مفتاح تتبع مستقل.',
        href: '#sitesPanel', action: hasSite ? 'عرض المواقع' : 'إضافة أول موقع'
      },
      {
        key: 'tracking', done: !!trackedSite, number: '03', title: 'ثبّت كود التتبع',
        description: trackedSite ? `استقبلنا اتصالًا من ${trackedSite.domain}.` : 'انسخ كود الموقع وضعه مرة واحدة قبل إغلاق وسم body أو في إعدادات التتبع المناسبة.',
        href: '#sitesPanel', action: trackedSite ? 'التتبع متصل' : 'عرض كود التتبع'
      },
      {
        key: 'analytics', done: false, number: '04', title: 'ابدأ التحليل واربط Google Ads',
        description: firstSite ? 'افتح لوحة الموقع، اربط حساب Google Ads، وراجع الزيارات والتحويلات وجودة العملاء.' : 'بعد إضافة موقعك وتفعيل التتبع، افتح لوحته لربط Google Ads ومتابعة الأداء.',
        href: firstSite ? `./dashboard.html?site_id=${encodeURIComponent(firstSite.id)}` : '#sitesPanel', action: 'فتح لوحة التحليلات'
      }
    ];
    const completed = steps.filter((step) => step.done).length;
    const progress = $('setupGuideProgress');
    if (progress) progress.textContent = `${completed} / 3 خطوات مكتملة`;
    host.innerHTML = steps.map((step) => `
      <article class="setup-guide-step ${step.done ? 'is-done' : ''}" data-setup-step="${step.key}">
        <span class="setup-step-number">${step.done ? '✓' : step.number}</span>
        <div class="setup-step-copy"><strong>${escapeHtml(step.title)}</strong><p>${escapeHtml(step.description)}</p></div>
        <a class="setup-step-action" href="${escapeHtml(step.href)}" ${step.done ? 'aria-label="' + escapeHtml(step.title) + ' — مكتملة"' : ''}>${escapeHtml(step.action)} <span aria-hidden="true">↗</span></a>
      </article>`).join('');
    const panel = $('setupGuidePanel');
    if (panel) panel.classList.toggle('setup-guide-complete', hasPlan && hasSite && !!trackedSite);
  }

  function renderWorkspace() {
    const plan = state.activePlan?.plan;
    const active = !!state.activePlan;
    $('subscriptionStatus').textContent = active ? 'نشط' : 'غير مشترك';
    $('subscriptionStatus').style.color = active ? 'var(--green)' : 'var(--gold)';
    $('subscriptionDates').textContent = active ? `ينتهي: ${formatDate(state.activePlan.ends_at)}` : 'اختر باقة لبدء الاستخدام';
    const limits = state.activePlan?.limits_override || {};
    const maxSites = limits.max_sites ?? plan?.max_sites ?? 0;
    const maxMembers = limits.max_members ?? plan?.max_members ?? 0;
    $('siteUsage').textContent = `${state.sites.length} / ${active ? maxSites : 0}`;
    $('memberUsage').textContent = `${state.memberCount}${active && maxMembers ? ` / ${maxMembers}` : ''}`;
    $('subscriptionPanel').classList.toggle('hidden', active);
    $('currentSubscriptionPanel')?.classList.toggle('hidden', !active);
    if (active) {
      const endLabel = state.activePlan.ends_at ? `ينتهي في ${formatDate(state.activePlan.ends_at)}` : 'بدون تاريخ انتهاء محدد';
      $('currentSubscriptionName').textContent = plan?.name || 'اشتراكك الحالي';
      $('currentSubscriptionMeta').textContent = `${endLabel} · ${Number(maxSites || 0)} مواقع كحد أقصى · ${Number(maxMembers || 0)} أعضاء كحد أقصى`;
      $('currentSubscriptionStatus').textContent = 'اشتراك نشط';
      const pendingUpgrade = state.requests.find((request) => request.status === 'pending');
      const upgradeButton = $('upgradePlanBtn');
      if (upgradeButton) {
        upgradeButton.disabled = !!pendingUpgrade;
        upgradeButton.innerHTML = pendingUpgrade ? 'طلب الترقية قيد المراجعة' : 'استعراض الباقات <span aria-hidden="true">↓</span>';
        upgradeButton.title = pendingUpgrade ? 'يوجد طلب اشتراك أو ترقية قيد المراجعة' : 'عرض الباقات المتاحة جنبًا إلى جنب';
      }
      if (pendingUpgrade) $('upgradePlansPanel')?.classList.add('hidden');
      $('upgradePlanBtn')?.setAttribute('aria-expanded', 'false');
    }
    $('sitesPanel').classList.remove('hidden');
    $('integrationsPanel').classList.toggle('hidden', !active);
    $('workspaceNotice').classList.toggle('hidden', active);
    if (!active) {
      $('workspaceNotice').className = 'notice warning';
      $('workspaceNotice').textContent = 'حسابك جاهز، لكن لا يوجد اشتراك نشط حتى الآن. اختر الباقة المناسبة وأرسل طلبك عبر واتساب. لن تتمكن من إضافة مواقع قبل تفعيل الاشتراك.';
    }
    $('addSiteBtn').disabled = !active || !['owner','admin'].includes(state.role);
    $('sitesList').innerHTML = state.sites.length ? state.sites.map((site) => `
      <article class="site-row site-row-expanded"><div class="site-info"><span class="site-symbol">⌘</span><div><strong>${escapeHtml(site.name)}</strong><small>${escapeHtml(site.domain)}</small><small class="site-meta">${site.domain_verified_at ? 'تم استقبال اتصال من الدومين المسجل' : 'بانتظار أول اتصال من الموقع بعد تركيب الكود'}</small></div></div><div class="site-row-actions"><span class="site-status ${site.tracking_status === 'active' ? '' : 'pending'}">${site.tracking_status === 'active' ? 'التتبع نشط' : 'بانتظار أول اتصال'}</span><button class="table-btn site-action-rename" type="button" data-rename-site="${site.id}"><span aria-hidden="true">✎</span> تغيير الاسم</button><button class="table-btn primary site-action-open" type="button" data-open-site-dashboard="${site.id}" ${(!active || !site.is_active) ? 'disabled title="يتطلب اشتراكًا نشطًا وموقعًا فعالًا"' : ''}><span aria-hidden="true">↗</span> فتح التحليلات</button><button class="table-btn site-action-code" type="button" data-rotate-site-key="${site.id}"><span aria-hidden="true">⌘</span> ${site.tracking_key_issued ? 'إعادة إصدار الكود' : 'إصدار كود التتبع'}</button><button class="table-btn verify site-action-check" type="button" data-verify-site="${site.id}"><span aria-hidden="true">↻</span> تحديث الحالة</button></div></article>`).join('') : '<div class="empty-state">لا توجد مواقع مضافة. أضف موقعك بعد تفعيل الاشتراك، ثم ركّب كود التتبع لاستقبال أول اتصال.</div>';
    renderSetupGuide();
    renderRequestStatus();
    renderPlans();
    renderUpgradePlans();
  }

  function renderRequestStatus() {
    const el = $('requestStatus');
    const request = state.requests[0];
    if (!request) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const requestLabel = request.request_type === 'upgrade' ? 'طلب ترقية' : 'طلب اشتراك';
    const message = `${requestLabel}: ${request.plan?.name || 'باقة'} — ${statusText(request.status)} — ${formatDate(request.created_at)}${request.admin_note ? ` — ملاحظة الإدارة: ${request.admin_note}` : ''}`;
    el.textContent = message;
  }

  async function requestPlan(code) {
    if (!state.workspace || state.activePlan || state.requests.some((request) => request.status === 'pending')) return;
    const plan = state.plans.find((item) => item.code === code);
    if (!plan) return;

    const supportPhone = state.supportWhatsapp || DEFAULT_SUPPORT_WHATSAPP;
    const phone = window.prompt('اكتب رقم واتساب للتواصل معك (اختياري):', '');
    if (phone === null) return;
    const note = window.prompt('ملاحظة إضافية (اختياري):', '') || '';

    try {
      // Save first. The request remains in Super Admin even if WhatsApp is unavailable.
      const { data: requestId, error } = await client.rpc('request_workspace_plan', {
        p_workspace_id: state.workspace.workspace_id,
        p_plan_code: code,
        p_contact_phone: phone || null,
        p_customer_note: note || null
      });
      if (error) throw error;

      const msg = `مرحبًا NEXORA، أريد الاشتراك في باقة ${plan.name}.\nالشركة: ${state.workspace.workspace_name}\nرقم الطلب: ${requestId}\nالبريد: ${state.user.email}\nرقم التواصل: ${phone || 'سأرسله لاحقًا'}${note ? `\nملاحظات: ${note}` : ''}`;
      try { await navigator.clipboard.writeText(msg); } catch { /* Clipboard is optional. */ }
      // Refresh the portal in the background; WhatsApp must still open if a secondary
      // list query fails after the server has already saved the subscription request.
      loadWorkspaceData().catch((refreshError) => console.warn('NEXORA request saved; portal refresh skipped:', refreshError));
      toast('تم حفظ طلب الاشتراك في لوحة Super Admin. جارٍ فتح واتساب الدعم.');

      if (supportPhone) {
        // Navigate in the same tab. No popup API is used, so popup blockers cannot interrupt the request flow.
        const whatsappUrl = `https://wa.me/${supportPhone}?text=${encodeURIComponent(msg)}`;
        window.location.assign(whatsappUrl);
      } else {
        await navigator.clipboard?.writeText(msg).catch(() => {});
        toast('تم حفظ طلبك في لوحة الإدارة، لكن رقم واتساب الدعم غير مضبوط. تم نسخ الرسالة إن كان النسخ متاحًا.');
      }
    } catch (error) {
      throw error;
    }
  }

  async function renameSite(siteId) {
    const site = state.sites.find((item) => item.id === siteId);
    if (!site) return;
    if (!['owner','admin'].includes(state.role)) { toast('تغيير اسم الموقع متاح لمالك المساحة والمدير فقط.'); return; }
    const nextName = window.prompt('اكتب الاسم الجديد للموقع. لن يتم تغيير الدومين أو إعدادات التتبع:', site.name || '');
    if (nextName === null) return;
    const cleanName = nextName.trim();
    if (cleanName.length < 2 || cleanName.length > 120) { toast('اسم الموقع يجب أن يكون من 2 إلى 120 حرفًا.'); return; }
    const { error } = await client.rpc('rename_workspace_site', { p_site_id: siteId, p_new_name: cleanName });
    if (error) throw error;
    await loadWorkspaceData();
    toast('تم تغيير اسم الموقع فقط. الدومين وكود التتبع لم يتغيرا.');
  }

  function cairoDateKey(value) {
    if (!value) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }

  function inAdminDateRange(value, fromValue, toValue) {
    const key = cairoDateKey(value);
    if (!key) return false;
    if (fromValue && key < fromValue) return false;
    if (toValue && key > toValue) return false;
    if (fromValue && toValue && fromValue > toValue) return false;
    return true;
  }

  function renderAdminWorkspaces() {
    const query = ($('workspaceAdminSearch')?.value || '').trim().toLowerCase();
    const status = $('workspaceAdminStatus')?.value || 'all';
    const from = $('workspaceAdminFrom')?.value || '';
    const to = $('workspaceAdminTo')?.value || '';
    const rows = state.adminWorkspaces.filter((w) => {
      const haystack = `${w.name || ''} ${w.slug || ''} ${w.id || ''}`.toLowerCase();
      return (!query || haystack.includes(query))
        && (status === 'all' || w.status === status)
        && (!from && !to || inAdminDateRange(w.created_at, from, to));
    });
    const countElement = $('workspaceAdminCount');
    if (countElement) countElement.textContent = `${rows.length} / ${state.adminWorkspaces.length} مساحة`;
    const closableIds = rows.filter((row) => row.status !== 'closed').map((row) => row.id);
    const restorableIds = rows.filter((row) => row.status === 'closed').map((row) => row.id);
    const archiveButton = $('archiveFilteredWorkspacesBtn');
    const restoreButton = $('restoreFilteredWorkspacesBtn');
    if (archiveButton) archiveButton.disabled = closableIds.length === 0;
    if (restoreButton) restoreButton.disabled = restorableIds.length === 0;
    const workspacesContainer = $('adminWorkspaces');
    if (!workspacesContainer) return;
    workspacesContainer.innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>العميل / مساحة العمل</th><th>الرابط المختصر</th><th>المواقع والتتبع</th><th>الحالة</th><th>تاريخ الإنشاء</th><th>الإدارة</th></tr></thead><tbody>${rows.map((w) => {
      const isClosed = w.status === 'closed';
      const action = isClosed
        ? `<button class="table-btn" type="button" data-workspace-status="active" data-workspace-id="${w.id}">استعادة</button>`
        : `<button class="table-btn reject" type="button" data-workspace-status="closed" data-workspace-id="${w.id}">أرشفة</button>`;
      const sites = state.adminSites.filter(site => site.workspace_id === w.id);
      const activeSites = sites.filter(site => site.is_active && site.tracking_status === 'active').length;
      const siteLinks = sites.length ? `<details class="admin-workspace-sites"><summary>${sites.length} موقع · ${activeSites} تتبع نشط</summary><div>${sites.map(site => `<article class="admin-workspace-site-item"><a href="./dashboard.html?site_id=${encodeURIComponent(site.id)}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(site.name || site.domain)}</strong><small>${escapeHtml(site.domain)} · ${escapeHtml(site.tracking_status || 'pending')} · ${site.is_active ? 'مفعّل' : 'موقوف'}</small></a><button class="table-btn ${site.is_active ? 'reject' : ''}" type="button" data-admin-site-status="${site.id}" data-next-active="${site.is_active ? 'false' : 'true'}">${site.is_active ? 'إيقاف' : 'تفعيل'}</button></article>`).join('')}</div></details>` : '<span class="table-subtext">لا توجد مواقع</span>';
      return `<tr><td><strong>${escapeHtml(w.name)}</strong><small class="table-subtext">${escapeHtml(w.owner_user_id || '')}</small></td><td>${escapeHtml(w.slug)}</td><td>${siteLinks}</td><td><span class="sub-status sub-${escapeHtml(w.status)}">${escapeHtml(statusText(w.status))}</span></td><td>${formatDate(w.created_at)}</td><td>${action}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="empty-state">لا توجد مساحات عمل مطابقة للفلاتر.</div>';
  }

  function renderAdminAudit() {
    const query = ($('auditAdminSearch')?.value || '').trim().toLowerCase();
    const action = $('auditAdminAction')?.value || 'all';
    const from = $('auditAdminFrom')?.value || '';
    const to = $('auditAdminTo')?.value || '';
    const includeArchived = $('auditAdminIncludeArchived')?.checked === true;
    const rows = state.adminAuditRows.filter((row) => {
      const name = row.workspaces?.name || '';
      const haystack = `${name} ${row.action || ''} ${row.id || ''} ${row.subscription_id || ''}`.toLowerCase();
      return (!query || haystack.includes(query))
        && (action === 'all' || row.action === action)
        && (includeArchived || !row.archived_at)
        && (!from && !to || inAdminDateRange(row.created_at, from, to));
    });
    const countElement = $('auditAdminCount');
    if (countElement) countElement.textContent = `${rows.length} سجل`;
    const activeVisibleIds = rows.filter((row) => !row.archived_at).map((row) => row.id);
    const archiveButton = $('archiveFilteredAuditBtn');
    if (archiveButton) {
      archiveButton.disabled = activeVisibleIds.length === 0;
      archiveButton.textContent = activeVisibleIds.length ? `أرشفة النتائج (${activeVisibleIds.length})` : 'أرشفة النتائج';
    }
    const auditContainer = $('adminSubscriptionAudit');
    if (!auditContainer) return;
    auditContainer.innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>العميل</th><th>نوع العملية</th><th>الوقت</th><th>تفاصيل التعديل</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>${rows.map((row) => {
      const actionLabel = ({created:'إنشاء',updated:'تعديل',activated:'تفعيل',cancelled:'إلغاء',expired:'إنهاء',plan_changed:'تغيير الباقة'})[row.action] || row.action;
      const oldPlan = row.old_values?.plan_id || '';
      const newPlan = row.new_values?.plan_id || '';
      const details = oldPlan && newPlan && oldPlan !== newPlan ? 'تغيير الباقة' : Object.keys(row.new_values || {}).filter((key) => JSON.stringify(row.old_values?.[key]) !== JSON.stringify(row.new_values?.[key])).join('، ') || 'تحديث بيانات';
      const archived = !!row.archived_at;
      const control = archived
        ? `<button class="table-btn" type="button" data-restore-audit="${row.id}">استعادة</button>`
        : `<button class="table-btn reject" type="button" data-archive-audit="${row.id}">حذف من العرض</button>`;
      return `<tr class="${archived ? 'admin-row-archived' : ''}"><td>${escapeHtml(row.workspaces?.name || '—')}</td><td>${escapeHtml(actionLabel)}</td><td>${formatDate(row.created_at)}</td><td>${escapeHtml(details)}</td><td>${archived ? '<span class="sub-status sub-closed">مؤرشف</span>' : '<span class="sub-status sub-active">ظاهر</span>'}</td><td>${control}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="empty-state">لا توجد سجلات مطابقة للفلاتر.</div>';
  }

  async function fetchAllRows(queryFactory, pageSize = 500, maxRows = 20000) {
    const rows = [];
    for (let offset = 0; offset < maxRows; offset += pageSize) {
      const { data, error } = await queryFactory().range(offset, offset + pageSize - 1);
      if (error) throw error;
      const page = Array.isArray(data) ? data : [];
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
    throw new Error(`نتائج الإدارة تجاوزت حد العرض الآمن (${maxRows.toLocaleString('en-US')}). استخدم فلاتر أضيق أو ارفع الحد بعد اختبار الأداء.`);
  }

  async function loadAdminPanel() {
    $('adminPanel').classList.remove('hidden');
    const [requests, adminWorkspaces, adminSubscriptions, plansResult, adminAuditRows, adminSites] = await Promise.all([
      fetchAllRows(() => client.from('subscription_requests').select('id,workspace_id,plan_id,requested_by,contact_phone,status,created_at,payment_reference,request_type,workspaces(name,owner_user_id),plans(name,code)').eq('status', 'pending').order('created_at', { ascending: true })),
      fetchAllRows(() => client.from('workspaces').select('id,name,slug,status,created_at,owner_user_id').order('created_at', { ascending: false })),
      fetchAllRows(() => client.from('subscriptions').select('id,workspace_id,plan_id,status,starts_at,ends_at,admin_notes,limits_override,features_override,created_at,workspaces(name,slug),plan:plans(id,name,code,max_sites,max_members,max_monthly_events,replay_enabled,google_ads_enabled,ai_enabled)').order('created_at', { ascending: false })),
      client.from('plans').select('id,code,name,max_sites,max_members,max_monthly_events,replay_enabled,google_ads_enabled,ai_enabled,is_active,is_public').order('sort_order'),
      fetchAllRows(() => client.from('subscription_admin_audit').select('id,subscription_id,workspace_id,action,old_values,new_values,changed_by,created_at,archived_at,workspaces(name)').order('created_at', { ascending: false })),
      fetchAllRows(() => client.from('sites').select('id,workspace_id,name,domain,is_active,tracking_status').order('created_at', { ascending: false }))
    ]);
    if (plansResult.error) throw plansResult.error;
    state.adminWorkspaces = adminWorkspaces;
    state.adminSites = adminSites;
    state.adminSubscriptions = adminSubscriptions;
    state.adminPlans = plansResult.data || [];
    state.adminAuditRows = adminAuditRows;
    const activeCount = state.adminSubscriptions.filter((sub) => sub.status === 'active' && (!sub.ends_at || new Date(sub.ends_at).getTime() > Date.now()) && new Date(sub.starts_at || 0).getTime() <= Date.now()).length;
    $('adminStats').innerHTML = `<div class="admin-stat"><span>كل مساحات العمل</span><strong>${state.adminWorkspaces.length}</strong></div><div class="admin-stat"><span>اشتراكات نشطة</span><strong>${activeCount}</strong></div><div class="admin-stat"><span>طلبات معلّقة</span><strong>${requests.length}</strong></div><div class="admin-stat admin-setting"><span>واتساب الدعم</span><strong>${state.supportWhatsapp ? '+' + state.supportWhatsapp : 'غير مضبوط'}</strong><button id="supportWhatsappBtn" class="table-btn" type="button">تعديل الرقم</button></div>`;
    $('pendingCount').textContent = `${requests.length} معلّق`;
    $('adminRequests').innerHTML = requests.length ? `<table class="data-table"><thead><tr><th>الشركة</th><th>نوع الطلب</th><th>الباقة المطلوبة</th><th>رقم التواصل</th><th>تاريخ الطلب</th><th>الإجراء</th></tr></thead><tbody>${requests.map((r) => `<tr><td>${escapeHtml(r.workspaces?.name || '—')}</td><td><span class="request-type-pill ${r.request_type === 'upgrade' ? 'upgrade' : 'new'}">${r.request_type === 'upgrade' ? 'ترقية باقة' : 'اشتراك جديد'}</span></td><td>${escapeHtml(r.plans?.name || r.plans?.code || '—')}</td><td>${escapeHtml(r.contact_phone || '—')}</td><td>${formatDate(r.created_at)}</td><td><div class="table-actions"><button class="table-btn" data-approve="${r.id}">${r.request_type === 'upgrade' ? 'اعتماد الترقية' : 'تفعيل'}</button><button class="table-btn reject" data-reject="${r.id}">رفض</button></div></td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">لا توجد طلبات اشتراك أو ترقية معلّقة.</div>';
    $('adminSubscriptions').innerHTML = state.adminSubscriptions.length ? `<table class="data-table"><thead><tr><th>العميل</th><th>الباقة</th><th>الحالة</th><th>تاريخ البداية</th><th>تاريخ الانتهاء</th><th>الحدود الخاصة</th><th>الإدارة</th></tr></thead><tbody>${state.adminSubscriptions.map((sub) => {
      const overrides = sub.limits_override || {};
      const overText = Object.keys(overrides).length ? Object.entries(overrides).map(([key,value]) => `${key}:${value}`).join(' · ') : 'حسب الباقة';
      return `<tr><td>${escapeHtml(sub.workspaces?.name || '—')}</td><td>${escapeHtml(sub.plan?.name || '—')}</td><td><span class="sub-status sub-${escapeHtml(sub.status)}">${escapeHtml(statusText(sub.status))}</span></td><td>${formatDate(sub.starts_at)}</td><td>${formatDate(sub.ends_at)}</td><td>${escapeHtml(overText)}</td><td><button class="table-btn" type="button" data-edit-subscription="${sub.id}">تعديل الاشتراك</button></td></tr>`;
    }).join('')}</tbody></table>` : '<div class="empty-state">لا توجد اشتراكات مسجلة حتى الآن.</div>';
    renderAdminWorkspaces();
    renderAdminAudit();
    const adsRequestHost = $('adminGoogleAdsChangeRequests');
    if (adsRequestHost) {
      try {
        const rows = await fetchAllRows(() => client.from('google_ads_account_change_requests')
          .select('id,workspace_id,site_id,current_customer_id,requested_customer_id,requested_customer_name,request_note,created_at,workspaces(name),sites(name,domain)')
          .eq('status', 'pending').order('created_at', { ascending: true }));
        adsRequestHost.innerHTML = rows.length ? `<table class="data-table"><thead><tr><th>العميل / الموقع</th><th>الحساب الحالي</th><th>الحساب المطلوب</th><th>ملاحظة العميل</th><th>تاريخ الطلب</th><th>الإجراء</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${escapeHtml(row.workspaces?.name || '—')}<small class="table-subtext">${escapeHtml(row.sites?.name || row.sites?.domain || '—')}</small></td><td><span dir="ltr" class="ads-customer-id">${escapeHtml(row.current_customer_id || 'لا يوجد')}</span></td><td><span dir="ltr" class="ads-customer-id">${escapeHtml(row.requested_customer_id)}</span><small class="table-subtext">${escapeHtml(row.requested_customer_name || '')}</small></td><td>${escapeHtml(row.request_note || '—')}</td><td>${formatDate(row.created_at)}</td><td><div class="table-actions"><button class="table-btn primary" type="button" data-review-ads-change="${row.id}" data-approve-ads-change="true">موافقة</button><button class="table-btn reject" type="button" data-review-ads-change="${row.id}" data-approve-ads-change="false">رفض</button></div></td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">لا توجد طلبات تغيير حساب Google Ads معلّقة.</div>';
      } catch (error) {
        adsRequestHost.innerHTML = `<div class="empty-state">تعذر تحميل الطلبات: ${escapeHtml(friendlyError(error))}. تأكد من صلاحية قراءة طلبات تغيير حساب Google Ads.</div>`;
      }
    }
  }

  async function setAdminSiteActive(siteId, nextActive) {
    const site = state.adminSites.find((row) => row.id === siteId);
    if (!site || typeof nextActive !== 'boolean' || site.is_active === nextActive) return;
    const action = nextActive ? 'تفعيل' : 'إيقاف';
    const label = site.name || site.domain;
    if (!window.confirm(`${action} موقع «${label}»؟ ${nextActive ? 'سيعود استقبال الزيارات بعد تحقق النطاق ومفتاح التتبع.' : 'سيتوقف استقبال الزيارات الجديدة، وستبقى البيانات التاريخية محفوظة.'}`)) return;
    const { error } = await client.from('sites').update({ is_active: nextActive }).eq('id', siteId).eq('workspace_id', site.workspace_id);
    if (error) throw error;
    toast(nextActive ? 'تم تفعيل الموقع.' : 'تم إيقاف الموقع دون حذف بياناته.');
    await loadAdminPanel();
  }

  async function setWorkspaceStatus(workspaceId, status) {
    const workspace = state.adminWorkspaces.find((row) => row.id === workspaceId);
    if (!workspace) return;
    const isClose = status === 'closed';
    const message = isClose
      ? `أرشفة مساحة العمل «${workspace.name}»؟ سيتم منع تسجيل دخولها واستخدام مواقعها، لكن بياناتها التاريخية لن تُحذف.`
      : `استعادة مساحة العمل «${workspace.name}»؟`;
    if (!window.confirm(message)) return;
    const { error } = await client.rpc('admin_set_workspace_status', { p_workspace_id: workspaceId, p_status: status });
    if (error) throw error;
    toast(isClose ? 'تمت أرشفة مساحة العمل دون حذف بياناتها.' : 'تمت استعادة مساحة العمل.');
    await loadAdminPanel();
  }

  async function setFilteredWorkspacesStatus(status) {
    const query = ($('workspaceAdminSearch').value || '').trim().toLowerCase();
    const filterStatus = $('workspaceAdminStatus').value || 'all';
    const from = $('workspaceAdminFrom').value || '';
    const to = $('workspaceAdminTo').value || '';
    const filtered = state.adminWorkspaces.filter((w) => {
      const text = `${w.name || ''} ${w.slug || ''} ${w.id || ''}`.toLowerCase();
      return (!query || text.includes(query)) && (filterStatus === 'all' || w.status === filterStatus)
        && (!from && !to || inAdminDateRange(w.created_at, from, to));
    });
    const ids = filtered.filter((row) => status === 'closed' ? row.status !== 'closed' : row.status === 'closed').map((row) => row.id);
    if (!ids.length) return;
    const action = status === 'closed' ? 'أرشفة' : 'استعادة';
    if (!window.confirm(`${action} ${ids.length} مساحة عمل من النتائج الحالية؟ ${status === 'closed' ? 'لن تُحذف بياناتها، ولن يمكن إغلاق مساحة لديها اشتراك نشط أو طلب معلق.' : ''}`)) return;
    const { data, error } = await client.rpc('admin_set_workspaces_status', { p_workspace_ids: ids, p_status: status });
    if (error) throw error;
    toast(`تمت ${action} ${Number(data || 0)} مساحة عمل.`);
    await loadAdminPanel();
  }

  async function archiveAuditRows(ids) {
    const uniqueIds = [...new Set((ids || []).filter(Boolean))];
    if (!uniqueIds.length) return;
    if (!window.confirm(`سيتم إخفاء ${uniqueIds.length} سجل من سجل التعديلات. يمكن استعادتها لاحقًا. متابعة؟`)) return;
    const { error } = await client.rpc('admin_archive_subscription_audit', { p_audit_ids: uniqueIds, p_archive_all: false });
    if (error) throw error;
    toast(`تمت أرشفة ${uniqueIds.length} سجل مع الاحتفاظ به في قاعدة البيانات.`);
    await loadAdminPanel();
  }

  async function archiveAllAuditRows() {
    const activeRows = state.adminAuditRows.filter((row) => !row.archived_at);
    if (!activeRows.length) return;
    const phrase = window.prompt('سيتم أرشفة كل سجلات التدقيق النشطة في قاعدة البيانات، بما فيها السجلات الأقدم من المعروض. لن تُحذف نهائيًا ويمكن استعادتها فرديًا. اكتب ARCHIVE للتأكيد:');
    if (phrase !== 'ARCHIVE') return;
    const { error } = await client.rpc('admin_archive_subscription_audit', { p_audit_ids: null, p_archive_all: true });
    if (error) throw error;
    toast('تمت أرشفة كل سجلات التعديلات. البيانات محفوظة ويمكن استعادتها بسجل فردي.');
    await loadAdminPanel();
  }

  async function restoreAuditRow(id) {
    if (!window.confirm('استعادة هذا السجل إلى العرض؟')) return;
    const { error } = await client.rpc('admin_restore_subscription_audit', { p_audit_id: id });
    if (error) throw error;
    toast('تمت استعادة السجل.');
    await loadAdminPanel();
  }

  function toLocalDateTime(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  }

  function openSubscriptionEditor(subscriptionId) {
    const sub = state.adminSubscriptions.find((item) => item.id === subscriptionId);
    if (!sub) return;
    state.selectedSubscription = sub;
    $('editSubscriptionId').value = sub.id;
    $('editSubscriptionPlan').innerHTML = state.adminPlans.map((plan) => `<option value="${plan.id}">${escapeHtml(plan.name)} · ${escapeHtml(plan.code)}</option>`).join('');
    $('editSubscriptionPlan').value = sub.plan_id;
    $('editSubscriptionStatus').value = sub.status;
    $('editSubscriptionStart').value = toLocalDateTime(sub.starts_at);
    $('editSubscriptionEnd').value = toLocalDateTime(sub.ends_at);
    const limits = sub.limits_override || {};
    $('editMaxSites').value = limits.max_sites ?? '';
    $('editMaxMembers').value = limits.max_members ?? '';
    $('editMaxEvents').value = limits.max_monthly_events ?? '';
    const featureOverrides = sub.features_override || {};
    $('editReplay').value = Object.prototype.hasOwnProperty.call(featureOverrides, 'replay_enabled') ? String(featureOverrides.replay_enabled) : '';
    $('editGoogleAds').value = Object.prototype.hasOwnProperty.call(featureOverrides, 'google_ads_enabled') ? String(featureOverrides.google_ads_enabled) : '';
    $('editAi').value = Object.prototype.hasOwnProperty.call(featureOverrides, 'ai_enabled') ? String(featureOverrides.ai_enabled) : '';
    $('editSubscriptionNotes').value = sub.admin_notes || '';
    $('subscriptionEditDialog').showModal();
  }

  async function saveSubscriptionEdit(event) {
    event.preventDefault();
    const sub = state.selectedSubscription;
    if (!sub) return;
    const numberValue = (id) => $(id).value.trim() === '' ? null : Number($(id).value);
    const limits = {};
    const maxSites = numberValue('editMaxSites');
    const maxMembers = numberValue('editMaxMembers');
    const maxEvents = numberValue('editMaxEvents');
    if (maxSites !== null) limits.max_sites = maxSites;
    if (maxMembers !== null) limits.max_members = maxMembers;
    if (maxEvents !== null) limits.max_monthly_events = maxEvents;
    const features = {};
    [['editReplay','replay_enabled'],['editGoogleAds','google_ads_enabled'],['editAi','ai_enabled']].forEach(([id,key]) => {
      if ($(id).value !== '') features[key] = $(id).value === 'true';
    });
    const startValue = $('editSubscriptionStart').value;
    const endValue = $('editSubscriptionEnd').value;
    if (!startValue) { toast('حدد تاريخ بداية الاشتراك.'); return; }
    const startsAt = new Date(startValue);
    const endsAt = endValue ? new Date(endValue) : null;
    if (Number.isNaN(startsAt.getTime()) || (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt <= startsAt))) { toast('راجع تاريخ بداية ونهاية الاشتراك.'); return; }
    const saveButton = $('saveSubscriptionEditBtn');
    saveButton.disabled = true;
    try {
      const { error } = await client.rpc('admin_update_subscription', {
        p_subscription_id: sub.id,
        p_plan_id: $('editSubscriptionPlan').value,
        p_status: $('editSubscriptionStatus').value,
        p_starts_at: startsAt.toISOString(),
        p_ends_at: endsAt ? endsAt.toISOString() : null,
        p_limits_override: limits,
        p_features_override: features,
        p_admin_notes: $('editSubscriptionNotes').value.trim() || null
      });
      if (error) throw error;
      $('subscriptionEditDialog').close();
      state.selectedSubscription = null;
      toast('تم تحديث الاشتراك وحفظ سجل التعديل.');
      await Promise.all([loadAdminPanel(), loadWorkspaceData()]);
    } catch (error) { toast(friendlyError(error)); }
    finally { saveButton.disabled = false; }
  }

  function showSiteCredentials(result) {
    const domain = result.domain || '';
    $('siteSetupTitle').textContent = `تم تجهيز ${result.site_name || domain}`;
    $('siteSetupDomain').textContent = domain;
    $('siteSetupCode').value = `<script async src="${NEXORA_TRACKER_BASE}/nexora/assets/js/tracker.js?v=20270102-multitenant-v3" data-site-key="${result.site_key}"></script>`;
    $('siteSetupDialog').showModal();
  }

  async function createSite(event) {
    event.preventDefault();
    const rawDomain = $('newSiteDomain').value.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/:443$/, '');
    if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(rawDomain)) { toast('اكتب دومينًا صحيحًا مثل example.com أو project.vercel.app.'); return; }
    $('newSiteDomain').value = rawDomain;
    const button = $('createSiteBtn');
    button.disabled = true;
    try {
      const { data, error } = await client.rpc('create_workspace_site_secure', {
        p_workspace_id: state.workspace.workspace_id,
        p_name: $('newSiteName').value.trim(),
        p_domain: $('newSiteDomain').value.trim()
      });
      if (error) throw error;
      $('siteCreateDialog').close();
      showSiteCredentials(data);
      await loadWorkspaceData();
    } catch (error) { toast(friendlyError(error)); }
    finally { button.disabled = false; }
  }

  async function rotateSiteKey(siteId) {
    const site = state.sites.find((item) => item.id === siteId);
    if (!site) return;
    if (!window.confirm(`إصدار مفتاح جديد للموقع ${site.domain}؟ المفتاح القديم سيتوقف فورًا.`)) return;
    const { data, error } = await client.rpc('rotate_workspace_site_key', { p_site_id: siteId });
    if (error) throw error;
    data.site_name = site.name;
    showSiteCredentials(data);
    await loadWorkspaceData();
  }

  async function verifySite(siteId) {
    const site = state.sites.find((item) => item.id === siteId);
    await loadWorkspaceData();
    const refreshed = state.sites.find((item) => item.id === siteId);
    if (refreshed?.tracking_status === 'active') toast('الموقع متصل والتتبع نشط.');
    else toast(`لم يصل اتصال من ${site?.domain || 'الموقع'} بعد. افتح الموقع بعد تركيب الكود ثم حدّث الحالة.`);
  }

  async function copyFrom(id) {
    const field = $(id);
    field.focus(); field.select();
    try { await navigator.clipboard.writeText(field.value); toast('تم النسخ.'); }
    catch { toast('حدد النص وانسخه يدويًا.'); }
  }

  async function reviewGoogleAdsAccountChange(requestId, approve) {
    const note = window.prompt(approve ? 'ملاحظة الموافقة (اختياري):' : 'سبب رفض طلب تغيير الحساب (اختياري):', '') || '';
    const { error } = await client.rpc('admin_review_google_ads_account_change', {
      p_request_id: requestId,
      p_approve: !!approve,
      p_admin_note: note || null
    });
    if (error) throw error;
    toast(approve ? 'تم اعتماد حساب Google Ads الجديد للموقع.' : 'تم رفض طلب تغيير الحساب.');
    await loadAdminPanel();
  }

  async function approveRequest(requestId) {
    const daysRaw = window.prompt('مدة الاشتراك بالأيام:', '30');
    if (daysRaw === null) return;
    const days = Number(daysRaw);
    if (!Number.isInteger(days) || days < 1 || days > 3650) { toast('اكتب مدة صحيحة من يوم إلى 3650 يومًا.'); return; }
    const paymentReference = window.prompt('مرجع التحويل أو ملاحظة تأكيد الدفع (اختياري):', '') || '';
    const note = window.prompt('ملاحظة إدارية (اختياري):', '') || '';
    const { error } = await client.rpc('admin_approve_subscription_request', {
      p_request_id: requestId,
      p_duration_days: days,
      p_payment_reference: paymentReference || null,
      p_admin_note: note || null
    });
    if (error) throw error;
    toast('تم تفعيل الاشتراك وتسجيل تأكيد الدفع.');
    await Promise.all([loadAdminPanel(), loadWorkspaceData()]);
  }

  async function rejectRequest(requestId) {
    const note = window.prompt('سبب رفض الطلب (اختياري):', '') || '';
    const { error } = await client.rpc('admin_reject_subscription_request', { p_request_id: requestId, p_admin_note: note || null });
    if (error) throw error;
    toast('تم تحديث حالة الطلب.');
    await loadAdminPanel();
  }

  function subscribeAdminRequestNotifications() {
    if (!state.isPlatformAdmin || state.adminRequestsChannel) return;
    state.adminRequestsChannel = client.channel('nexora-admin-subscription-requests')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'subscription_requests' }, (payload) => {
        const type = payload.new?.request_type === 'upgrade' ? 'ترقية باقة' : 'اشتراك جديد';
        toast(`وصل طلب ${type} جديد إلى NEXORA.`);
        loadAdminPanel().catch((error) => console.warn('[NEXORA] Failed to refresh admin request list:', error));
      })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.warn('[NEXORA] Admin request notifications are unavailable:', status);
      });
  }

  async function enterApp(user) {
    if (state.entryPromise && state.entryUserId === user.id) return state.entryPromise;
    state.entryUserId = user.id;
    state.entryPromise = (async () => {
      const bootStartedAt = showPortalBoot();
      try {
      state.user = user;
      const welcomeName = $('welcomeName');
      if (welcomeName) welcomeName.textContent = user.user_metadata?.full_name || user.email?.split('@')[0] || 'بك';
      showApp();
      let hasWarning = false;

      // Resolve the platform role first so a missing customer workspace cannot hide Super Admin.
      try {
        const { data: adminValue, error: adminError } = await client.rpc('is_platform_admin');
        if (adminError) throw adminError;
        state.isPlatformAdmin = adminValue === true;
      } catch (error) {
        state.isPlatformAdmin = false;
        hasWarning = true;
        console.error('[NEXORA] Could not resolve platform-admin role:', error);
      }

      if (state.isPlatformAdmin) {
        const adminNotice = $('adminLoadNotice');
        if (adminNotice) adminNotice.classList.add('hidden');
        try {
          await loadAdminPanel();
          subscribeAdminRequestNotifications();
        } catch (error) {
          hasWarning = true;
          console.error('[NEXORA] Super Admin data could not be loaded:', error);
          showNotice('adminLoadNotice', `تعذر تحميل بيانات لوحة الإدارة: ${friendlyError(error)}. لم يتم تسجيل خروجك؛ راجع الاتصال وصلاحيات Supabase.`);
        }
      } else {
        $('adminPanel')?.classList.add('hidden');
      }

      // Load platform settings independently: Super Admin accounts may not have a customer workspace.
      const supportSettingsPromise = loadPlatformSettings().catch((error) => {
        hasWarning = true;
        state.supportWhatsapp = DEFAULT_SUPPORT_WHATSAPP;
        updateSupportWhatsappSummary();
        updateSupportWhatsappLink();
        console.warn('[NEXORA] Platform support settings could not be loaded; using the configured fallback.', error);
      });

      // Customer workspace data is loaded separately. Errors here no longer stop admin listeners or admin data.
      try {
        await loadWorkspace();
        const plansResult = await Promise.allSettled([loadPlans()]).then((results) => results[0]);
        if (plansResult.status === 'rejected') {
          hasWarning = true;
          console.error('[NEXORA] Plans could not be loaded:', plansResult.reason);
        }
        await loadWorkspaceData();
        document.querySelector('.workspace-switch')?.classList.remove('hidden');
        document.querySelector('.stats-grid')?.classList.remove('hidden');
        ['sitesPanel', 'integrationsPanel'].forEach((id) => $(id)?.classList.remove('hidden'));
        const workspaceNotice = $('workspaceNotice');
        if (workspaceNotice && !state.activePlan) {
          workspaceNotice.className = 'notice warning';
          workspaceNotice.classList.remove('hidden');
        } else if (workspaceNotice) workspaceNotice.classList.add('hidden');
      } catch (error) {
        hasWarning = true;
        console.error('[NEXORA] Customer workspace data could not be loaded:', error);
        showNotice('workspaceNotice', `تم تسجيل الدخول، لكن تعذر تحميل بيانات مساحة العمل: ${friendlyError(error)}. لوحة الإدارة تظل مستقلة عن هذا الجزء.`);
        if (!state.workspace) {
          document.querySelector('.workspace-switch')?.classList.add('hidden');
          document.querySelector('.stats-grid')?.classList.add('hidden');
          ['subscriptionPanel', 'sitesPanel', 'integrationsPanel'].forEach((id) => $(id)?.classList.add('hidden'));
        }
      }

      await supportSettingsPromise;
      setConnection(true, hasWarning ? 'متصل — يوجد تنبيه في بعض البيانات' : 'متصل بحسابك');
      const accessHint = new URLSearchParams(window.location.search).get('access');
      const accessMessages = {
        denied: 'لا تملك صلاحية فتح هذا الموقع، أو أن اشتراكه غير نشط.',
        site_required: 'افتح لوحة التحليلات من زر الموقع داخل NEXORA Portal.',
        site_unavailable: 'الموقع غير متاح حاليًا. راجع حالة الموقع أو تواصل مع الدعم.'
      };
      if (accessHint && accessMessages[accessHint]) {
        toast(accessMessages[accessHint]);
        const clean = new URL(window.location.href);
        clean.searchParams.delete('access');
        history.replaceState({}, document.title, clean.pathname + clean.search + clean.hash);
      }
      } finally {
        await hidePortalBoot(bootStartedAt);
      }
    })();
    try {
      await state.entryPromise;
    } finally {
      if (state.entryUserId === user.id) {
        state.entryPromise = null;
        state.entryUserId = null;
      }
    }
  }

  $('workspaceSelect')?.addEventListener('change', (event) => { void switchWorkspace(event.target.value); });

  bind('loginForm', 'submit', async (event) => {
    event.preventDefault(); setMessage('');
    const button = $('loginForm').querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email: $('loginEmail').value.trim(), password: $('loginPassword').value });
      if (error) throw error;
      await enterApp(data.user);
    } catch (error) { setMessage(friendlyError(error), true); }
    finally { button.disabled = false; }
  });

  bind('signupForm', 'submit', async (event) => {
    event.preventDefault(); setMessage('');
    const button = $('signupForm').querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const fullName = $('signupName').value.trim();
      const workspaceName = $('signupWorkspace').value.trim();
      const { data, error } = await client.auth.signUp({
        email: $('signupEmail').value.trim(),
        password: $('signupPassword').value,
        options: { data: { full_name: fullName, workspace_name: workspaceName }, emailRedirectTo: `${window.location.origin}${window.location.pathname}` }
      });
      if (error) throw error;
      if (data.session && data.user) {
        await enterApp(data.user);
      } else if (data.user) {
        // Keep email verification enabled when the Supabase project requires it.
        setMessage('تم إنشاء الحساب بنجاح. افتح رسالة التأكيد في بريدك الإلكتروني، ثم ارجع إلى NEXORA وسجّل الدخول. راجع مجلد الرسائل غير المرغوب فيها إذا لم تجد الرسالة.', false);
      } else {
        setMessage('لم يؤكد Supabase إنشاء الحساب. راجع البيانات وحاول مرة أخرى.', true);
      }
    } catch (error) { setMessage(friendlyError(error), true); }
    finally { button.disabled = false; }
  });

  bind('recoveryForm', 'submit', async (event) => {
    event.preventDefault();
    const button = $('recoveryForm').querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const { error } = await client.auth.updateUser({ password: $('recoveryPassword').value });
      if (error) throw error;
      setMessage('تم تحديث كلمة المرور بنجاح. سجّل الدخول بكلمة المرور الجديدة.');
      await client.auth.signOut();
      state.user = null;
      showAuth('login');
    } catch (error) { setMessage(friendlyError(error), true); }
    finally { button.disabled = false; }
  });

  bind('resetPasswordBtn', 'click', async () => {
    const email = $('loginEmail').value.trim();
    if (!email) { toast('اكتب بريدك الإلكتروني أولًا.'); return; }
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${window.location.pathname}` });
    if (error) toast(friendlyError(error)); else toast('تم إرسال رابط استعادة كلمة المرور إلى بريدك.');
  });

  document.querySelectorAll('[data-auth-tab]').forEach((button) => button.addEventListener('click', () => switchAuthTab(button.dataset.authTab)));
  bind('signOutBtn', 'click', async () => {
    if (state.adminRequestsChannel) {
      await client.removeChannel(state.adminRequestsChannel).catch(() => {});
      state.adminRequestsChannel = null;
    }
    await client.auth.signOut();
    state.user = null;
    showAuth('login');
    setConnection(true, 'تم تسجيل الخروج');
  });
  bind('planGrid', 'click', async (event) => {
    const button = event.target.closest('[data-plan-code]'); if (!button) return;
    button.disabled = true;
    try { await requestPlan(button.dataset.planCode); } catch (error) { toast(friendlyError(error)); }
    finally { button.disabled = false; }
  });
  bind('upgradePlanBtn', 'click', openUpgradePlans);
  bind('closeUpgradePlansBtn', 'click', () => {
    $('upgradePlansPanel')?.classList.add('hidden');
    $('upgradePlanBtn')?.setAttribute('aria-expanded', 'false');
  });
  bind('upgradePlanGrid', 'click', async (event) => {
    const button = event.target.closest('[data-request-upgrade]');
    if (!button) return;
    try { await submitUpgradeRequest(button.dataset.requestUpgrade, button); }
    catch (error) { toast(friendlyError(error)); }
  });
  bind('adminGoogleAdsChangeRequests', 'click', async (event) => {
    const button = event.target.closest('[data-review-ads-change]');
    if (!button) return;
    button.disabled = true;
    try { await reviewGoogleAdsAccountChange(button.dataset.reviewAdsChange, button.dataset.approveAdsChange === 'true'); }
    catch (error) { toast(friendlyError(error)); button.disabled = false; }
  });

  bind('adminStats', 'click', async (event) => {
    if (!event.target.closest('#supportWhatsappBtn')) return;
    try { await saveSupportWhatsapp(); await loadAdminPanel(); } catch (error) { toast(friendlyError(error)); }
  });
  bind('adminSubscriptions', 'click', (event) => {
    const edit = event.target.closest('[data-edit-subscription]');
    if (edit) openSubscriptionEditor(edit.dataset.editSubscription);
  });
  bind('adminWorkspaces', 'click', async (event) => {
    const siteButton = event.target.closest('[data-admin-site-status]');
    if (siteButton) {
      siteButton.disabled = true;
      try { await setAdminSiteActive(siteButton.dataset.adminSiteStatus, siteButton.dataset.nextActive === 'true'); }
      catch (error) { toast(friendlyError(error)); siteButton.disabled = false; }
      return;
    }
    const button = event.target.closest('[data-workspace-status]');
    if (!button) return;
    try { await setWorkspaceStatus(button.dataset.workspaceId, button.dataset.workspaceStatus); }
    catch (error) { toast(friendlyError(error)); }
  });
  bind('adminSubscriptionAudit', 'click', async (event) => {
    const archive = event.target.closest('[data-archive-audit]');
    const restore = event.target.closest('[data-restore-audit]');
    try {
      if (archive) await archiveAuditRows([archive.dataset.archiveAudit]);
      if (restore) await restoreAuditRow(restore.dataset.restoreAudit);
    } catch (error) { toast(friendlyError(error)); }
  });
  document.querySelectorAll('.admin-filter-toggle').forEach((button) => {
    button.addEventListener('click', () => {
      const bar = button.closest('.admin-filterbar');
      if (!bar) return;
      const expanded = bar.classList.toggle('is-expanded');
      bar.classList.toggle('is-collapsed', !expanded);
      button.setAttribute('aria-expanded', String(expanded));
    });
  });
  ['workspaceAdminSearch','workspaceAdminStatus','workspaceAdminFrom','workspaceAdminTo'].forEach((id) => bind(id, id === 'workspaceAdminSearch' ? 'input' : 'change', renderAdminWorkspaces));
  bind('clearWorkspaceAdminFilters', 'click', () => {
    $('workspaceAdminSearch').value = ''; $('workspaceAdminStatus').value = 'all'; $('workspaceAdminFrom').value = ''; $('workspaceAdminTo').value = ''; $('workspaceAdminFrom').dispatchEvent(new Event('change',{bubbles:true})); $('workspaceAdminTo').dispatchEvent(new Event('change',{bubbles:true})); renderAdminWorkspaces();
  });
  bind('archiveFilteredWorkspacesBtn', 'click', async () => { try { await setFilteredWorkspacesStatus('closed'); } catch (error) { toast(friendlyError(error)); } });
  bind('restoreFilteredWorkspacesBtn', 'click', async () => { try { await setFilteredWorkspacesStatus('active'); } catch (error) { toast(friendlyError(error)); } });
  ['auditAdminSearch','auditAdminAction','auditAdminFrom','auditAdminTo','auditAdminIncludeArchived'].forEach((id) => bind(id, id === 'auditAdminSearch' ? 'input' : 'change', renderAdminAudit));
  bind('clearAuditAdminFilters', 'click', () => {
    $('auditAdminSearch').value = ''; $('auditAdminAction').value = 'all'; $('auditAdminFrom').value = ''; $('auditAdminTo').value = ''; $('auditAdminFrom').dispatchEvent(new Event('change',{bubbles:true})); $('auditAdminTo').dispatchEvent(new Event('change',{bubbles:true})); $('auditAdminIncludeArchived').checked = false; renderAdminAudit();
  });
  bind('archiveFilteredAuditBtn', 'click', async () => {
    const query = ($('auditAdminSearch').value || '').trim().toLowerCase();
    const action = $('auditAdminAction').value || 'all';
    const from = $('auditAdminFrom').value || '';
    const to = $('auditAdminTo').value || '';
    const includeArchived = $('auditAdminIncludeArchived').checked;
    const ids = state.adminAuditRows.filter((row) => {
      const text = `${row.workspaces?.name || ''} ${row.action || ''} ${row.id || ''} ${row.subscription_id || ''}`.toLowerCase();
      return (!query || text.includes(query)) && (action === 'all' || row.action === action)
        && (includeArchived || !row.archived_at) && (!from && !to || inAdminDateRange(row.created_at, from, to)) && !row.archived_at;
    }).map((row) => row.id);
    try { await archiveAuditRows(ids); } catch (error) { toast(friendlyError(error)); }
  });
  bind('archiveAllAuditBtn', 'click', async () => {
    try { await archiveAllAuditRows(); } catch (error) { toast(friendlyError(error)); }
  });
  bind('subscriptionEditForm', 'submit', saveSubscriptionEdit);
  bind('closeSubscriptionEditBtn', 'click', () => $('subscriptionEditDialog').close());
  bind('closeSubscriptionEditBtn2', 'click', () => $('subscriptionEditDialog').close());
  bind('siteCreateForm', 'submit', createSite);
  bind('closeSiteCreateBtn', 'click', () => $('siteCreateDialog').close());
  bind('closeSiteCreateBtn2', 'click', () => $('siteCreateDialog').close());
  bind('closeSiteSetupBtn', 'click', () => $('siteSetupDialog').close());
  bind('closeSiteSetupBtn2', 'click', () => $('siteSetupDialog').close());
  bind('copySiteSetupCodeBtn', 'click', () => copyFrom('siteSetupCode'));
  bind('sitesList', 'click', async (event) => {
    const openDashboard = event.target.closest('[data-open-site-dashboard]');
    const rename = event.target.closest('[data-rename-site]');
    const rotate = event.target.closest('[data-rotate-site-key]');
    const verify = event.target.closest('[data-verify-site]');
    try {
      if (openDashboard) {
        const site = state.sites.find((item) => item.id === openDashboard.dataset.openSiteDashboard);
        if (!site || !state.activePlan || !site.is_active) { toast('لوحة التحليلات تحتاج اشتراكًا نشطًا وموقعًا فعالًا.'); return; }
        const destination = new URL('dashboard.html', window.location.href);
        destination.searchParams.set('site_id', site.id);
        destination.searchParams.set('v', '20261231-responsive-filters-v8');
        destination.hash = 'overview';
        window.location.assign(destination.toString());
        return;
      }
      if (rename) { await renameSite(rename.dataset.renameSite); return; }
      if (rotate) await rotateSiteKey(rotate.dataset.rotateSiteKey);
      if (verify) await verifySite(verify.dataset.verifySite);
    } catch (error) { toast(friendlyError(error)); }
  });
  bind('addSiteBtn', 'click', () => {
    if (!state.activePlan) { toast('فعّل اشتراكك أولًا لإضافة موقع.'); return; }
    if (!['owner','admin'].includes(state.role)) { toast('إضافة المواقع متاحة لمالك المساحة والمدير فقط.'); return; }
    $('siteCreateForm').reset();
    $('siteCreateDialog').showModal();
  });
  bind('adminRequests', 'click', async (event) => {
    const approve = event.target.closest('[data-approve]');
    const reject = event.target.closest('[data-reject]');
    try {
      if (approve) await approveRequest(approve.dataset.approve);
      if (reject) await rejectRequest(reject.dataset.reject);
    } catch (error) { toast(friendlyError(error)); }
  });

  const yearElement = $('currentYear');
  if (yearElement) yearElement.textContent = new Date().getFullYear();
  setConnection(false, 'جارٍ الاتصال');
  if (window.location.hash.includes('type=recovery')) showRecovery();
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    if (window.location.hash.includes('type=recovery')) { showRecovery(); setConnection(true, 'رابط استعادة كلمة المرور'); return; }
    if (data.session?.user) return enterApp(data.session.user);
    showAuth(); setConnection(true, 'جاهز لتسجيل الدخول');
  }).catch((error) => { console.error(error); showAuth(); setConnection(false, 'تعذر الاتصال'); setMessage('تعذر الاتصال بخدمة تسجيل الدخول. أعد تحميل الصفحة أو تحقق من إعدادات Supabase.', true); });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { showRecovery(); return; }
    if (session?.user && !state.user) enterApp(session.user);
    else if (!session?.user && state.user) { state.user = null; showAuth(); }
  });
})();
