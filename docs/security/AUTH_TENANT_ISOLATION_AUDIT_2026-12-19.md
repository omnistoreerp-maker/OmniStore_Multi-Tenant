# مراجعة الأمان: المصادقة (AUTH) وعزل الـ Tenants

**التاريخ:** 2026-12-19
**النوع:** مراجعة قراءة فقط (Static Review). لم يتم تعديل أي كود أو إعدادات أو بيانات.
**الفرع المرجعي:** `main` (HEAD وقت المراجعة: `564078e486e755f554a57e843c8c366993831f46`)

## نطاق المراجعة وحدوده

تمت قراءة: `backend/server.js`, `backend/config/index.js`, `backend/middleware/*` (tenantStore, tenantCarry, companyContext, marketAuth), `backend/repositories/BaseRepository.js`, `backend/README.md`, `DEPLOYMENT.md`, `KOYEB_DEPLOYMENT.md`, `render.yaml`, `docker-compose.yml`, ملفات `.env.example`.

**لم يتم:** تشغيل الاختبارات، مراجعة كل الـ 73 route واحدا واحدا، مراجعة منطق كل service على حدة، اختبار النظام الفعلي على الإنتاج. أي بند مكتوب "يحتاج تحقق" لم يثبت نهائيا.

---

## 1) المصادقة (AUTH) وإعدادات CORS

### ما هو سليم
- `validateProductionConfig` في `backend/config/index.js` يرفض تشغيل السيرفر (fatal) في `NODE_ENV=production` إذا: `AUTH_REQUIRED` غير `true`، أو `JWT_SECRET` ضعيف/أقل من 32 حرفا، أو `JWT_REFRESH_SECRET` غير مستقل أو متطابق مع `JWT_SECRET`.
- CORS في `server.js` يعمل بنمط fail-closed: لو `CORS_ORIGINS` فارغ والـ `AUTH_REQUIRED=true` يتم حظر كل الطلبات cross-origin.
- كل ردود `/api` تحمل `Cache-Control: no-store`.
- Helmet + CSP + rate limiting + sanitizeBody موجودة.

### المخاطر والملاحظات

| # | الملاحظة | الخطورة | الحالة |
|---|---|---|---|
| A1 | البوابة الإنتاجية تعمل فقط عند `NODE_ENV === 'production'` حرفيا. أي قيمة أخرى (`staging`, خطأ إملائي, أو عدم ضبطها) تعني `development` ضمنيا: `AUTH_REQUIRED=false` مسموح، وCORS يسمح بـ localhost. | عالية | مؤكد من الكود |
| A2 | وثائق متناقضة: `KOYEB_DEPLOYMENT.md` و`DEPLOYMENT.md` يوصيان بـ `NODE_ENV=production` مع `AUTH_REQUIRED=false` وقت الـ bootstrap، بينما الكود يرفض الإقلاع بهذا الدمج. وكذلك `docker-compose.yml` يضبط `NODE_ENV: production` مع `AUTH_REQUIRED` افتراضي `false`. | متوسطة | مؤكد، يحتاج تحديد مسار bootstrap الفعلي |
| A3 | `backend/README.md` و`DEPLOYMENT.md` يذكران أن `CORS_ORIGINS` الفارغ = مفتوح، لكن `server.js` فعليا fail-closed. وتحذير الـ config نفسه ("CORS is open") قديم. | منخفضة (توثيق) | مؤكد |
| A4 | تعليقات في عدة routes (education وغيرها) تشير إلى أن بوابات الصلاحيات (`authorize`) تتحول إلى no-op حين `AUTH_REQUIRED=false`. آمن في الإنتاج بفضل البوابة، لكنه يعني أن أي بيئة غير production مكشوفة بالكامل. | متوسطة | مؤكد |
| A5 | `.env.example` في الجذر يضع `AUTH_REQUIRED=false` كقيمة افتراضية. نسخه كما هو إلى بيئة غير production ينتج نظاما مفتوحا. | منخفضة-متوسطة | مؤكد |

### التوصيات (لم تُنفذ)
1. اعتماد نمط fail-closed: اعتبار أي `NODE_ENV` غير `development`/`test` صراحة بيئة محمية (بما فيها `staging`).
2. توحيد مسار الـ bootstrap (إنشاء أول Owner) بآلية لا تتطلب تعطيل المصادقة كليا (مثلا أمر `provision` أو token لمرة واحدة) وتحديث `KOYEB_DEPLOYMENT.md` و`docker-compose.yml`.
3. تحديث `README.md` و`DEPLOYMENT.md` وتحذير الـ config ليطابقوا سلوك الكود الفعلي.
4. تغيير قيمة `AUTH_REQUIRED` في `.env.example` إلى `true` مع شرح الاستثناء.

---

## 2) عزل الـ Tenants

### المعمارية الحالية
- التخزين: مستندات JSON مشتركة لكل store (`BaseRepository` + `storageAdapter`). العزل تطبيقي (application-level) وليس على مستوى قاعدة البيانات.
- سياق الـ tenant يُحمل عبر `AsyncLocalStorage` (`tenantStore.js`)، وهذا تصميم صحيح يمنع تسريب الـ tenant بين الطلبات المتزامنة.
- `tenantCarry` يأخذ `tenantId` حصرا من JWT الموقّع (`req.user.tenantId`) وليس من body/query/header، وهذا سليم.
- مسارات المتجر العام (`/market`) تقرأ الـ tenant من `X-Tenant-Id` أو `?tenant` أو body بتصميم مقصود، مع التحقق من وجوده عبر `marketConfigService.exists`، وفحص `Tenant mismatch` لتوكن العميل.

### المخاطر والملاحظات

| # | الملاحظة | الخطورة | الحالة |
|---|---|---|---|
| T1 | كل آليات الفلترة والعزل خلف flags افتراضها `false`: `ENABLE_TENANT_FILTERING`, `ENABLE_TENANT_METADATA`, `ENABLE_TENANT_ENTITY_ISOLATION`, `ENABLE_TENANT_SALES_ISOLATION`, `ENABLE_TENANT_PURCHASES_ISOLATION`, `ENABLE_TENANT_SUPPLIERS_ISOLATION`, `ENABLE_TENANT_RESOLUTION`. | حرجة (إن لم تُفعّل) | مؤكد من الـ config |
| T2 | `render.yaml` ووثائق Koyeb تذكر فقط `MULTI_COMPANY_LOGIN`, `TENANT_ROLES`, `TENANT_CARRY`, `USER_MEMBERSHIP`، ولا تذكر flags الفلترة والعزل. أي أن الإعدادات الموثقة تحمل هوية الـ tenant لكن قد لا تفلتر البيانات. | حرجة | يحتاج تحقق: هل الإنتاج الفعلي يضبطها؟ وهل الـ services تفلتر بمنطقها الخاص؟ |
| T3 | `BaseRepository._filterTenantData` يعيد البيانات كاملة (غير مفلترة) إذا لم يوجد tenant في السياق (fail-open). أي token قديم بلا `tenantId` يرى كل البيانات. | عالية | مؤكد من الكود |
| T4 | `tenantCarry`: إن كان `tenantId` في التوكن لشركة غير موجودة أو غير نشطة، يستمر الطلب مصادقا بلا tenant بدل الرفض. `companyContext` يتجاهل الشركة غير الصالحة ويرجع للسلوك الافتراضي (legacy). | عالية | مؤكد من الكود |
| T5 | `backend/tenant/` يحتوي استراتيجية وخطوة تحديد `Static` فقط، و`ENABLE_TENANT_RESOLUTION=false` افتراضيا. أي أنه لا يوجد تحديد tenant ديناميكي مفعّل (مثلا بالدومين). | متوسطة | يحتاج تحقق |
| T6 | قاعدة Supabase/RLS (`database/supabasePreview`) مسودة، ولا تشارك في runtime الحالي. فلا توجد طبقة عزل ثانية على مستوى قاعدة البيانات. | متوسطة | مؤكد من `ARCHITECTURE.md` |
| T7 | كل بيانات الـ tenants في ملفات JSON مشتركة بمعمار process واحد. عيب في الفلترة يعني تسريبا بين الشركات. | معمارية | مؤكد |

### التوصيات (لم تُنفذ)
1. **تحقق فوري (بدون تعديل كود):** فحص متغيرات البيئة الفعلية على الإنتاج لمعرفة ما إذا كانت flags الفلترة والعزل مفعلة، وتشغيل اختبار عزل بحسابي شركتين مختلفتين.
2. جعل غياب الـ tenant fail-closed: رفض الطلب (أو إرجاع قائمة فارغة) لأي مستخدم بلا tenant على المسارات المقيدة، مع مسار صريح للـ Owner/Platform Admin.
3. رفض (403) أي token يحمل `tenantId` لشركة غير موجودة أو غير نشطة بدل المتابعة بلا tenant.
4. إضافة فحص في بوابة الإنتاج: رفض الإقلاع إذا كان `ENABLE_TENANT_FILTERING` والعزل غير مفعلين في نشر multi-tenant.
5. اختبارات آلية لعزل الـ tenants (شركتان، محاولة قراءة/كتابة متقاطعة) ضمن CI.
6. على المدى المتوسط: نقل التخزين من JSON إلى قاعدة بيانات حقيقية مع RLS (المسودة موجودة في `database/supabasePreview`).

---

## الخطوات التالية المقترحة (بالأولوية)
1. التحقق من إعدادات الإنتاج الفعلية لـ T1/T2 (قراءة فقط).
2. كتابة اختبار عزل tenants يثبت وجود أو عدم وجود تسريب (T1-T4).
3. معالجة A1 وT3/T4 بعد موافقة صريحة، لأنها تمس سياسة الـ auth والـ tenancy المحمية في `AGENTS.md`.
4. تحديث الوثائق (A2, A3, A5).

> هذه الوثيقة نتيجة مراجعة ثابتة للكود وليست اختبار اختراق. لا تعتمد عليها وحدها لقرار إطلاق.


---

## ملحق تصحيحي (نفس اليوم): الاختبارات الموجودة وبيانات legacy

بعد المراجعة الأولى تم الاطلاع على مجلد `backend/tests/`، ووُجد فيه أكثر من 40 ملف اختبار متعلق بالـ tenants، منها:
`tenantIsolation.regression`, `tenantEntityIsolation`, `tenantSalesIsolation`, `tenantPurchasesIsolation`, `tenantEnforcement`, `tenantCarry`, `tenantConcurrency`, `tenantStoreAsync`, `p668TenantIsolation`, `crossDomainTenantIsolation`, `webhook.tenantIsolation`, `apiKey.tenantIsolation`, `voucher.tenantIsolation`, `studentServicesPack.tenantIsolation`.

### تأثير ذلك على الاستنتاجات
- **T1/T2 ما زالت قائمة لكن بصياغة أدق:** الاختبارات الموجودة تفعّل flags العزل داخل الاختبار نفسه (مثال: `ENABLE_TENANT_SALES_ISOLATION=true` في `tenantIsolation.regression`, و`ENABLE_TENANT_USER_MEMBERSHIP=true` في `p668TenantIsolation`). أي أن **المنطق مختبر عندما تكون الـ flags مفعلة، لكن لا شيء يثبت أنها مفعلة في الإنتاج.**
- مواضع استخدام flags العزل في الكود: `BaseRepository` (FILTERING, METADATA, ENTITY, SALES, PURCHASES, SUPPLIERS) و`sales.service`, `purchase.service`, `suppliers.service`. وفي الخدمات الثلاث الشرط يتطلب أيضا `tenantContext.tenantId != null`.
- **لم يتم تشغيل أي اختبار** في هذه المراجعة (بيئة التنفيذ المتاحة بلا npm). نتائج CI الفعلية تحتاج مراجعة من تبويب Actions.

### بند جديد
| # | الملاحظة | الخطورة | الحالة |
|---|---|---|---|
| T8 | السجلات القديمة بلا `tenantId` (legacy) تظهر لكل الـ tenants عند تفعيل العزل: اختبار `tenantIsolation.regression` يؤكد أن فاتورة `tenantId: null` تظهر لـ tenant1 وtenant2 معا، وهذا سلوك مقصود في الكود الحالي. | عالية إن وُجدت بيانات legacy في نشر multi-tenant | مؤكد من الاختبار والكود |

### توصية إضافية
7. ترحيل (migration) للسجلات القديمة بلا `tenantId` وإسنادها لـ tenant صريح، ثم جعل السجل بلا tenant غير مرئي لأي tenant (يظهر فقط للـ Platform Owner).
8. إضافة اختبار "وضع الإنتاج" يفحص أن الإعداد المنشور (flags الفعلية في `render.yaml`/Koyeb) يفعّل العزل، بدل الاعتماد على تفعيلها داخل كل اختبار.

### ما يحتاج تحققا من مالك النظام (خارج نطاق GitHub)
- قيم متغيرات البيئة الفعلية على منصة الاستضافة: `NODE_ENV`, `AUTH_REQUIRED`, `ENABLE_TENANT_FILTERING`, `ENABLE_TENANT_ENTITY_ISOLATION`, `ENABLE_TENANT_SALES_ISOLATION`, `ENABLE_TENANT_PURCHASES_ISOLATION`, `ENABLE_TENANT_SUPPLIERS_ISOLATION`, `ENABLE_TENANT_CARRY`.
- هل توجد سجلات بيانات بلا `tenantId` في بيئة الإنتاج؟
