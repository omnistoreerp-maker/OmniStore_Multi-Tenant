# تفعيل عزل الـ Tenants بأمان (Rollout Runbook)

الهدف: تفعيل العزل على سيرفر حي **بدون** فقدان أو إخفاء بيانات أي شركة. كل خطوة قابلة للتراجع. لا تنتقل للخطوة التالية قبل التحقق من السابقة.

> هذه الخطوات تنفذ على السيرفر وبإشراف مالك النظام. لا شيء منها يتم تلقائيا من GitHub.

## 0) قبل أي شيء
1. خذ نسخة احتياطية كاملة من مجلد البيانات (`DIGITRONICS_DATA_DIR`) أو من volume الـ Docker، واحفظها خارج السيرفر.
2. اضبط `NODE_ENV=production` صراحة، و`AUTH_REQUIRED=true`، و`JWT_SECRET` و`JWT_REFRESH_SECRET` قويين ومستقلين (32 حرفا فأكثر).
3. شاهد تحذيرات الإقلاع في اللوجز: ستذكر أي flag عزل غير مفعل.

## 1) جرد السجلات القديمة (قراءة فقط، آمن والسيرفر شغال)
```
cd backend
node scripts/assign-legacy-tenant.js --tenant <companyId>
```
يعرض كل store وعدد السجلات التي بلا `tenantId`. لا يعدل شيئا. الشركة المقصودة يجب أن تكون موجودة وفعالة في `companies.json`.

## 2) محاكاة لمخازن محددة (قراءة فقط)
```
node scripts/assign-legacy-tenant.js --tenant <companyId> --stores sales,purchases,suppliers
```

## 3) التنفيذ (مع إيقاف السيرفر)
السيرفر يحتفظ ببيانات الملفات في الذاكرة، فلازم يتوقف قبل التنفيذ وإلا سيكتب فوق النتيجة.
```
# أوقف الخدمة أولا
node scripts/assign-legacy-tenant.js --tenant <companyId> --stores sales,purchases,suppliers --apply --confirm-server-stopped
# ثم شغل الخدمة
```
- لا يعدل إلا السجلات بلا `tenantId`، ولا يكتب فوق أي `tenantId` موجود.
- ينسخ كل ملف سيتغير إلى `data/backups/legacy-tenant-<الوقت>/` قبل التعديل.
- آمن لإعادة التشغيل (idempotent).
- يرفض المخازن العامة (`products`, `apiKeys`, `errors`, `jobs`, `webhooks`) و`companies` و`users`.
- **تراجع:** انسخ الملفات من مجلد النسخة الاحتياطية إلى مكانها والسيرفر متوقف.

## 4) تفعيل العزل على مراحل (واحدة في كل مرة، مع مراقبة بعد كل خطوة)
بالترتيب، واختبر بحسابي شركتين مختلفتين بعد كل خطوة:
1. `ENABLE_TENANT_METADATA=true` (ختم السجلات الجديدة)
2. `ENABLE_TENANT_FILTERING=true` (عزل القراءة)
3. `ENABLE_TENANT_ENTITY_ISOLATION=true` (عزل الكتابة)
4. (اختياري) عزل نطاقي: `ENABLE_TENANT_SALES_ISOLATION` / `..._PURCHASES_...` / `..._SUPPLIERS_...`

**تراجع لأي خطوة:** أرجع القيمة إلى `false` وأعد تشغيل الخدمة.

## 5) إخفاء السجلات القديمة وتفعيل الوضع الصارم
فقط بعد نجاح الخطوة 3 (لا سجلات بلا `tenantId` في المخازن الخاصة بالـ tenants):
- `ENABLE_TENANT_HIDE_LEGACY=true` يمنع ظهور أي سجل بلا `tenantId` لأي شركة.
- `ENABLE_TENANT_STRICT=true` يرفض (403) توكن أو دخول لشركة غير موجودة/غير فعالة.

**تحذير:** تفعيل `ENABLE_TENANT_HIDE_LEGACY` قبل الترحيل يجعل السجلات القديمة تختفي لكل الشركات. الإصلاح: أوقف الـ flag أو نفّذ الخطوة 3.

## 5ب) رفض الطلبات بلا tenant (Issue #147)
توكن موظف بلا شركة (دخول بدون اختيار شركة) كان يقرأ بيانات كل الشركات بلا فلترة. العلاج اختياري على مرحلتين، ويعمل فقط مع `ENABLE_MULTI_COMPANY_LOGIN=true`:
1. `ENABLE_TENANT_REQUIRE_CONTEXT=report`: لا يمنع شيئا، ويكتب في اللوجز سطر `[tenant-context] WOULD REFUSE ...` لكل طلب كان سيُرفض. راقب اللوجز يوما أو يومين (أي موظف أو أداة تدخل بدون شركة ستظهر).
2. بعد أن تخلو اللوجز مما يخصك: `ENABLE_TENANT_REQUIRE_CONTEXT=true` يرفض هذه الطلبات بـ 403 `TENANT_CONTEXT_REQUIRED`.
- لا يشمل: الطلبات المجهولة، التوكنات المرتبطة بشركة، مشغلي المنصة (MASTER_OWNER/PLATFORM_ADMIN)، ومسارات `/auth /platform /platform-public /platform-integration /companies /market /customer /health /metrics /errors /update /internal`.
- **تراجع فوري:** أزل المتغير وأعد التشغيل.

## 6) تحقق نهائي
- أنشئ حسابين في شركتين، وتأكد أن كل منهما لا يرى بيانات الآخر في المبيعات والمشتريات والموردين والعملاء.
- جرّب المتجر العام (`/market`) وتأكد أنه يعمل.
- راقب اللوجز 24 ساعة.

## حدود معروفة
- طلب بلا tenant (توكن قديم بلا `tenantId`، أو مسارات عامة) لا يخضع للفلترة بعد. لا يُعالج بدون كسر المتجر العام ومسارات platform admin، ويحتاج تصميما منفصلا.
- التخزين ملفات JSON مشتركة: العزل تطبيقي وليس على مستوى قاعدة البيانات. الحل البنيوي هو النقل إلى قاعدة بيانات مع RLS.
