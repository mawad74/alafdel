(() => {
  'use strict';

  // Browser-safe Supabase configuration. Never put a Supabase secret/service-role key here.
  const SUPABASE_URL = 'https://pdyrubccrwjgybhjdtzn.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_xzD3ZUaJ5Z_GKi1ukMZA1g_TeLynxAC';
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  const $ = (id) => document.getElementById(id);
  const state = { user: null, workspace: null, role: null, isPlatformAdmin: false, plans: [], activePlan: null, sites: [], requests: [], memberCount: 1 };
  state.supportWhatsapp = '';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  }
  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => el.classList.remove('show'), 3200);
  }
  function setMessage(message, isError = false) {
    const el = $('authMessage');
    el.textContent = message;
    el.classList.toggle('hidden', !message);
    el.classList.toggle('error', isError);
  }
  function setConnection(online, label) {
    const el = $('connectionStatus');
    el.classList.toggle('online', !!online);
    el.innerHTML = `<i></i>${escapeHtml(label)}`;
  }
  function showAuth(tab = 'login') {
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
    return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium' }).format(date);
  }
  function statusText(status) {
    return ({ active:'نشط', pending:'قيد المراجعة', past_due:'متأخر', cancelled:'ملغي', expired:'منتهي', rejected:'مرفوض', approved:'تمت الموافقة' })[status] || status || '—';
  }
  function friendlyError(error) {
    const message = String(error?.message || error || 'حدث خطأ غير متوقع');
    if (/already has an active subscription/i.test(message)) return 'مساحة العمل لديها اشتراك نشط بالفعل.';
    if (/already a pending subscription request/i.test(message)) return 'لديك طلب اشتراك قيد المراجعة بالفعل.';
    if (/active subscription is required/i.test(message)) return 'لازم يكون عندك اشتراك نشط قبل إضافة موقع.';
    if (/website limit has been reached/i.test(message)) return 'وصلت للحد الأقصى لعدد المواقع في باقتك.';
    if (/Invalid login credentials/i.test(message)) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    if (/Email not confirmed/i.test(message)) return 'أكد بريدك الإلكتروني أولًا ثم سجّل الدخول.';
    if (/duplicate key|already exists/i.test(message)) return 'هذا السجل موجود بالفعل.';
    return message;
  }

  async function loadWorkspace() {
    const { data, error } = await client.rpc('get_my_workspaces');
    if (error) throw error;
    if (!Array.isArray(data) || data.length === 0) throw new Error('لم يتم العثور على مساحة عمل لحسابك. تواصل مع إدارة NEXORA.');
    // Initial release supports one workspace per customer account. Membership model already supports multiple.
    state.workspace = data[0];
    state.role = data[0].member_role;
    $('workspaceName').textContent = data[0].workspace_name;
    $('workspaceRole').textContent = ({ owner:'مالك المساحة', admin:'مدير', analyst:'محلل', viewer:'مشاهد' })[state.role] || state.role;
  }

  async function loadPlatformSettings() {
    const { data, error } = await client.from('platform_settings').select('setting_value').eq('setting_key', 'support_whatsapp').maybeSingle();
    if (error) throw error;
    state.supportWhatsapp = String(data?.setting_value || '').replace(/[^0-9]/g, '');
  }

  async function saveSupportWhatsapp() {
    const current = state.supportWhatsapp || '';
    const entered = window.prompt('رقم واتساب دعم NEXORA بالصيغة الدولية، أرقام فقط (مثال: 9665XXXXXXXX):', current);
    if (entered === null) return;
    const phone = entered.replace(/[^0-9]/g, '');
    if (phone && (phone.length < 8 || phone.length > 15)) { toast('رقم واتساب غير صحيح.'); return; }
    const { error } = await client.from('platform_settings').upsert({ setting_key: 'support_whatsapp', setting_value: phone || null, updated_by: state.user.id, updated_at: new Date().toISOString() }, { onConflict: 'setting_key' });
    if (error) throw error;
    state.supportWhatsapp = phone;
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
      client.from('subscriptions').select('id,plan_id,status,starts_at,ends_at,created_at,plan:plans(id,code,name,max_sites,max_members,max_monthly_events,replay_enabled,google_ads_enabled,ai_enabled,features)').eq('workspace_id', wid).order('created_at', { ascending: false }).limit(5),
      client.from('sites').select('id,name,domain,is_active,tracking_status,created_at').eq('workspace_id', wid).order('created_at', { ascending: false }),
      client.from('subscription_requests').select('id,plan_id,status,created_at,contact_phone,admin_note').eq('workspace_id', wid).order('created_at', { ascending: false }).limit(5),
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

  function renderWorkspace() {
    const plan = state.activePlan?.plan;
    const active = !!state.activePlan;
    $('subscriptionStatus').textContent = active ? 'نشط' : 'غير مشترك';
    $('subscriptionStatus').style.color = active ? 'var(--green)' : 'var(--gold)';
    $('subscriptionDates').textContent = active ? `ينتهي: ${formatDate(state.activePlan.ends_at)}` : 'اختر باقة لبدء الاستخدام';
    $('siteUsage').textContent = `${state.sites.length} / ${active ? (plan?.max_sites ?? '—') : 0}`;
    $('memberUsage').textContent = `${state.memberCount}${active && plan?.max_members ? ` / ${plan.max_members}` : ''}`;
    $('subscriptionPanel').classList.toggle('hidden', active);
    $('sitesPanel').classList.remove('hidden');
    $('integrationsPanel').classList.toggle('hidden', !active);
    $('workspaceNotice').classList.toggle('hidden', active);
    if (!active) {
      $('workspaceNotice').className = 'notice warning';
      $('workspaceNotice').textContent = 'حسابك جاهز، لكن لا يوجد اشتراك نشط حتى الآن. اختر الباقة المناسبة وأرسل طلبك عبر واتساب. لن تتمكن من إضافة مواقع قبل تفعيل الاشتراك.';
    }
    $('sitesList').innerHTML = state.sites.length ? state.sites.map((site) => `
      <article class="site-row"><div class="site-info"><span class="site-symbol">⌘</span><div><strong>${escapeHtml(site.name)}</strong><small>${escapeHtml(site.domain)}</small></div></div><span class="site-status ${site.tracking_status === 'active' ? '' : 'pending'}">${site.tracking_status === 'active' ? 'مسجل' : 'بانتظار إعداد التتبع'}</span></article>`).join('') : '<div class="empty-state">لا توجد مواقع مضافة حتى الآن. بعد تفعيل الاشتراك وإطلاق محرك التتبع، ستقدر تضيف أول موقع من هنا.</div>';
    renderRequestStatus();
    renderPlans();
  }

  function renderRequestStatus() {
    const el = $('requestStatus');
    const request = state.requests[0];
    if (!request) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const message = `آخر طلب: ${request.plan?.name || 'باقة'} — ${statusText(request.status)} — ${formatDate(request.created_at)}${request.admin_note ? ` — ملاحظة الإدارة: ${request.admin_note}` : ''}`;
    el.textContent = message;
  }

  async function requestPlan(code) {
    if (!state.workspace || state.activePlan || state.requests.some((request) => request.status === 'pending')) return;
    const plan = state.plans.find((item) => item.code === code);
    if (!plan) return;
    const phone = window.prompt('اكتب رقم واتساب للتواصل معك (اختياري):', '');
    if (phone === null) return;
    const note = window.prompt('ملاحظة إضافية (اختياري):', '') || '';
    // Open a blank tab during the original click so popup blockers do not swallow the later WhatsApp redirect.
    const whatsappWindow = state.supportWhatsapp ? window.open('about:blank', '_blank') : null;
    if (whatsappWindow) whatsappWindow.opener = null;
    try {
      const { data: requestId, error } = await client.rpc('request_workspace_plan', {
        p_workspace_id: state.workspace.workspace_id,
        p_plan_code: code,
        p_contact_phone: phone || null,
        p_customer_note: note || null
      });
      if (error) throw error;
      const msg = `مرحبًا NEXORA، أريد الاشتراك في باقة ${plan.name}.\nالشركة: ${state.workspace.workspace_name}\nرقم الطلب: ${requestId}\nالبريد: ${state.user.email}\nرقم التواصل: ${phone || 'سأرسله لاحقًا'}`;
      try { await navigator.clipboard.writeText(msg); } catch { /* clipboard may be unavailable on HTTP */ }
      if (state.supportWhatsapp) {
        const waUrl = `https://wa.me/${state.supportWhatsapp}?text=${encodeURIComponent(msg)}`;
        if (whatsappWindow) whatsappWindow.location.href = waUrl;
        else window.prompt('تم حفظ طلب الاشتراك. افتح رابط واتساب التالي لإرسال الطلب:', waUrl);
      } else {
        window.prompt('تم حفظ طلب الاشتراك. رقم واتساب الدعم لم يتم ضبطه بعد. انسخ الرسالة التالية وأرسلها يدويًا:', msg);
      }
      toast('تم حفظ طلب الاشتراك لإدارة NEXORA');
      await loadWorkspaceData();
    } catch (error) {
      if (whatsappWindow) whatsappWindow.close();
      throw error;
    }
  }

  async function loadAdminPanel() {
    $('adminPanel').classList.remove('hidden');
    const [requestResult, workspaceResult, subscriptionResult] = await Promise.all([
      client.from('subscription_requests').select('id,workspace_id,plan_id,requested_by,contact_phone,status,created_at,payment_reference,workspaces(name,owner_user_id),plans(name,code)').eq('status', 'pending').order('created_at', { ascending: true }),
      client.from('workspaces').select('id,name,slug,status,created_at,owner_user_id').order('created_at', { ascending: false }).limit(500),
      client.from('subscriptions').select('id,workspace_id,status,ends_at').eq('status', 'active')
    ]);
    if (requestResult.error) throw requestResult.error;
    if (workspaceResult.error) throw workspaceResult.error;
    if (subscriptionResult.error) throw subscriptionResult.error;
    const requests = requestResult.data || [];
    const workspaces = workspaceResult.data || [];
    const activeCount = (subscriptionResult.data || []).filter((s) => !s.ends_at || new Date(s.ends_at).getTime() > Date.now()).length;
    $('adminStats').innerHTML = `<div class="admin-stat"><span>كل مساحات العمل</span><strong>${workspaces.length}</strong></div><div class="admin-stat"><span>اشتراكات نشطة</span><strong>${activeCount}</strong></div><div class="admin-stat"><span>طلبات معلّقة</span><strong>${requests.length}</strong></div><div class="admin-stat admin-setting"><span>واتساب الدعم</span><strong>${state.supportWhatsapp ? '+' + state.supportWhatsapp : 'غير مضبوط'}</strong><button id="supportWhatsappBtn" class="table-btn" type="button">إعداد الرقم</button></div>`;
    $('pendingCount').textContent = `${requests.length} معلّق`;
    $('adminRequests').innerHTML = requests.length ? `<table class="data-table"><thead><tr><th>الشركة</th><th>الباقة</th><th>رقم التواصل</th><th>تاريخ الطلب</th><th>الإجراء</th></tr></thead><tbody>${requests.map((r) => `<tr><td>${escapeHtml(r.workspaces?.name || '—')}</td><td>${escapeHtml(r.plans?.name || r.plans?.code || '—')}</td><td>${escapeHtml(r.contact_phone || '—')}</td><td>${formatDate(r.created_at)}</td><td><div class="table-actions"><button class="table-btn" data-approve="${r.id}">تفعيل</button><button class="table-btn reject" data-reject="${r.id}">رفض</button></div></td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">لا توجد طلبات اشتراك معلّقة.</div>';
    $('adminWorkspaces').innerHTML = workspaces.length ? `<table class="data-table"><thead><tr><th>اسم مساحة العمل</th><th>الرابط المختصر</th><th>الحالة</th><th>تاريخ الإنشاء</th></tr></thead><tbody>${workspaces.map((w) => `<tr><td>${escapeHtml(w.name)}</td><td>${escapeHtml(w.slug)}</td><td>${escapeHtml(w.status)}</td><td>${formatDate(w.created_at)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-state">لا توجد مساحات عمل.</div>';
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

  async function enterApp(user) {
    state.user = user;
    $('welcomeName').textContent = user.user_metadata?.full_name || user.email?.split('@')[0] || 'بك';
    showApp();
    try {
      await loadWorkspace();
      await loadPlans();
      await loadPlatformSettings();
      await loadWorkspaceData();
      const { data: adminValue, error: adminError } = await client.rpc('is_platform_admin');
      if (adminError) throw adminError;
      state.isPlatformAdmin = adminValue === true;
      if (state.isPlatformAdmin) await loadAdminPanel();
      else $('adminPanel').classList.add('hidden');
      setConnection(true, 'متصل بحسابك');
    } catch (error) {
      console.error(error);
      $('workspaceNotice').classList.remove('hidden');
      $('workspaceNotice').className = 'notice warning';
      $('workspaceNotice').textContent = friendlyError(error) + ' لو الحساب جديد، تأكد أن Migration NEXORA تم تنفيذها في Supabase.';
      toast(friendlyError(error));
    }
  }

  $('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault(); setMessage('');
    const button = $('loginForm').querySelector('button[type="submit"]'); button.disabled = true;
    try {
      const { data, error } = await client.auth.signInWithPassword({ email: $('loginEmail').value.trim(), password: $('loginPassword').value });
      if (error) throw error;
      await enterApp(data.user);
    } catch (error) { setMessage(friendlyError(error), true); }
    finally { button.disabled = false; }
  });

  $('signupForm').addEventListener('submit', async (event) => {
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
      if (data.session && data.user) await enterApp(data.user);
      else setMessage('تم إنشاء الحساب. افتح رسالة تأكيد البريد الإلكتروني، وبعد التأكيد سجّل الدخول. مساحة العمل ستُنشأ تلقائيًا.');
    } catch (error) { setMessage(friendlyError(error), true); }
    finally { button.disabled = false; }
  });

  $('recoveryForm').addEventListener('submit', async (event) => {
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

  $('resetPasswordBtn').addEventListener('click', async () => {
    const email = $('loginEmail').value.trim();
    if (!email) { toast('اكتب بريدك الإلكتروني أولًا.'); return; }
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${window.location.pathname}` });
    if (error) toast(friendlyError(error)); else toast('تم إرسال رابط استعادة كلمة المرور إلى بريدك.');
  });

  document.querySelectorAll('[data-auth-tab]').forEach((button) => button.addEventListener('click', () => switchAuthTab(button.dataset.authTab)));
  $('signOutBtn').addEventListener('click', async () => { await client.auth.signOut(); state.user = null; showAuth('login'); setConnection(true, 'تم تسجيل الخروج'); });
  $('planGrid').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-plan-code]'); if (!button) return;
    button.disabled = true;
    try { await requestPlan(button.dataset.planCode); } catch (error) { toast(friendlyError(error)); }
    finally { button.disabled = false; }
  });
  $('adminStats').addEventListener('click', async (event) => {
    if (!event.target.closest('#supportWhatsappBtn')) return;
    try { await saveSupportWhatsapp(); await loadAdminPanel(); } catch (error) { toast(friendlyError(error)); }
  });
  $('adminRequests').addEventListener('click', async (event) => {
    const approve = event.target.closest('[data-approve]');
    const reject = event.target.closest('[data-reject]');
    try {
      if (approve) await approveRequest(approve.dataset.approve);
      if (reject) await rejectRequest(reject.dataset.reject);
    } catch (error) { toast(friendlyError(error)); }
  });
  $('addSiteBtn').addEventListener('click', () => toast('إضافة المواقع ستُفتح بعد نشر محرك التتبع الموحد وربطه بمفاتيح المواقع.'));

  $('currentYear').textContent = new Date().getFullYear();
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
