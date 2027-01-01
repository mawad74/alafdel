(() => {
  'use strict';
  const ctx = () => window.NEXORA_DASHBOARD_CONTEXT;
  const byId = (id) => document.getElementById(id);
  const EDGE = 'https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/nexora-landing-pages';
  const DEFAULT_IMAGES = {
    leak: {url:'https://images.unsplash.com/photo-1526898943670-92bfa9f94c12?auto=format&fit=crop&w=1600&q=82', credit:'صورة توضيحية — Daan Mooij / Unsplash'},
    roof: {url:'https://images.unsplash.com/photo-1763665814605-a6489a3bf2a0?auto=format&fit=crop&w=1600&q=82', credit:'صورة توضيحية — skstrannik / Unsplash'},
    tank: {url:'https://images.unsplash.com/photo-1767781781285-d7dac072ecea?auto=format&fit=crop&w=1600&q=82', credit:'صورة توضيحية من Unsplash'},
    plumbing: {url:'https://images.unsplash.com/photo-1676210133055-eab6ef033ce3?auto=format&fit=crop&w=1600&q=82', credit:'صورة توضيحية — Timur Shakerzianov / Unsplash'}
  };
  const COPY = {
    leak:{service:'كشف تسربات المياه',hero:'كشف تسربات المياه بدقة واهتمام بالتفاصيل',about:'نقدم خدمات فحص وكشف تسربات المياه ومساعدة العملاء على تحديد مصدر المشكلة واختيار الحل المناسب وفق حالة الموقع.',benefits:['فحص منظم لمصدر التسرب','توضيح النتائج للعميل','خطة معالجة حسب حالة الموقع','خدمة للمناطق المحددة']},
    roof:{service:'عزل الأسطح',hero:'حافظ على سطح المبنى مع حلول العزل المناسبة',about:'خدمات عزل الأسطح لحماية المباني من تسربات المياه وتأثيرات الطقس، مع اختيار نظام العزل المناسب لطبيعة السطح.',benefits:['تقييم حالة السطح قبل التنفيذ','اختيار مادة العزل المناسبة','تنفيذ منظم حسب طبيعة الموقع','خدمة للمناطق المحددة']},
    tank:{service:'عزل خزانات المياه',hero:'حلول عزل خزانات المياه للمباني والمنشآت',about:'نقدم خدمات عزل الخزانات ومعالجة المشكلات المرتبطة بتسرب المياه، مع تحديد طريقة العمل وفق نوع الخزان وحالته.',benefits:['فحص حالة الخزان','تحديد طريقة العزل الملائمة','الاهتمام بتجهيز السطح','متابعة بعد التنفيذ حسب الاتفاق']},
    foam:{service:'العزل بالفوم',hero:'العزل بالفوم لحلول حرارية ومائية مناسبة',about:'خدمات العزل بالفوم للأسطح والمباني وفق احتياج الموقع، مع توضيح نطاق العمل والخامات المناسبة قبل التنفيذ.',benefits:['معاينة مساحة العمل','اختيار كثافة وسماكة مناسبة','تغطية متجانسة للمناطق المستهدفة','خطة تنفيذ واضحة']},
    plumbing:{service:'خدمات السباكة',hero:'خدمات سباكة وصيانة للمنازل والمنشآت',about:'خدمات صيانة وإصلاح أعمال السباكة ومراجعة الأعطال وتقديم الحلول المناسبة وفق طبيعة المشكلة.',benefits:['تحديد سبب العطل','شرح الحل قبل التنفيذ','تنسيق موعد مناسب','خدمة بالمناطق المحددة']},
    general:{service:'الخدمات المتخصصة',hero:'حلول عملية لخدماتك في مكان واحد',about:'تواصل معنا لشرح احتياجك والحصول على تقييم للخدمة المناسبة، مع توضيح نطاق العمل والتكلفة والموعد قبل التنفيذ.',benefits:['استقبال تفاصيل الطلب','تحديد الخدمة المناسبة','توضيح خطوات التنفيذ','متابعة طلبك']}
  };
  let pages = [], settings = null, loading = false, selectedPageId = null;
  const val = id => (byId(id)?.value || '').trim();
  const safe = value => (ctx()?.escape || (x=>String(x??'')))(value);
  const splitList = value => String(value||'').split(/[\n،,;]+/).map(x=>x.trim()).filter(Boolean).slice(0,12);
  function slugify(value){
    const map={'أ':'a','إ':'e','آ':'a','ا':'a','ب':'b','ت':'t','ث':'th','ج':'j','ح':'h','خ':'kh','د':'d','ذ':'th','ر':'r','ز':'z','س':'s','ش':'sh','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'w','ي':'y','ى':'a','ة':'h','ء':'','ؤ':'w','ئ':'y'};
    let s=String(value||'').toLowerCase().split('').map(c=>map[c]??c).join('').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').replace(/-{2,}/g,'-');
    if(s.length<2)s=`service-${Date.now().toString().slice(-6)}`;
    return s.slice(0,70).replace(/-+$/,'');
  }
  function phoneDigits(value){return String(value||'').replace(/[^0-9]/g,'');}
  function phoneHref(value){const n=phoneDigits(value);return n?`tel:+${n}`:'';}
  function whatsappHref(value){const n=phoneDigits(value);return n?`https://wa.me/${n}?text=${encodeURIComponent('مرحبًا، أريد الاستفسار عن الخدمة.')}`:'';}
  function setMessage(id,message,type=''){const n=byId(id);if(!n)return;n.textContent=message||'';n.classList.toggle('error',type==='error');n.classList.toggle('success',type==='success');}
  function setBusy(button,busy,label){if(!button)return;button.disabled=busy;if(label)button.textContent=label;}
  function selectedImage(){const custom=val('landingCustomImage');if(custom){try{const parsed=new URL(custom);if(parsed.protocol==='https:')return {url:parsed.toString(),credit:'الصورة مقدمة من صاحب الموقع'};}catch(_){}}return DEFAULT_IMAGES[val('landingImagePreset')]||DEFAULT_IMAGES.leak;}
  function buildPayload(){
    const type=val('landingServiceType')||'general',copy=COPY[type]||COPY.general,domain=ctx()?.siteDomain||'';
    const business=val('landingBusinessName'),city=val('landingCity'),title=val('landingPageTitle')||`${copy.service} في ${city}`;
    const campaignRaw=val('landingCampaignSearch');
    const campaign=(ctx()?.campaignRows||[]).find(row=>String(row.campaign_id||'')===val('landingCampaignId') || String(row.name||row.campaign_name||'')===campaignRaw);
    const image=selectedImage();
    const services=splitList(val('landingServices'));
    return {
      business_name:business,page_title:title,slug:slugify(val('landingSlug')||title),service_type:type,
      phone:val('landingPhone'),whatsapp:val('landingWhatsapp'),city,
      service_areas:splitList(val('landingAreas')),
      services:services.length?services:[copy.service],
      hero_title:val('landingHeroTitle')||`${copy.hero} في ${city}`,
      hero_subtitle:val('landingHeroSubtitle')||`${business} — ${copy.service} في ${city}${val('landingAreas')?` والمناطق المجاورة: ${val('landingAreas')}`:''}. تواصل معنا لمعرفة تفاصيل الخدمة وتحديد موعد مناسب.`,
      about_text:val('landingAbout')||copy.about,
      benefits:splitList(val('landingBenefits')).length?splitList(val('landingBenefits')):copy.benefits,
      hero_image_url:image.url,image_credit:image.credit,image_preset:val('landingImagePreset')||type,custom_image_url:val('landingCustomImage')||null,
      campaign_id:campaign?.campaign_id||val('landingCampaignId')||null,
      campaign_name:campaign?.name||campaign?.campaign_name||campaignRaw||null,
      seo_title:val('landingSeoTitle')||title,
      seo_description:val('landingSeoDescription')||`${copy.service} في ${city}. تعرف على الخدمات والمناطق المتاحة وتواصل مع ${business} عبر الهاتف أو واتساب.`,
      template_version:'service-v1'
    };
  }
  function preview(){
    const p=buildPayload(),node=byId('landingBuilderPreview');if(!node)return;
    const area=p.service_areas.length?p.service_areas.join('، '):p.city;
    node.innerHTML=`<div class="landing-preview-hero" style="background-image:url('${safe(p.hero_image_url)}')"><div><small>${safe(p.business_name||'اسم الشركة')}</small><h3>${safe(p.hero_title)}</h3><p>${safe(p.hero_subtitle)}</p></div></div><div class="landing-preview-body"><div class="landing-preview-ctas"><span>اتصل الآن · ${safe(p.phone||'رقم الاتصال')}</span><span>واتساب · تواصل مباشر</span></div><strong>${safe(p.page_title||'عنوان الصفحة')}</strong><p class="landing-preview-fine">${safe(p.about_text)}</p><div class="landing-preview-points">${p.benefits.slice(0,4).map(x=>`<span>✓ ${safe(x)}</span>`).join('')}</div><div><b>الخدمات</b><p class="landing-preview-fine">${safe(p.services.join(' · '))}</p></div><div><b>نخدم مناطق</b><p class="landing-preview-fine">${safe(area)}</p></div><div class="landing-preview-fine">نموذج طلب خدمة، أسئلة شائعة، وتفاصيل كاملة تظهر في الصفحة المنشورة. معاينة مختصرة.</div></div>`;
    if(byId('landingUrlDomain'))byId('landingUrlDomain').textContent=ctx()?.siteDomain||'your-domain.com';
    if(byId('landingUrlSlug'))byId('landingUrlSlug').textContent=p.slug;
  }
  function fullPreview(){
    const p=buildPayload(),frame=byId('landingPreviewFrame'),modal=byId('landingPreviewModal');if(!frame||!modal)return;
    const tel=phoneDigits(p.phone),wa=phoneDigits(p.whatsapp),waText=encodeURIComponent(`مرحبًا، أريد الاستفسار عن ${p.page_title}`);
    const services=p.services.map(x=>`<article class="nl-card"><span class="nl-card-icon">✓</span><h3>${safe(x)}</h3><p>تواصل معنا لمعرفة تفاصيل الخدمة ومدى توفرها في منطقتك وتحديد الإجراء المناسب.</p></article>`).join('');
    const benefits=p.benefits.map(x=>`<article class="nl-card"><span class="nl-card-icon">✓</span><h3>${safe(x)}</h3><p>نوضح لك التفاصيل قبل بدء العمل حتى تكون خطوات الخدمة واضحة.</p></article>`).join('');
    const areas=(p.service_areas.length?p.service_areas:[p.city]).map(x=>`<span class="nl-area">${safe(x)}</span>`).join('');
    const galleryExtras={roof:['https://images.unsplash.com/photo-1763665814485-a0a1b6f51ed7?auto=format&fit=crop&w=1400&q=82'],tank:['https://images.unsplash.com/photo-1761618926591-f01f9d5f0ada?auto=format&fit=crop&w=1400&q=82'],leak:['https://images.unsplash.com/photo-1676210133055-eab6ef033ce3?auto=format&fit=crop&w=1400&q=82','https://images.unsplash.com/photo-1526898943670-92bfa9f94c12?auto=format&fit=crop&w=1400&q=82'],plumbing:['https://images.unsplash.com/photo-1526898943670-92bfa9f94c12?auto=format&fit=crop&w=1400&q=82']};
    const gallery=[p.hero_image_url,...(galleryExtras[p.image_preset||p.service_type]||[])].filter((v,i,a)=>v&&a.indexOf(v)===i).slice(0,3).map((x,i)=>`<img src="${safe(x)}" alt="${safe(p.page_title)} - صورة ${i+1}" loading="lazy">`).join('');
    const domain=ctx()?.siteDomain||'your-domain.com';
    frame.srcdoc=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(p.seo_title||p.page_title)}</title><link rel="stylesheet" href="https://alafdel.vercel.app/nexora/assets/css/public-landing-page.css?v=20270101-path-builder-v1"></head><body class="nexora-public-landing"><div style="background:#fff3cd;color:#6b5200;padding:7px 12px;text-align:center;font:12px Cairo,sans-serif">معاينة فقط — هذه الصفحة غير منشورة بعد · ${safe(domain)}/${safe(p.slug)}</div><header class="nl-wrap nl-topbar"><div class="nl-brand">${safe(p.business_name)}<small>${safe(p.city)} · ${safe(p.page_title)}</small></div><div class="nl-top-actions"><a class="nl-btn nl-btn-outline" href="tel:+${tel}">اتصل بنا</a><a class="nl-btn nl-btn-primary" href="https://wa.me/${wa}?text=${waText}">واتساب</a></div></header><main><section class="nl-hero" style="background-image:url('${safe(p.hero_image_url)}')"><div class="nl-wrap nl-hero-inner"><span class="nl-kicker">${safe(p.business_name)} · ${safe(p.city)}</span><h1>${safe(p.hero_title)}</h1><p>${safe(p.hero_subtitle)}</p><div class="nl-hero-actions"><a class="nl-btn nl-btn-primary" href="tel:+${tel}">اتصل الآن</a><a class="nl-btn nl-btn-outline" href="https://wa.me/${wa}?text=${waText}">تواصل عبر واتساب</a></div><div class="nl-trust"><span>تواصل مباشر</span><span>توضيح تفاصيل الخدمة</span><span>خدمة حسب نطاق التغطية</span></div></div></section><section class="nl-section"><div class="nl-wrap nl-about-grid"><div class="nl-about-copy"><div class="nl-section-head" style="text-align:right;margin:0 0 16px"><span class="nl-eyebrow">عن الخدمة</span><h2>${safe(p.page_title)}</h2></div><p>${safe(p.about_text)}</p><p>نراجع احتياجك ونوضح نطاق العمل والخطوات التالية قبل تأكيد الطلب.</p><a class="nl-btn nl-btn-primary" href="#nl-contact">اطلب الخدمة الآن</a></div><img class="nl-about-image" src="${safe(p.hero_image_url)}" alt="${safe(p.page_title)}"></div></section><section class="nl-section nl-section-soft"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">خدماتنا</span><h2>الخدمات التي نقدمها</h2></div><div class="nl-card-grid">${services}</div></div></section><section class="nl-section"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">مميزات الخدمة</span><h2>اهتمام بالتفاصيل ووضوح في خطوات الخدمة</h2></div><div class="nl-card-grid">${benefits}</div></div></section><section class="nl-section nl-section-soft"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">خطوات الطلب</span><h2>كيف تبدأ؟</h2></div><div class="nl-steps"><article class="nl-step"><h3>تواصل معنا</h3><p>اتصال أو واتساب أو نموذج الطلب.</p></article><article class="nl-step"><h3>وضح احتياجك</h3><p>أرسل نوع الخدمة والموقع والتفاصيل.</p></article><article class="nl-step"><h3>مراجعة الطلب</h3><p>نراجع التفاصيل ونؤكد التوفر.</p></article><article class="nl-step"><h3>تحديد الموعد</h3><p>نتفق على الخطوات والتوقيت.</p></article></div></div></section><section class="nl-section"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">نطاق الخدمة</span><h2>المناطق التي نخدمها</h2></div><div class="nl-areas">${areas}</div></div></section><section class="nl-section nl-section-soft"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">صور الخدمة</span><h2>صور توضيحية للمجال</h2></div><div class="nl-gallery">${gallery}</div><p class="nl-credit">الصور توضيحية وقد لا تمثل أعمالًا منفذة بواسطة الشركة.</p></div></section><section class="nl-section"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">أسئلة شائعة</span><h2>إجابات عن طلب الخدمة</h2></div><div class="nl-faq"><details><summary>كيف أطلب الخدمة؟</summary><p>اتصل بنا أو أرسل طلبك من النموذج.</p></details><details><summary>هل الخدمة متاحة في منطقتي؟</summary><p>تواصل معنا لتأكيد توفر الخدمة في منطقتك.</p></details><details><summary>كيف يتم تحديد التكلفة؟</summary><p>تتحدد وفق نطاق العمل وحالة الموقع.</p></details></div></div></section><section class="nl-section nl-section-soft" id="nl-contact"><div class="nl-wrap"><div class="nl-section-head"><span class="nl-eyebrow">تواصل معنا</span><h2>اطلب الخدمة الآن</h2></div><div class="nl-contact-grid"><div class="nl-contact-card"><h2>نحن هنا لمساعدتك</h2><p>اختر طريقة التواصل المناسبة لك.</p><a class="nl-btn nl-btn-primary" href="tel:+${tel}">اتصال مباشر · ${safe(p.phone)}</a><a class="nl-btn nl-btn-outline" href="https://wa.me/${wa}?text=${waText}">محادثة واتساب</a></div><div class="nl-form"><label>الاسم<input disabled placeholder="اسم العميل"></label><label>رقم الهاتف<input disabled placeholder="رقم الهاتف"></label><label>تفاصيل الطلب<textarea disabled placeholder="تفاصيل الخدمة"></textarea></label><button class="nl-btn nl-btn-primary" type="button" disabled>إرسال طلب التواصل (في الصفحة المنشورة)</button></div></div></div></section></main><footer class="nl-footer"><div class="nl-wrap nl-footer-inner"><span>${safe(p.business_name)} · ${safe(p.city)}</span><span>© ${new Date().getFullYear()} جميع الحقوق محفوظة</span></div></footer><div class="nl-floating-contact"><a href="tel:+${tel}">☎ اتصال</a><a href="https://wa.me/${wa}?text=${waText}">واتساب</a></div></body></html>`;
    modal.hidden=false;
  }
  function closeFullPreview(){const modal=byId('landingPreviewModal');if(modal)modal.hidden=true;}
  function populateCampaigns(){
    const rows=ctx()?.campaignRows||[],list=byId('landingCampaignOptions');if(!list)return;
    list.innerHTML=rows.map(row=>`<option value="${safe(row.name||row.campaign_name||row.campaign_id)}"></option>`).join('');
  }
  async function ensureToken(){
    const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId)throw new Error('تعذر تحديد الموقع الحالي.');
    const {data,error}=await client.rpc('ensure_site_landing_tracking_key',{p_site_id:siteId});
    if(error)throw error;return data;
  }
  async function load(){
    if(loading)return;const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId)return;
    loading=true;setMessage('landingPagesStatus','جارٍ تحميل صفحات الموقع...');
    try{
      await ensureToken();
      const [pageResult,settingsResult]=await Promise.all([
        client.from('landing_pages').select('*').eq('site_id',siteId).order('updated_at',{ascending:false}).limit(200),
        client.from('site_landing_settings').select('connector_type,connector_verified_at,updated_at').eq('site_id',siteId).maybeSingle()
      ]);
      if(pageResult.error)throw pageResult.error;if(settingsResult.error)throw settingsResult.error;
      pages=pageResult.data||[];settings=settingsResult.data||{connector_type:'manual'};
      renderList();renderConnector();populateCampaigns();
      if(byId('landingSiteDomain'))byId('landingSiteDomain').textContent=`الدومين: ${ctx()?.siteDomain||'—'}`;
      if(byId('navLandingPagesCount'))byId('navLandingPagesCount').textContent=String(pages.length);
      setMessage('landingPagesStatus',pages.length?`تم تحميل ${pages.length} صفحة تابعة للموقع الحالي.`:'لسه مفيش صفحات هبوط. ابدأ بإنشاء أول صفحة من النموذج.','success');
    }catch(error){setMessage('landingPagesStatus',`تعذر تحميل منشئ الصفحات: ${error?.message||error}`,'error');}
    finally{loading=false;}
  }
  function renderConnector(){
    const type=settings?.connector_type||'manual';if(byId('landingConnectorType'))byId('landingConnectorType').value=type;
    const configured=type!=='manual';const badge=byId('landingConnectorStatus');if(badge){badge.textContent=configured?'نوع الاستضافة محفوظ — التثبيت مطلوب':'لم يتم ضبط الموصل';badge.classList.toggle('is-ready',false);}
    const title=type==='vercel'?'Vercel':type==='wordpress'?'WordPress':'اختر استضافتك';
    const help=type==='vercel'?'أضف قاعدة إعادة التوجيه مرة واحدة في إعدادات مشروع الموقع. ستبقى الروابط على الدومين نفسه.':type==='wordpress'?'ثبّت إضافة NEXORA Path Pages مرة واحدة في ووردبريس. ستحافظ على صفحات ووردبريس الحالية وتخدم المسارات المنشورة فقط.':'الموصل يتيح للدومين عرض الصفحات المنشأة من NEXORA على مسارات مثل /offer.';
    if(byId('landingConnectorTitle'))byId('landingConnectorTitle').textContent=title;
    if(byId('landingConnectorHelp'))byId('landingConnectorHelp').textContent=help;
    const box=byId('landingConnectorInstructions');if(!box)return;
    if(type==='vercel'){
      const domain=ctx()?.siteDomain||'your-domain.com';
      const snippet=`{\n  "rewrites": [\n    {\n      "source": "/:slug([a-z0-9][a-z0-9-]{1,70})",\n      "destination": "https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/nexora-landing-pages?action=html&domain=${domain}&slug=:slug"\n    }\n  ]\n}`;
      box.hidden=false;box.innerHTML=`<strong>إعداد Vercel — يتم مرة واحدة</strong><p>ادمج قاعدة rewrite دي مع ملف <code>vercel.json</code> الموجود في جذر موقع العميل. ضعها قبل أي catch-all خاص بتطبيق SPA، وبعد أي قواعد محددة تريدها أن تسبقها. اختبر الصفحات الحالية أولًا؛ حفظ الاختيار هنا لا يثبتها على Vercel تلقائيًا.</p><code>${safe(snippet)}</code><button class="btn small" type="button" id="copyLandingConnectorSnippet">نسخ إعداد Vercel</button><p>هذا الموصل يحتاج دمجه في مشروع استضافة الموقع نفسه؛ حفظ الاختيار داخل NEXORA وحده لا يغيّر إعدادات Vercel.</p>`;
      byId('copyLandingConnectorSnippet')?.addEventListener('click',()=>navigator.clipboard.writeText(snippet).then(()=>setMessage('landingConnectorMessage','تم نسخ إعداد Vercel.','success')).catch(()=>setMessage('landingConnectorMessage','تعذر النسخ من المتصفح.','error')));
    }else if(type==='wordpress'){
      box.hidden=false;box.innerHTML=`<strong>إعداد WordPress — يتم مرة واحدة</strong><p>ثبّت إضافة <b>NEXORA Path Pages</b> المرفقة مع حزمة التطوير من لوحة WordPress → إضافات → أضف جديدًا → رفع إضافة. فعّلها ثم جرّب رابط صفحة منشورة. المسارات الموجودة كصفحات WordPress ستظل لها الأولوية.</p><p>لا يحتاج كل مسار إلى تثبيت أو كود جديد.</p>`;
    }else{box.hidden=true;box.innerHTML='';}
  }
  function renderList(){
    const node=byId('landingPagesList');if(!node)return;
    if(!pages.length){node.innerHTML='<div class="landing-empty">لا توجد صفحات حتى الآن. أنشئ أول صفحة، احفظها كمسودة ثم انشرها بعد إعداد موصل الدومين.</div>';byId('landingPagesCount').textContent='0 صفحة';return;}
    byId('landingPagesCount').textContent=`${pages.length} صفحة`;
    node.innerHTML=pages.map(p=>{
      const status=p.status==='published'?'منشورة':p.status==='archived'?'مؤرشفة':'مسودة';
      const url=`https://${ctx()?.siteDomain||''}/${p.slug}`;
      return `<article class="landing-page-row"><div class="landing-page-row-main"><strong>${safe(p.page_title||p.business_name)}</strong><a href="${safe(url)}" target="_blank" rel="noopener">${safe(url)}</a><div class="landing-page-row-meta"><span class="landing-page-status ${safe(p.status)}">${status}</span><span>${safe(p.campaign_name||'غير مرتبطة بحملة')}</span><span>آخر تعديل: ${safe(new Date(p.updated_at||p.created_at).toLocaleDateString('ar-EG'))}</span></div></div><div class="landing-page-row-actions"><button class="btn small" data-landing-edit="${safe(p.id)}" type="button">تعديل</button><button class="btn small" data-landing-copy="${safe(p.id)}" type="button">نسخ الرابط</button>${p.status==='published'?`<button class="btn small" data-landing-unpublish="${safe(p.id)}" type="button">إيقاف النشر</button>`:`<button class="btn small primary" data-landing-publish="${safe(p.id)}" type="button">نشر</button>`}</div></article>`;
    }).join('');
  }
  function resetForm(){byId('landingPageForm')?.reset();byId('landingEditingId').value='';byId('landingFormTitle').textContent='إنشاء صفحة هبوط جديدة';byId('landingSaveButton').textContent='حفظ كمسودة';byId('landingPublishCurrent').disabled=true;byId('landingOpenCurrent').disabled=true;selectedPageId=null;preview();setMessage('landingFormStatus','');}
  function fillForm(p){
    const map={landingEditingId:'id',landingBusinessName:'business_name',landingServiceType:'service_type',landingPageTitle:'page_title',landingSlug:'slug',landingCity:'city',landingPhone:'phone',landingWhatsapp:'whatsapp',landingAreas:'service_areas',landingServices:'services',landingHeroTitle:'hero_title',landingHeroSubtitle:'hero_subtitle',landingAbout:'about_text',landingBenefits:'benefits',landingCampaignId:'campaign_id',landingCampaignSearch:'campaign_name',landingSeoTitle:'seo_title',landingSeoDescription:'seo_description',landingCustomImage:'custom_image_url'};
    for(const [id,key] of Object.entries(map)){const n=byId(id);if(!n)continue;const value=p[key];n.value=Array.isArray(value)?value.join('، '):(value||'');}
    byId('landingImagePreset').value=p.image_preset||p.service_type||'leak';
    byId('landingFormTitle').textContent='تعديل صفحة الهبوط';byId('landingSaveButton').textContent='حفظ التعديلات';selectedPageId=p.id;
    byId('landingPublishCurrent').disabled=false;byId('landingOpenCurrent').disabled=p.status!=='published';preview();
  }
  function clearStatus(){setMessage('landingFormStatus','');}
  async function savePage(event){
    event.preventDefault();const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId)return;
    const payload=buildPayload();
    if(!payload.business_name||!payload.page_title||!payload.phone||!payload.whatsapp||!payload.city){setMessage('landingFormStatus','أكمل اسم الشركة والعنوان والهاتف والواتساب والمدينة.','error');return;}
    if(!/^\+[0-9][0-9\s().-]{7,18}$/.test(payload.phone)||!/^\+[0-9][0-9\s().-]{7,18}$/.test(payload.whatsapp)){setMessage('landingFormStatus','اكتب الهاتف والواتساب بصيغة دولية تبدأ بعلامة + ومفتاح الدولة، مثل +9665XXXXXXXX.','error');return;}
    if(!/^[a-z0-9][a-z0-9-]{1,70}$/.test(payload.slug)){setMessage('landingFormStatus','اسم المسار يجب أن يكون إنجليزيًا صغيرًا وأرقامًا وشرطات فقط.','error');return;}
    if(payload.custom_image_url&&!/^https:\/\//i.test(payload.custom_image_url)){setMessage('landingFormStatus','رابط الصورة المخصص يجب أن يبدأ بـ HTTPS.','error');return;}
    if(payload.hero_image_url&&!/^https:\/\//i.test(payload.hero_image_url)){setMessage('landingFormStatus','رابط الصورة يجب أن يبدأ بـ HTTPS.','error');return;}
    const id=val('landingEditingId');const save=byId('landingSaveButton');setBusy(save,true,'جارٍ الحفظ...');
    try{
      const {data:{user}}=await client.auth.getUser();if(!user?.id)throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
      const record={...payload,site_id:siteId,status:'draft',updated_by:user.id};
      let result;
      if(id)result=await client.from('landing_pages').update(record).eq('id',id).eq('site_id',siteId).select('*').single();
      else result=await client.from('landing_pages').insert({...record,created_by:user.id}).select('*').single();
      if(result.error)throw result.error;
      await load();fillForm(result.data);setMessage('landingFormStatus','تم حفظ الصفحة كمسودة. يمكنك معاينتها ثم نشرها بعد إعداد الموصل.','success');
      byId('landingPublishCurrent').disabled=false;
    }catch(error){setMessage('landingFormStatus',`تعذر حفظ الصفحة: ${error?.message||error}`,'error');}
    finally{setBusy(save,false, id?'حفظ التعديلات':'حفظ كمسودة');}
  }
  async function publish(id){
    const client=ctx()?.supabase,siteId=ctx()?.siteId;const page=pages.find(p=>p.id===id);if(!page||!client||!siteId)return;
    if((settings?.connector_type||'manual')==='manual'){
      setMessage('landingPagesStatus','اختر نوع الاستضافة واحفظ الموصل أولًا، ثم ادمج إعداد المسارات على الاستضافة نفسها.','error');return;
    }
    if(!confirm(`نشر الصفحة على https://${ctx()?.siteDomain}/${page.slug}؟ تأكد أن موصل الاستضافة قد تم تثبيته بالفعل.`))return;
    const {data:{user}}=await client.auth.getUser();const {error}=await client.from('landing_pages').update({status:'published',published_at:new Date().toISOString(),updated_by:user?.id}).eq('id',id).eq('site_id',siteId);
    if(error){setMessage('landingPagesStatus',`تعذر نشر الصفحة: ${error.message}`,'error');return;}
    await load();const url=`https://${ctx()?.siteDomain}/${page.slug}`;if(confirm('تم تحويل الصفحة إلى حالة منشورة في NEXORA. هل تريد فتح رابطها الآن؟'))window.open(url,'_blank','noopener');
  }
  async function unpublish(id){
    const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!confirm('إيقاف نشر الصفحة؟ ستظل محفوظة كمسودة.'))return;
    const {data:{user}}=await client.auth.getUser();const {error}=await client.from('landing_pages').update({status:'draft',published_at:null,updated_by:user?.id}).eq('id',id).eq('site_id',siteId);
    if(error){setMessage('landingPagesStatus',error.message,'error');return;}await load();
  }
  async function saveConnector(){
    const client=ctx()?.supabase,siteId=ctx()?.siteId,type=val('landingConnectorType');if(!client||!siteId)return;
    if(type==='manual'){setMessage('landingConnectorMessage','اختر Vercel أو WordPress قبل الحفظ.','error');return;}
    setBusy(byId('saveLandingConnector'),true,'جارٍ الحفظ...');
    try{const {error}=await client.from('site_landing_settings').upsert({site_id:siteId,connector_type:type,updated_by:(await client.auth.getUser()).data.user?.id},{onConflict:'site_id'});if(error)throw error;settings={...(settings||{}),connector_type:type};renderConnector();setMessage('landingConnectorMessage','تم حفظ نوع الموصل. الخطوة التالية تثبيته في استضافة الموقع مرة واحدة.','success');}
    catch(error){setMessage('landingConnectorMessage',`تعذر حفظ الموصل: ${error.message}`,'error');}
    finally{setBusy(byId('saveLandingConnector'),false,'حفظ إعداد الموصل');}
  }
  function handleListClick(event){
    const button=event.target.closest('button');if(!button)return;
    if(button.dataset.landingEdit){const p=pages.find(x=>x.id===button.dataset.landingEdit);if(p)fillForm(p);}
    if(button.dataset.landingPublish)void publish(button.dataset.landingPublish);
    if(button.dataset.landingUnpublish)void unpublish(button.dataset.landingUnpublish);
    if(button.dataset.landingCopy){const p=pages.find(x=>x.id===button.dataset.landingCopy);if(p)navigator.clipboard.writeText(`https://${ctx()?.siteDomain}/${p.slug}`).then(()=>setMessage('landingPagesStatus','تم نسخ رابط الصفحة.','success')).catch(()=>setMessage('landingPagesStatus','تعذر نسخ الرابط.','error'));}
  }
  function bind(){
    if(byId('landingPageForm')?.dataset.bound)return;
    if(!byId('landingPageForm'))return;
    byId('landingPageForm').dataset.bound='1';
    byId('landingPageForm').addEventListener('submit',savePage);
    byId('landingFormReset').addEventListener('click',resetForm);
    byId('landingPreviewButton').addEventListener('click',preview);
    byId('landingFullPreviewButton')?.addEventListener('click',()=>{preview();fullPreview();});
    byId('landingPreviewClose')?.addEventListener('click',closeFullPreview);
    byId('landingPreviewModal')?.addEventListener('click',event=>{if(event.target===byId('landingPreviewModal'))closeFullPreview();});
    byId('landingPublishCurrent').addEventListener('click',()=>{const id=val('landingEditingId');if(id)void publish(id);else setMessage('landingFormStatus','احفظ الصفحة كمسودة أولًا قبل النشر.','error');});
    byId('landingOpenCurrent').addEventListener('click',()=>{const p=pages.find(x=>x.id===selectedPageId);if(p&&p.status==='published')window.open(`https://${ctx()?.siteDomain}/${p.slug}`,'_blank','noopener');});
    byId('landingPagesList').addEventListener('click',handleListClick);
    byId('landingRefresh')?.addEventListener('click',load);
    byId('saveLandingConnector').addEventListener('click',saveConnector);
    byId('landingConnectorType').addEventListener('change',renderConnector);
    ['landingBusinessName','landingServiceType','landingPageTitle','landingSlug','landingCity','landingPhone','landingWhatsapp','landingAreas','landingServices','landingHeroTitle','landingHeroSubtitle','landingAbout','landingImagePreset','landingCustomImage','landingBenefits'].forEach(id=>byId(id)?.addEventListener('input',()=>{if(id==='landingPageTitle'&&!val('landingSlug'))byId('landingSlug').value=slugify(val('landingPageTitle'));preview();}));
    byId('landingServiceType').addEventListener('change',()=>{const type=val('landingServiceType');byId('landingImagePreset').value=type in DEFAULT_IMAGES?type:type==='foam'?'roof':'leak';preview();});
    byId('landingCampaignSearch').addEventListener('change',()=>{const rows=ctx()?.campaignRows||[];const found=rows.find(row=>String(row.name||row.campaign_name||'')===val('landingCampaignSearch'));if(found)byId('landingCampaignId').value=found.campaign_id||'';});
  }
  function init(){bind();preview();}
  window.NEXORA_LANDING_BUILDER={load,init};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
