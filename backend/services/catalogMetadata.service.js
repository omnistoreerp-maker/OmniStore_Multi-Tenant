'use strict';

/**
 * OmniStore Service Catalog Metadata — 44 classified activities.
 *
 * Each activity is classified per the product rules:
 *   scope: 'public' | 'tenant' | 'master' | 'internal'
 *   status: 'READY' | 'PARTIAL' | 'BACKEND_ONLY' | 'INTERNAL'
 *
 * Public experiences (games, reels, store, marketplace) are intentionally
 * excluded from My Services — they are independently browsable without login.
 * My Services is the unified entry for activities requiring login, identity,
 * company/branch context, permissions, or subscription.
 *
 * URLs point to actual shipped destinations only. BACKEND_ONLY and INTERNAL
 * activities carry no launch button (null url).
 */

const ACTIVITIES = [
  // ---------------------------------------------------------------
  // Public experiences (no login required) — NOT inside My Services
  // ---------------------------------------------------------------
  {
    id: 'online-games',
    title: { ar: 'الألعاب — Public Games', en: 'Public Games' },
    description: { ar: 'ألعاب مجانية تُلعب فوراً في المتصفح دون تسجيل دخول.', en: 'Free open-source HTML5 games, no login required.' },
    scope: 'public',
    status: 'READY',
    url: '/online-games/index.html',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-dice'
  },
  {
    id: 'media-reels',
    title: { ar: 'الريلز — Public Reels', en: 'Public Reels' },
    description: { ar: 'محتوى الوسائط والريلز للمشاركة والمشاهدة العامة.', en: 'Public reels media feed, no login required.' },
    scope: 'public',
    status: 'READY',
    url: '/media-reels.html',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-film'
  },
  {
    id: 'store',
    title: { ar: 'المتجر — Store', en: 'Store' },
    description: { ar: 'متجر لعرض المنتجات وتصفحها دون إلزام بالدخول.', en: 'Storefront for browsing products, no login required.' },
    scope: 'public',
    status: 'READY',
    url: '/store.html',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-store'
  },
  {
    id: 'marketplace',
    title: { ar: 'السوق — Marketplace', en: 'Marketplace' },
    description: { ar: 'سوقzigfaceOpen للزوار لعرض وشراء المنتجات والخدمات.', en: 'Visitor-facing marketplace for products and services.' },
    scope: 'public',
    status: 'READY',
    url: '/marketplace/',
    requiresAuth: false,
    requiresCompany: false,
    requiresBranch: false,
    permission: null,
    icon: 'fa-store'
  },

  // ---------------------------------------------------------------
  // My Services — Authenticated, tenant-scoped activities (29 items)
  // ---------------------------------------------------------------
  {
    id: 'sales',
    title: { ar: 'المبيعات', en: 'Sales' },
    description: { ar: 'نقطة البيع، الطلبات، الفواتير والمدفوعات.', en: 'Point of Sale, orders, invoices and payments.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'sales.view',
    icon: 'fa-cart-shopping'
  },
  {
    id: 'purchases',
    title: { ar: 'المشتريات', en: 'Purchases' },
    description: { ar: 'إدارة الموردين، أوامر الشراء والاستلام.', en: 'Vendor management, purchase orders and receiving.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'purchases.view',
    icon: 'fa-truck'
  },
  {
    id: 'inventory',
    title: { ar: 'المخزون', en: 'Inventory' },
    description: { ar: 'تتبع المخزون، المستودعات، النقل والتسويات.', en: 'Stock tracking, warehouses, transfers and adjustments.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'inventory.view',
    icon: 'fa-boxes-stacked'
  },
  {
    id: 'accounting',
    title: { ar: 'المحاسبة', en: 'Accounting' },
    description: { ar: 'دليل الحسابات، القيود، الدفاتر والتقارير.', en: 'Chart of accounts, journals, ledgers and reports.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'treasury.view',
    icon: 'fa-book'
  },
  {
    id: 'customers',
    title: { ar: 'العملاء', en: 'Customers' },
    description: { ar: 'إدارة علاقات العملاء، الشرائح الأسعار وبرنامج الولاء.', en: 'Customer CRM, pricing tiers and loyalty.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'customers.view',
    icon: 'fa-users'
  },
  {
    id: 'suppliers',
    title: { ar: 'الموردون', en: 'Suppliers' },
    description: { ar: 'دليل الموردين، الشروط وسجل المشتريات.', en: 'Supplier directory, terms and purchase history.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'suppliers.view',
    icon: 'fa-truck-field'
  },
  {
    id: 'dashboard',
    title: { ar: 'لوحة القيادة', en: 'Dashboard' },
    description: { ar: 'نظرة عامة على مؤشرات الأداء الرئيسية للشركة.', en: 'Company KPI overview and operational dashboard.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'dashboard.view',
    icon: 'fa-chart'
  },
  {
    id: 'reports',
    title: { ar: 'التقارير', en: 'Reports' },
    description: { ar: 'تقارير المبيعات، المخزون، العملاء والأداء المالي.', en: 'Sales, inventory, customer and financial reports.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'reports.view',
    icon: 'fa-chart'
  },
  {
    id: 'employees',
    title: { ar: 'الموظفون', en: 'Employees' },
    description: { ar: 'إدارة بيانات الموظفين، الرواتب والحضور.', en: 'Employee records, payroll and attendance.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'employees.view',
    icon: 'fa-users'
  },
  {
    id: 'treasury',
    title: { ar: 'الخزينة', en: 'Treasury' },
    description: { ar: 'إدارة النقدية، الحسابات البنكية والتحويلات المالية.', en: 'Cash management, bank accounts and transfers.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'treasury.view',
    icon: 'fa-chart'
  },
  {
    id: 'loyalty',
    title: { ar: 'برنامج الولاء', en: 'Loyalty' },
    description: { ar: 'نقاط الولاء، المكافآت ومستويات العملاء.', en: 'Loyalty points, rewards and customer tiers.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'customers.view',
    icon: 'fa-shield'
  },
  {
    id: 'students',
    title: { ar: 'الطلاب', en: 'Students' },
    description: { ar: 'طلاب الخدمات التعليمية، الطباعة والباقات الشهرية.', en: 'Student records, print shop orders and monthly passes.' },
    scope: 'tenant',
    status: 'READY',
    url: '/student.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'education.students.view',
    icon: 'fa-graduation-cap'
  },
  {
    id: 'education',
    title: { ar: 'التعليم', en: 'Education' },
    description: { ar: 'إدارة التعليم tenant-scoped: الطلاب، المعلمين، المراكز، البرامج، المقررات، الفصول، الحضور والتقييم.', en: 'Tenant-scoped Education: students, teachers, centers, programs, courses, classes, attendance and grading.' },
    scope: 'tenant',
    status: 'READY',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-school'
  },
  {
    id: 'booking',
    title: { ar: 'الحجوزات', en: 'Booking' },
    description: { ar: 'إدارة حجوزات الخدمات والجلسات والمواعيد.', en: 'Service and session booking management.' },
    scope: 'tenant',
    status: 'READY',
    url: '/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'booking.view',
    icon: 'fa-calendar'
  },
  {
    id: 'customer-request',
    title: { ar: 'طلبات العملاء', en: 'Customer Requests' },
    description: { ar: 'طلبات الدعم، الردود وتتبع الحالة.', en: 'Support requests, replies and status tracking.' },
    scope: 'tenant',
    status: 'READY',
    url: '/support.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'customer-request.view',
    icon: 'fa-life-ring'
  },
  {
    id: 'market-checkout',
    title: { ar: 'إتمام الشراء', en: 'Market Checkout' },
    description: { ar: 'إتمام عمليات الشراء من المتجر والسوق.', en: 'Completing marketplace and store purchases.' },
    scope: 'tenant',
    status: 'READY',
    url: '/marketplace/',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'sales.create',
    icon: 'fa-credit-card'
  },
  {
    id: 'market-order',
    title: { ar: 'طلبات السوق', en: 'Market Orders' },
    description: { ar: 'إدارة طلبات السوق والسجل الشرائي.', en: 'Marketplace order management and purchase history.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/marketplace/',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'sales.view',
    icon: 'fa-shopping-bag'
  },
  {
    id: 'student-services-pack',
    title: { ar: 'باقة خدمات الطلاب', en: 'Student Services Pack' },
    description: { ar: 'باقات printing، حساب التكلفة والباقات الشهرية للطلاب.', en: 'Print shop orders, cost calculator and student monthly passes.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/student.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: false,
    permission: 'education.students.view',
    icon: 'fa-graduation-cap'
  },
  {
    id: 'assignment',
    title: { ar: 'الواجبات', en: 'Assignments' },
    description: { ar: 'إدارة واجبات الطلاب والتسليمات والتقييم.', en: 'Student assignments, submissions and grading.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-book'
  },
  {
    id: 'assignment-submission',
    title: { ar: 'تسليم الواجبات', en: 'Assignment Submissions' },
    description: { ar: 'تسليم واجبات الطلاب ومراجعتها من المعلمين.', en: 'Student assignment submission and teacher review.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-paper-plane'
  },
  {
    id: 'center',
    title: { ar: 'المركز', en: 'Center' },
    description: { ar: 'إدارة المراكز التعليمية والفروع والتجهيزات.', en: 'Education center, branch and facility management.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-building'
  },
  {
    id: 'class',
    title: { ar: 'الفصول', en: 'Classes' },
    description: { ar: 'إدارة الفصول الدراسية، الجداول والمدرسين.', en: 'Class management, schedules and instructors.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-building'
  },
  {
    id: 'course',
    title: { ar: 'المقررات', en: 'Courses' },
    description: { ar: 'إدارة المقررات الدراسية والمحتوى التعليمي.', en: 'Course catalog and educational content.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-book'
  },
  {
    id: 'enrollment',
    title: { ar: 'التسجيلات', en: 'Enrollments' },
    description: { ar: 'تسجيل الطلاب في المقررات والفصول.', en: 'Student enrollment in courses and classes.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-user-plus'
  },
  {
    id: 'grading',
    title: { ar: 'التقييم', en: 'Grading' },
    description: { ar: 'درجات الطلاب، السجلات الأكاديمية والشهادات.', en: 'Student grades, academic records and certificates.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-award'
  },
  {
    id: 'attendance',
    title: { ar: 'الحضور', en: 'Attendance' },
    description: { ar: 'تسجيل حضور الطلاب والموظفين والتقارير.', en: 'Student and employee attendance tracking.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-check'
  },
  {
    id: 'teacher',
    title: { ar: 'المعلمون', en: 'Teachers' },
    description: { ar: 'إدارة المعلمين، الحصص والمهام التدريسية.', en: 'Teacher management, classes and teaching assignments.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.teachers.view',
    icon: 'fa-user'
  },
  {
    id: 'program',
    title: { ar: 'البرامج', en: 'Programs' },
    description: { ar: 'البرامج الدراسية، الشهادات والمتطلبات.', en: 'Academic programs, certifications and requirements.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-certificate'
  },
  {
    id: 'term',
    title: { ar: 'الفصول الدراسية', en: 'Terms' },
    description: { ar: 'الفصول الدراسية، التواريخ والفترات الزمنية.', en: 'Academic terms, dates and time periods.' },
    scope: 'tenant',
    status: 'PARTIAL',
    url: '/education/index.html',
    requiresAuth: true,
    requiresCompany: true,
    requiresBranch: true,
    permission: 'education.centers.view',
    icon: 'fa-calendar'
  },

  // ---------------------------------------------------------------
  // Master-only activities (2 items)
  // ---------------------------------------------------------------
  {
    id: 'platform-control-center',
    title: { ar: 'لوحة تحكم الماستر', en: 'Master Control Center' },
    description: { ar: 'إدارة المنصة، الشركات، المستخدمين والتراخيص.', en: 'Platform administration: companies, users and licenses.' },
    scope: 'master',
    status: 'READY',
    url: '/platform.html',
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.dashboard.view',
    icon: 'fa-shield'
  },
  {
    id: 'game-hosting',
    title: { ar: 'استضافة الألعاب', en: 'Game Hosting' },
    description: { ar: 'استضافة وإدارة جلسات الألعاب والكatalogات.', en: 'Host and manage game sessions and catalogs.' },
    scope: 'master',
    status: 'BACKEND_ONLY',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'game-hosting.manage',
    icon: 'fa-gamepad'
  },

  // ---------------------------------------------------------------
  // Internal-only activities (9 items)
  // ---------------------------------------------------------------
  {
    id: 'oauth',
    title: { ar: 'المصادقة الموحدة', en: 'Unified Authentication' },
    description: { ar: 'إعدادات OAuth و OIDC للمنصة.', en: 'OAuth and OIDC configuration for the platform.' },
    scope: 'internal',
    status: 'NOT_VERIFIED',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.admin',
    icon: 'fa-key'
  },
  {
    id: 'webhook',
    title: { ar: ' webhooks', en: 'Webhooks' },
    description: { ar: 'إدارة webhooks، التسليم والأحداث.', en: 'Webhook management, delivery and events.' },
    scope: 'internal',
    status: 'NOT_VERIFIED',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.admin',
    icon: 'fa-hook'
  },
  {
    id: 'api-key',
    title: { ar: 'مفاتيح API', en: 'API Keys' },
    description: { ar: 'إدارة مفاتيح الوصول programmatically.', en: 'Programmatic access key management.' },
    scope: 'internal',
    status: 'NOT_VERIFIED',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.admin',
    icon: 'fa-key'
  },
  {
    id: 'audit',
    title: { ar: 'سجل التدقيق', en: 'Audit Log' },
    description: { ar: 'سجل العمليات، التغييرات والتدقيق الأمني.', en: 'Operation log, changes and security audit.' },
    scope: 'internal',
    status: 'NOT_VERIFIED',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.audit.view',
    icon: 'fa-shield'
  },
  {
    id: 'metrics',
    title: { ar: 'مقاييس النظام', en: 'System Metrics' },
    description: { ar: 'مراقبة الأداء، المقاييس والصحة.', en: 'Performance monitoring, metrics and health.' },
    scope: 'internal',
    status: 'PARTIAL',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.diagnostics.view',
    icon: 'fa-chart'
  },
  {
    id: 'error-tracker',
    title: { ar: 'تتبع الأخطاء', en: 'Error Tracker' },
    description: { ar: 'تتبع الأخطاء، الاستثناءات والتشخيص.', en: 'Error tracking, exceptions and diagnostics.' },
    scope: 'internal',
    status: 'PARTIAL',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.diagnostics.view',
    icon: 'fa-bug'
  },
  {
    id: 'gist-sync',
    title: { ar: 'مزامنة Gist', en: 'Gist Sync' },
    description: { ar: 'مزامنة الغيست والبيانات المنصتية.', en: 'Gist and platform data synchronization.' },
    scope: 'internal',
    status: 'BACKEND_ONLY',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.admin',
    icon: 'fa-sync'
  },
  {
    id: 'internal-change-center',
    title: { ar: 'مركز التغيير الداخلي', en: 'Internal Change Center' },
    description: { ar: 'إدارة التغييرات الداخلية للمنصة والتكوينات.', en: 'Internal platform change and configuration management.' },
    scope: 'internal',
    status: 'NOT_VERIFIED',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.admin',
    icon: 'fa-cogs'
  },
  {
    id: 'playstation',
    title: { ar: 'بلاي ستيشن', en: 'PlayStation' },
    description: { ar: 'إدارة أجهزة بلاي ستيشن والمحتوى.', en: 'PlayStation device and content management.' },
    scope: 'internal',
    status: 'NOT_VERIFIED',
    url: null,
    requiresAuth: true,
    requiresCompany: false,
    requiresBranch: false,
    permission: 'platform.admin',
    icon: 'fa-gamepad'
  }
];

function countByScope(activities, scope) {
  return activities.filter(a => a.scope === scope).length;
}

function countByStatus(activities, status) {
  return activities.filter(a => a.status === status).length;
}

function getActivity(id) {
  return ACTIVITIES.find(a => a.id === id) || null;
}

function getActivitiesByScope(scope) {
  return ACTIVITIES.filter(a => a.scope === scope);
}

function getAllActivities() {
  return ACTIVITIES.slice();
}

function getCatalogSummary() {
  return {
    total: ACTIVITIES.length,
    byScope: {
      public: countByScope(ACTIVITIES, 'public'),
      tenant: countByScope(ACTIVITIES, 'tenant'),
      master: countByScope(ACTIVITIES, 'master'),
      internal: countByScope(ACTIVITIES, 'internal')
    },
    byStatus: {
      READY: countByStatus(ACTIVITIES, 'READY'),
      PARTIAL: countByStatus(ACTIVITIES, 'PARTIAL'),
      BACKEND_ONLY: countByStatus(ACTIVITIES, 'BACKEND_ONLY'),
      NOT_VERIFIED: countByStatus(ACTIVITIES, 'NOT_VERIFIED')
    },
    publicIds: ACTIVITIES.filter(a => a.scope === 'public').map(a => a.id),
    tenantIds: ACTIVITIES.filter(a => a.scope === 'tenant').map(a => a.id),
    masterIds: ACTIVITIES.filter(a => a.scope === 'master').map(a => a.id),
    internalIds: ACTIVITIES.filter(a => a.scope === 'internal').map(a => a.id)
  };
}

module.exports = {
  ACTIVITIES,
  getActivity,
  getActivitiesByScope,
  getAllActivities,
  getCatalogSummary,
  countByScope,
  countByStatus
};
