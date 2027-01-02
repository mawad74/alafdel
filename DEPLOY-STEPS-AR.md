# دليل نشر NEXORA Multi-Tenant Foundation — 2 يناير 2027

هذا الدليل يحدّث مشروع NEXORA المركزي. لا تخلط بينه وبين حزمة موصل صفحات العميل على Vercel أو إضافة WordPress؛ تلك أدوات منفصلة يثبتها العميل عند الحاجة.

## 0) قبل أي نشر

1. خذ نسخة احتياطية حديثة من Supabase تشمل Schema وData، واحفظها خارج GitHub.
2. تأكد أن مجلد المشروع الذي سترفعه يحتوي `index.html` و`nexora/` و`api/` و`supabase/` في الجذر نفسه.
3. افتح `README.md` وتأكد أن الإصدار `2027-01-02-nexora-multitenant-foundation-v1`.
4. لا ترفع `data.sql` أو `.env` أو أي مفاتيح سرية إلى GitHub.

## 1) تحديث GitHub وVercel للمنصة المركزية

1. استبدل ملفات المستودع المتصل بـVercel بمحتويات هذه النسخة مع الحفاظ على المسارات.
2. لا تضع مجلد الإصدار كطبقة إضافية؛ يجب أن يبقى `index.html` في Root Directory.
3. لا تغيّر إعدادات المشروع من Static HTML إلى Build Framework؛ لا يوجد Build Command مطلوب للواجهة الحالية.
4. نفّذ Commit وPush وانتظر نجاح Deployment.
5. اختبر:
   - `/nexora/portal.html`
   - `/nexora/dashboard.html`
   - `/downloads/nexora-path-pages.zip`
   - `/downloads/nexora-vercel-path-connector.zip`
6. يحتوي `vercel.json` على Rewrites لمسارات صفحات الهبوط، وعلى Cache-Control لإعادة التحقق من `tracker.js` و`session-replay.js`. الهدف أن يحصل العملاء الحاليون على تحديثات ملف التتبع دون إعادة لصق كود الموقع.

## 2) إعداد Supabase — Migration مساحة العمل

النسخة الاحتياطية المرفوعة تحتوي الدالة `handle_new_nexora_user()` لكنها لا تحتوي Trigger مرتبطًا بـ`auth.users`. لذلك قد يتكون حساب Auth جديد من دون مساحة عمل في قاعدة بيانات بنفس الحالة. Migration الإصدار تضيف Trigger وتصلح المستخدمين القدامى الذين لا يملكون عضوية مساحة.

من PowerShell، من جذر المشروع:

```powershell
Set-Location "C:\مسار\NEXORA"

# يعرض التغييرات المتوقعة أولًا ولا يكتب على قاعدة البيانات
npx.cmd supabase@latest db push --dry-run --remote=pdyrubccrwjgybhjdtzn
```

راجع أن التغيير المعروض هو فقط:
- إنشاء/تثبيت Trigger إنشاء Workspace عند التسجيل إذا لم يكن مربوطًا بالفعل.
- معالجة المستخدمين القدامى الذين لا يملكون Membership.
- توسيع Template Check إلى 8 قوالب.

بعد مراجعة النسخة الاحتياطية ونتيجة Dry Run، يمكنك استخدام المساعد التفاعلي:

```powershell
.\scripts\apply-saas-foundation-migration.ps1
```

سوف يكرر Dry Run ويطلب كتابة العبارة `APPLY NEXORA SAAS FOUNDATION`. لا توافق إذا ظهر أي Migration غير متوقع. لا تشغّل `supabase/schema.snapshot.sql`؛ هذا Snapshot للمراجعة وليس Migration.

بعد التطبيق، شغّل SQL التحقق التالي في Supabase SQL Editor:

`supabase/verify/NEXORA-SAAS-FOUNDATION-VERIFY.sql`

المخرجات المتوقعة: Trigger واحد فقط، ولا يوجد مستخدم عادي بلا Workspace Membership، وConstraint القوالب يسمح بالقوالب الثمانية، وRLS مفعّل على جداول التطبيق.

## 3) نشر وظائف Supabase الـ14

من جذر المشروع (وليس من مجلد `supabase`):

```powershell
.\scripts\deploy-functions.ps1
```

اكتب `DEPLOY NEXORA FUNCTIONS` عند التأكيد. السكربت ينشر الوظائف الـ14 محليًا ولا يحذف وظائف بعيدة ولا يشغل SQL ولا يرفع Secrets.

أو باستخدام CLI مباشرة:

```powershell
npx.cmd supabase@latest functions deploy --remote=pdyrubccrwjgybhjdtzn --use-api
```

## 4) أسرار Supabase المطلوبة

راجع القيم الموجودة في Supabase Edge Function Secrets ولا تنسخ أي Secret إلى GitHub أو الواجهة أو المحادثة. الأسماء التي يقرأها كود الإصدار:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` أو `SUPABASE_SECRET_KEYS` حسب مسار الوظيفة وإصدار مفاتيح Supabase.
- `SUPABASE_PUBLISHABLE_KEY` أو `SUPABASE_PUBLISHABLE_KEYS` حسب مسار الوظيفة.
- `GOOGLE_ADS_CLIENT_ID`
- `GOOGLE_ADS_CLIENT_SECRET`
- `GOOGLE_ADS_REDIRECT_URI`
- `GOOGLE_ADS_ALLOWED_ORIGINS` (اختياري؛ الأصل المركزي مسموح افتراضيًا)
- `NEXORA_ASSET_ORIGIN` (اختياري؛ الافتراضي `https://alafdel.vercel.app`)

ملاحظة Google Ads: لا تضف Developer Token جديدًا لمجرد اتباع تعليمات قديمة. Google أعلنت إنهاء Developer Tokens في 9 سبتمبر 2026؛ مستوى الوصول أصبح مرتبطًا بمشروع Google Cloud الذي يملك OAuth Client ID، ويجب تفعيل Google Ads API ومنح المشروع مستوى وصول مناسبًا للإنتاج. راجع المصدر الرسمي قبل تغيير إعدادات Google Cloud. <https://developers.google.com/ads/googleads/api/docs/api-policy/developer-token>

## 5) إعداد Google Cloud وOAuth

1. افتح Google Cloud Project الذي يملك `GOOGLE_ADS_CLIENT_ID` و`GOOGLE_ADS_CLIENT_SECRET`.
2. تأكد أن Google Ads API مفعّلة في نفس المشروع.
3. راجع API Access level للمشروع؛ لا تستخدم مشروعًا لديه Test access فقط لطلب حسابات إنتاج.
4. تأكد أن Redirect URI في OAuth Client مطابق حرفيًا لـ`GOOGLE_ADS_REDIRECT_URI` المخزن في Supabase.
5. اختبر الربط بحساب Google Ads تجريبي أو حساب عميل موافق، وتأكد من حفظ OAuth connection في مساحة العمل والموقع الصحيح.
6. إذا كان العميل يدخل عبر Manager Account (MCC)، قد يلزم دعم `login-customer-id` وربط معرف المدير؛ لا تفترض أن الحسابات الفرعية ستظهر بالضرورة بمجرد `listAccessibleCustomers`.

## 6) تجربة عميل جديد من البداية للنهاية

1. سجّل حسابًا ببريد تجريبي.
2. تحقق أن Trigger أنشأ Workspace وOwner membership.
3. سجّل الخروج والدخول مرة ثانية، وتأكد أن البوابة تختار مساحة العمل.
4. اختر الباقة/فعّل الاشتراك من Super Admin.
5. أضف موقعًا تجريبيًا في مساحة العمل.
6. انسخ Snippet من البوابة. ثبّته مرة واحدة فقط في الموقع التجريبي.
7. افتح الموقع في نافذة خاصة. تأكد من تحول الحالة إلى «التتبع نشط» ثم ظهور الزيارة في لوحة الموقع.
8. جرّب زيارة من صفحة عادية ومن مسار Landing Page؛ يجب أن يُسجّلا تحت `site_id` نفسه، مع `page_path` مختلف.
9. اختبر حدث اتصال وWhatsApp ونموذج تجريبي. لا تعتبر محاولة الاتصال أو إرسال النموذج صفقة مكتملة.
10. اربط Google Ads من لوحة ذلك الموقع، ثم اختبر تقارير الحملة والكلمات والأحداث.
11. اختبر الاستبعاد الجغرافي على Campaign تجريبية وبمراجعة يدوية أولًا. لا تفعل الحظر الإنتاجي حتى تثبت دقة المدينة ونطاق الحملة.

## 7) أدوات صفحات الهبوط للعميل

- **WordPress:** من منشئ الصفحات نزّل `downloads/nexora-path-pages.zip`، ثم من WordPress → إضافات → أضف جديدًا → رفع إضافة، ارفع ZIP وفعّله مرة واحدة. ينشئ الروابط `domain.com/slug` على نفس الدومين. لا يثبت التتبع العام للموقع كله؛ احتفظ بالـSnippet العادي للموقع.
- **Vercel:** نزّل `downloads/nexora-vercel-path-connector.zip`. انسخ `api/landing-page.js` إلى `api/` وادمج Rewrite snippet في `vercel.json` الحالي دون حذف إعدادات أو rewrites أخرى. ادفع التغيير إلى GitHub ثم اختبر `domain.com/slug`.
- القوالب الثمانية هي: NEXORA Signature وPremium Service وVisual Gallery وTrust First وEditorial وLocal Expert وConversion Focus وClean Modern.
- اختيار الحملة في منشئ الصفحة يربط التقرير داخل NEXORA؛ لا يغيّر Final URL في Google Ads تلقائيًا. عدّل Final URL يدويًا بعد اختبار الصفحة.

## 8) إدارة المنصة من Super Admin

- راجع طلبات الاشتراك ثم فعّل/عدّل الباقات والحدود.
- افتح مساحات العمل، وراجع المواقع تحت كل عميل.
- أوقف أو أعد تفعيل موقعًا فرديًا دون حذف بياناته.
- راجع طلبات تغيير حساب Google Ads وسجل التغييرات.
- لا تؤرشف Workspace لديه اشتراك نشط أو طلب اشتراك معلق؛ النظام يمنع ذلك.

## 9) حدود الإصدار والتحقق النهائي

- لا توجد بوابة دفع آلية موصولة في هذا الإصدار؛ الاشتراك يعتمد طلبًا ومراجعة/تفعيلًا من الإدارة وفق التدفق الحالي.
- إدارة أعضاء الفريق المتقدمة ما زالت غير مكتملة في الواجهة.
- QA محلي لا يساوي اختبارًا حيًا؛ نفّذ اختبار الزيارة والـOAuth وReplay والاستبعاد بعد النشر.
- لا تفعّل أي استبعاد تلقائي عالي المخاطر قبل اختبار المدينة والنطاق وحالة IP المشترك.
