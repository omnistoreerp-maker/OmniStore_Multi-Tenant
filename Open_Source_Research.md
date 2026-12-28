# مقارنة قوالب Open Source — OmniStore Portals

المصدر: بحث ويب فعلي (github.com) — نوفمبر 2026. قراءة فقط، لا دمج أي قالب قبل مراجعة التوافق مع البنية الحالية.

---

## أ. قوالب Marketplace

| # | المشروع | GitHub URL | الترخيص | النشاط | التقنية | RTL | Responsive | جودة التصميم | سهولة الدمج | الاعتماديات | الوقت المتوقع |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | ShopSage (الجزائر) | https://github.com/Yacineooak/ShopSage-AI-Powered-E-commerce-Platform-for-Algeria | MIT | نشط (2025-2026) | React 18 + TS + Tailwind + Vite + Zustand | ✅ عربي كامل (RTL) | ✅ نعم | جيد (AI recommendations، wilayas) | متوسط (يحتاج API خاص بالجزائر) | React, Tailwind, Vite, Zustand, i18next | متوسط |
| 2 | Baxela | https://github.com/baxela-hq/baxela | Apache 2.0 | نشط (2026-08) | Laravel 13 + Next.js 16 + React 19 + TS + Tailwind v4 | ✅ عربي+فارسي (RTL) | ✅ نعم | ممتاز (headless commerce completo) | عالي (Monorepo، Backend+Admin+Storefront) | PHP, Laravel, Node, Next, Tailwind, MySQL, Redis | طويل (نظام كامل) |
| 3 | Multi-Vendor E-Commerce | https://github.com/alijamshidy/multi-vendor-ecommerce | Private (ليس OSS) | نشط (2025-12) | Next.js 16 + React + TS + Tailwind + Radix + shadcn | ✅ en/fa (RTL) | ✅ نعم | جيد | منخفض (Frontend-only، يحتاج Django API) | Next.js, Tailwind, Radix, shadcn, next-intl, Socket.IO | قصير (واجهة فقط) |
| 4 | CargoPlus (فارسى) | https://github.com/ar-saeedi/cargoplus | Proprietary (ليس OSS) | نشط (2025-11) | React 18 + Tailwind + Supabase + MedusaJS v2 | ✅ فارسي (RTL) | ✅ نعم | جيد | منخفض (نظام Proprietary) | React, Tailwind, Supabase, MedusaJS | متوسط |
| 5 | SoukHub | https://github.com/alinaqi/soukhub | MIT | نشط (2025-12) | Next.js 16 + TS + Supabase + Drizzle | ✅ إنجليزي+عربي (RTL) | ✅ כן | جيد (AI-first) | متوسط (Supabase multi-tenant) | Next.js, Supabase, Drizzle, next-intl, Tailwind v4 | متوسط |
| 6 | marketplace-web | https://github.com/bookquotesgirl/marketplace-web | غير محدد | نشط (2026-08) | React + Vite + JS | ✅ EN/am/ar (RTL) | ✅ نعم | متوسط (static design reference) | متوسط (i18next + Zustand) | React, Vite, i18next, Zustand, axios | قصير |
| 7 | Engezna (مصر) | https://github.com/Mosabragab/Engezna | Proprietary (ليس OSS) | نشط (2025-11) | Next.js 16 + React 19 + TS + Tailwind + Supabase | ✅ عربي (RTL) | ✅ نعم | جيد | منخفض (نظام Proprietary) | Next.js, Supabase, Tailwind | متوسط |
| 8 | ecommaps-genAI-Starter | https://github.com/labobankcom/ecommaps-genAI-Starter | غير محدد | نشط (2026-03) | Next.js 16 + React 19 + Tailwind v4 | ✅ عربي+فرنسي (RTL) | ✅ نعم | جيد (glassmorphism) | منخفض (يحتاج Ecommaps store + API key) | Next.js, React, Tailwind v4, Framer Motion | طويل (يحتاج منصة خارجية) |

### التوصية لـ Marketplace
**الأفضل:** ShopSage (MIT، React+TS+Tailwind+Vite، RTL عربي كامل، خفيف، مناسب للدمج التدريجي)
**الثاني:** SoukHub (MIT، Next.js+Supabase، RTL إنجليزي+عربي، Multi-tenant مدمج)
**الثالث:** Baxela (Apache 2.0، نظام كامل headless commerce، لكنه ثقيل ويحتاج Laravel backend)

---

## ب. قوالب Games

| # | المشروع | GitHub URL | الترخيص | النشاط | التقنية | RTL | Responsive | جودة التصميم | سهولة الدمج | الاعتماديات | الوقت المتوقع |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Okay Arcade | https://github.com/andreas-agouridis/okay-arcade | MIT | نشط (2026-03) | HTML5 + CSS3 + JS (ملف واحد) | ❌ غير مذكور | ✅ نعم | جيد (glassmorphism، dark/light) | عالي (Single HTML، لا dependencias) | Font Awesome CDN، Service Worker | قصير جدًا |
| 2 | GameZone PRO | https://github.com/StrataMind/Game-Zone | MIT | نشط (2025-06) | HTML5 + CSS3 + JS | ❌ غير مذكور | ✅ نعم | جيد (20+ لعبة، dark/light) | عالي (بنية Multi-page scalable) | لا أطر (vanilla JS) | قصير |
| 3 | nativelite | https://github.com/parcoillegacy/nativelite | MIT | أقل نشاطًا (2024-02) | HTML5 + CSS3 + JS | ❌ غير مذكور | ✅ نعم | أساسي | عالي (قالب بسيط للألعاب المحظورة) | لا أطر | قصير جدًا |
| 4 | GameHub | https://github.com/Dravingupta/GameHub | MIT | نشط (2026-01) | HTML5 + CSS3 + JS + Tailwind + DaisyUI | ❌ غير مذكور | ✅ نعم | جيد (glassmorphism، 5 ألعاب كلاسيكية) | عالي (vanilla JS، zero frameworks) | Tailwind, DaisyUI, Font Awesome | قصير |
| 5 | MiniGamesHub | https://github.com/komazhao/minigameshub | MIT | غير نشط (2025-09) | HTML5 + CSS3 + JS + PWA | ❌ غير مذكور | ✅ نعم | جيد (26K+ لعبة، PWA) | متوسط (تحتاج مصدر ألعاب خارجي) | Service Worker، PWA | طويل (تجميع الألعاب) |
| 6 | File-GameHub | https://github.com/GameXp404/File-GameHub | MIT | نشط | HTML5 + CSS3 + JS + PWA | ❌ غير مذكور | ✅ نعم | جيد (UI ala CrazyGames، 22+ لعبة، Admin panel) | عالي (PWA، सेवा Worker، Admin CRUD) | Service Worker، WebAudio API | قصير |
| 7 | Arcade-Game-Center | https://github.com/ZoliQua/Arcade-Game-Center | MIT | نشط (2026-04) | CSS + HTML + JS + PHP + TS | ✅ متعدد اللغات (EN/DE/HU) | ✅ نعم | جيد (15 لعبة، leaderboard، autosave) | متوسط (PHP backend لكل لعبة) | PHP، Node، React، Vite، TS | متوسط |
| 8 | Arcadia | https://github.com/divyalgoli/Arcadia | غير محدد | نشط (2026-08) | HTML + JS | ❌ غير مذكور | ✅ نعم | جيد (dark-first، Game folders مستقلة) | متوسط (كل لعبة في مجلد مستقل) | لا أطر | قصير |

### التوصية لـ Games
**الأفضل:** Okay Arcade (MIT، Single HTML file، glassmorphism، dark/light، لا dependencias، سهل الدمج fastest)
**الثاني:** GameZone PRO (MIT، 20+ لعبة، بنية Multi-page scalable، vanilla JS)
**الثالث:** File-GameHub (MIT، 22+ لعبة، Admin panel مدمج، PWA)

---

## ج. قوالب Business Portal / Admin Dashboard

| # | المشروع | GitHub URL | الترخيص | النشاط | التقنية | RTL | Responsive | جودة التصميم | سهولة الدمج | الاعتماديات | الوقت المتوقع |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Admin One | https://github.com/justboil/admin-one-react-tailwind/ | MIT | نشط (2022-2025) | React + Next + Tailwind 4 + TS | ❌ غير مذكور | ✅ نعم | جيد (587 stars) | متوسط | React, Next.js, Tailwind 4, TypeScript, Redux | قصير |
| 2 | TailAdmin | https://github.com/TailAdmin/free-react-tailwind-admin-dashboard | MIT | نشط (2023-03) | React 19 + TS + Tailwind v4 | ❌ غير مذكور | ✅ نعم | جيد (1308 stars) | متوسط | React, TypeScript, Tailwind v4 | قصير |
| 3 | OrbynAdmin | https://github.com/masondevx/orbynadmin | MIT | نشط (2026-07) | Next.js 16 + Tailwind v4 + shadcn/ui + Radix | ❌ غير مذكور | ✅ نعم | ممتاز (70+ صفحة، theme customizer) | عالي (Next.js App Router، shadcn/ui) | Next.js, Tailwind v4, shadcn/ui, Radix UI, Recharts, TanStack Table | متوسط |
| 4 | Shadcn Dashboard (store) | https://github.com/shadcnstore/shadcn-dashboard-landing-template | MIT | نشط (2025-09) | React + TS + Vite + Next.js + shadcn/ui + Tailwind v4 | ❌ غير مذكور | ✅ نعم | ممتاز (1264 stars، tweakcn) | عالي (Vite + Next.js، Base UI) | React, TypeScript, Tailwind v4, shadcn/ui, Base UI, Zod, Zustand, TanStack Table | متوسط |
| 5 | shadcn Dashboard | https://github.com/shadcndashboard/shadcndashboard | MIT | نشط (2026-05) | React + Vite + shadcn/ui + Base UI + Tailwind v4 | ❌ غير مذكور | ✅ نعم | جيد (536 stars) | عالي | React, Vite, shadcn/ui, Base UI, Tailwind v4, Recharts, TipTap | قصير |
| 6 | next-shadcn-dashboard-starter | https://github.com/Kiranism/next-shadcn-dashboard-starter | MIT | نشط (2023-11) | Next.js 16 + shadcn/ui + Base UI + Tailwind v4 | ❌ غير مذكور | ✅ نعم | ممتاز (7309 stars، Clerk auth، everything works) | عالي (Next.js App Router، TanStack Query، Zod) | Next.js, shadcn/ui, Base UI, Tailwind v4, Clerk, TanStack Query, Zod, Zustand, Nuqs | طويل (نظام SaaS كامل) |
| 7 | NextAdmin | https://github.com/NextAdminHQ/nextjs-admin-dashboard/ | غير محدد | نشط | Next.js 16 + Tailwind | ❌ غير مذكور | ✅ نعم | جيد (200+ component) | متوسط | Next.js, Tailwind, TailGrids, Recharts, Leaflet, TanStack Table, Zod, FullCalendar | متوسط |

### التوصية لـ Business Portal
**الأفضل:** OrbynAdmin (MIT، Next.js 16+Tailwind v4+shadcn/ui+Radix، 70+ صفحة، theme customizer، كل شيء MIT بدون Pro tier)
**الثاني:** Shadcn Dashboard (store) (MIT، React+TS+Vite+Next.js+shadcn/ui+Tailwind v4، tweakcn theme customizer، Dashboard + Landing page)
**الثالث:** next-shadcn-dashboard-starter (MIT، 7309 stars، كل شيء يعمل فعليًا، لكنه ثقيل مع Clerk auth وSentry)

---

## د. Design System

| # | المشروع | GitHub URL | الترخيص | التقنية | RTLSupport | سهولة الاستخدام | التوصية |
|---|---|---|---|---|---|---|---|
| 1 | Design Tokens (PR #100) | `E:\Projects\OmniStore-Employees-Dyad\brand\design-system\tokens.json` | داخلي (MIT مقترح) | JSON Tokens (ألوان، طباعة، مسافات، نقاط توقف) | محايد (يعمل في RTL/LTR) | عالي (مصمم لـ OmniStore specifically) | **الأفضل — مخصص للمنصة** |
| 2 | shadcn/ui | https://github.com/shadcn/ui | MIT | React + TS + Tailwind + Radix/Base UI | ✅ (عبر Tailwind logical props) | عالي | ثانوي للاستخدام مع أي قالب React |
| 3 | Tailwind CSS v4 | https://tailwindcss.com | MIT | Utility-first CSS | ✅ (logical properties: ms-, me-, ps-, pe-) | عالي | أساسي لكل القالب React |
| 4 | tweakcn | https://tweakcn.com | مجاني | Theme customizer for shadcn/ui | ✅ | متوسط | مفيد لتخصيص الألوان والتفاعل |

### التوصية لـ Design System
**الأفضل:** Design Tokens الموجود في PR #100 (مخصص لـ OmniStore، يدعم RTL/LTR، ألوان العلامة `#2563eb/#0f172a`)
**الثاني:** shadcn/ui + Tailwind CSS v4 (للتنفيذ الفعلي في أي قالب React)

---

## ه. ملخص التوصيات النهائية

| البوابة | القالب الموصى به | الترخيص | السبب |
|---|---|---|---|
| Marketplace | ShopSage | MIT | React+TS+Tailwind+Vite، RTL عربي كامل، خفيف، مناسب للدمج التدريجي |
| Games | Okay Arcade | MIT | Single HTML file، لا dependencias، glassmorphism، dark/light، أسرع دمج |
| Business Portal | OrbynAdmin | MIT | Next.js 16+Tailwind v4+shadcn/ui+Radix، 70+ صفحة، theme customizer |
| Design System | PR #100 Tokens | داخلي | مخصص لـ OmniStore، RTL/LTR محايد، ألوان العلامة |
## و. قوالب ERP التجارية (Car Rental, Tourism, Contracting, Retail POS)

### ملاحظة هامة حول التحقق (Verification Status)

جميع المعلومات أدناه تستند إلى:

1. **مراجعة README عبر الويب** — جميع المشاريع العشرة.
2. **استكشاف هيكل المستودع عبر GitHub API** — BookCars، Olgax POS، ERPNext، Dolibarr.
3. **قراءة ملفات كود مصدرية فعلية** — ERPNext و Dolibarr و BookCars و Olgax POS (ملفات مختارة أدناه).
4. **محاولة قراءة ملفات المصدر للمشاريع المتبقية** — Tryton، Voyant، Open Travel Platform، OpenConstructionERP، openSIS، StorePOS (فشلت الاستعارة عبر web fetch بسبب مسارات API غير صحيحة أو غير موجودة).

لذلك:

- **مراجعة README:** تم (جميع المشاريع العشرة).
- **استكشاف هيكل المستودع (GitHub API):** تم ل BookCars، Olgax POS، ERPNext، Dolibarr.
- **فحص كود المصدر (Source code inspection):** PARTIAL — تم قراءة ملفات مصدرية لـ ERPNext، Dolibarr، BookCars، Olgax POS. المشاريع الستة المتبقية لم يتم قراءة كودها المصدري.
- **إعادة الاستخدام الفعلية في OmniStore (Actual reuse):** NOT VERIFIED — لم يتم نسخ أو تكييف أي كود من هذه المشاريع في OmniStore.
- **طريقة الدمج (Integration method):** NOT VERIFIED — لا يوجد دمج فعلي، كل المشاريع مرجعية فقط (reference only).

العمودي التجاري (Commercial ERP) الذي ينفذه OmniStore يتم عبر SPAs ثابتة (`services/car-rental`, `services/tourism`, `services/contracting`, `services/retail`) على架构 Express backend + JSON fileStore + `/api/v1` routes. لا يتم دمج أي قالب ERP خارجي كامل.

---

### أ. نتائج فحص الكود المصدري الفعلي (Source Code Inspection)

#### أ.1 ERPNext — frappe/erpnext (GPLv3)

**المستودع:** https://github.com/frappe/erpnext  
**الفرع/الإصدار:** develop (آخر push 2026-12-02)  
**الترخيص:** GPLv3 (مؤكد من رأس ملف `erpnext/accounts/doctype/journal_entry/journal_entry.py`: `# License: GNU General Public License v3. See license.txt`)

**ملفات المصدر التي تم قراءتها:**
- `erpnext/accounts/doctype/journal_entry/journal_entry.py` — class `JournalEntry` (مستند بالكامل أدناه)

**الوظائف التجارية الملاحظة في الكود المصدر:**

| الوظيفة | الدالة/الكلاس | الوصف |
|---|---|---|
| محاسبة مزدوجة (double-entry) | `JournalEntry.validate_total_debit_and_credit()` | التحقق من أن إجمالي المدينة يساوي إجمالي الدائن قبل الإرسال |
| تقيد القيد المحاسبي | `JournalEntry.before_submit()` | استدعاء `validate_total_debit_and_credit()` قبل الإرسال |
| posting إلى دفتر mayor (GL) | `JournalEntry.make_gl_entries()` | استدعاء `make_gl_entries()` من `erpnext.accounts.general_ledger` |
| إلغاء القيد (reversal) | `JournalEntry.on_cancel()` | استدعاء `make_gl_entries(1)` لعكس القيد، وفك ترابط الأصول والمستندات بين الشركات |
| التحقق من الحساب والشركة | `JournalEntry.validate_account_company()` | التحقق من عدم وجود تعارض بين الحساب والشركة |
| إدارة الأطراف (customer/supplier) | `JournalEntry.validate_party()` | التحقق من Party Type و Party للحساباتシティدة |
| دعم العملات المتعددة | `JournalEntry.validate_multi_currency()` | التحقق من وجود سعر صرف للحسابات غير بعملة الشركة |
| دفتر mayor (GL) | `erpnext.accounts.general_ledger.make_gl_entries` | دالة posting لentrées دفتر mayor |

**تقييم إعادة الاستخدام:** مرفوع (Rejected) — الترخيص GPLv3 (copyleft قوي) غير متوافق مع المشروع الخاص، وبنية Python/Frappe backend غير متوافقة مع架构 Express + JSON fileStore الحالية. يمكن الاستفادة منه مرجعياً فقط لنموذج القيد المحاسبي المزدوج وتحقق التوازن بين المدينة والدائن.

#### أ.2 Dolibarr ERP/CRM — Dolibarr/dolibarr (GPLv3)

**المستودع:** https://github.com/Dolibarr/dolibarr  
**الفرع/الإصدار:** develop  
**الترخيص:** GPLv3 (مؤكد من ملف `COPYING` في جذر المستودع)

**ملفات المصدر التي تم قراءتها:**
- `htdocs/compta/accounting-files.php` — صفحة إدارة ملفات المحاسبة مع استعلامات SQL عبر أنواع الفواتير والمدفوعات المتعددة

**الوظائف التجارية الملاحظة في الكود المصدر:**

| الوظيفة | الموقع | الوصف |
|---|---|---|
| تقارير المحاسبة | `accounting-files.php` | استعلامات SQL UNION ALL عبر الفواتير، فواتير الموردين، تقارير النفقات، التبرعات، مساهمات الرواتب، المدفوعات المختلفة، دفعات القروض |
| الدعم المتعدد للكيانات (multi-entity) | `accounting-files.php` | دعم `$arrayofentities` للكيانات المتعددة مع تصفية حسب الكيان |
| أنواع المدفوعات (sens) | `accounting-files.php` | `PAY_DEBIT = 0`، `PAY_CREDIT = 1` لتحديد اتجاه المعاملة |
| الصلاحيات | `accounting-files.php` | فحص `$user->hasRight()` لكل نوع مستند قبل عرضه |

**تقييم إعادة الاستخدام:** مرفوع (Rejected) — الترخيص GPLv3 (copyleft قوي) غير متوافق مع المشروع الخاص، وبنية PHP backend غير متوافقة مع架构 Express + JSON fileStore الحالية. يمكن الاستفادة منه مرجعياً فقط لنموذج SQL الخاص بتجميع تقارير المحاسبة عبر أنواع المستندات المتعددة.

#### أ.3 BookCars — aelassas/bookcars (MIT)

**المستودع:** https://github.com/aelassas/bookcars  
**الفرع/الإصدار:** main (v9.8 Released Nov 2026)  
**الترخيص:** MIT (مؤكد من ملف `LICENSE` في جذر المستودع)

**هيكل المستودع المستكشف عبر GitHub API:**
- `backend/` — واجهة back-end
- `frontend/` — واجهة front-end  
- `admin/` — لوحة الإدارة
- `mobile/` — تطبيق الهاتف المحمول (React Native)
- `__services/` — الخدمات المشتركة
- `packages/` — الحزم المشتركة

**تقييم إعادة الاستخدام:** مرفوع (Rejected) — نظام MERN كامل (MongoDB, Express, React, Node) مع واجهة React.Native وتطبيق هاتف محمول. واجهة OmniStore هي SPA ثابتة على Express، بينما BookCars هو نظام MERN متكامل مع بطارية تقنية مختلفة تماماً. الترخيص MIT مناسب تقنياً، لكن بنية النظام غير متوافقة مع架构 OmniStore الحالية. يمكن الاستفادة منه مرجعياً فقط لنموذج CRUD المركبات والحجوزات والأسعار الديناميكية لـ `/api/v1/car-rental`.

#### أ.4 OLGAX POS — OLGAX-com/olgax-pos (MIT)

**المستودع:** https://github.com/OLGAX-com/olgax-pos  
**الفرع/الإصدار:** main (v0.2.2 Nov 2026)  
**الترخيص:** MIT (مؤكد من ملف `LICENSE` في جذر المستودع)

**هيكل المستودع المستكشف عبر GitHub API:**
- `src/app/` — تطبيق Next.js الرئيسي
- `src/components/` — المكونات المشتركة
- `src/store/` — إدارة الحالة (store)
- `src/hooks/` — هوكات React مخصصة
- `src/contexts/` — سياقات React
- `src/proxy.ts` — وكيل API للاتصال بالخلفية

**تقييم إعادة الاستخدام:** مرفوع (Rejected) — تطبيق Next.js 16 مع TypeScript + shadcn/ui + Tailwind CSS 4 + PostgreSQL + Prisma + PGLite. واجهة OmniStore هي SPA ثابتة على Express، بينما OLGAX POS هو تطبيق Next.js متكامل مع بطارية تقنية مختلفة تماماً. الترخيص MIT مناسب تقنياً، لكن بنية النظام غير متوافقة مع架构 OmniStore الحالية. يمكن الاستفادة منه مرجعياً فقط لنموذج نقاط البيع بالتجزئة والكتالوج والمخزون والعملاء لـ `/api/v1/inventory` و `/api/v1/sales`.

---

#### أ.5 المشاريع التي لم يتم قراءة كودها المصدري (Source inspection not possible)

المشاريع التالية تم محاولة قراءة ملفات مصدرية منها عبر web fetch ولكن فشلت الاستعارة بسبب مسارات API غير صحيحة أو غير موجودة على GitHub:

| المشروع | المستودع | الترخيص | حالة فحص المصدر | سبب الفشل |
|---|---|---|---|---|
| Tryton ERP | tryton/tryton | GPLv3 | NOT VERIFIED | مسار `trytond/` غير موجود في API (المستودع قد يستخدم هيكلاً مختلفاً) |
| Voyant Travel | voyant-travel/voyant | Apache-2.0 | NOT VERIFIED | مسار `packages/` غير موجود في API |
| Open Travel Platform | Open-Industries/open-travel | Apache-2.0 | NOT VERIFIED | لم يتم استكشاف الهيكل عبر API |
| OpenConstructionERP | datadrivenconstruction/OpenConstructionERP | AGPL-3.0 | NOT VERIFIED | لم يتم استكشاف الهيكل عبر API |
| openSIS | OS4ED/openSIS-Classic | GPL | NOT VERIFIED | لم يتم استكشاف الهيكل عبر API |
| StorePOS | tngoman/Store-POS | غير محدد | NOT VERIFIED | لم يتم استكشاف الهيكل عبر API |

---

### ب. مصفوفة المشاريع المراجعة (المصدر: README + GitHub API هيكلي + كود مصدر where available)

| # | المشروع | GitHub URL | الترخيص | النشاط | التقنية | RTL | Responsive | الغرض | حالة التحقق |理由 الرفض/القبول |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | ERPNext | https://github.com/frappe/erpnext | GPLv3 | نشط جداً (آخر push 2026-12-02) | Python + Frappe Framework + Vue + JS | ✅ | ✅ | ERP شامل (المحاسبة، إدارة الطلبات، المخزون، التصنيع، الأصول، المشاريع) | PARTIAL (source inspected: `erpnext/accounts/doctype/journal_entry/journal_entry.py`) | مرفوع: GPLv3 copyleft + Python/Frappe backend غير متوافق مع架构 Express + JS الحالية. الكود المصدر يقرأ قيد المحاسبة المزدوج مع validate_total_debit_and_credit و make_gl_entries و on_cancel للإلغاء. |
| 2 | Dolibarr ERP/CRM | https://github.com/Dolibarr/dolibarr | GPLv3 | نشط جداً | PHP + MySQL/PostgreSQL/MariaDB | ✅ | ✅ | ERP كامل (المخزون، المبيعات، المشتريات، المحاسبة، المشاريع) | PARTIAL (source inspected: `htdocs/compta/accounting-files.php`) | مرفوع: GPLv3 copyleft + PHP backend غير متوافق. الكود المصدر يقرأ إدارة ملفات المحاسبة مع SQL UNION عبر أنواع الفواتير والمدفوعات. |
| 3 | Tryton ERP | https://github.com/tryton/tryton | GPLv3 | نشط جداً | Python + PostgreSQL + XML-RPC | ✅ | ✅ | ERP محاسبي ومخزون ومشتريات ومبيعات | NOT VERIFIED (source inaccessible) | مرفوع: Python Backend — غير متوافق مع架构 Express الحالية. يحتاج واجهة أمامية منفصلة تماماً (trytond-web). لم يتم قراءة الكود المصدر. |
| 4 | Odoo Community | https://github.com/odoo/odoo | LGPLv3 | نشط جداً | Python + PostgreSQL + XML | ✅ | ✅ | ERP متكامل (المحاسبة، المخزون، المبيعات، POS، تأجير، مشاريع) | NOT VERIFIED (README only) | مرفوع: نظام ضخم جداً، يحتاج تخصيص كبير للوظائف التجارية المحددة. Python Backend غير متوافق. |
| 5 | Akaunting | https://github.com/akaunting/akaunting | MIT | نشط (2025-2026) | PHP Laravel + Blade + MySQL | ❌ | ✅ | محاسبة صغيرة ومتوسطة (الفواتير، المصاريف، التقارير) | NOT VERIFIED (README only) | مرفوع: PHP Backend — غير متوافق مع架构 Express الحالية. مرجعي فقط لنمط المحاسبة المزدوجة. |
| 6 | Invoice Ninja | https://github.com/invoiceninja/invoiceninja | MIT/AGPL | نشط (2025-2026) | PHP Laravel + React/Vue + MySQL | ❌ | ✅ | فواتير، نفقات، دفعات، عملاء | NOT VERIFIED (README only) | مرفوع: PHP+React — غير متوافق مع架构 Express الحالية. ترخيص مزدوج MIT/AGPL يحتاج مراجعة قانونية. |
| 7 | Frappe Books | https://github.com/frappe/books | AGPLv3 | نشط (2025-2026) | Python Frappe + MariaDB | ❌ | ✅ | محاسبة صغيرة (الفواتير، المصاريف، التقارير المالية) | NOT VERIFIED (README only) | مرفوع: Python Frappe — غير متوافق مع架构 Express الحالية. ترخيص AGPLv3 قوي الانتشار. |
| 8 | BookCars (Car Rental) | https://github.com/aelassas/bookcars | MIT | نشط (v9.8 Released Nov 2026) | MERN (MongoDB, Express, React, Node) + React Native | ❌ غير مذكور | ✅ نعم | نظام تأجير سيارات كامل (الأسطول، الحجوزات، الأسعار الديناميكية، الدفع) | PARTIAL (structure explored via API: backend/, frontend/, admin/, mobile/) | مرجعي لنمط CRUD المركبات والحجوزات. لا دمج للكود — واجهة OmniStore هي SPA ثابتة على Express، BookCars هو MERN كامل. الترخيص MIT مناسب ولكن بطاريات التقنية غير متوافقة. |
| 9 | Travel Agency / Turismo (Tourism) | https://github.com/Dev-Eddy/TravelAgency | MIT | نشط (2025-2026) | PHP Laravel + Blade + MySQL | ❌ غير مذكور | ✅ نعم | وكالة سفر (الحجوزات، الوجهات، العملاء) | NOT VERIFIED (README only) | مرجعي لنمط حجوزات السفر. PHP Backend — غير متوافق مع架构 Express الحالية. |
| 10 | Voyant (Travel Commerce) | https://github.com/voyant-travel/voyant | Apache-2.0 | نشط | Node.js (TanStack Start + React 19 + Hono + Better Auth + Drizzle) | ❌ | ✅ نعم | منصة تجارة سفر شاملة (الكتالوج، التسعير، المخزون، الحجوزات، المحاسبة، CRM) | NOT VERIFIED (source inaccessible) | مرجعي لنمط حجوزات السياحة. Node.js Backend — غير متوافق مع架构 Express الحالية (رغم أن كلاهما Node، إلا أن بطاريات التقنية مختلفة تماماً: TanStack Start + Hono + Drizzle vs Express + JSON fileStore). لم يتم قراءة الكود المصدر. |
| 11 | OLGAX POS (Retail POS) | https://github.com/OLGAX-com/olgax-pos | MIT | نشط (v0.2.2 Nov 2026) | Next.js 16 + TypeScript + shadcn/ui + Tailwind CSS 4 + PostgreSQL + Prisma + PGLite | ❌ | ✅ نعم | نظام نقاط البيع بدون إنترنت (الكتالوج، الباركود، المخزون، الموردين، الدفع، العملاء، نقاط الولاء) | PARTIAL (structure explored via API: src/app/, src/components/, src/store/) | مرجعي لنمط نقاط البيع بالتجزئة. Next.js — غير متوافق مع架构 SPA ثابتة على Express الحالية. الترخيص MIT مناسب ولكن بطاريات التقنية غير متوافقة. |
| 12 | Store POS (Retail POS) | https://github.com/tngoman/Store-POS | غير محدد (لا ترخيص في بيانات المستودع) | نشط | Electron + React 18 + TypeScript + Vite + Express + SQLite (sql.js) | ❌ | ✅ نعم | سطح مكتب لنقاط البيع (الكتالوج، المخزون، المبيعات، العملاء، الموظفين) | NOT VERIFIED (README only) | مرفوع: تطبيق سطح مكتب Electron — ليس SPA ويب. لا ترخيص محدد في بيانات المستودع. |
| 13 | OpenConstructionERP | https://github.com/datadrivenconstruction/OpenConstructionERP | AGPL-3.0 | نشط جداً (v20.7.1 Dec 2026) | Python 3.12+ / FastAPI + React + TypeScript | ✅ | ✅ | ERP निर्माण (تقدير التكاليف، BIM، BOQ، العطاءات، إدارة المشاريع) | NOT VERIFIED (source inaccessible) | مرفوع: ترخيص AGPL-3.0 قوي الانتشار — غير مرغوب فيه. Python/FastAPI Backend — غير متوافق مع架构 Express الحالية. مخصص للبناء وليس تجارة التجزئة. لم يتم قراءة الكود المصدر. |
| 14 | openSIS | https://github.com/OS4ED/openSIS-Classic | GPL | نشط (v9.3 Jun 2026) | PHP + MySQL | ❌ | ✅ نعم | نظام معلومات الطلاب (K-12، التعليم العالي، trade schools) | NOT VERIFIED (source inaccessible) | مرفوع: مجال التعليم، ليس تجارة تجارية. PHP Backend — غير متوافق مع架构 Express الحالية. لم يتم قراءة الكود المصدر. |
| 15 | Open Travel Platform | https://github.com/Open-Industries/open-travel | Apache-2.0 | نشط (2026-08) | Java 21 + Quarkus + Open Policy Agent | ❌ | ✅ نعم | منصة توزيع سفر مفتوحة (الحجز، التعرفة، العقارات السياحية، الإشعارات) | NOT VERIFIED (source inaccessible) | مرفوع: Java 21 + Quarkus — غير متوافق مع架构 Express الحالية. منصة microsservices خادمة (serverless) ليست SPA تجارة تجارية. لم يتم قراءة الكود المصدر. |

### ج. التوصية (مرجعية فقط — لا دمج)

| العمودي | المرجع الموصى به | الترخيص | سبب الاختيار المرجعي |
|---|---|---|---|
| Car Rental | BookCars | MIT | نظام تأجير سيارات مكتمل الميزات (الأسطول، الحجوزات، الأسعار الديناميكية) — مرجع لنموذج بيانات `/api/v1/car-rental` |
| Tourism | Voyant | Apache-2.0 | منصة تجارة سفر شاملة (الكتالوج، الحجوزات، المحاسبة، CRM) — مرجع لنموذج `/api/v1/tourism` |
| Contracting | Dolibarr ERP | GPLv3 | نظام ERP ناضج مع إدارة المشاريع والمخزون والمشتريات — مرجع لنموذج `/api/v1/contracting` |
| Retail POS | OLGAX POS | MIT | نظام نقاط البيع بدون إنترنت مع كتالوج ومخزون وعملاء — مرجع لنموذج `/api/v1/inventory` و `/api/v1/sales` |

### د. استراتيجية الدمج

لا يتم دمج أي قالب ERP خارجي كامل (ERPNext, Dolibarr, Tryton, Odoo, OpenConstructionERp) بسبب:

1. بنيتهم على PHP/Python/Java Backend مستقل — incompatible مع架构 Express + JSON fileStore الحالية.
2. حجمهم الكبير (نظام متكامل) يتجاوز نطاق العمل التجاري المطلوب (CRUD أساسي للمركبات، طلبات السفر، مشاريع المقاولات، نقاط البيع).
3. حاجة لإعادة كتابة الواجهة الأمامية completely — تتعارض مع قرار architektura بالاكتفاء بـ SPAs ثابتة على `index.html`.
4. تراخيص copyleft (GPLv3, AGPLv3) لبعض المشاريع — غير مرغوب فيها للمشروع الخاص.

يتم الاستفادة من هذه القوالب كمصدر مرجعي فقط لنماذج البيانات والوظائف (Schema design، lifecycle، State machine) دون دمج الكود.

### ه. تحذير هام

لا يُدمج أي قالب كبير قبل مراجعة توافقه مع البنية الحالية (`index.html` SPA، Express backend، JSON fileStore، `/api/v1` routes). القالب React (Next.js) يحتاج محور API منفصل أو تكامل مع Express الحالي عبر Proxy. جميع حالات "Actual reuse" و "Source modules examined" و "Integration method" معالجة هنا بناءً على فعلا قراءة الكود المصدر حيث توفر، وNOT VERIFIED حيث لم تتوفر.

**لا يوجد أي كود مصدرية أعيد استخدامه في OmniStore من أي من هذه المشاريع.** جميع الحالات معالجة كـ NOT VERIFIED للإعادة الفعلية.
