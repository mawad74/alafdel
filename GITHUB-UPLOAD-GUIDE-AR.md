# ملفات GitHub المعدّلة والمضافة — NEXORA 2 يناير 2027

هذه الحزمة Delta فقط، مبنية بمقارنة `alafdel-main (13).zip` مع إصدار NEXORA Multi-Tenant Foundation.

## طريقة الرفع
1. فك ضغط هذه الحزمة في جذر مستودع GitHub الحالي، مع الحفاظ على المجلدات والمسارات.
2. وافق على استبدال الملفات الموجودة عند السؤال.
3. راجع `NEXORA-GITHUB-CHANGES-MANIFEST.json` لمعرفة كل الملفات المعدّلة والمضافة.
4. نفّذ Commit وPush.
5. هذا لا ينشر Edge Functions تلقائيًا على Supabase؛ نشر الوظائف عملية منفصلة.

## ملاحظة Migration
اسم ملف الـMigration هو `20270102031500_nexora_saas_foundation_followup.sql` حتى يأتي بعد آخر migrations المعروفة على مشروع الإنتاج (`20270102010906`). قاعدة الإنتاج الحالية لديها بالفعل Trigger التسجيل وقيود القوالب الثمانية؛ شغّل Migration فقط بعد أخذ backup ومراجعة `db push --dry-run`. لا تعِد تشغيل schema snapshot كـMigration.

ملفات `supabase/functions/` مضافة كمصادر للمستودع. الوظيفة `nexora-landing-pages` نُشرت مباشرة على Supabase بإصدار 18؛ لا حاجة لإعادة نشر نسخة أقدم.
