(() => {
  'use strict';
  const ctx = () => window.NEXORA_DASHBOARD_CONTEXT;
  const byId = id => document.getElementById(id);
  const EDGE = 'https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/nexora-landing-pages';
  const PEXELS = {
    leak: {url:'https://images.pexels.com/photos/32588548/pexels-photo-32588548/free-photo-of-plumber-repairing-pipe-with-wrench-indoors.jpeg?auto=compress&dpr=1&h=1200&w=1600', title:'فني سباكة أثناء إصلاح مواسير المياه'},
    roof: {url:'https://images.pexels.com/photos/38781390/pexels-photo-38781390/free-photo-of-worker-applying-waterproofing-coating-on-roof.jpeg?auto=compress&dpr=1&h=1200&w=1600', title:'تنفيذ عزل مائي على سطح مبنى'},
    tank: {url:'https://images.pexels.com/photos/25823811/pexels-photo-25823811/free-photo-of-water-tanks-on-a-rooftop.jpeg?auto=compress&dpr=1&h=1200&w=1600', title:'خزانات مياه على سطح مبنى'},
    foam: {url:'https://images.pexels.com/photos/38781390/pexels-photo-38781390/free-photo-of-worker-applying-waterproofing-coating-on-roof.jpeg?auto=compress&dpr=1&h=1200&w=1600', title:'أعمال عزل للأسطح'},
    plumbing: {url:'https://images.pexels.com/photos/32588548/pexels-photo-32588548/free-photo-of-plumber-repairing-pipe-with-wrench-indoors.jpeg?auto=compress&dpr=1&h=1200&w=1600', title:'أعمال صيانة وتمديدات السباكة'},
    general: {url:'https://images.pexels.com/photos/32588548/pexels-photo-32588548/free-photo-of-plumber-repairing-pipe-with-wrench-indoors.jpeg?auto=compress&dpr=1&h=1200&w=1600', title:'خدمات فنية وصيانة'}
  };
  const PROFILES = {
    leak: {
      service:'كشف تسربات المياه', image:'leak',
      hero:city=>`كشف تسربات المياه في ${city} — افحص المشكلة قبل أن تتفاقم`,
      subtitle:(business,city)=>`${business} تقدم خدمة فحص تسربات المياه في ${city}. اشرح لنا المشكلة وسنساعدك على تحديد الخطوة المناسبة والفحص المطلوب.`,
      about:(business,city)=>`تساعد ${business} أصحاب المنازل والمنشآت في ${city} على التعامل مع مؤشرات تسرب المياه، مثل ارتفاع الاستهلاك أو ظهور الرطوبة أو بقع المياه. نراجع تفاصيل الحالة ونوضح خيارات الفحص والمعالجة المناسبة قبل بدء العمل.`,
      services:[['كشف تسربات المياه','فحص مؤشرات التسرب ومراجعة مصدر المشكلة وفق حالة الموقع.'],['فحص أسباب ارتفاع فاتورة المياه','مراجعة احتمالات التسرب والاستهلاك غير المعتاد للمياه.'],['فحص تسربات الحمامات والمطابخ','التحقق من المناطق المعرضة للتسرب حول التمديدات ومصادر المياه.'],['فحص تسربات الخزانات والشبكات','مراجعة الخزانات وخطوط المياه الظاهرة أو التي تظهر عليها مؤشرات تسرب.']],
      benefits:['فهم سبب المشكلة قبل اختيار المعالجة','تحديد نطاق الفحص حسب حالة الموقع','شرح الملاحظات والخيارات المتاحة','التواصل لتنسيق الزيارة المناسبة'],
      faqs:[['ما العلامات التي تستدعي فحص تسرب المياه؟','ارتفاع غير معتاد في الفاتورة أو ظهور رطوبة أو بقع مياه أو ضعف ضغط المياه قد يستدعي فحصًا.'],['هل يمكن تحديد مصدر التسرب دون تكسير؟','تعتمد طريقة الفحص على طبيعة الموقع ومؤشرات المشكلة، ويتم توضيح الخيارات بعد مراجعة الحالة.'],['كيف أطلب الخدمة؟','اتصل مباشرة أو أرسل رسالة عبر واتساب لتحديد تفاصيل الطلب.']]
    },
    roof: {
      service:'عزل الأسطح', image:'roof',
      hero:city=>`عزل الأسطح في ${city} لحماية المبنى من المياه والحرارة`,
      subtitle:(business,city)=>`${business} تساعدك على اختيار حل عزل مناسب لسطح المبنى في ${city} وفق طبيعة السطح واحتياج الموقع.`,
      about:(business,city)=>`تقدم ${business} خدمات عزل الأسطح في ${city} للمساعدة على الحد من تأثير تسربات المياه والحرارة. تبدأ الخدمة بفهم حالة السطح وطبيعة الاستخدام ثم توضيح نظام العزل المناسب ونطاق العمل قبل التنفيذ.`,
      services:[['العزل المائي للأسطح','حلول للحد من تسرب مياه الأمطار والرطوبة إلى المبنى.'],['العزل الحراري للأسطح','خيارات عزل تساعد على تقليل انتقال الحرارة عبر السطح.'],['معالجة نقاط تجمع المياه','مراجعة المناطق التي قد تتجمع فيها المياه وتؤثر على السطح.'],['تجديد وصيانة العزل','تقييم حالة طبقة العزل القائمة وتحديد ما يلزمها من معالجة.']],
      benefits:['تقييم حالة السطح قبل التنفيذ','اختيار النظام حسب طبيعة السطح','توضيح نطاق العمل والخامات المقترحة','تنسيق التنفيذ وفق مساحة الموقع'],
      faqs:[['هل العزل المائي يختلف عن العزل الحراري؟','نعم، لكل نوع هدف ومواد وطريقة تنفيذ مختلفة، ويمكن تحديد المطلوب حسب طبيعة المبنى.'],['هل يجب تجهيز السطح قبل العزل؟','تختلف التجهيزات حسب حالة السطح والنظام المختار، ويتم تحديدها بعد المعاينة.'],['كيف أطلب معاينة؟','اتصل أو أرسل رسالة عبر واتساب مع المدينة ووصف حالة السطح.']]
    },
    tank: {
      service:'عزل خزانات المياه', image:'tank',
      hero:city=>`عزل خزانات المياه في ${city} لحماية المبنى ومخزون المياه`,
      subtitle:(business,city)=>`${business} تقدم حلول عزل خزانات المياه في ${city}، مع تحديد طريقة العمل وفق نوع الخزان وحالته.`,
      about:(business,city)=>`تساعد ${business} في ${city} على حماية خزانات المياه من مشكلات التسرب والرطوبة من خلال مراجعة حالة الخزان وتحديد نوع العزل المناسب. تختلف طريقة التنفيذ حسب كون الخزان أرضيًا أو علويًا وحسب حالة السطح الداخلي أو الخارجي.`,
      services:[['عزل الخزانات الأرضية','مراجعة حالة الخزان وتحديد متطلبات العزل المناسبة.'],['عزل الخزانات العلوية','حلول عزل للخزانات العلوية وفق نوع الخزان وموقعه.'],['فحص مؤشرات تسرب الخزان','مراجعة أماكن الاشتباه والتشققات وآثار الرطوبة.'],['تجهيز أسطح الخزانات','تحديد خطوات التجهيز المطلوبة قبل تطبيق نظام العزل.']],
      benefits:['تحديد نوع الخزان وطبيعة المشكلة','اختيار طريقة العزل حسب الحالة','شرح التجهيزات المطلوبة قبل التنفيذ','توضيح نطاق العمل قبل بدء الخدمة'],
      faqs:[['هل تختلف طريقة عزل الخزان الأرضي عن العلوي؟','نعم، تختلف ظروف الوصول والتجهيز والمواد المستخدمة حسب نوع الخزان.'],['متى يحتاج الخزان إلى إعادة العزل؟','عند ظهور مؤشرات تسرب أو تدهور طبقة العزل أو بعد مراجعة فنية لحالته.'],['هل يمكن طلب فحص للخزان؟','نعم، أرسل نوع الخزان والمدينة ووصف المشكلة لتنسيق الطلب.']]
    },
    foam: {
      service:'العزل بالفوم', image:'foam',
      hero:city=>`العزل بالفوم في ${city} لحلول عزل تناسب المبنى`,
      subtitle:(business,city)=>`${business} تساعدك على اختيار نظام العزل بالفوم المناسب في ${city} حسب طبيعة السطح والمساحة.`,
      about:(business,city)=>`العزل بالفوم خيار يستخدم في بعض تطبيقات العزل الحراري والمائي للأسطح والمباني. تراجع ${business} في ${city} طبيعة السطح ومساحة العمل ومتطلبات التنفيذ لتوضيح السماكة والنظام المناسبين قبل بدء الخدمة.`,
      services:[['عزل الأسطح بالفوم','تطبيق حلول الفوم على الأسطح وفق متطلبات الموقع.'],['العزل الحراري بالفوم','المساعدة على الحد من انتقال الحرارة عبر الأسطح المناسبة.'],['معالجة الفواصل والمناطق الصعبة','مراجعة المناطق التي تحتاج إلى عناية خاصة أثناء التطبيق.'],['تقييم سماكة العزل','تحديد السماكة المقترحة وفق طبيعة الاستخدام وحالة السطح.']],
      benefits:['تقييم مساحة ونوع السطح','تحديد السماكة المناسبة حسب الاستخدام','توضيح خطوات تجهيز الموقع','شرح نطاق التغطية قبل التنفيذ'],
      faqs:[['ما استخدامات العزل بالفوم؟','يستخدم في تطبيقات عزل مختلفة، ويحدد الاستخدام المناسب وفق طبيعة السطح ومتطلبات المبنى.'],['هل يناسب الفوم كل الأسطح؟','ليس بالضرورة؛ يجب مراجعة حالة السطح ونوع النظام قبل تحديد ملاءمته.'],['كيف أحصل على عرض مناسب؟','شارك مساحة السطح والمدينة ووسيلة التواصل حتى تتم مراجعة طلبك.']]
    },
    plumbing: {
      service:'خدمات السباكة', image:'plumbing',
      hero:city=>`خدمات السباكة والصيانة في ${city} للمنازل والمنشآت`,
      subtitle:(business,city)=>`${business} تستقبل طلبات السباكة والصيانة في ${city} وتساعدك على تحديد نوع العطل والخطوة التالية.`,
      about:(business,city)=>`تقدم ${business} في ${city} خدمات سباكة وصيانة للمنازل والمنشآت، بدءًا من مراجعة وصف المشكلة وحتى تحديد نطاق الإصلاح والخطوات المطلوبة. أرسل تفاصيل العطل ليتسنى مراجعة الطلب والتنسيق معك.`,
      services:[['إصلاح تسربات المواسير','مراجعة موضع التسرب وتحديد خيارات الإصلاح.'],['صيانة شبكات المياه','فحص التمديدات ومؤشرات ضعف الضغط أو التسرب.'],['صيانة الأدوات الصحية','التعامل مع أعطال الخلاطات والتوصيلات والأدوات الصحية.'],['فحص أعطال الصرف','مراجعة مؤشرات الانسداد أو ضعف التصريف وتحديد الحل المناسب.']],
      benefits:['تحديد نوع العطل من وصف العميل','توضيح خطوات الإصلاح قبل التنفيذ','تنسيق موعد مناسب للموقع','متابعة الطلب عبر الهاتف أو واتساب'],
      faqs:[['ما المعلومات المطلوبة لطلب السباكة؟','اذكر نوع العطل والمدينة وأرفق وصفًا مختصرًا للمشكلة.'],['هل يمكن إرسال صورة للعطل؟','يمكن إرسال الصور عبر واتساب لتوضيح الحالة مبدئيًا.'],['كيف يتم تحديد التكلفة؟','تعتمد على نوع العطل وقطع الغيار ونطاق العمل بعد مراجعة الحالة.']]
    },
    general: {
      service:'الخدمات المتخصصة', image:'general',
      hero:city=>`خدمات متخصصة في ${city} — تواصل معنا لشرح احتياجك`,
      subtitle:(business,city)=>`${business} تستقبل طلبات الخدمات في ${city}. شاركنا تفاصيل احتياجك وسنساعدك في تحديد الخدمة المناسبة.`,
      about:(business,city)=>`تستقبل ${business} طلبات العملاء في ${city} وتراجع طبيعة الاحتياج قبل توضيح الخدمة المقترحة. أرسل وصفًا مختصرًا ومعلومات التواصل حتى يتمكن فريق العمل من مراجعة الطلب.`,
      services:[['استقبال طلبات الخدمة','تسجيل احتياج العميل ومراجعته.'],['تقييم نطاق العمل','فهم تفاصيل الطلب وتحديد المطلوب.'],['تنسيق موعد التواصل','التواصل مع العميل لمراجعة التفاصيل.']],
      benefits:['استقبال تفاصيل الطلب بوضوح','مراجعة نوع الخدمة المطلوبة','توضيح الخطوات التالية','التواصل لتأكيد نطاق الخدمة'],
      faqs:[['كيف أبدأ طلب الخدمة؟','اتصل مباشرة أو أرسل رسالة عبر واتساب.'],['هل يمكن طلب أكثر من خدمة؟','اذكر الخدمات المطلوبة عند التواصل معنا.'],['متى يتم التواصل معي؟','نراجع تفاصيلك ونوضح لك الخطوات التالية عند التواصل.']]
    }
  };
  const AREA_MAP = {
    'الدمام':['الخبر','الظهران','القطيف','سيهات'],
    'الخبر':['الدمام','الظهران','القطيف'],
    'الظهران':['الدمام','الخبر'],
    'الرياض':['الدرعية','الخرج'],
    'جدة':['بحرة'],
    'مكة':['جدة','الطائف'],
    'المدينة المنورة':['ينبع'],
    'المدينة':['ينبع']
  };
  const SECTION_KEYS=['hero','trust','about','services','symptoms','benefits','mid_cta','process','gallery','seo','faq','contact'];
  const SECTION_LABELS={hero:'المقدمة والصورة الرئيسية',trust:'عناصر الثقة',about:'عن الخدمة',services:'الخدمات',symptoms:'متى تحتاج إلى الخدمة؟',benefits:'المميزات والفوائد',mid_cta:'دعوة للتواصل',process:'خطوات العمل',gallery:'معرض الصور',seo:'دليل الخدمة ونطاق التغطية',faq:'الأسئلة الشائعة',contact:'خيارات الاتصال وواتساب'};
  const DEFAULT_SECTION_ORDER=[...SECTION_KEYS];
  const TEMPLATE_LABELS={nexora_signature:'قالب الشركة الاحترافي',premium_service:'خدمات احترافية',gallery_focus:'معرض بصري',trust_first:'إبراز الثقة',editorial:'تحريري',local_expert:'خبير محلي',conversion_focus:'تحويلات مباشرة',clean_modern:'عصري هادئ'};
  const IMAGE_LIBRARY={
    leak:[PEXELS.leak,{url:'https://images.pexels.com/photos/15206136/pexels-photo-15206136.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أنبوب مياه يظهر عليه تسرب',credit:'Pexels'},{url:'https://images.pexels.com/photos/39885416/pexels-photo-39885416.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'فني يعمل على تمديدات المياه',credit:'Pexels'},{url:'https://images.pexels.com/photos/29226620/pexels-photo-29226620.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'تركيب وصلات السباكة',credit:'Pexels'},{url:'https://images.pexels.com/photos/6419128/pexels-photo-6419128.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أعمال تمديدات المياه',credit:'Pexels'},{url:'https://images.pexels.com/photos/16934775/pexels-photo-16934775.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'تفاصيل شبكة الصرف',credit:'Pexels'}],
    roof:[PEXELS.roof,{url:'https://images.pexels.com/photos/39238314/pexels-photo-39238314.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'تجهيز غشاء عزل السطح',credit:'Pexels'},{url:'https://images.pexels.com/photos/38781389/pexels-photo-38781389.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'تطبيق عزل مائي على سطح',credit:'Pexels'},{url:'https://images.pexels.com/photos/38781380/pexels-photo-38781380.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أعمال صيانة وعزل الأسطح',credit:'Pexels'},{url:'https://images.pexels.com/photos/38781391/pexels-photo-38781391.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'طبقات حماية السطح',credit:'Pexels'},{url:'https://images.pexels.com/photos/31771166/pexels-photo-31771166.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'فني ينفذ أعمال عزل',credit:'Pexels'}],
    tank:[PEXELS.tank,{url:'https://images.pexels.com/photos/7004241/pexels-photo-7004241.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'خزان مياه ومعدات خدمة',credit:'Pexels'},{url:'https://images.pexels.com/photos/16442673/pexels-photo-16442673.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'معدات معالجة الخزانات',credit:'Pexels'},{url:'https://images.pexels.com/photos/8646781/pexels-photo-8646781.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'خزان مياه علوي',credit:'Pexels'},{url:'https://images.pexels.com/photos/35290675/pexels-photo-35290675.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أعمال فنية مرتبطة بالخزانات',credit:'Pexels'}],
    plumbing:[PEXELS.plumbing,{url:'https://images.pexels.com/photos/39885416/pexels-photo-39885416.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'صيانة مواسير المياه',credit:'Pexels'},{url:'https://images.pexels.com/photos/29226620/pexels-photo-29226620.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'تركيب وصلة سباكة',credit:'Pexels'},{url:'https://images.pexels.com/photos/6419128/pexels-photo-6419128.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أعمال أدوات صحية',credit:'Pexels'},{url:'https://images.pexels.com/photos/12880833/pexels-photo-12880833.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'فنيون يصلحون تمديدات',credit:'Pexels'},{url:'https://images.pexels.com/photos/32588548/pexels-photo-32588548.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'فني صيانة يعمل على وصلة مياه',credit:'Pexels'},{url:'https://images.pexels.com/photos/15206136/pexels-photo-15206136.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أنبوب مياه يحتاج إلى صيانة',credit:'Pexels'}],
    general:[PEXELS.general,{url:'https://images.pexels.com/photos/32588548/pexels-photo-32588548.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'خدمة فنية ميدانية',credit:'Pexels'},{url:'https://images.pexels.com/photos/39885416/pexels-photo-39885416.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أعمال صيانة',credit:'Pexels'},{url:'https://images.pexels.com/photos/6419128/pexels-photo-6419128.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'أدوات ومعدات فنية',credit:'Pexels'},{url:'https://images.pexels.com/photos/12880833/pexels-photo-12880833.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'فريق فني في موقع عمل',credit:'Pexels'},{url:'https://images.pexels.com/photos/35290675/pexels-photo-35290675.jpeg?auto=compress&cs=tinysrgb&w=1400',title:'معدات فحص وصيانة المياه',credit:'Pexels'}]
  };
  let activeImageChoices=[],selectedHeroImage=null;
  let sectionOrder=[...DEFAULT_SECTION_ORDER],pageAnalytics=[],siteAnalytics=null,analyticsLoading=false;
  let pages=[],settings=null,loading=false,healthLoading=false,selectedPageId=null,selectedAreas=[],selectedServices=[],serviceSelectionInitialized=false,slugTouched=false,waTouched=false;
  const val=id=>(byId(id)?.value||'').trim();
  const safe=value=>(ctx()?.escape||(x=>String(x??'')))(value);
  const profile=()=>PROFILES[val('landingServiceType')]||PROFILES.general;
  function slugify(value){
    const map={'أ':'a','إ':'e','آ':'a','ا':'a','ب':'b','ت':'t','ث':'th','ج':'j','ح':'h','خ':'kh','د':'d','ذ':'th','ر':'r','ز':'z','س':'s','ش':'sh','ص':'s','ض':'d','ط':'t','ظ':'z','ع':'a','غ':'gh','ف':'f','ق':'q','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'w','ي':'y','ى':'a','ة':'h','ء':'','ؤ':'w','ئ':'y'};
    let s=String(value||'').toLowerCase().split('').map(c=>map[c]??c).join('').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').replace(/-{2,}/g,'-');
    return (s.length<2?`service-${Date.now().toString().slice(-6)}`:s).slice(0,70).replace(/-+$/,'');
  }
  function phoneDigits(value){return String(value||'').replace(/[^0-9]/g,'');}
  function setMessage(id,message,type=''){const n=byId(id);if(!n)return;n.textContent=message||'';n.classList.toggle('error',type==='error');n.classList.toggle('success',type==='success');}
  function setBusy(button,busy,label){if(!button)return;button.disabled=busy;if(label)button.textContent=label;}
  function normalizeSectionOrder(input){
    const source=Array.isArray(input)?input:DEFAULT_SECTION_ORDER;
    const unique=source.filter((key,index)=>SECTION_KEYS.includes(key)&&source.indexOf(key)===index);
    return [...unique,...DEFAULT_SECTION_ORDER.filter(key=>!unique.includes(key))];
  }
  function renderSectionOrder(){
    const host=byId('landingSectionOrder');if(!host)return;
    host.innerHTML=sectionOrder.map((key,index)=>`<li><strong>${safe(SECTION_LABELS[key]||key)}</strong><div class="landing-section-order-actions"><button type="button" data-section-move="${key}" data-direction="up" aria-label="تقديم ${safe(SECTION_LABELS[key])}" ${index===0?'disabled':''}>↑</button><button type="button" data-section-move="${key}" data-direction="down" aria-label="تأخير ${safe(SECTION_LABELS[key])}" ${index===sectionOrder.length-1?'disabled':''}>↓</button></div></li>`).join('');
  }
  function moveSection(key,direction){
    const index=sectionOrder.indexOf(key),next=index+(direction==='up'?-1:1);
    if(index<0||next<0||next>=sectionOrder.length)return;
    [sectionOrder[index],sectionOrder[next]]=[sectionOrder[next],sectionOrder[index]];
    renderSectionOrder();preview();
  }
  function sectionOrderCss(order){
    const safeOrder=normalizeSectionOrder(order);
    return `#nl-main{display:flex;flex-direction:column}#nl-main>[data-nl-section]{order:99}${safeOrder.map((key,i)=>`#nl-main>[data-nl-section="${key}"]{order:${i}}`).join('')}`;
  }
  function currentProfile(){const p=profile();return {...p,hero:p.hero(val('landingCity')||'مدينتك'),subtitle:p.subtitle(val('landingBusinessName')||ctx()?.siteName||'اسم الشركة',val('landingCity')||'مدينتك'),about:p.about(val('landingBusinessName')||ctx()?.siteName||'اسم الشركة',val('landingCity')||'مدينتك')};}
  function syncSiteIdentity(){
    const name=ctx()?.siteName||'';const domain=ctx()?.siteDomain||'';
    if(byId('landingBusinessName'))byId('landingBusinessName').value=name;
    if(byId('landingSiteName'))byId('landingSiteName').textContent=name||'اسم الموقع غير متاح';
    if(byId('landingSiteDomain'))byId('landingSiteDomain').textContent=domain||'الدومين غير متاح';
    if(byId('landingUrlDomain'))byId('landingUrlDomain').textContent=domain||'your-domain.com';
    if(byId('landingBusinessName'))byId('landingBusinessName').title=`الاسم مأخوذ من الموقع المسجل: ${name}`;
  }
  function updateGeneratedFields(forceSlug=false){
    const city=val('landingCity'),p=currentProfile(),business=val('landingBusinessName')||ctx()?.siteName||'';
    const title=`${p.service} في ${city||'مدينتك'}`;
    if(byId('landingPageTitle'))byId('landingPageTitle').value=title;
    if(byId('landingHeroTitle'))byId('landingHeroTitle').value=p.hero;
    if(byId('landingHeroSubtitle'))byId('landingHeroSubtitle').value=p.subtitle;
    if(byId('landingAbout'))byId('landingAbout').value=p.about;
    if(byId('landingSeoTitle'))byId('landingSeoTitle').value=title;
    if(byId('landingSeoDescription'))byId('landingSeoDescription').value=`${p.service} في ${city||'مدينتك'} من ${business}. تعرف على تفاصيل الخدمة ونطاق التغطية وخيارات التواصل، واطلب مراجعة احتياجك الآن.`.slice(0,160);
    if(forceSlug||!slugTouched||!val('landingSlug')){byId('landingSlug').value=slugify(`${p.service} ${city}`);slugTouched=false;}
    if(!serviceSelectionInitialized){selectedServices=p.services.map((_,i)=>i);serviceSelectionInitialized=true;}
    renderServiceSuggestions();
    renderAreaSuggestions(forceSlug);
    activeImageChoices=imageChoicesForProfile();
    if(!selectedHeroImage||!activeImageChoices.some(item=>item.url===selectedHeroImage.url))selectedHeroImage=activeImageChoices[0];
    if(byId('landingImagePreview'))byId('landingImagePreview').src=selectedHeroImage.url;
    if(byId('landingImageTitle'))byId('landingImageTitle').textContent=selectedHeroImage.title;
    if(byId('landingImageCredit'))byId('landingImageCredit').textContent=`صورة من مكتبة Pexels · ${activeImageChoices.length} اختيارات متاحة`;
    renderImageChoices();
    preview();
  }
  function renderAreaSuggestions(reset=false){
    const node=byId('landingAreaSuggestions');if(!node)return;
    const city=val('landingCity');const related=AREA_MAP[city]||[];
    if(reset||!selectedAreas.length)selectedAreas=city?[city]:[];
    else if(city&&!selectedAreas.includes(city))selectedAreas=[city,...selectedAreas.filter(x=>x!==city)];
    const options=[...(city?[city]:[]),...related];
    node.innerHTML=options.map((area,i)=>`<label class="landing-chip ${selectedAreas.includes(area)?'is-selected':''}"><input type="checkbox" data-area-choice="${safe(area)}" ${selectedAreas.includes(area)?'checked':''}><span>${safe(area)}</span>${i===0?'<small>المدينة</small>':''}</label>`).join('')||'<span class="landing-empty-chip">اكتب المدينة أولًا لاقتراح نطاق الخدمة.</span>';
    node.querySelectorAll('[data-area-choice]').forEach(input=>input.addEventListener('change',()=>{const area=input.dataset.areaChoice;if(input.checked&&!selectedAreas.includes(area))selectedAreas.push(area);else selectedAreas=selectedAreas.filter(x=>x!==area);renderAreaSuggestions(false);preview();}));
  }
  function renderServiceSuggestions(){
    const node=byId('landingServiceSuggestions');if(!node)return;const p=profile();
    node.innerHTML=p.services.map(([name],i)=>`<label class="landing-chip ${selectedServices.includes(i)?'is-selected':''}"><input type="checkbox" data-service-choice="${i}" ${selectedServices.includes(i)?'checked':''}><span>${safe(name)}</span></label>`).join('');
    node.querySelectorAll('[data-service-choice]').forEach(input=>input.addEventListener('change',()=>{const i=Number(input.dataset.serviceChoice);if(input.checked&&!selectedServices.includes(i))selectedServices.push(i);else selectedServices=selectedServices.filter(x=>x!==i);renderServiceSuggestions();preview();}));
    const benefitList=p.benefits.slice(0,4).map(x=>`<span>✓ ${safe(x)}</span>`).join('');
    if(byId('landingAutoSummary'))byId('landingAutoSummary').innerHTML=`<div class="landing-generated-summary-title">محتوى ومميزات جاهزة للصفحة</div><div class="landing-generated-benefits">${benefitList}</div><div class="landing-generated-summary-note">سيتم إنشاء صفحة موسعة تشمل مقدمة SEO، خدمات ومؤشرات المشكلة، خطوات الطلب، معرضًا يصل إلى 6 صور فوتوغرافية مناسبة للخدمة، وأسئلة شائعة وأزرار اتصال وواتساب متكررة.</div>`;
  }
  function templateCss(key){
    const templates={
      nexora_signature:`
        body.template-nexora_signature{--nl-template-accent:#d7a653;--nl-template-ink:#102b3f;background:#fff;color:#1d2c36}
        body.template-nexora_signature .nl-hero{min-height:650px;background-color:#102b3f;background-position:center 38%}
        body.template-nexora_signature .nl-hero-inner{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(240px,.65fr);gap:44px;padding:96px 0 112px}
        body.template-nexora_signature .nl-hero-card{display:block;padding:28px;border:1px solid #d7a65370;border-radius:22px;background:linear-gradient(145deg,#ffffff25,#ffffff0a);box-shadow:0 24px 65px #081a2b44;backdrop-filter:blur(15px)}
        body.template-nexora_signature .nl-trust-strip{background:#f7f5f0;border-block:1px solid #ece6dc}
        body.template-nexora_signature .nl-card,body.template-nexora_signature .nl-contact-option{border-radius:20px;box-shadow:0 14px 40px #102b3f12}
        body.template-nexora_signature .nl-btn-primary{background:#d7a653;color:#152b39}
        body.template-nexora_signature .nl-gallery-item img{border-radius:18px}
        @media(max-width:760px){body.template-nexora_signature .nl-hero-inner{grid-template-columns:1fr;gap:20px;padding:58px 0 88px}}
      `,
      premium_service:`
        body.template-premium_service{--nl-template-accent:#b99a61;background:#f3eee4;color:#252e34}
        body.template-premium_service .nl-topbar{background:#f8f4eb;border-bottom:1px solid #ded2bd}
        body.template-premium_service .nl-brand{color:#2c3338;letter-spacing:.2px}
        body.template-premium_service .nl-hero{min-height:690px;background-position:center 42%;background-color:#27313a}
        body.template-premium_service .nl-hero-overlay{background:linear-gradient(180deg,rgba(21,28,34,.62),rgba(21,28,34,.88))}
        body.template-premium_service .nl-hero-inner{grid-template-columns:1fr;max-width:940px;text-align:center;gap:22px;padding:92px 0 116px}
        body.template-premium_service .nl-hero-copy{max-width:880px;margin:auto}
        body.template-premium_service .nl-hero h1{max-width:840px;margin:20px auto;font-size:clamp(38px,5vw,66px);letter-spacing:.1px}
        body.template-premium_service .nl-hero p{margin:auto;max-width:760px}
        body.template-premium_service .nl-hero-actions,body.template-premium_service .nl-trust{justify-content:center}
        body.template-premium_service .nl-hero-card{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:8px 22px;max-width:720px;width:100%;margin:8px auto 0;padding:20px 25px;border:1px solid #d0b779;border-radius:9px;background:#f8f1e2;color:#24313a;backdrop-filter:none;box-shadow:0 18px 55px #090f1540;text-align:right}
        body.template-premium_service .nl-hero-card-tag{grid-column:1/-1;color:#98783e;margin:0}
        body.template-premium_service .nl-hero-card strong{color:#202f38;font-size:25px}
        body.template-premium_service .nl-hero-card p{color:#626b6f;font-size:12px;margin:0}
        body.template-premium_service .nl-hero-card .nl-text-link{color:#8b6a31}
        body.template-premium_service .nl-section{padding:76px 0}
        body.template-premium_service .nl-section-head h2{font-weight:700;letter-spacing:.2px}
        body.template-premium_service .nl-card{background:#fbf8f1;border:1px solid #e3d8c5;border-radius:8px;box-shadow:0 8px 22px #493d2910}
        body.template-premium_service .nl-card-icon{background:#e9dfcd;color:#826633}
        body.template-premium_service .nl-contact-option{border:1px solid #d9ccb6;border-radius:9px;box-shadow:none;background:#fbf8f1}
        body.template-premium_service .nl-btn-primary{background:#b99a61;color:#202a30;border-radius:6px}
        body.template-premium_service .nl-floating-contact a{border-radius:7px}
        @media(max-width:760px){body.template-premium_service .nl-hero-inner{grid-template-columns:1fr;padding:58px 0 88px}body.template-premium_service .nl-hero-card{grid-template-columns:1fr;text-align:center}body.template-premium_service .nl-hero-card-tag{grid-column:auto}}
      `,
      gallery_focus:`
        body.template-gallery_focus{--nl-template-accent:#bf8c52;background:#fff;color:#1d2c36}
        body.template-gallery_focus .nl-hero{min-height:730px;align-items:flex-end;background-position:center 48%;background-color:#102b3f}
        body.template-gallery_focus .nl-hero-overlay{background:linear-gradient(0deg,rgba(5,20,31,.94),rgba(5,20,31,.48) 52%,rgba(5,20,31,.08))}
        body.template-gallery_focus .nl-hero-inner{grid-template-columns:1fr;max-width:1140px;padding:90px 0 110px}
        body.template-gallery_focus .nl-hero-copy{max-width:760px;padding:32px;border:1px solid #ffffff3d;border-radius:20px;background:#071d2bc9;backdrop-filter:blur(8px)}
        body.template-gallery_focus .nl-hero-card{display:none}
        body.template-gallery_focus .nl-hero h1{font-size:clamp(36px,5vw,60px)}
        body.template-gallery_focus .nl-gallery-v4{grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:220px;gap:15px}
        body.template-gallery_focus .nl-gallery-feature{grid-column:span 2;grid-row:span 2}
        body.template-gallery_focus .nl-gallery-item{border-radius:5px}
        body.template-gallery_focus .nl-gallery-item img{border-radius:5px}
        body.template-gallery_focus .nl-gallery-item figcaption{font-size:13px;padding:35px 18px 15px}
        body.template-gallery_focus #nl-main>[data-nl-section="gallery"]{background:#f3f0eb}
        body.template-gallery_focus .nl-card{border-radius:8px;box-shadow:none}
        @media(max-width:760px){body.template-gallery_focus .nl-hero{min-height:600px}body.template-gallery_focus .nl-hero-inner{grid-template-columns:1fr;padding:52px 0 90px}body.template-gallery_focus .nl-hero-copy{padding:22px}body.template-gallery_focus .nl-gallery-v4{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:145px}body.template-gallery_focus .nl-gallery-feature{grid-column:span 2;grid-row:span 1}}
      `,
      trust_first:`
        body.template-trust_first{--nl-template-accent:#9a7a45;background:#faf8f3;color:#24333b}
        body.template-trust_first .nl-hero{min-height:545px;background-position:center 44%}
        body.template-trust_first .nl-hero-overlay{background:linear-gradient(100deg,rgba(7,30,46,.91),rgba(19,55,73,.72))}
        body.template-trust_first .nl-hero-inner{grid-template-columns:minmax(0,1.25fr) minmax(250px,.75fr);gap:30px;padding:72px 0 94px}
        body.template-trust_first .nl-hero-card{display:block;background:#f8f4eb;color:#20313b;border:1px solid #e1d4bb;border-radius:14px;box-shadow:0 16px 40px #102b3f24;backdrop-filter:none;padding:26px}
        body.template-trust_first .nl-hero-card strong{color:#1c3544}
        body.template-trust_first .nl-hero-card p{color:#5e6b70}
        body.template-trust_first .nl-hero-card .nl-text-link{color:#8c6b35}
        body.template-trust_first .nl-trust-strip{padding:25px 0;background:#eee9de;border-block:1px solid #ddd2bf}
        body.template-trust_first .nl-trust-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:0;text-align:right}
        body.template-trust_first .nl-trust-grid>div{min-height:86px;padding:16px;border:1px solid #e1d8c8;border-radius:12px;background:#fff;box-shadow:0 8px 20px #352d1e0b;text-align:right}
        body.template-trust_first .nl-trust-icon{background:#e9e0ce;color:#846633}
        body.template-trust_first .nl-card,body.template-trust_first .nl-contact-option{border:1px solid #e4ddcf;border-radius:14px;box-shadow:0 8px 25px #24333b0a}
        body.template-trust_first .nl-section-contact{background:#eee9de}
        @media(max-width:760px){body.template-trust_first .nl-hero-inner{grid-template-columns:1fr;padding:55px 0 82px}body.template-trust_first .nl-trust-grid{grid-template-columns:1fr}}
      `,
      editorial:`
        body.template-editorial{--nl-template-accent:#9d7144;background:#fcfbf8;color:#27343a}
        body.template-editorial .nl-topbar{border-bottom:1px solid #ded8ce;background:#fcfbf8}
        body.template-editorial .nl-hero{min-height:620px;background-position:center;background-color:#d9d3c8}
        body.template-editorial .nl-hero-overlay{background:linear-gradient(90deg,rgba(241,237,228,.96),rgba(241,237,228,.88) 55%,rgba(35,48,56,.12))}
        body.template-editorial .nl-hero-inner{grid-template-columns:1fr;max-width:1000px;padding:76px 0}
        body.template-editorial .nl-hero-copy{max-width:820px;padding:42px 46px;background:#fcfbf8;border-inline-start:5px solid #9d7144;box-shadow:0 22px 65px #29333b18}
        body.template-editorial .nl-hero h1{color:#24343d;font-size:clamp(38px,5vw,64px);line-height:1.35}
        body.template-editorial .nl-hero p{color:#59656b}
        body.template-editorial .nl-hero .nl-kicker{color:#8b693e;background:#f1eadf;border-color:#e5d9c7}
        body.template-editorial .nl-hero-card{display:none}
        body.template-editorial .nl-hero-actions{justify-content:flex-start}
        body.template-editorial .nl-hero .nl-btn-outline{border-color:#b9aa93;color:#4b565b;background:transparent}
        body.template-editorial .nl-section-head{text-align:right;max-width:none;margin:0 0 30px;padding-inline-start:18px;border-inline-start:3px solid #9d7144}
        body.template-editorial .nl-about-grid{grid-template-columns:.8fr 1.2fr;gap:55px}
        body.template-editorial .nl-card-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 26px}
        body.template-editorial .nl-card{padding:24px 8px;border:0;border-top:1px solid #cfc7ba;border-radius:0;background:transparent;box-shadow:none}
        body.template-editorial .nl-card-icon{border-radius:3px;background:#e9e2d7;color:#7a5a35}
        body.template-editorial .nl-faq details{border:0;border-bottom:1px solid #d9d3c9;border-radius:0;background:transparent;box-shadow:none}
        body.template-editorial .nl-contact-option{border-radius:0;border:1px solid #d8d1c6;box-shadow:none}
        body.template-editorial .nl-floating-contact a{border-radius:4px}
        @media(max-width:760px){body.template-editorial .nl-hero-inner{grid-template-columns:1fr;padding:48px 0}body.template-editorial .nl-hero-copy{padding:25px 22px}body.template-editorial .nl-about-grid{grid-template-columns:1fr;gap:25px}body.template-editorial .nl-card-grid{grid-template-columns:1fr}}
      `,
      local_expert:`
        body.template-local_expert{--nl-template-accent:#287765;background:#f5f4ed;color:#21353d}
        body.template-local_expert .nl-topbar{background:#f5f4ed;border-bottom:1px solid #e0e2d7}
        body.template-local_expert .nl-hero{min-height:640px;background-position:center 38%;background-color:#183f43}
        body.template-local_expert .nl-hero-overlay{background:linear-gradient(100deg,rgba(9,37,43,.93),rgba(17,70,68,.66))}
        body.template-local_expert .nl-hero-inner{grid-template-columns:minmax(0,1.1fr) minmax(260px,.9fr);gap:36px;padding:86px 0 108px}
        body.template-local_expert .nl-hero-card{display:block;padding:30px;border:2px solid #d3c9a8;border-radius:14px;background:#f8f6ed;color:#244148;backdrop-filter:none;box-shadow:0 18px 45px #09272a45}
        body.template-local_expert .nl-hero-card strong{color:#174c4b}
        body.template-local_expert .nl-hero-card p{color:#536c69}
        body.template-local_expert .nl-hero-card .nl-text-link{color:#287765}
        body.template-local_expert .nl-trust-strip{background:#e8eee7;border-block:1px solid #d6e1d5}
        body.template-local_expert .nl-trust-grid>div{padding:12px;border-radius:10px;background:#fff}
        body.template-local_expert .nl-trust-icon{background:#e0eee5;color:#287765}
        body.template-local_expert .nl-area{background:#dcebe3;color:#1c6755;border:1px solid #c5dfd0}
        body.template-local_expert .nl-seo-location{border:1px solid #cbded1;background:#f9fcf8;border-radius:12px}
        body.template-local_expert .nl-contact-option{border:1px solid #cddfd3;border-radius:13px;box-shadow:0 8px 24px #194c3c0a}
        body.template-local_expert .nl-btn-primary{background:#287765;color:#fff}
        @media(max-width:760px){body.template-local_expert .nl-hero-inner{grid-template-columns:1fr;padding:55px 0 90px}body.template-local_expert .nl-trust-grid{grid-template-columns:1fr}}
      `,
      conversion_focus:`
        body.template-conversion_focus{--nl-template-accent:#d16d44;background:#fff9f5;color:#2b3035}
        body.template-conversion_focus .nl-topbar{background:#fff9f5;border-bottom:1px solid #f0ddd4}
        body.template-conversion_focus .nl-hero{min-height:565px;background-position:center 43%;background-color:#3d2b29}
        body.template-conversion_focus .nl-hero-overlay{background:linear-gradient(90deg,rgba(44,25,23,.92),rgba(80,42,34,.72))}
        body.template-conversion_focus .nl-hero-inner{grid-template-columns:1fr;max-width:980px;text-align:center;padding:78px 0 100px}
        body.template-conversion_focus .nl-hero-copy{max-width:900px;margin:auto}
        body.template-conversion_focus .nl-hero h1{max-width:900px;margin:16px auto;font-size:clamp(36px,5vw,61px)}
        body.template-conversion_focus .nl-hero p{margin:auto;max-width:780px}
        body.template-conversion_focus .nl-hero-card{display:none}
        body.template-conversion_focus .nl-hero-actions,body.template-conversion_focus .nl-trust{justify-content:center}
        body.template-conversion_focus .nl-hero-actions .nl-btn{min-width:210px;min-height:58px;border-radius:12px;font-size:15px}
        body.template-conversion_focus .nl-trust span{padding:6px 12px;border:1px solid #ffffff35;border-radius:30px;background:#ffffff12}
        body.template-conversion_focus .nl-section-contact{background:#282d31}
        body.template-conversion_focus .nl-section-contact .nl-section-head h2{color:#fff}
        body.template-conversion_focus .nl-section-contact .nl-section-head p{color:#d5dcdf}
        body.template-conversion_focus .nl-contact-options{max-width:980px;gap:14px}
        body.template-conversion_focus .nl-contact-option{border:2px solid #f0d2c3;border-radius:14px;box-shadow:0 14px 34px #160d0b24}
        body.template-conversion_focus .nl-btn-primary{background:#d16d44;color:#fff}
        body.template-conversion_focus .nl-floating-contact a{border-radius:12px}
        @media(max-width:760px){body.template-conversion_focus .nl-hero-inner{grid-template-columns:1fr;padding:55px 0 90px}body.template-conversion_focus .nl-hero-actions{display:grid;grid-template-columns:1fr}body.template-conversion_focus .nl-hero-actions .nl-btn{width:100%}body.template-conversion_focus .nl-contact-options{grid-template-columns:1fr}}
      `,
      clean_modern:`
        body.template-clean_modern{--nl-template-accent:#3d8990;background:#f2f7f7;color:#24343c}
        body.template-clean_modern .nl-topbar{background:#f8fbfb;border-bottom:1px solid #dce8e8}
        body.template-clean_modern .nl-hero{min-height:555px;background-position:center;background-color:#e2eeee}
        body.template-clean_modern .nl-hero-overlay{background:linear-gradient(100deg,rgba(238,247,246,.96),rgba(238,247,246,.86) 52%,rgba(23,72,79,.10))}
        body.template-clean_modern .nl-hero-inner{grid-template-columns:minmax(0,1.05fr) minmax(240px,.95fr);gap:28px;padding:76px 0 104px}
        body.template-clean_modern .nl-hero-copy{max-width:740px;padding:34px;border-radius:24px;background:#ffffffed;box-shadow:0 18px 50px #2b505012}
        body.template-clean_modern .nl-hero h1{color:#1b414b;font-size:clamp(34px,4.8vw,56px)}
        body.template-clean_modern .nl-hero p{color:#5b6d72}
        body.template-clean_modern .nl-hero .nl-kicker{color:#31767d;background:#e5f1f0;border:1px solid #d1e4e2}
        body.template-clean_modern .nl-hero-card{display:block;padding:27px;border:1px solid #d4e6e3;border-radius:24px;background:#dceceb;color:#20434a;box-shadow:none;backdrop-filter:none}
        body.template-clean_modern .nl-hero-card strong{color:#1d555d}
        body.template-clean_modern .nl-hero-card p{color:#526b70}
        body.template-clean_modern .nl-hero-card .nl-text-link{color:#26777d}
        body.template-clean_modern .nl-section-soft{background:#eaf2f2}
        body.template-clean_modern .nl-card,body.template-clean_modern .nl-contact-option{border:1px solid #d9e8e7;border-radius:14px;box-shadow:none;background:#fff}
        body.template-clean_modern .nl-card-icon{background:#e5f2f0;color:#37838a}
        body.template-clean_modern .nl-btn-primary{background:#3d8990;color:#fff;border-radius:12px}
        body.template-clean_modern .nl-gallery-item{border-radius:14px}
        @media(max-width:760px){body.template-clean_modern .nl-hero-inner{grid-template-columns:1fr;padding:52px 0 88px}body.template-clean_modern .nl-hero-copy{padding:23px}body.template-clean_modern .nl-hero-card{padding:22px}}
      `
    };
    return templates[key]||templates.nexora_signature;
  }

  function imageChoicesForProfile(){const key=profile().image;return IMAGE_LIBRARY[key]||IMAGE_LIBRARY.general;}
  function renderImageChoices(){
    const host=byId('landingImageChoices');if(!host)return;
    host.innerHTML=activeImageChoices.map((item,index)=>`<button type="button" class="landing-image-choice ${selectedHeroImage?.url===item.url?'is-selected':''}" data-landing-image-index="${index}" aria-pressed="${selectedHeroImage?.url===item.url?'true':'false'}"><img src="${safe(item.url)}" alt="${safe(item.title)}" loading="lazy"><span>${safe(item.title)}</span><small>${selectedHeroImage?.url===item.url?'الصورة المختارة':'اختيار الصورة'}</small></button>`).join('');
  }
  function buildPayload(){
    const p=profile(),city=val('landingCity'),business=ctx()?.siteName||val('landingBusinessName'),title=`${p.service} في ${city}`;
    const campaigns=ctx()?.campaignRows||[];const selectedCampaign=campaigns.find(row=>String(row.campaign_id||'')===val('landingCampaignId'));
    const image=selectedHeroImage||PEXELS[p.image]||PEXELS.general;
    const selected=selectedServices.length?selectedServices:[0];
    const services=selected.map(i=>p.services[i]?.[0]).filter(Boolean);
    return {
      business_name:business,page_title:title,slug:slugify(val('landingSlug')||title),service_type:val('landingServiceType')||'general',
      phone:val('landingPhone'),whatsapp:val('landingWhatsapp')||val('landingPhone'),city,
      service_areas:selectedAreas.length?selectedAreas:[city],services,
      hero_title:p.hero(city),hero_subtitle:p.subtitle(business,city),about_text:p.about(business,city),benefits:p.benefits,
      hero_image_url:image.url,image_credit:image.credit||'Pexels',image_preset:({foam:'roof',general:'leak'}[p.image]||p.image),custom_image_url:image.url,
      campaign_id:selectedCampaign?.campaign_id||null,campaign_name:selectedCampaign?.name||selectedCampaign?.campaign_name||null,
      seo_title:val('landingSeoTitle')||title,seo_description:val('landingSeoDescription')||`${p.service} في ${city} من ${business}. تعرف على تفاصيل الخدمة ونطاق التغطية وخيارات التواصل واطلب مراجعة احتياجك الآن.`.slice(0,160),
      template_key:val('landingTemplateKey')||'nexora_signature',section_order:normalizeSectionOrder(sectionOrder),template_version:'nexora-service-v6-distinct-template-layouts'
    };
  }
  let previewTimer=null;
  const previewFrameHtml=new WeakMap();
  function sendPreviewFrame(frame){
    const html=previewFrameHtml.get(frame);if(!html||!frame?.contentWindow)return;
    try{frame.contentWindow.postMessage({type:'NEXORA_LANDING_PREVIEW',html},'*');}
    catch(error){console.warn('NEXORA preview update failed:',error);}
  }
  function renderPreviewFrame(frame,html){
    if(!frame)return;
    previewFrameHtml.set(frame,html);
    const previewUrl=new URL('/nexora/landing-preview.html',window.location.origin).href;
    if(frame.dataset.previewBridgeUrl!==previewUrl){
      frame.dataset.previewBridgeUrl=previewUrl;frame.dataset.previewBridgeReady='0';
      frame.addEventListener('load',()=>{frame.dataset.previewBridgeReady='1';sendPreviewFrame(frame);},{once:true});
      frame.src=previewUrl;
      return;
    }
    if(frame.dataset.previewBridgeReady==='1')sendPreviewFrame(frame);
  }
  function preview(){
    clearTimeout(previewTimer);
    previewTimer=setTimeout(()=>{
      const frame=byId('landingBuilderPreviewFrame');if(frame)renderPreviewFrame(frame,renderPageDocument());
      const p=buildPayload();
      if(byId('landingUrlDomain'))byId('landingUrlDomain').textContent=ctx()?.siteDomain||'your-domain.com';
      if(byId('landingUrlSlug'))byId('landingUrlSlug').textContent=p.slug;
    },220);
  }
  function renderPageDocument(){
    const p=buildPayload(),profileData=profile();
    const image=selectedHeroImage||PEXELS[profileData.image]||PEXELS.general,tel=phoneDigits(p.phone),wa=phoneDigits(p.whatsapp),waText=encodeURIComponent(`مرحبًا، أريد الاستفسار عن ${p.page_title}`);
    const photo=(id)=>`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;
    const photoSets={
      leak:[photo(15206136),photo(39885416),photo(29226620),photo(6419128),photo(16934775)],
      plumbing:[photo(39885416),photo(29226620),photo(6419128),photo(15206136),photo(12880833)],
      roof:[photo(39238314),photo(38781389),photo(38781380),photo(38781391),photo(31771166)],
      foam:[photo(38781390),photo(39238314),photo(38781380),photo(38781389),photo(31771166)],
      tank:[photo(7004241),photo(16442673),photo(8646781),photo(35290675),photo(12880833)],
      general:[photo(32588548),photo(39885416),photo(6419128),photo(15206136)]
    };
    const gallery=[image.url,...(photoSets[p.service_type]||photoSets.general)].filter((src,i,all)=>all.indexOf(src)===i).slice(0,6);
    const serviceCards=(p.services.length?p.services:[profileData.service]).map((name)=>{const item=profileData.services.find(x=>x[0]===name);return `<article class="nl-card nl-reveal"><span class="nl-card-icon">◈</span><h3>${safe(name)}</h3><p>${safe(item?.[1]||'تواصل معنا لمعرفة تفاصيل الخدمة المناسبة.')}</p><a class="nl-card-link" href="#nl-contact">استفسر عن الخدمة ←</a></article>`;}).join('');
    const benefitCards=profileData.benefits.map((name,i)=>`<article class="nl-benefit nl-reveal"><span class="nl-benefit-index">0${i+1}</span><div><h3>${safe(name)}</h3><p>نراجع التفاصيل ونوضح المعلومات المرتبطة بالخدمة قبل الاتفاق على الخطوات التالية.</p></div></article>`).join('');
    const areaTags=(p.service_areas.length?p.service_areas:[p.city]).map(name=>`<span class="nl-area">${safe(name)}</span>`).join('');
    const faqs=profileData.faqs.map(([q,a])=>`<details class="nl-reveal"><summary>${safe(q)}</summary><p>${safe(a)}</p></details>`).join('');
    const domain=ctx()?.siteDomain||'your-domain.com',cssUrl=`${window.location.origin}/nexora/assets/css/public-landing-page.css?v=20270101-builder-v4-4`;
    const telLink=`tel:+${tel}`,waLink=`https://wa.me/${wa}?text=${waText}`;
    const galleryHtml=gallery.map((src,i)=>`<figure class="nl-gallery-item nl-reveal ${i===0?'nl-gallery-feature':''}"><img src="${safe(src)}" alt="${safe(p.page_title)} في ${safe(p.city)} — ${i+1}" loading="lazy" onerror="this.remove();this.parentElement.classList.add('nl-image-failed')"><figcaption>${safe(p.page_title)} · ${safe(p.city)}</figcaption></figure>`).join('');
    const longIntro=`تساعد مراجعة تفاصيل ${p.page_title} في ${p.city} على فهم الاحتياج وتحديد نطاق الخدمة المناسب. تختلف ظروف كل موقع، لذلك نبدأ بمراجعة المعلومات التي يشاركها العميل ثم نوضح الخيارات والخطوات الممكنة وفق حالة الموقع.`;
    const process=[['وصف الاحتياج','شارك نوع الخدمة والعلامات التي لاحظتها وموقع العقار.'],['مراجعة التفاصيل','نراجع المعلومات ونحدد النقاط التي تحتاج إلى توضيح.'],['تحديد نطاق الخدمة','نوضح الخيارات المتاحة ومتطلبات المعاينة.'],['تنسيق التواصل','نتواصل معك لمراجعة التوفر والخطوات والموعد.']].map(([h,d],i)=>`<article class="nl-step nl-reveal"><span class="nl-step-number">0${i+1}</span><h3>${h}</h3><p>${d}</p></article>`).join('');
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#102b3f"><title>${safe(p.seo_title)}</title><meta name="description" content="${safe(p.seo_description)}"><link rel="stylesheet" href="${safe(cssUrl)}"><script>document.documentElement.classList.add('nl-motion-ready')</script><style>${sectionOrderCss(p.section_order)}${templateCss(p.template_key)}.nl-reveal{opacity:0;transform:translateY(18px);transition:opacity .65s ease,transform .65s ease}.nl-reveal.nl-visible{opacity:1;transform:none}.nl-hero-card{animation:nlCardFloat 7s ease-in-out infinite}@keyframes nlCardFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}@media(prefers-reduced-motion:reduce){.nl-reveal{opacity:1;transform:none;transition:none}.nl-hero-card{animation:none}}</style></head><body class="nexora-public-landing template-${safe(p.template_key)}"><a class="nl-skip-link" href="#nl-main">تخطي إلى المحتوى</a><header class="nl-wrap nl-topbar"><a class="nl-brand">${safe(p.business_name)}<small>${safe(p.city)} · ${safe(p.page_title)}</small></a><div class="nl-top-actions"><a class="nl-btn nl-btn-outline" href="${telLink}">اتصال مباشر</a><a class="nl-btn nl-btn-primary" href="${waLink}">واتساب</a></div></header><main id="nl-main"><section data-nl-section="hero" class="nl-hero" style="--nl-hero-image:url('${safe(image.url)}')"><div class="nl-hero-overlay"></div><div class="nl-wrap nl-hero-inner"><div class="nl-hero-copy nl-reveal"><span class="nl-kicker">${safe(p.business_name)} · ${safe(p.city)}</span><h1>${safe(p.hero_title)}</h1><p>${safe(p.hero_subtitle)}</p><div class="nl-hero-actions"><a class="nl-btn nl-btn-primary nl-btn-lg" href="${telLink}">☎ اتصل الآن</a><a class="nl-btn nl-btn-whatsapp nl-btn-lg" href="${waLink}">◉ تواصل عبر واتساب</a></div><div class="nl-trust"><span>شرح واضح للخدمة</span><span>مراجعة حسب حالة الموقع</span><span>تواصل مباشر</span></div></div><div class="nl-hero-card nl-reveal"><span class="nl-hero-card-tag">تواصل مباشر</span><strong>${safe(p.city)}</strong><p>تحدث معنا لمراجعة نوع الخدمة والتفاصيل الأساسية وتأكيد توفر الخدمة في منطقتك.</p><a href="#nl-contact" class="nl-text-link">خيارات التواصل ←</a></div></div><div class="nl-hero-bottom"><div class="nl-wrap"><span>خدمات ${safe(profileData.service)}</span><span>${safe(p.city)}</span></div></div></section><section data-nl-section="trust" class="nl-trust-strip nl-reveal"><div class="nl-wrap nl-trust-grid"><div><span class="nl-trust-icon">⌕</span><strong>فهم الاحتياج</strong><small>مراجعة وصف المشكلة أو الخدمة</small></div><div><span class="nl-trust-icon">◇</span><strong>توضيح الخيارات</strong><small>شرح نطاق العمل والخطوات</small></div><div><span class="nl-trust-icon">☎</span><strong>تواصل مباشر</strong><small>اتصال مباشر أو واتساب</small></div></div></section><section data-nl-section="about" class="nl-section"><div class="nl-wrap nl-about-grid"><div class="nl-about-copy nl-reveal"><span class="nl-eyebrow">عن الخدمة</span><h2>${safe(p.page_title)}</h2><p>${safe(p.about_text)}</p><p>${safe(longIntro)}</p><div class="nl-inline-actions"><a class="nl-btn nl-btn-primary" href="#nl-contact">تواصل معنا</a><a class="nl-text-link" href="${waLink}">اسأل عبر واتساب ←</a></div></div><div class="nl-about-visual nl-reveal"><img class="nl-about-image" src="${safe(image.url)}" alt="${safe(image.title)}" loading="lazy" onerror="this.remove();this.parentElement.classList.add('nl-image-failed')"><div class="nl-image-caption"><span>خدمات متاحة في</span><strong>${safe(p.city)}</strong></div></div></div></section><section data-nl-section="services" class="nl-section nl-section-soft"><div class="nl-wrap"><div class="nl-section-head nl-reveal"><span class="nl-eyebrow">خدماتنا</span><h2>كيف يمكننا مساعدتك؟</h2><p>مجموعة من الخدمات المرتبطة باحتياجك، ويمكنك التواصل معنا لتحديد الخدمة الأقرب لحالتك.</p></div><div class="nl-card-grid">${serviceCards}</div></div></section><section data-nl-section="symptoms" class="nl-section nl-symptoms-section"><div class="nl-wrap nl-symptoms-grid"><div class="nl-reveal"><span class="nl-eyebrow">متى تحتاج إلى الخدمة؟</span><h2>علامات ومواقف تستحق المراجعة</h2><p>قد تظهر الحاجة إلى مراجعة فنية عند ملاحظة بعض المؤشرات. لا تكفي المؤشرات وحدها لتحديد السبب، لكنها تساعد في وصف الحالة.</p><a class="nl-btn nl-btn-primary" href="#nl-contact">تواصل لمراجعة الحالة</a></div><ul class="nl-symptom-list nl-reveal">${profileData.faqs.slice(0,4).map(([q])=>`<li><span>✓</span>${safe(q)}</li>`).join('')}</ul></div></section><section data-nl-section="benefits" class="nl-section nl-section-soft"><div class="nl-wrap"><div class="nl-section-head nl-reveal"><span class="nl-eyebrow">لماذا تبدأ بمراجعة التفاصيل؟</span><h2>خطوات واضحة قبل الاتفاق على العمل</h2></div><div class="nl-benefit-grid">${benefitCards}</div></div></section><section data-nl-section="mid_cta" class="nl-section"><div class="nl-wrap nl-mid-cta nl-reveal"><div><span class="nl-eyebrow">تحتاج إلى استفسار سريع؟</span><h2>تواصل معنا واشرح احتياجك</h2><p>اختر الاتصال المباشر أو أرسل رسالة واتساب لمراجعة التفاصيل.</p></div><div class="nl-mid-cta-actions"><a class="nl-btn nl-btn-primary nl-btn-lg" href="${telLink}">اتصل الآن</a><a class="nl-btn nl-btn-whatsapp nl-btn-lg" href="${waLink}">واتساب</a></div></div></section><section data-nl-section="process" class="nl-section nl-section-soft"><div class="nl-wrap"><div class="nl-section-head nl-reveal"><span class="nl-eyebrow">طريقة العمل</span><h2>أربع خطوات للتواصل وبدء الخدمة</h2></div><div class="nl-steps">${process}</div></div></section><section data-nl-section="gallery" class="nl-section"><div class="nl-wrap"><div class="nl-section-head nl-reveal"><span class="nl-eyebrow">معرض الصور</span><h2>معرض صور من مجال الخدمة</h2></div><div class="nl-gallery nl-gallery-v4">${galleryHtml}</div></div></section><section data-nl-section="seo" class="nl-section nl-section-soft"><div class="nl-wrap nl-seo-copy"><div class="nl-seo-copy-heading nl-reveal"><span class="nl-eyebrow">دليل الخدمة</span><h2>تفاصيل ${safe(p.page_title)} في ${safe(p.city)}</h2></div><div class="nl-seo-copy-body nl-reveal"><p>${safe(longIntro)}</p><p>تواصل معنا لمراجعة نوع الخدمة والموقع وتوضيح الخيارات المتاحة قبل الاتفاق على نطاق العمل.</p><p>تأكد من توفر الخدمة في المناطق المحددة: ${safe(p.service_areas.join('، ')||p.city)}.</p></div><div class="nl-seo-location nl-reveal"><strong>نطاق الخدمة في ${safe(p.city)}</strong><p>يتم تأكيد التوفر حسب العنوان ونطاق التغطية.</p><div class="nl-areas">${areaTags}</div></div></div></section><section data-nl-section="faq" class="nl-section"><div class="nl-wrap"><div class="nl-section-head nl-reveal"><span class="nl-eyebrow">الأسئلة الشائعة</span><h2>إجابات تساعدك قبل طلب الخدمة</h2></div><div class="nl-faq">${faqs}</div></div></section><section data-nl-section="contact" class="nl-section nl-section-contact" id="nl-contact"><div class="nl-wrap"><div class="nl-section-head nl-reveal"><span class="nl-eyebrow">تواصل مباشرة</span><h2>كيف تفضّل التواصل معنا؟</h2><p>اختر الطريقة الأنسب لك، وسنتابع معك التفاصيل.</p></div><div class="nl-contact-options"><article class="nl-contact-option nl-reveal"><span class="nl-contact-icon" aria-hidden="true">☎</span><strong>اتصال مباشر</strong><p>تحدث معنا لمراجعة نوع الخدمة والموقع والتفاصيل الأساسية.</p><a class="nl-btn nl-btn-primary" href="${telLink}">اتصل الآن · ${safe(p.phone)}</a></article><article class="nl-contact-option nl-option-whatsapp nl-reveal"><span class="nl-contact-icon" aria-hidden="true">◉</span><strong>محادثة واتساب</strong><p>أرسل رسالة أو صورًا للحالة حتى نتمكن من فهم احتياجك مبدئيًا.</p><a class="nl-btn nl-btn-whatsapp" href="${waLink}" target="_blank" rel="noopener noreferrer">ابدأ محادثة واتساب</a></article></div></div></section></main><footer class="nl-footer"><div class="nl-wrap nl-footer-inner"><div><strong>${safe(p.business_name)}</strong><span>${safe(p.city)} · ${safe(p.page_title)}</span></div><span>© ${new Date().getFullYear()} جميع الحقوق محفوظة</span></div></footer><nav class="nl-floating-contact"><a class="nl-float-call" href="${telLink}">☎ <span>اتصال</span></a><a class="nl-float-wa" href="${waLink}">◉ <span>واتساب</span></a></nav><script>(()=>{const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;const els=[...document.querySelectorAll('.nl-reveal')];if(reduce||!('IntersectionObserver'in window)){els.forEach(el=>el.classList.add('nl-visible'));return}const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('nl-visible');observer.unobserve(entry.target)}}),{threshold:.1});els.forEach(el=>observer.observe(el))})();</script></body></html>`;
  }

  function fullPreview(){
    const frame=byId('landingPreviewFrame'),modal=byId('landingPreviewModal');if(!frame||!modal)return;
    clearTimeout(previewTimer);modal.hidden=false;renderPreviewFrame(frame,renderPageDocument());
  }
  function closeFullPreview(){if(byId('landingPreviewModal'))byId('landingPreviewModal').hidden=true;}
  function populateCampaigns(){
    const select=byId('landingCampaignId');if(!select)return;const current=select.value,rows=ctx()?.campaignRows||[];
    select.innerHTML='<option value="">بدون ربط حملة الآن</option>'+rows.map(row=>`<option value="${safe(row.campaign_id||'')}">${safe(row.name||row.campaign_name||row.campaign_id||'حملة بدون اسم')}</option>`).join('');
    if(current)select.value=current;
    if(!rows.length){select.innerHTML='<option value="">لا توجد حملات محملة — يمكنك ربطها لاحقًا</option>';select.disabled=true;}else select.disabled=false;
  }
  async function ensureToken(){const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId)throw new Error('تعذر تحديد الموقع الحالي.');const {data,error}=await client.rpc('ensure_site_landing_tracking_key',{p_site_id:siteId});if(error)throw error;return data;}
  async function load(){
    if(loading)return;const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId)return;loading=true;syncSiteIdentity();setMessage('landingPagesStatus','جارٍ تحميل صفحات الموقع...');
    try{
      await ensureToken();
      const [pageResult,settingsResult]=await Promise.all([client.from('landing_pages').select('*').eq('site_id',siteId).order('updated_at',{ascending:false}).limit(200),client.from('site_landing_settings').select('connector_type,connector_verified_at,updated_at').eq('site_id',siteId).maybeSingle()]);
      if(pageResult.error)throw pageResult.error;if(settingsResult.error)throw settingsResult.error;
      pages=pageResult.data||[];settings=settingsResult.data||{connector_type:'manual'};
      renderList();renderConnector(settings.connector_type||'manual');populateCampaigns();void loadPageAnalytics();
      setMessage('landingPagesStatus',pages.length?`تم تحميل ${pages.length} صفحة تابعة للموقع الحالي.`:'لا توجد صفحات حتى الآن. أدخل الخدمة والمدينة لإنشاء أول صفحة.','success');
      if(!selectedPageId){updateGeneratedFields(true);}
    }catch(error){setMessage('landingPagesStatus',`تعذر تحميل منشئ الصفحات: ${error?.message||error}`,'error');}
    finally{loading=false;void loadTrackingHealth();}
  }
  const fmtNumber=value=>new Intl.NumberFormat('ar-EG').format(Number(value)||0);
  const analyticsDateRange=()=>{const to=new Date(),from=new Date(Date.now()-30*86400000);return {from:from.toISOString(),to:to.toISOString()};};
  function renderLandingRecommendations(rows,summary){
    const host=byId('landingGrowthRecommendations');if(!host)return;
    const total=Number(summary?.visits)||0;
    const phone=Number(summary?.phone_clicks)||0,wa=Number(summary?.whatsapp_clicks)||0;
    const paid=Number(summary?.paid_visits)||0,gclid=Number(summary?.gclid_visits)||0,leads=Number(summary?.crm_leads)||0,qualified=Number(summary?.qualified_leads)||0,won=Number(summary?.won_customers)||0;
    const recs=[];
    if(total<30)recs.push({title:'اجمع بيانات أكثر قبل الحكم',body:`تم تسجيل ${fmtNumber(total)} زيارة فقط خلال الفترة. لا توجد عينة كافية لتغيير التصميم أو الحكم على جودة الحملة.`,evidence:'ثقة منخفضة — بيانات محدودة'});
    else if(phone+wa===0)recs.push({title:'راجع وضوح دعوات التواصل',body:'هناك زيارات مسجلة دون نقرات اتصال أو واتساب. راجع وضوح العرض ومكان الأزرار وسرعة ظهور وسيلة التواصل على الهاتف.',evidence:`${fmtNumber(total)} زيارة · 0 نقرات تواصل مسجلة`});
    else if((phone+wa)/Math.max(1,total)<0.015&&total>=100)recs.push({title:'اختبر صياغة زر التواصل ومكانه',body:'معدل نقرات الاتصال وواتساب منخفض مقارنة بالزيارات. اختبر عنوانًا أوضح وزرًا مبكرًا، وقارن الأداء قبل اعتماد التغيير.',evidence:`${fmtNumber(phone+wa)} نقرة تواصل من ${fmtNumber(total)} زيارة`});
    else recs.push({title:'حافظ على موضع التواصل الحالي واختبر تحسينًا واحدًا',body:'توجد إشارات تواصل مسجلة. غيّر عنصرًا واحدًا فقط في كل تجربة حتى تعرف ما الذي أثر في النتيجة.',evidence:`${fmtNumber(phone)} اتصال · ${fmtNumber(wa)} واتساب`});
    if(phone+wa>0&&leads===0)recs.push({title:'وثّق نتائج التواصل داخل CRM',body:'هناك نقرات اتصال أو واتساب مسجلة، لكن لا توجد سجلات CRM مرتبطة خلال الفترة. بعد مراجعة التواصل فعليًا، سجّل العميل وصفحته ومصدره في CRM؛ النقرة وحدها لا تثبت اكتمال المحادثة أو المكالمة.',evidence:`${fmtNumber(phone+wa)} نقرة تواصل · ${fmtNumber(leads)} سجل CRM`});
    if(leads>0&&qualified===0)recs.push({title:'راجع تأهيل العملاء المسجلين',body:'توجد سجلات CRM مرتبطة بالزيارات لكن لم يتم تأكيد عميل مؤهل بعد. راجع النتائج يدويًا وحدّث حالة العملاء قبل تغيير الميزانية أو استهداف الحملة.',evidence:`${fmtNumber(leads)} سجل CRM · ${fmtNumber(qualified)} مؤهل`});
    if(paid>=20&&gclid===0)recs.push({title:'راجع إسناد زيارات Google Ads',body:'توجد زيارات بوسائط مدفوعة أو مؤشرات حملة، لكن لم تُسجل زيارات تحمل GCLID. تحقق من Auto-tagging أو من تمرير معلمات الحملة في روابط الإعلان؛ لم يتم إجراء أي تعديل على الحساب.',evidence:`${fmtNumber(paid)} زيارة مدفوعة/منسوبة · ${fmtNumber(gclid)} GCLID`});
    if(qualified>0&&won===0)recs.push({title:'حدّث نتائج العملاء بعد المتابعة',body:'يوجد عملاء مؤهلون في CRM دون صفقات Won مسجلة خلال الفترة. بعد متابعة النتيجة الفعلية، حدّث المرحلة يدويًا لتصبح تقارير العائد أكثر دقة.',evidence:`${fmtNumber(qualified)} عميل مؤهل · ${fmtNumber(won)} صفقة ناجحة مسجلة`});
    if(paid>0&&paid/Math.max(total,1)>.7)recs.push({title:'اربط مراجعة الصفحة بنتائج Google Ads',body:'النسبة الأكبر من الزيارات تحمل إشارات إعلانية. راجع الحملة والكلمات وGCLID وجودة العملاء في وحدات Google Ads ومركز جودة النقرات؛ لا يكفي عدد الزيارات وحده للحكم.',evidence:`${fmtNumber(paid)} زيارة بإسناد إعلاني من ${fmtNumber(total)}`});
    const lowEngaged=rows.filter(r=>Number(r.visits)>=30&&Number(r.average_engagement_seconds)>0&&Number(r.average_engagement_seconds)<12);
    if(lowEngaged.length)recs.push({title:'راجع سرعة ومحتوى الصفحات ذات التفاعل القصير',body:`يوجد ${lowEngaged.length} صفحة بمتوسط تفاعل مسجل أقل من 12 ثانية. افحص سرعة الصورة الرئيسية ومطابقة العنوان لنية الإعلان، دون افتراض أن قصر التفاعل وحده يعني زيارة غير جيدة.`,evidence:lowEngaged.slice(0,3).map(x=>x.slug).join(' · ')});
    if(!recs.length)recs.push({title:'لا توجد توصية قوية حاليًا',body:'استمر في جمع البيانات وراجع النتائج مع فلاتر الفترة والحملات قبل إجراء تغييرات.',evidence:'لا توجد إشارة كافية لتوصية محددة'});
    host.innerHTML=recs.map(r=>`<article class="landing-growth-recommendation"><b>${safe(r.title)}</b><p>${safe(r.body)}</p><small>${safe(r.evidence)}</small></article>`).join('');
  }
  function landingAnalyticsKey(row){
    return row?.page_status==='homepage'?'__homepage__':String(row?.page_id||row?.id||row?.slug||'');
  }
  function renderSelectedLandingPage(){
    const select=byId('landingAnalyticsPageSelect'),host=byId('landingSelectedPageStats'),meta=byId('landingAnalyticsPageMeta');
    const recHost=byId('landingGrowthRecommendations');if(!select||!host)return;
    const row=pageAnalytics.find(item=>landingAnalyticsKey(item)===select.value);
    if(!row){host.innerHTML='<div class="landing-analytics-empty">اختر صفحة واحدة لعرض الزيارات والتواصل والعملاء والتفاعل الخاص بها.</div>';if(meta)meta.textContent=pageAnalytics.length?'المؤشرات ستتغير حسب الصفحة التي تختارها؛ ملخص الموقع الكامل موجود في قسم منفصل.':'لا توجد صفحات قابلة للتحليل لهذا الموقع في الفترة المحددة.';if(recHost)recHost.innerHTML='<div class="landing-analytics-empty">اختر صفحة لعرض توصيات مرتبطة بأرقامها فقط.</div>';return;}
    const visits=Number(row.visits)||0,phone=Number(row.phone_clicks)||0,wa=Number(row.whatsapp_clicks)||0,leads=Number(row.crm_leads)||0,qualified=Number(row.qualified_leads)||0,won=Number(row.won_customers)||0;
    const rate=value=>visits?(Number(value||0)/visits*100).toFixed(1)+'%':'0.0%';
    const metrics=[['الزيارات',row.visits],['زوار فريدون',row.unique_visitors],['زيارات Google Ads / مدفوعة',row.paid_visits],['زيارات تحمل GCLID',row.gclid_visits],['نقرات اتصال',phone],['نقرات واتساب',wa],['سجلات CRM',leads],['عملاء مؤهلون',qualified],['صفقات ناجحة مسجلة',won],['متوسط التفاعل',`${Number(row.average_engagement_seconds||0).toFixed(1)} ث`],['معدل تسجيل CRM',rate(leads)],['معدل الفوز',rate(won)]];
    host.innerHTML=metrics.map(([label,value])=>`<article class="landing-selected-metric"><small>${safe(label)}</small><strong>${typeof value==='string'?safe(value):fmtNumber(value)}</strong></article>`).join('');
    const path=row.page_status==='homepage'?'/':`/${row.slug||''}`;
    const state=row.page_status==='homepage'?'الصفحة الرئيسية':row.page_status==='published'?'منشورة':row.page_status==='draft'?'مسودة':'مؤرشفة';
    if(meta)meta.textContent=`${path} · ${state} · ${row.campaign_name||'بدون حملة مرتبطة'} · آخر زيارة: ${row.last_visit_at?new Date(row.last_visit_at).toLocaleString('ar-EG'):'لا توجد زيارة مسجلة'}`;
    renderLandingRecommendations([row],{visits:row.visits,phone_clicks:phone,whatsapp_clicks:wa,paid_visits:row.paid_visits,gclid_visits:row.gclid_visits,crm_leads:leads,qualified_leads:qualified,won_customers:won});
  }
  function renderLandingAnalytics(rows,summary){
    pageAnalytics=Array.isArray(rows)?rows:[];siteAnalytics=Array.isArray(summary)?summary[0]||{}:summary||{};
    const s=siteAnalytics||{};
    [['lpSiteVisits',s.visits],['lpSiteVisitors',s.unique_visitors],['lpSitePaidVisits',s.paid_visits],['lpSiteGclidVisits',s.gclid_visits],['lpSitePhoneClicks',s.phone_clicks],['lpSiteWhatsappClicks',s.whatsapp_clicks],['lpSiteCrmLeads',s.crm_leads],['lpSiteQualifiedLeads',s.qualified_leads],['lpSiteWonCustomers',s.won_customers]].forEach(([id,value])=>{if(byId(id))byId(id).textContent=fmtNumber(value);});
    const siteVisits=Number(s.visits)||0;[['lpSiteCrmRate',s.crm_leads],['lpSiteQualifiedRate',s.qualified_leads],['lpSiteWonRate',s.won_customers]].forEach(([id,value])=>{if(byId(id))byId(id).textContent=`${siteVisits?((Number(value)||0)/siteVisits*100).toFixed(2):'0.00'}%`;});
    const select=byId('landingAnalyticsPageSelect');
    if(select){
      const prior=select.value;
      select.innerHTML='<option value="">اختر صفحة من الموقع…</option>'+pageAnalytics.map(row=>{
        const key=landingAnalyticsKey(row),path=row.page_status==='homepage'?'/':`/${row.slug||''}`;
        const label=row.page_status==='homepage'?'الصفحة الرئيسية':(row.page_title||row.slug||'صفحة بدون عنوان');
        return `<option value="${safe(key)}">${safe(label)} — ${safe(path)}</option>`;
      }).join('');
      select.value=pageAnalytics.some(row=>landingAnalyticsKey(row)===prior)?prior:'';
    }
    const host=byId('landingAnalyticsRows');if(host){
      if(!pageAnalytics.length)host.innerHTML='<tr><td colspan="16" class="empty">لا توجد صفحات أو مسارات مسجلة لهذا الموقع خلال الفترة.</td></tr>';
      else host.innerHTML=pageAnalytics.map(row=>{
        const path=row.page_status==='homepage'?'/':`/${row.slug||''}`,status=row.page_status==='homepage'?'الصفحة الرئيسية':row.page_status==='published'?'منشورة':row.page_status==='draft'?'مسودة':'مؤرشفة';
        const contact=Number(row.phone_clicks||0)+Number(row.whatsapp_clicks||0),visits=Number(row.visits)||0;
        const contactRate=visits?(contact/visits)*100:0,crmRate=visits?(Number(row.crm_leads)||0)/visits*100:0,qualifiedRate=visits?(Number(row.qualified_leads)||0)/visits*100:0,wonRate=visits?(Number(row.won_customers)||0)/visits*100:0;
        return `<tr><td><strong>${safe(row.page_title||row.slug)}</strong><small>${safe(path)}</small><small>${safe(row.campaign_name||'بدون حملة مرتبطة')}</small></td><td>${safe(status)}</td><td>${fmtNumber(row.visits)}</td><td>${fmtNumber(row.unique_visitors)}</td><td>${fmtNumber(row.paid_visits)}</td><td>${fmtNumber(row.gclid_visits)}</td><td>${fmtNumber(row.phone_clicks)}</td><td>${fmtNumber(row.whatsapp_clicks)}</td><td>${contactRate.toFixed(1)}%</td><td>${Number(row.average_engagement_seconds||0).toFixed(1)}</td><td>${fmtNumber(row.crm_leads)}</td><td>${fmtNumber(row.qualified_leads)}</td><td>${fmtNumber(row.won_customers)}</td><td>${crmRate.toFixed(2)}%</td><td>${qualifiedRate.toFixed(2)}%</td><td>${wonRate.toFixed(2)}%</td></tr>`;
      }).join('');
    }
    renderSelectedLandingPage();
    if(byId('landingAnalyticsStatus'))byId('landingAnalyticsStatus').textContent='نقرات الهاتف وواتساب مؤشرات نية تواصل فقط؛ أرقام CRM والعملاء المؤهلين والمبيعات تُحسب من سجلات CRM بعد المراجعة البشرية.';
  }
  async function loadPageAnalytics(){
    const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId||analyticsLoading)return;
    analyticsLoading=true;const host=byId('landingAnalyticsRows');if(host)host.innerHTML='<tr><td colspan="16" class="empty">جارٍ تحميل التحليلات…</td></tr>';
    try{
      const range=analyticsDateRange();
      const [pagesResult,summaryResult]=await Promise.all([
        client.rpc('nexora_landing_page_analytics',{p_site_id:siteId,p_from:range.from,p_to:range.to}),
        client.rpc('nexora_site_analytics_summary',{p_site_id:siteId,p_from:range.from,p_to:range.to})
      ]);
      if(pagesResult.error)throw pagesResult.error;if(summaryResult.error)throw summaryResult.error;
      renderLandingAnalytics(pagesResult.data||[],summaryResult.data||{});
    }catch(error){
      if(host)host.innerHTML=`<tr><td colspan="16" class="empty">تعذر تحميل التقرير: ${safe(error?.message||error)}. تأكد من تطبيق ترقية تحليلات الصفحة الرئيسية.</td></tr>`;
      if(byId('landingAnalyticsStatus'))byId('landingAnalyticsStatus').textContent='فشل تحميل التحليلات؛ لم يتم إجراء أي تعديل على الحملات أو الصفحات.';
      const summaryHost=byId('landingGrowthRecommendations');if(summaryHost)summaryHost.innerHTML='<div class="empty">لا يمكن إنشاء توصيات قبل نجاح جلب البيانات.</div>';
    }finally{analyticsLoading=false;}
  }
  const HEALTH_LABELS={
    supabase_url_configured:'رابط مشروع Supabase',service_role_configured:'مفتاح الخدمة على الخادم',
    asset_origin_configured:'عنوان استضافة ملفات NEXORA',assets_reachable:'ملفات الاستضافة قابلة للوصول',
    database_connected:'الاتصال بقاعدة البيانات',workspace_accessible:'صلاحية قراءة مساحات العمل',
    landing_tables_ready:'جداول صفحات الهبوط',tracking_tables_ready:'جداول الزيارات والأحداث',
    diagnostics_table_ready:'سجل تشخيصات التتبع'
  };
  const DIAGNOSTIC_LABELS={
    visit_network_error:'تعذر إرسال تسجيل الزيارة بسبب اتصال الشبكة',visit_http_error:'رفض خادم التتبع طلب تسجيل الزيارة',
    events_network_error:'تعذر إرسال دفعة التفاعلات بسبب اتصال الشبكة',events_http_error:'رفض خادم التتبع دفعة التفاعلات',
    presence_network_error:'تعذر تحديث حالة الزائر النشط بسبب اتصال الشبكة',presence_http_error:'رفض خادم التتبع تحديث حالة الزائر',
    asset_load_error:'تعذر تحميل أحد ملفات NEXORA الثابتة',replay_load_error:'تعذر تحميل ملف تسجيل الجلسة'
  };
  function renderHealthChecks(checks){
    const node=byId('trackingHealthChecks');if(!node)return;
    node.innerHTML=Object.entries(HEALTH_LABELS).map(([key,label])=>{
      const ok=checks?.[key]===true;
      const exists=typeof checks?.[key]==='boolean';
      const value=exists?(ok?'سليم':'يحتاج مراجعة'):'لم يتم الفحص';
      return `<div class="landing-health-check ${ok?'is-ok':exists?'is-error':'is-unknown'}"><span class="landing-health-dot"></span><span>${safe(label)}</span><strong>${value}</strong></div>`;
    }).join('');
  }
  async function loadTrackingHealth(){
    const button=byId('refreshTrackingHealth'),summary=byId('trackingHealthSummary'),list=byId('trackingDiagnosticsList');
    const client=ctx()?.supabase,siteId=ctx()?.siteId;
    if(!client||!siteId||!summary||!list||healthLoading)return;
    healthLoading=true;
    setBusy(button,true,'جارٍ الفحص…');
    summary.textContent='جارٍ فحص إعدادات الاتصال والجداول…';
    try{
      const [healthResult,diagnosticsResult]=await Promise.allSettled([
        fetch(`${EDGE}?action=health&_=${Date.now()}`,{method:'GET',cache:'no-store',headers:{Accept:'application/json'}}).then(async response=>({status:response.status,data:await response.json()})),
        client.from('tracking_diagnostics').select('id,component,error_code,page_path,last_http_status,severity,status,occurrence_count,last_seen_at').eq('site_id',siteId).order('last_seen_at',{ascending:false}).limit(8)
      ]);
      let health=null;
      if(healthResult.status==='fulfilled'){
        health=healthResult.value.data;renderHealthChecks(health?.checks||{});
        const ok=healthResult.value.status===200&&health?.ok===true;
        summary.textContent=ok?'فحص البنية الأساسية ناجح. راجع سجل التتبع أدناه لأي مشكلات سابقة.':'بعض فحوصات النظام تحتاج مراجعة. راجع الحالات غير السليمة أدناه.';
        summary.classList.toggle('is-ok',ok);summary.classList.toggle('is-error',!ok);
      }else{
        renderHealthChecks({});summary.textContent='تعذر الوصول إلى فحص صحة Supabase. تحقق من الاتصال ثم أعد المحاولة.';summary.classList.remove('is-ok');summary.classList.add('is-error');
      }
      if(diagnosticsResult.status==='fulfilled'&&!diagnosticsResult.value.error){
        const rows=diagnosticsResult.value.data||[];
        list.innerHTML=rows.length?rows.map(row=>{
          const title=DIAGNOSTIC_LABELS[row.error_code]||'مشكلة تتبع غير معروفة';
          const status=row.status==='resolved'?'تم رصدها ثم عادت الخدمة':'تحتاج متابعة';
          const date=row.last_seen_at?new Date(row.last_seen_at).toLocaleString('ar-EG'):'—';
          return `<article class="landing-diagnostic-row"><div><strong>${safe(title)}</strong><span dir="ltr">${safe(row.page_path||'/')}</span><small>${safe(date)} · تكررت ${Number(row.occurrence_count)||1} مرة${row.last_http_status?` · HTTP ${Number(row.last_http_status)}`:''}</small></div><b class="${row.status==='resolved'?'is-resolved':'is-open'}">${status}</b></article>`;
        }).join(''):'<div class="landing-health-empty">لا توجد مشكلات تتبع مسجلة لهذا الموقع حتى الآن. هذا يعني عدم وجود أخطاء مسجلة، وليس ضمانًا بأن كل زيارة مستقبلية ستنجح.</div>';
      }else{
        const message=diagnosticsResult.status==='fulfilled'?diagnosticsResult.value.error?.message:'تعذر تحميل سجل المشكلات.';
        list.innerHTML=`<div class="landing-health-empty">تعذر قراءة سجل التشخيصات. تأكد من تطبيق ترقية V4.3 SQL ومن صلاحيات حسابك. ${safe(message||'')}</div>`;
      }
    }catch(error){summary.textContent=`تعذر إكمال الفحص: ${error?.message||error}`;summary.classList.add('is-error');}
    finally{healthLoading=false;setBusy(button,false,'فحص الآن');}
  }
  function renderConnector(type, revealInstructions=false){
    const chosen=type||val('landingConnectorType')||settings?.connector_type||'manual';
    if(byId('landingConnectorType'))byId('landingConnectorType').value=chosen;
    document.querySelectorAll('[data-landing-connector]').forEach(button=>{const active=button.dataset.landingConnector===chosen;button.setAttribute('aria-pressed',String(active));button.classList.toggle('is-selected',active);});
    const badge=byId('landingConnectorStatus');
    if(badge){badge.textContent=chosen==='manual'?'لم يتم اختيار الاستضافة':chosen==='wordpress'?'WordPress — '+(settings?.connector_verified_at?'متصل':'تم اختيار النوع'):'Vercel — '+(settings?.connector_verified_at?'متصل':'تم اختيار النوع');badge.classList.toggle('is-ready',Boolean(settings?.connector_verified_at));}
    const title=chosen==='vercel'?'استضافة Vercel':chosen==='wordpress'?'استضافة WordPress':'اختر طريقة استضافة موقعك';
    const help=chosen==='vercel'?'تم اختيار Vercel. اضغط الاختيار مرة أخرى أو اختره لعرض تعليمات الربط المختصرة.':chosen==='wordpress'?'تم اختيار WordPress. اعرض خطوات تثبيت الإضافة مرة واحدة عند الحاجة.':'اختر نوع الاستضافة؛ ستظهر تعليمات هذه الاستضافة فقط بعد الاختيار.';
    if(byId('landingConnectorTitle'))byId('landingConnectorTitle').textContent=title;
    if(byId('landingConnectorHelp'))byId('landingConnectorHelp').textContent=help;
    const box=byId('landingConnectorInstructions'),actions=byId('landingConnectorActions');
    if(!box)return;
    if(!revealInstructions||!['vercel','wordpress'].includes(chosen)){
      box.hidden=true;box.innerHTML='';if(actions)actions.hidden=true;return;
    }
    if(actions)actions.hidden=false;
    if(chosen==='vercel'){
      const routeRule=`{\n  "source": "/:slug([a-z0-9][a-z0-9-]{1,70})",\n  "destination": "/api/landing-page?slug=:slug"\n}`;
      const nextRule=`{\n  source: '/:slug([a-z0-9][a-z0-9-]{1,70})',\n  destination: '/api/landing-page?slug=:slug',\n}`;
      box.hidden=false;
      box.innerHTML=`<strong>ربط Vercel — موصل جاهز للموقع</strong><p>نزّل حزمة NEXORA Vercel Path Connector. تحتوي ملف <code>api/landing-page.js</code> وقاعدة Rewrite. انسخ ملف API إلى مشروعك وادمج القاعدة في <code>vercel.json</code> دون حذف قواعدك الحالية.</p><a class="btn small primary" href="/downloads/nexora-vercel-path-connector.zip" download>تحميل موصل Vercel ZIP</a><p>قاعدة Rewrite المطلوبة إذا أردت إضافتها يدويًا:</p><pre><code>${safe(routeRule)}</code></pre><button class="btn small" type="button" id="copyLandingConnectorSnippet">نسخ قاعدة Vercel</button><p><b>Next.js:</b> الحزمة مناسبة لمشاريع Vercel Functions. للمشاريع التي تستخدم App Router أو Middleware مخصصًا، ادمج المسار المكافئ في <code>/api/landing-page</code> بدل استبدال إعدادات المشروع.</p><p class="landing-connector-warning">لا توجّه المتصفح مباشرة إلى Supabase. بعد النشر اختبر مسارًا فعليًا على الدومين نفسه.</p>`;
      byId('copyLandingConnectorSnippet')?.addEventListener('click',()=>navigator.clipboard.writeText(routeRule).then(()=>setMessage('landingConnectorMessage','تم نسخ قاعدة Vercel.','success')).catch(()=>setMessage('landingConnectorMessage','تعذر النسخ.','error')));
      byId('copyLandingNextSnippet')?.addEventListener('click',()=>navigator.clipboard.writeText(nextRule).then(()=>setMessage('landingConnectorMessage','تم نسخ قاعدة Next.js.','success')).catch(()=>setMessage('landingConnectorMessage','تعذر النسخ.','error')));
    }else{
      box.hidden=false;
      box.innerHTML='<strong>ربط WordPress — إضافة فعلية قابلة للتثبيت</strong><p>نزّل الإضافة ZIP، ثم من لوحة WordPress افتح إضافات ← أضف جديدًا ← رفع إضافة. ارفعها وفعّلها مرة واحدة.</p><a class="btn small primary" href="/downloads/nexora-path-pages.zip" download>تحميل إضافة WordPress ZIP</a><ol><li>تأكد أن دومين WordPress هو نفسه المسجل في NEXORA.</li><li>أنشئ صفحة هبوط وانشرها من NEXORA.</li><li>افتح رابط <code>your-domain.com/slug</code> على الدومين نفسه.</li></ol><p class="landing-connector-warning">الإضافة لا تحتاج مفاتيح سرية ولا إعدادًا لكل صفحة. وهي لا تستبدل كود التتبع العام للموقع؛ صفحات الهبوط المولّدة تحمّل كود الموقع الخاص بها، بينما الصفحات العادية تحتاج تثبيت التتبع مرة واحدة.</p>';
    }
  }
  function renderList(){
    const node=byId('landingPagesList');if(!node)return;
    if(!pages.length){node.innerHTML='<div class="landing-empty">لا توجد صفحات حتى الآن. ابدأ بالخدمة والمدينة، وسيجهز النظام المحتوى والصورة لك.</div>';byId('landingPagesCount').textContent='0 صفحة';return;}
    byId('landingPagesCount').textContent=`${pages.length} صفحة`;
    node.innerHTML=pages.map(p=>{const status=p.status==='published'?'منشورة':p.status==='archived'?'مؤرشفة':'مسودة',url=`https://${ctx()?.siteDomain||''}/${p.slug}`;return `<article class="landing-page-row"><div class="landing-page-row-main"><strong>${safe(p.page_title||p.business_name)}</strong><a href="${safe(url)}" target="_blank" rel="noopener">${safe(url)}</a><div class="landing-page-row-meta"><span class="landing-page-status ${safe(p.status)}">${status}</span><span>${safe(p.campaign_name||'بدون حملة مرتبطة')}</span><span>آخر تعديل: ${safe(new Date(p.updated_at||p.created_at).toLocaleDateString('ar-EG'))}</span></div></div><div class="landing-page-row-actions"><button class="btn small" data-landing-edit="${safe(p.id)}" type="button">تعديل</button><button class="btn small" data-landing-copy="${safe(p.id)}" type="button">نسخ الرابط</button>${p.status==='published'?`<button class="btn small" data-landing-unpublish="${safe(p.id)}" type="button">إيقاف النشر</button>`:`<button class="btn small primary" data-landing-publish="${safe(p.id)}" type="button">نشر</button>`}<button class="btn small landing-page-delete" data-landing-delete="${safe(p.id)}" type="button" aria-label="حذف صفحة ${safe(p.page_title||p.business_name)}">حذف</button></div></article>`;}).join('');
  }
  function resetForm(){
    byId('landingPageForm')?.reset();byId('landingEditingId').value='';byId('landingFormTitle').textContent='إنشاء صفحة خدمة جديدة';byId('landingSaveButton').textContent='حفظ كمسودة';byId('landingPublishCurrent').disabled=true;byId('landingOpenCurrent').disabled=true;selectedPageId=null;selectedAreas=[];selectedServices=[];sectionOrder=[...DEFAULT_SECTION_ORDER];selectedHeroImage=null;activeImageChoices=[];renderSectionOrder();if(byId('landingTemplateKey'))byId('landingTemplateKey').value='nexora_signature';serviceSelectionInitialized=false;slugTouched=false;waTouched=false;syncSiteIdentity();populateCampaigns();updateGeneratedFields(true);setMessage('landingFormStatus','');
  }
  function fillForm(page){
    const map={landingEditingId:'id',landingServiceType:'service_type',landingCity:'city',landingSlug:'slug',landingPhone:'phone',landingWhatsapp:'whatsapp',landingCampaignId:'campaign_id',landingSeoTitle:'seo_title',landingSeoDescription:'seo_description'};
    syncSiteIdentity();for(const [id,key] of Object.entries(map)){const el=byId(id);if(el)el.value=page[key]??'';}
    if(byId('landingTemplateKey'))byId('landingTemplateKey').value=page.template_key||'nexora_signature';sectionOrder=normalizeSectionOrder(page.section_order);renderSectionOrder();
    selectedAreas=Array.isArray(page.service_areas)?page.service_areas.slice():[];const currentProfileData=profile();selectedServices=(Array.isArray(page.services)?page.services:[]).map(name=>currentProfileData.services.findIndex(item=>item[0]===name)).filter(i=>i>=0);if(!selectedServices.length)selectedServices=currentProfileData.services.map((_,i)=>i);serviceSelectionInitialized=true;
    slugTouched=true;waTouched=true;byId('landingFormTitle').textContent='تعديل صفحة الهبوط';byId('landingSaveButton').textContent='حفظ التعديلات';selectedPageId=page.id;byId('landingPublishCurrent').disabled=false;byId('landingOpenCurrent').disabled=page.status!=='published';
    updateGeneratedFields(false);
    if(page.hero_image_url){const found=activeImageChoices.find(item=>item.url===page.hero_image_url);if(found)selectedHeroImage=found;else selectedHeroImage={url:page.hero_image_url,title:page.image_credit||'الصورة المحفوظة',credit:page.image_credit||'Pexels'};if(byId('landingImagePreview'))byId('landingImagePreview').src=selectedHeroImage.url;if(byId('landingImageTitle'))byId('landingImageTitle').textContent=selectedHeroImage.title;renderImageChoices();}
    preview();
  }
  async function savePage(event){
    event.preventDefault();const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!client||!siteId)return;syncSiteIdentity();const payload=buildPayload();
    if(!ctx()?.siteName||!payload.business_name||!payload.city||!payload.phone||!payload.whatsapp){setMessage('landingFormStatus','تعذر قراءة اسم الموقع الحالي أو توجد بيانات ناقصة. تأكد من اختيار موقع مسجل وأكمل المدينة ورقم الاتصال والواتساب.','error');return;}
    if(!/^\+[0-9][0-9\s().-]{7,18}$/.test(payload.phone)||!/^\+[0-9][0-9\s().-]{7,18}$/.test(payload.whatsapp)){setMessage('landingFormStatus','اكتب الهاتف والواتساب بصيغة دولية تبدأ بعلامة + ومفتاح الدولة.','error');return;}
    if(!/^[a-z0-9][a-z0-9-]{1,70}$/.test(payload.slug)){setMessage('landingFormStatus','اسم المسار يجب أن يكون إنجليزيًا صغيرًا وأرقامًا وشرطات فقط.','error');return;}
    const id=val('landingEditingId'),save=byId('landingSaveButton');setBusy(save,true,'جارٍ الحفظ...');
    try{
      const {data:{user}}=await client.auth.getUser();if(!user?.id)throw new Error('انتهت جلسة الدخول. سجّل الدخول مرة أخرى.');
      const record={...payload,site_id:siteId,status:'draft',updated_by:user.id};let result;
      if(id)result=await client.from('landing_pages').update(record).eq('id',id).eq('site_id',siteId).select('*').single();else result=await client.from('landing_pages').insert({...record,created_by:user.id}).select('*').single();
      if(result.error)throw result.error;await load();fillForm(result.data);setMessage('landingFormStatus','تم حفظ الصفحة كمسودة. يمكنك مراجعة المعاينة ثم نشرها بعد التأكد من تثبيت موصل الاستضافة.','success');byId('landingPublishCurrent').disabled=false;
    }catch(error){setMessage('landingFormStatus',`تعذر حفظ الصفحة: ${error?.message||error}`,'error');}
    finally{setBusy(save,false,id?'حفظ التعديلات':'حفظ كمسودة');}
  }
  async function publish(id){
    const client=ctx()?.supabase,siteId=ctx()?.siteId,page=pages.find(p=>p.id===id);if(!page||!client||!siteId)return;
    if((settings?.connector_type||'manual')==='manual'){setMessage('landingPagesStatus','اختر WordPress أو Vercel واحفظ نوع الاستضافة أولًا.','error');return;}
    if(!confirm(`نشر الصفحة على https://${ctx()?.siteDomain}/${page.slug}؟ تأكد أنك ثبتّ الموصل واختبرت المسار على الاستضافة.`))return;
    const {data:{user}}=await client.auth.getUser();const {error}=await client.from('landing_pages').update({status:'published',published_at:new Date().toISOString(),updated_by:user?.id}).eq('id',id).eq('site_id',siteId);
    if(error){setMessage('landingPagesStatus',`تعذر نشر الصفحة: ${error.message}`,'error');return;}await load();const url=`https://${ctx()?.siteDomain}/${page.slug}`;if(confirm('تم نشر الصفحة في NEXORA. هل تريد فتح الرابط؟'))window.open(url,'_blank','noopener');
  }
  async function unpublish(id){const client=ctx()?.supabase,siteId=ctx()?.siteId;if(!confirm('إيقاف نشر الصفحة؟ ستظل محفوظة كمسودة.'))return;const {data:{user}}=await client.auth.getUser();const {error}=await client.from('landing_pages').update({status:'draft',published_at:null,updated_by:user?.id}).eq('id',id).eq('site_id',siteId);if(error){setMessage('landingPagesStatus',error.message,'error');return;}await load();}
  async function deletePage(id){
    const client=ctx()?.supabase,siteId=ctx()?.siteId,page=pages.find(item=>item.id===id);
    if(!client||!siteId||!page)return;
    const title=page.page_title||page.business_name||page.slug;
    const warning=`حذف صفحة «${title}» نهائيًا؟

سيتم حذف صفحة الهبوط فقط، ولن يتم حذف الموقع المسجل أو الدومين أو كود التتبع.

طلبات نموذج التواصل المرتبطة بالصفحة ستُحذف. سجلات العملاء الموجودة في CRM ستظل كما هي، لكن سيُزال ارتباطها بهذه الصفحة.

هذا الإجراء لا يمكن التراجع عنه.`;
    if(!confirm(warning))return;
    const button=byId('landingPagesList')?.querySelector(`[data-landing-delete="${id}"]`);
    setBusy(button,true,'جارٍ الحذف...');
    try{
      const {data,error}=await client.from('landing_pages').delete().eq('id',id).eq('site_id',siteId).select('id');
      if(error)throw error;
      if(!Array.isArray(data)||data.length===0)throw new Error('لم يتم حذف الصفحة. الحذف متاح لمالك الموقع أو مديره فقط.');
      if(selectedPageId===id)resetForm();
      await load();
      setMessage('landingPagesStatus','تم حذف صفحة الهبوط بنجاح. الموقع وتثبيت التتبع لم يتأثرا.','success');
    }catch(error){
      setMessage('landingPagesStatus',`تعذر حذف الصفحة: ${error?.message||error}`,'error');
    }finally{
      if(button?.isConnected)setBusy(button,false,'حذف');
    }
  }
  async function saveConnector(){
    const client=ctx()?.supabase,siteId=ctx()?.siteId,type=val('landingConnectorType');if(!client||!siteId)return;if(!['vercel','wordpress'].includes(type)){setMessage('landingConnectorMessage','اختار WordPress أو Vercel أولًا.','error');return;}
    setBusy(byId('saveLandingConnector'),true,'جارٍ الحفظ...');
    try{const {error}=await client.from('site_landing_settings').upsert({site_id:siteId,connector_type:type,updated_by:(await client.auth.getUser()).data.user?.id},{onConflict:'site_id'});if(error)throw error;settings={...(settings||{}),connector_type:type,connector_verified_at:null};renderConnector(type,true);setMessage('landingConnectorMessage','تم حفظ نوع الاستضافة فقط. يجب تثبيت الموصل ونجاح اختبار المسار قبل النشر.','success');}
    catch(error){setMessage('landingConnectorMessage',`تعذر حفظ نوع الاستضافة: ${error.message}`,'error');}
    finally{setBusy(byId('saveLandingConnector'),false,'حفظ نوع الاستضافة');}
  }
  function handleListClick(event){const button=event.target.closest('button');if(!button)return;if(button.dataset.landingEdit){const page=pages.find(x=>x.id===button.dataset.landingEdit);if(page)fillForm(page);}if(button.dataset.landingPublish)void publish(button.dataset.landingPublish);if(button.dataset.landingUnpublish)void unpublish(button.dataset.landingUnpublish);if(button.dataset.landingDelete)void deletePage(button.dataset.landingDelete);if(button.dataset.landingCopy){const page=pages.find(x=>x.id===button.dataset.landingCopy);if(page)navigator.clipboard.writeText(`https://${ctx()?.siteDomain}/${page.slug}`).then(()=>setMessage('landingPagesStatus','تم نسخ رابط الصفحة.','success')).catch(()=>setMessage('landingPagesStatus','تعذر نسخ الرابط.','error'));}}
  function bind(){
    if(byId('landingPageForm')?.dataset.bound||!byId('landingPageForm'))return;byId('landingPageForm').dataset.bound='1';
    byId('landingPageForm').addEventListener('submit',savePage);byId('landingFormReset').addEventListener('click',resetForm);
    byId('landingFullPreviewButton')?.addEventListener('click',()=>{preview();fullPreview();});byId('landingPreviewClose')?.addEventListener('click',closeFullPreview);byId('landingPreviewModal')?.addEventListener('click',event=>{if(event.target===byId('landingPreviewModal'))closeFullPreview();});
    byId('landingPublishCurrent').addEventListener('click',()=>{const id=val('landingEditingId');if(id)void publish(id);else setMessage('landingFormStatus','احفظ الصفحة كمسودة أولًا قبل النشر.','error');});
    byId('landingOpenCurrent').addEventListener('click',()=>{const page=pages.find(x=>x.id===selectedPageId);if(page?.status==='published')window.open(`https://${ctx()?.siteDomain}/${page.slug}`,'_blank','noopener');});
    byId('landingPagesList').addEventListener('click',handleListClick);byId('landingRefresh')?.addEventListener('click',load);byId('refreshTrackingHealth')?.addEventListener('click',loadTrackingHealth);byId('saveLandingConnector').addEventListener('click',saveConnector);
    byId('landingConnectorOptions')?.addEventListener('click',event=>{
      const button=event.target.closest('[data-landing-connector]');if(!button)return;
      const details=byId('landingConnectorDetails'),chosen=button.dataset.landingConnector,current=val('landingConnectorType')||settings?.connector_type||'manual';
      if(details?.open&&chosen===current){details.open=false;return;}
      renderConnector(chosen,true);if(details)details.open=true;
      setMessage('landingConnectorMessage','اضغط «حفظ نوع الاستضافة» لتسجيل اختيارك.');
    });
    byId('landingConnectorDetails')?.addEventListener('toggle',()=>{
      const details=byId('landingConnectorDetails');if(!details?.open)return;
      const chosen=val('landingConnectorType')||settings?.connector_type||'manual';
      if(chosen!=='manual')renderConnector(chosen,true);
    });
    byId('landingServiceType').addEventListener('change',()=>{selectedServices=[];serviceSelectionInitialized=false;selectedHeroImage=null;updateGeneratedFields(true);});
    byId('landingImageChoices')?.addEventListener('click',event=>{const button=event.target.closest('[data-landing-image-index]');if(!button)return;const item=activeImageChoices[Number(button.dataset.landingImageIndex)];if(!item)return;selectedHeroImage=item;if(byId('landingImagePreview'))byId('landingImagePreview').src=item.url;if(byId('landingImageTitle'))byId('landingImageTitle').textContent=item.title;renderImageChoices();preview();});
    byId('landingCity').addEventListener('input',()=>updateGeneratedFields(true));
    byId('landingSlug').addEventListener('input',()=>{slugTouched=true;preview();});
    byId('landingPhone').addEventListener('input',()=>{if(!waTouched)byId('landingWhatsapp').value=val('landingPhone');});
    byId('landingWhatsapp').addEventListener('input',()=>{waTouched=true;});
    ['landingPhone','landingWhatsapp','landingSeoTitle','landingSeoDescription'].forEach(id=>byId(id)?.addEventListener('input',preview));
    byId('landingCampaignId')?.addEventListener('change',preview);
    byId('landingTemplateKey')?.addEventListener('change',preview);
    byId('landingSectionOrder')?.addEventListener('click',event=>{const button=event.target.closest('[data-section-move]');if(button)moveSection(button.dataset.sectionMove,button.dataset.direction);});
    byId('landingAnalyticsRefresh')?.addEventListener('click',loadPageAnalytics);byId('landingAnalyticsPageSelect')?.addEventListener('change',renderSelectedLandingPage);
  }
  function init(){bind();sectionOrder=[...DEFAULT_SECTION_ORDER];renderSectionOrder();syncSiteIdentity();const connector=byId('landingConnectorDetails');if(connector)connector.open=false;renderConnector(settings?.connector_type||'manual',false);populateCampaigns();updateGeneratedFields(true);}
  window.NEXORA_LANDING_BUILDER={load,init};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
