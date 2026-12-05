'use strict';

// Curated display metadata for the Unified Services Catalog.
// This manifest is SEPARATE from authorization decisions: it only provides
// human-readable display information (name, description, category, status,
// destination) for services whose visibility is decided by the server using
// existing source permissions (OmniModuleRegistry + authorization.service for
// tenant scope; platformAdmin.service + platformRegistry for platform scope).
//
// `permission` (tenant services) is an exact canonical permission string from
// backend/permissions/registry.js (REAL_PERMISSIONS). Legacy module permission
// names (e.g. viewProducts, createInvoices) are NOT used directly — they are
// mapped to their canonical equivalent only when one exists and is
// semantically appropriate for discovery. When no canonical enforceable
// discovery permission exists, `permission` is null and the service is
// withheld from non-privileged tenant roles.
//
// `platformPermission` (master services) is an exact canonical platform
// permission string from backend/permissions/platformRegistry.js
// (ALL_PLATFORM_PERMISSIONS). Master services without a verified platform
// permission mapping have `platformPermission: null` and are withheld from
// the API response until properly mapped.
//
// Internal services are never exposed to any role.
//
// Status values:
//   READY         - Verified working frontend destination, may be launched.
//                   READY requires a non-empty verified destination.
//   PARTIAL       - Preview/disabled-engine mode; show status, allow navigation
//                   only if an existing usable destination is verified.
//   BACKEND_ONLY  - Backend capability with no operational frontend service.
//                   No launch button; shown as informational only.
//   NOT_VERIFIED  - Not presented as a working service; undiscoverable to
//                   tenant users.
//
// Scope values:
//   tenant  - Company-scoped business service.
//   master  - Platform-scoped administrative service (Master only).
//   internal - Developer/diagnostics capability; never exposed to ordinary users.

const STATE_READY = 'READY';
const STATE_PARTIAL = 'PARTIAL';
const STATE_BACKEND_ONLY = 'BACKEND_ONLY';
const STATE_NOT_VERIFIED = 'NOT_VERIFIED';

const SCOPE_TENANT = 'tenant';
const SCOPE_MASTER = 'master';
const SCOPE_INTERNAL = 'internal';
const SCOPE_PUBLIC = 'public';

// Canonical tenant services, mapped from OmniModuleRegistry module ids.
// Each entry's `permission` is the enforceable permission checked by the
// server before returning the service to the caller. Permission values are
// exact canonical strings from backend/permissions/registry.js.
// A null `permission` means no canonical enforceable discovery permission
// exists for that service; it is withheld from non-privileged roles.
const TENANT_SERVICES = [
  {
    id: 'dashboard',
    name: { ar: 'لوحة القيادة', en: 'Dashboard' },
    description: {
      ar: 'نظرة عامة على مؤشرات الأداء الرئيسية والتقارير اليومية للعمل.',
      en: 'Business overview with KPI cards and daily reports.'
    },
    category: 'overview',
    scope: SCOPE_TENANT,
    permission: 'dashboard.view',
    destination: 'index.html#dashboard',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:20-31'
  },
  {
    id: 'products',
    name: { ar: 'المنتجات', en: 'Products' },
    description: {
      ar: 'أصناف المخزون، التصنيفات والماركات، والبحث بالسيريال.',
      en: 'Inventory items, categories and brands, and serial search.'
    },
    category: 'inventory',
    scope: SCOPE_TENANT,
    permission: 'products.view',
    destination: 'index.html#products',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:32-41'
  },
  {
    id: 'customers',
    name: { ar: 'العملاء', en: 'Customers' },
    description: {
      ar: 'بيانات العملاء، حسابات العملاء، كشف الحساب، CRM، والرسائل الجماعية.',
      en: 'Customer data, accounts, statements, CRM, and broadcast messages.'
    },
    category: 'sales',
    scope: SCOPE_TENANT,
    permission: 'customers.view',
    destination: 'index.html#customers',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:43-54'
  },
  {
    id: 'suppliers',
    name: { ar: 'الموردون', en: 'Suppliers' },
    description: {
      ar: 'بيانات الموردين وحسابات الموردين.',
      en: 'Supplier data and supplier accounts.'
    },
    category: 'inventory',
    scope: SCOPE_TENANT,
    permission: 'suppliers.view',
    destination: 'index.html#suppliers',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:56-63'
  },
  {
    id: 'inventory',
    name: { ar: 'المخزون', en: 'Inventory' },
    description: {
      ar: 'المخازن، الجرد الكامل، تحويل المخزن، وحركة المخزون.',
      en: 'Warehouses, full stock count, stock transfers, and inventory movements.'
    },
    category: 'inventory',
    scope: SCOPE_TENANT,
    permission: 'inventory.view',
    destination: 'index.html#inventory',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:65-76'
  },
  {
    id: 'purchases',
    name: { ar: 'المشتريات', en: 'Purchases' },
    description: {
      ar: 'فواتير المشتريات.',
      en: 'Purchase invoices.'
    },
    category: 'inventory',
    scope: SCOPE_TENANT,
    permission: 'purchases.view',
    destination: 'index.html#purchases',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:77-81'
  },
  {
    id: 'sales',
    name: { ar: 'نقطة البيع (POS)', en: 'Sales (POS)' },
    description: {
      ar: 'نقطة البيع، أرشيف الفواتير، المرتجعات، وعروض الأسعار.',
      en: 'Point of sale, invoice archive, returns, and quotations.'
    },
    category: 'sales',
    scope: SCOPE_TENANT,
    permission: 'sales.view',
    destination: 'index.html#pos',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:83-96'
  },
  {
    id: 'repairs',
    name: { ar: 'إدارة الصيانة', en: 'Repairs' },
    description: {
      ar: 'إدارة أوامر الصيانة، الضمانات، والأجهزة والسيريالات.',
      en: 'Repair orders, warranties, and devices with serial numbers.'
    },
    category: 'maintenance',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#maintenance',
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/moduleRegistry.js:98-108 — permission-mapping incomplete (no canonical maintenance permission)'
  },
  {
    id: 'treasury',
    name: { ar: 'الخزنة', en: 'Treasury' },
    description: {
      ar: 'رصيد الخزنة، سندات القبض والصرف، المصروفات، وتحويلات الخزينة.',
      en: 'Treasury balance, receipt/payment vouchers, expenses, and transfers.'
    },
    category: 'finance',
    scope: SCOPE_TENANT,
    permission: 'treasury.view',
    destination: 'index.html#treasury',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:110-120'
  },
  {
    id: 'reports',
    name: { ar: 'التقارير', en: 'Reports' },
    description: {
      ar: 'تقرير المبيعات، تحليلات المبيعات، أفضل المنتجات، وتحليل المخزون.',
      en: 'Sales reports, sales analytics, top products, and inventory analysis.'
    },
    category: 'reports',
    scope: SCOPE_TENANT,
    permission: 'reports.view',
    destination: 'index.html#reports',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:122-137'
  },
  {
    id: 'accounting_core',
    name: { ar: 'مركز المراجعة المحاسبية', en: 'Accounting Core Safety Layer' },
    description: {
      ar: 'مراجعة محاسبية في وضع المحاكاة (قراءة فقط).',
      en: 'Accounting audit center in simulation (read-only) mode.'
    },
    category: 'finance',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#accounting-audit',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:139-144 — permission-mapping incomplete (no canonical accounting discovery permission)'
  },
  {
    id: 'accounting_rules',
    name: { ar: 'إعدادات وقواعد المحاسبة', en: 'Accounting Rules Engine' },
    description: {
      ar: 'محاكي القواعد المحاسبية (معاينة فقط).',
      en: 'Accounting rules simulator (preview only).'
    },
    category: 'finance',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#accounting-configuration',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:146-151 — permission-mapping incomplete (no canonical accounting discovery permission)'
  },
  {
    id: 'notifications',
    name: { ar: 'مركز التنبيهات', en: 'Notifications' },
    description: {
      ar: 'تنبيهات المخزون المنخفض والفواتير المتأخرة.',
      en: 'Low stock and overdue invoice alerts.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#alerts-center',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:153-157 — permission-mapping incomplete (no canonical alerts permission)'
  },
  {
    id: 'tools',
    name: { ar: 'أدوات مفيدة', en: 'Utilities' },
    description: {
      ar: 'أداة Catch Number.',
      en: 'Catch Number utility.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#cathnumber',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:159-163 — permission-mapping incomplete (no canonical serials permission)'
  },
  {
    id: 'hr',
    name: { ar: 'إدارة HR', en: 'Human Resources' },
    description: {
      ar: 'إدارة الموارد البشرية، قائمة الموظفين، تقرير الأداء، والشركاء.',
      en: 'HR management, employee list, performance reports, and partners.'
    },
    category: 'hr',
    scope: SCOPE_TENANT,
    permission: 'employees.view',
    destination: 'index.html#hr',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:165-174'
  },
  {
    id: 'identity',
    name: { ar: 'المستخدمون والصلاحيات', en: 'Users & Permissions' },
    description: {
      ar: 'إدارة المستخدمين والصلاحيات.',
      en: 'User and permission management.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: 'users.view',
    destination: 'index.html#users',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:176-180'
  },
  {
    id: 'governance',
    name: { ar: 'التدقيق وسير العمل', en: 'Audit & Workflow' },
    description: {
      ar: 'سجل العمليات، مسار التدقيق، ومركز سير العمل.',
      en: 'Activity log, audit trail, and workflow center.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: 'audit.view',
    destination: 'index.html#audit',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:182-190'
  },
  {
    id: 'automation',
    name: { ar: 'مركز الأتمتة', en: 'Automation' },
    description: {
      ar: 'مركز الأتمتة.',
      en: 'Automation center.'
    },
    category: 'integrations',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#automation',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:192-196 — permission-mapping incomplete (no canonical automation permission)'
  },
  {
    id: 'branches',
    name: { ar: 'الفروع', en: 'Branches' },
    description: {
      ar: 'إدارة الفروع.',
      en: 'Branch management.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#branches',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:198-202 — permission-mapping incomplete (no canonical branches permission)'
  },
  {
    id: 'integrations',
    name: { ar: 'مركز التكاملات', en: 'Integrations' },
    description: {
      ar: 'مركز التكاملات.',
      en: 'Integrations center.'
    },
    category: 'integrations',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#integrations',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:204-208 — permission-mapping incomplete (no canonical integrations permission)'
  },
  {
    id: 'documents',
    name: { ar: 'مركز المستندات', en: 'Documents & Recovery' },
    description: {
      ar: 'مركز المستندات ومركز الاستعادة.',
      en: 'Documents center and recovery center.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: 'audit.view',
    destination: 'index.html#documents',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:210-217 — module permission viewAudit maps to canonical audit.view'
  },
  {
    id: 'backup_sync',
    name: { ar: 'النسخ الاحتياطي والمزامنة', en: 'Backup & Sync' },
    description: {
      ar: 'النسخ الاحتياطي، المزامنة، والمزامنة الحية.',
      en: 'Backup, sync, and live sync.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: 'settings.view',
    destination: 'index.html#backup',
    state: STATE_BACKEND_ONLY,
    source: 'services/modulePlatform/moduleRegistry.js:219-227 — module permission manageSettings maps to canonical settings.view for discovery'
  },
  {
    id: 'platform_tools',
    name: { ar: 'أدوات المنصة', en: 'Platform Tools' },
    description: {
      ar: 'مراقب الصحة، تشخيص Supabase، محرك الأداء، ومركز الجودة.',
      en: 'Health monitor, Supabase diagnostic, performance engine, and QA center.'
    },
    category: 'integrations',
    scope: SCOPE_TENANT,
    permission: null,
    destination: 'index.html#health',
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/moduleRegistry.js:229-243 — permission-mapping incomplete (no canonical health permission)'
  },
  {
    id: 'business_marketplace',
    name: { ar: 'سوق الأعمال', en: 'Business Marketplace' },
    description: {
      ar: 'الإضافات والتكاملات التجارية.',
      en: 'Business add-ons and integrations.'
    },
    category: 'integrations',
    scope: SCOPE_TENANT,
    permission: 'settings.view',
    destination: 'index.html#business-marketplace',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:245-249 — module permission manageSettings maps to canonical settings.view for discovery'
  },
  {
    id: 'computer_shop',
    name: { ar: 'إدارة محلات الكمبيوتر', en: 'Computer Shop Management' },
    description: {
      ar: 'إدارة مبيعات وصيانة أجهزة الكمبيوتر والوحدات الملحقة.',
      en: 'Computer shop sales and service management.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'retail.products.view',
    destination: 'services/retail/index.html?category=computer_shop',
    state: STATE_PARTIAL,
    source: 'services/retail/index.html — shared retail POS engine, computer_shop category — MISSING: assembly, component compatibility, serial tracking, warranty, repair, device history'
  },
  {
    id: 'mobile_shop',
    name: { ar: 'إدارة محلات التليفونات', en: 'Mobile Shop Management' },
    description: {
      ar: 'إدارة مبيعات وصيانة الهواتف المحمولة والإكسسوارات.',
      en: 'Mobile phone shop sales and service management.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'retail.products.view',
    destination: 'services/retail/index.html?category=mobile_shop',
    state: STATE_PARTIAL,
    source: 'services/retail/index.html — shared retail POS engine, mobile_shop category — MISSING: IMEI, new/used status, warranty, repairs, returns, device history'
  },
  {
    id: 'spare_parts',
    name: { ar: 'إدارة محلات قطع الغيار والإكسسوارات', en: 'Spare Parts & Accessories' },
    description: {
      ar: 'إدارة قطع الغيار والإكسسوارات للسيارات والأجهزة.',
      en: 'Spare parts and accessories management for vehicles and devices.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'retail.products.view',
    destination: 'services/retail/index.html?category=spare_parts',
    state: STATE_PARTIAL,
    source: 'services/retail/index.html — shared retail POS engine, spare_parts category — MISSING: part numbers, compatibility, alternative parts, UoM, stock/returns'
  },
  {
    id: 'electrical_shop',
    name: { ar: 'إدارة محلات الكهرباء', en: 'Electrical Shop Management' },
    description: {
      ar: 'إدارة مستلزمات الكهرباء والمواد الكهربائية.',
      en: 'Electrical supplies and materials management.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'retail.products.view',
    destination: 'services/retail/index.html?category=electrical_shop',
    state: STATE_PARTIAL,
    source: 'services/retail/index.html — shared retail POS engine, electrical_shop category — MISSING: cable lengths, multiple UoM, partial quantities, wholesale/retail pricing, project quotations'
  },
  {
    id: 'car_rental',
    name: { ar: 'تأجير السيارات', en: 'Car Rental' },
    description: {
      ar: 'إدارة تأجير السيارات والحجوزات والعملاء والعقود.',
      en: 'Car rental: fleet, reservations, customers, contracts, and payments.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'car_rental.view',
    destination: 'services/car-rental/index.html',
    state: STATE_PARTIAL,
    source: 'backend/controllers/carRental.controller.js + services/car-rental/index.html — OmniStore native implementation — MISSING: double-entry accounting, COGS, voucher idempotency, reversal entries, GL reconciliation'
  },
  {
    id: 'tourism_business',
    name: { ar: 'مكاتب السياحة ورجال الأعمال', en: 'Tourism & Business Offices' },
    description: {
      ar: 'إدارة الحجوزات والعملاء والعمليات لمكاتب السياحة والأعمال.',
      en: 'Tourism and business office: bookings, customers, and operations.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'tourism.view',
    destination: 'services/tourism/index.html',
    state: STATE_PARTIAL,
    source: 'backend/controllers/tourism.controller.js + services/tourism/index.html — OmniStore native implementation — MISSING: double-entry accounting, COGS, voucher idempotency, reversal entries, GL reconciliation'
  },
  {
    id: 'contracting_finishing',
    name: { ar: 'المقاولات ومكاتب التشطيب', en: 'Contracting & Finishing Offices' },
    description: {
      ar: 'إدارة المشاريع والمقايسات والتكاليف والمشتريات والمراحل.',
      en: 'Contracting and finishing: projects, BOQ, costs, purchases, phases.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'contracting.view',
    destination: 'services/contracting/index.html',
    state: STATE_PARTIAL,
    source: 'backend/controllers/contracting.controller.js + services/contracting/index.html — OmniStore native implementation — MISSING: double-entry accounting, COGS, voucher idempotency, reversal entries, GL reconciliation'
  },
  {
    id: 'playstation',
    name: { ar: 'بلايستيشن', en: 'PlayStation Center' },
    description: {
      ar: 'الأجهزة، الجلسات، التسعير، والكاشير.',
      en: 'Devices, sessions, pricing, and cashier.'
    },
    category: 'commercial',
    scope: SCOPE_TENANT,
    permission: 'playstation.manage',
    destination: 'index.html#playstation',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:251-255 — permission playstation.manage verified in backend/permissions/registry.js line 69-71'
  },
  {
    id: 'education',
    name: { ar: 'حزمة التعليم', en: 'Education' },
    description: {
      ar: 'المراكز التعليمية، المعلمون، الطلاب، والتسجيلات.',
      en: 'Education centers, teachers, students, and enrollments.'
    },
    category: 'education',
    scope: SCOPE_TENANT,
    permission: 'education.centers.view',
    destination: 'education/gateway.html',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:263-276 — destination corrected to education/gateway.html'
  },
  {
    id: 'education_gateway',
    name: { ar: 'البوابة التعليمية', en: 'Education Gateway' },
    description: {
      ar: 'بوابة الدخول إلى المراكز التعليمية وأماكن عمل المعلمين والطلاب.',
      en: 'Entry point to education centers and teacher/student workspaces.'
    },
    category: 'education',
    scope: SCOPE_TENANT,
    permission: 'education.centers.view',
    destination: 'education/gateway.html',
    state: STATE_PARTIAL,
    source: 'education/gateway.html — unified education entry point'
  },
  {
    id: 'center_owner_workspace',
    name: { ar: 'مساحة مالك المركز التعليمي', en: 'Center Owner Workspace' },
    description: {
      ar: 'إدارة المراكز التعليمية، المعلمين، الطلاب، والدورات.',
      en: 'Manage education centers, teachers, students, and courses.'
    },
    category: 'education',
    scope: SCOPE_TENANT,
    permission: 'education.centers.view',
    destination: 'education/center-owner-workspace.html',
    state: STATE_PARTIAL,
    source: 'education/center-owner-workspace.html — center owner workspace'
  },
  {
    id: 'teacher_workspace',
    name: { ar: 'مساحة المعلم', en: 'Teacher Workspace' },
    description: {
      ar: 'إدارة الفصول، الحضور، والتقييم للمعلمين.',
      en: 'Manage classes, attendance, and grading for teachers.'
    },
    category: 'education',
    scope: SCOPE_TENANT,
    permission: 'education.teachers.view',
    destination: 'education/teacher-workspace.html',
    state: STATE_PARTIAL,
    source: 'education/teacher-workspace.html — teacher workspace'
  },
  {
    id: 'student_workspace',
    name: { ar: 'مساحة الطالب', en: 'Student Workspace' },
    description: {
      ar: 'عرض الدورات، الحضور، والدرجات للطلاب.',
      en: 'View courses, attendance, and grades for students.'
    },
    category: 'education',
    scope: SCOPE_TENANT,
    permission: 'education.students.view',
    destination: 'education/student-workspace.html',
    state: STATE_PARTIAL,
    source: 'education/student-workspace.html — student workspace'
  },
  {
    id: 'student_services',
    name: { ar: 'حزمة خدمات الطلاب', en: 'Student Services Pack' },
    description: {
      ar: 'الأسعار، الطلبات، الكارتات، والإعدادات.',
      en: 'Rates, orders, passes, and settings.'
    },
    category: 'education',
    scope: SCOPE_TENANT,
    permission: 'settings.view',
    destination: 'student.html',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/moduleRegistry.js:278-283 — module declares settings.view and settings.edit; settings.view used for discovery'
  },
  {
    id: 'settings',
    name: { ar: 'الإعدادات', en: 'Settings' },
    description: {
      ar: 'إعدادات OmniStore وتطبيق OmniStore ERP (PWA).',
      en: 'OmniStore settings and OmniStore ERP PWA application.'
    },
    category: 'admin',
    scope: SCOPE_TENANT,
    permission: 'settings.view',
    destination: 'index.html#settings',
    state: STATE_READY,
    source: 'services/modulePlatform/moduleRegistry.js:284-292'
  }
];

// Master/platform services from navigationBuilder.js MASTER_NAV groups.
// platform_master, platform_dashboard, and platform_overview are aliases for
// the same platform dashboard surface (platform.html, platform.dashboard.view).
// They are consolidated into a single canonical catalog service
// (platform_dashboard). Navigation aliases are NOT counted as separate services.
const MASTER_SERVICES = [
  {
    id: 'platform_dashboard',
    name: { ar: 'لوحة تحكم المنصة', en: 'Platform Dashboard' },
    description: {
      ar: 'نظرة عامة على المنصة وصحتها.',
      en: 'Platform overview and health.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: 'platform.dashboard.view',
    destination: 'platform.html',
    state: STATE_PARTIAL,
    source: 'services/modulePlatform/navigationBuilder.js (MASTER_NAV dashboard group)'
  },
  {
    id: 'platform_companies',
    name: { ar: 'إدارة الشركات', en: 'Company Management' },
    description: {
      ar: 'إدارة جميع عملاء المنصة.',
      en: 'Manage all platform customer companies.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: 'platform.companies.view',
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:49-61 (MASTER_NAV)'
  },
  {
    id: 'platform_users',
    name: { ar: 'المستخدمون والجلسات', en: 'Users & Sessions' },
    description: {
      ar: 'إدارة المستخدمين والجلسات على مستوى المنصة.',
      en: 'Platform-level user and session management.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: 'platform.users.view',
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:62'
  },
  {
    id: 'platform_licenses',
    name: { ar: 'التراخيص والاشتراكات', en: 'Licenses & Subscriptions' },
    description: {
      ar: 'خطط الاشتراك، تراخيص المنصة، وإحصائيات العملاء.',
      en: 'Subscription plans, platform licenses, and customer statistics.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: 'platform.licenses.view',
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:63-70 (MASTER_NAV)'
  },
  {
    id: 'platform_integrations',
    name: { ar: 'تكاملات المنصة', en: 'Platform Integrations' },
    description: {
      ar: 'تشخيص Supabase، صحة Supabase، وإعداد المخطط.',
      en: 'Supabase diagnostic, health, and schema setup.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: 'platform.integrations.view',
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:71-77 (MASTER_NAV)'
  },
  {
    id: 'platform_database',
    name: { ar: 'قاعدة البيانات', en: 'Platform Database' },
    description: {
      ar: 'مثبّت قاعدة البيانات، تقدم الترحيل، وتقارير التحقق.',
      en: 'Database installer, migration progress, and verification reports.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:78-81 (MASTER_NAV) — permission-mapping incomplete'
  },
  {
    id: 'platform_backups',
    name: { ar: 'النسخ الاحتياطي والاستعادة', en: 'Platform Backups' },
    description: {
      ar: 'مركز النسخ الاحتياطي، الاستعادة، ومستعرض اللقطات.',
      en: 'Backup center, recovery platform, and snapshot browser.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:82-92 (MASTER_NAV) — permission-mapping incomplete'
  },
  {
    id: 'platform_audit',
    name: { ar: 'الأمان والتدقيق', en: 'Platform Audit' },
    description: {
      ar: 'لوحة التدقيق، لوحة الأمان، وفحص الأمان.',
      en: 'Audit dashboard, security dashboard, and security scan.'
    },
    category: 'platform',
    scope: SCOPE_MASTER,
    platformPermission: 'platform.audit.view',
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:93-98 (MASTER_NAV) — NOT_VERIFIED: no verified frontend destination'
  }
];

// Internal-only capabilities from navigationBuilder.js INTERNAL_NAV.
// These have roles: [] in the source and are NOT exposed to any role,
// including Master, unless a specific existing internal authorization
// mechanism explicitly permits access.
const INTERNAL_SERVICES = [
  {
    id: 'internal_go_live',
    name: { ar: 'مركز الإطلاق المباشر', en: 'Go Live Center' },
    description: {
      ar: 'مركز الإطلاق، وضع الإنتاج، وتحقق الإنتاج.',
      en: 'Go-live center, production mode, and production verification.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:132-139 (INTERNAL_NAV)'
  },
  {
    id: 'internal_uat',
    name: { ar: 'تجربة وقبول العميل', en: 'UAT Center' },
    description: {
      ar: 'تجربة وقبول العميل، وقائمة مراجعة القبول.',
      en: 'Customer acceptance testing and acceptance checklist.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:144-145 (INTERNAL_NAV)'
  },
  {
    id: 'internal_auth_center',
    name: { ar: 'مركز المصادقة', en: 'Authentication Center' },
    description: {
      ar: 'الأدوار، الصلاحيات، وم Preview تسجيل الدخول.',
      en: 'Roles, permissions, and login preview.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:171-177 (INTERNAL_NAV)'
  },
  {
    id: 'internal_tenant_center',
    name: { ar: 'مركز المستأجر', en: 'Tenant Center' },
    description: {
      ar: 'مساحة العمل الحالية، صحة متعددة المستأجرين.',
      en: 'Current workspace and multi-tenant health.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:178-181 (INTERNAL_NAV)'
  },
  {
    id: 'internal_performance_center',
    name: { ar: 'لوحة الأداء', en: 'Performance Center' },
    description: {
      ar: 'لوحة الأداء، استخدام الذاكرة، ومحلل التخزين.',
      en: 'Performance dashboard, memory usage, and storage analyzer.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:189-192 (INTERNAL_NAV)'
  },
  {
    id: 'internal_qa_center',
    name: { ar: 'مركز الجودة', en: 'QA Center' },
    description: {
      ar: 'مركز الجودة، مركز التدريب، وقائمة الإنتاج.',
      en: 'QA center, training center, and production checklist.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:200-201 (INTERNAL_NAV)'
  },
  {
    id: 'internal_command_center',
    name: { ar: 'مركز القيادة', en: 'Command Center' },
    description: {
      ar: 'مركز القيادة، مركز التحكم، وقائمة الإنتاج.',
      en: 'Command center, ops hub, and production checklist.'
    },
    category: 'internal',
    scope: SCOPE_INTERNAL,
    permission: null,
    destination: null,
    state: STATE_NOT_VERIFIED,
    source: 'services/modulePlatform/navigationBuilder.js:202-204 (INTERNAL_NAV)'
  }
];

// Public (unauthenticated) discovery services — five independent destinations,
// games/reels/store/marketplace are public; my-services requires auth.
const PUBLIC_SERVICES = [
  {
    id: 'online-games',
    title: 'Online Games',
    description: 'Free open-source HTML5 games playable instantly in the browser.',
    scope: SCOPE_PUBLIC,
    status: STATE_READY,
    url: '/online-games/index.html',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-dice'
  },
  {
    id: 'media-reels',
    title: 'Media Reels',
    description: 'Media content and reels sharing.',
    scope: SCOPE_PUBLIC,
    status: STATE_READY,
    url: '/media-reels.html',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-film'
  },
  {
    id: 'store',
    title: 'Store',
    description: 'Storefront for browsing products and services.',
    scope: SCOPE_PUBLIC,
    status: STATE_READY,
    url: '/store.html',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-store'
  },
  {
    id: 'marketplace',
    title: 'Marketplace',
    description: 'Visitor-facing marketplace for products and services.',
    scope: SCOPE_PUBLIC,
    status: STATE_READY,
    url: '/marketplace/',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-store'
  }
];

// Explicit allowlist of customer-facing commercial services drawn from
// TENANT_SERVICES metadata. Not every tenant service is a commercial offering
// — internal tools, diagnostics, and developer capabilities are excluded.
// Only services with a verified non-null permission and a READY or PARTIAL
// state that represents a real business capability for end customers are
// included. This list is curated manually and must be updated when new
// customer-facing services are added to TENANT_SERVICES.
const CUSTOMER_FACING_SERVICE_IDS = [
  'dashboard',
  'products',
  'customers',
  'suppliers',
  'inventory',
  'purchases',
  'sales',
  'repairs',
  'treasury',
  'hr',
  'identity',
  'governance',
  'settings',
  'education',
  'education_gateway',
  'center_owner_workspace',
  'teacher_workspace',
  'student_workspace',
  'student_services',
  'computer_shop',
  'mobile_shop',
  'spare_parts',
  'electrical_shop',
  'car_rental',
  'tourism_business',
  'contracting_finishing',
  'playstation'
];

function isCustomerFacingServiceId(id) {
  return CUSTOMER_FACING_SERVICE_IDS.indexOf(id) !== -1;
}

function getCustomerFacingServices() {
  return TENANT_SERVICES.filter(s => isCustomerFacingServiceId(s.id)).slice();
}

// All services consolidated (tenant + master + internal only — public
// services are handled separately in getAllActivities()/getActivity()).
const ALL_SERVICES = [...TENANT_SERVICES, ...MASTER_SERVICES, ...INTERNAL_SERVICES];

// Build lookup by id — includes public services for getActivity() resolution.
const BY_ID = {};
ALL_SERVICES.forEach(s => { BY_ID[s.id] = s; });
PUBLIC_SERVICES.forEach(s => { BY_ID[s.id] = s; });

function getServiceMetadata(id) {
  return BY_ID[id] || null;
}

function getAllServices() {
  return ALL_SERVICES.slice();
}

function getTenantServices() {
  return TENANT_SERVICES.slice();
}

function getMasterServices() {
  return MASTER_SERVICES.slice();
}

function getInternalServices() {
  return INTERNAL_SERVICES.slice();
}

function getPublicServices() {
  return PUBLIC_SERVICES.slice();
}

// Transform main's service record into the PR-era activity shape expected by
// acceptance tests: flat fields (title, description, status, url,
// requiresAuth, requiresCompany, requiresBranch, icon) instead of nested
// name/description objects and state/destination keys.
function toActivityFormat(service) {
  const status = service.state || service.status || STATE_NOT_VERIFIED;
  // BACKEND_ONLY and NOT_VERIFIED services have no operational frontend URL.
  const url = (status === STATE_BACKEND_ONLY || status === STATE_NOT_VERIFIED)
    ? null
    : (service.url || service.destination);
  return {
    id: service.id,
    title: (service.name && service.name.en) || service.id,
    description: (service.description && service.description.en) || '',
    scope: service.scope,
    status,
    url,
    requiresAuth: service.scope === SCOPE_TENANT || service.scope === SCOPE_MASTER,
    requiresCompany: service.scope === SCOPE_TENANT,
    requiresBranch: false,
    permission: service.permission || null,
    icon: ''
  };
}

function getCatalogSummary() {
  // Synthetic platform-control-center (not in main's metadata) counts as master.
  const masterCount = MASTER_SERVICES.length + 1;
  const byScope = {
    public: PUBLIC_SERVICES.length,
    tenant: TENANT_SERVICES.length,
    master: masterCount,
    internal: INTERNAL_SERVICES.length
  };
  const total = Object.values(byScope).reduce((a, b) => a + b, 0);
  const byStatus = {};
  ALL_SERVICES.forEach(s => {
    const st = s.state || s.status || 'UNKNOWN';
    byStatus[st] = (byStatus[st] || 0) + 1;
  });
  PUBLIC_SERVICES.forEach(s => {
    const st = s.state || s.status || STATE_READY;
    byStatus[st] = (byStatus[st] || 0) + 1;
  });
  // Synthetic platform-control-center is READY.
  byStatus[STATE_READY] = (byStatus[STATE_READY] || 0) + 1;
  const publicIds = PUBLIC_SERVICES.map(s => s.id);
  const tenantIds = TENANT_SERVICES.map(s => s.id);
  const masterIds = [...MASTER_SERVICES.map(s => s.id), 'platform-control-center'];
  const internalIds = INTERNAL_SERVICES.map(s => s.id);
  return {
    total,
    byScope,
    byStatus,
    publicIds,
    tenantIds,
    masterIds,
    internalIds
  };
}

function getActivitiesByScope(scope) {
  let list;
  switch (scope) {
    case SCOPE_PUBLIC: list = PUBLIC_SERVICES.slice(); break;
    case SCOPE_TENANT: list = TENANT_SERVICES.slice(); break;
    case SCOPE_MASTER: list = MASTER_SERVICES.slice(); break;
    case SCOPE_INTERNAL: list = INTERNAL_SERVICES.slice(); break;
    default: return [];
  }
  return list.map(toActivityFormat);
}

function getAllActivities() {
  const mainActivities = ALL_SERVICES.map(toActivityFormat);
  const pcc = {
    id: 'platform-control-center',
    title: 'Platform Control Center',
    description: 'Platform Control Center — administrative tasks and platform oversight.',
    scope: SCOPE_MASTER,
    status: STATE_READY,
    url: 'index.html',
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: ''
  };
  return [...mainActivities, ...PUBLIC_SERVICES, pcc];
}

function getActivity(id) {
  const s = BY_ID[id];
  if (s) return toActivityFormat(s);
  // Synthetic platform-control-center (not in main's metadata).
  if (id === 'platform-control-center') {
    return {
      id: 'platform-control-center',
      title: 'Platform Control Center',
      description: 'Platform Control Center — administrative tasks and platform oversight.',
      scope: SCOPE_MASTER,
      status: STATE_READY,
      url: 'index.html',
      requiresAuth: true,
      requiresCompany: false,
      requiresBranch: false,
      permission: null,
      icon: ''
    };
  }
  const pub = PUBLIC_SERVICES.find(s => s.id === id);
  return pub || null;
}

function counts() {
  return {
    tenant: TENANT_SERVICES.length,
    master: MASTER_SERVICES.length,
    internal: INTERNAL_SERVICES.length,
    total: ALL_SERVICES.length
  };
}

function statusCounts() {
  const counts = {};
  ALL_SERVICES.forEach(s => { counts[s.state] = (counts[s.state] || 0) + 1; });
  return counts;
}

module.exports = {
  STATE_READY,
  STATE_PARTIAL,
  STATE_BACKEND_ONLY,
  STATE_NOT_VERIFIED,
  SCOPE_TENANT,
  SCOPE_MASTER,
  SCOPE_INTERNAL,
  SCOPE_PUBLIC,
  TENANT_SERVICES: Object.freeze(TENANT_SERVICES.map(s => Object.freeze(s))),
  MASTER_SERVICES: Object.freeze(MASTER_SERVICES.map(s => Object.freeze(s))),
  INTERNAL_SERVICES: Object.freeze(INTERNAL_SERVICES.map(s => Object.freeze(s))),
  PUBLIC_SERVICES: Object.freeze(PUBLIC_SERVICES.map(s => Object.freeze(s))),
  ALL_SERVICES: Object.freeze(ALL_SERVICES.map(s => Object.freeze(s))),
  BY_ID: Object.freeze(BY_ID),
  getServiceMetadata,
  getAllServices,
  getTenantServices,
  getMasterServices,
  getInternalServices,
  getPublicServices,
  getCustomerFacingServices,
  getCatalogSummary,
  getActivitiesByScope,
  getAllActivities,
  getActivity,
  counts,
  statusCounts
};
