/* ================= OmniStore Workspace JS Foundation =================
   Shared i18n, navigation, theme, and role-gating for OmniStore workspaces.
   Incorporates Gentelella v4.2.2 (MIT, Colorlib) shell-config pattern:
   host-supplied JSON island <script type="application/json" id="omni-workspace-config">
   for links/logout/notifications, falling back to page defaults.
   Source: https://github.com/ColorlibHQ/gentelella (tag v4.2.2)
   License: MIT (see omnistore-workspace.css for full notice).
   Scoped to [data-omni-workspace]. Static JS only. No framework.
   ================= */

(function () {
  'use strict';

  // ---- Shell config (Gentelella pattern: host-supplied JSON island) ----
  let _shellConfigCache = null;
  function shellConfig() {
    if (_shellConfigCache !== null) return _shellConfigCache;
    _shellConfigCache = {};
    const el = document.getElementById('omni-workspace-config');
    if (el) {
      try {
        const parsed = JSON.parse(el.textContent || '{}');
        if (parsed && typeof parsed === 'object') _shellConfigCache = parsed;
      } catch { /* malformed JSON island → empty config */ }
    }
    return _shellConfigCache;
  }
  function shellLink(name, fallback) {
    const links = shellConfig().links;
    const value = links && links[name];
    return typeof value === 'string' && value ? value : fallback;
  }
  function shellList(name) {
    const value = shellConfig()[name];
    return Array.isArray(value) ? value : null;
  }
  function signOut(fallback) {
    const url = shellLink('logout', '');
    if (!url) { window.location.href = fallback; return; }
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = url;
    form.style.display = 'none';
    const token = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
    if (token) {
      const input = document.createElement('input');
      input.type = 'hidden'; input.name = '_token'; input.value = token;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
  }

  // ---- i18n dictionary (shared across workspaces) ----
  const DICT = {
    ar: {
      app_name: 'متجر omni',
      master: 'مركز تحكم المنصة',
      owner: 'مساحة مالك المتجر',
      employee: 'مساحة الموظف',
      manager: 'مساحة المدير',
      branchmanager: 'مساحة مدير الفرع',
      centerowner: 'مساحة مالك المركز التعليمي',
      teacher: 'مساحة المعلم',
      student: 'مساحة الطالب',
      nav_dashboard: 'لوحة القيادة',
      nav_companies: 'الشركات',
      nav_users: 'المستخدمون',
      nav_licenses: 'التراخيص',
      nav_integrations: 'التكاملات',
      nav_audit: 'التدقيق',
      nav_platform: 'المنصة',
      nav_overview: 'نظرة عامة',
      nav_sales: 'المبيعات',
      nav_inventory: 'المخزون',
      nav_products: 'المنتجات',
      nav_services: 'الكتالوج الموحد',
      nav_logout: 'تسجيل خروج',
      nav_customers: 'العملاء',
      nav_suppliers: 'الموردين',
      nav_treasury: 'الخزينة',
      nav_tasks: 'المهام',
      nav_profile: 'الملف الشخصي',
      nav_settings: 'الإعدادات',
      lang_ar: 'العربية',
      lang_en: 'English',
      theme_dark: 'الوضع الليلي',
      theme_light: 'الوضع النهاري',
      btn_toggle_sidebar: 'إظهار/إخفاء القائمة الجانبية',
      master_overview: 'نظرة عامة على المنصة',
      master_companies_total: 'إجمالي الشركات',
      master_companies_active: 'الشركات النشطة',
      master_users_total: 'إجمالي المستخدمين',
      master_users_online: 'المتصلون الآن',
      master_platform_health: 'صحة المنصة',
      master_platform_status: 'حالة المنصة',
      master_recent_activity: 'الأنشطة الحديثة',
      master_no_activity: 'لا توجد أنشطة حديثة',
      master_platform_operational: 'المنصة تعمل بشكل طبيعي',
      owner_overview: 'نظرة عامة على العمل',
      owner_business_status: 'حالة العمل',
      owner_business_active: 'العمل نشط',
      owner_kpi_sales: 'إجمالي المبيعات',
      owner_kpi_inventory: 'عناصر المخزون',
      owner_kpi_customers: 'العملاء',
      owner_kpi_suppliers: 'الموردين',
      owner_kpi_treasury: 'رصيد الخزينة',
      owner_kpi_unavailable: 'غير متاح',
      owner_no_data: 'لا توجد بيانات متاحة',
      owner_recent_activity: 'الأنشطة التجارية الحديثة',
      owner_no_recent_activity: 'لا توجد أنشطة تجارية حديثة',
      employee_overview: 'مساحة العمل',
      employee_welcome: 'أهلاً بك في مساحة عملك',
      employee_quick_actions: 'إجراءات سريعة',
      employee_view_profile: 'عرض الملف الشخصي',
      employee_view_profile_desc: 'عرض معلومات ملفك الشخصي',
      empty_state: 'حالة فارغة',
      nav_employee_quick_actions: 'إجراءات سريعة',
      nav_employee_profile: 'الملف الشخصي',
      ctx_role: 'الدور',
      ctx_role_value: '—',
      ctx_server_verified: 'موثقة من الخادم',
      employee_welcome_desc: 'يمكنك استخدام الروابط أدناه للوصول إلى مهامك اليومية.',
      employee_quick_sales: 'الفواتير',
      employee_quick_sales_desc: 'عرض وإدارة فواتير المبيعات',
      employee_quick_customers: 'العملاء',
      employee_quick_customers_desc: 'عرض وإدارة بيانات العملاء',
      employee_quick_inventory: 'المخزون',
      employee_quick_inventory_desc: 'عرض وإدارة أصناف المخزون',
      employee_quick_products: 'المنتجات',
      employee_quick_products_desc: 'عرض وإدارة بيانات المنتجات',
      employee_quick_services: 'الكتالوج الموحد',
      employee_quick_services_desc: 'استكشاف جميع الخدمات المتاحة',
      employee_no_actions_title: 'لا توجد إجراءات متاحة لدورك',
      employee_no_actions_desc: 'دورك الحالي لا يشمل إجراءات سريعة مخصصة في هذه المساحة.',
      manager_overview: 'نظرة عامة على العمل',
      manager_welcome: 'أهلاً بك في مساحة إدارة المتجر',
      manager_kpis: 'المؤشرات الرئيسية',
      manager_quick_actions: 'إجراءات سريعة',
      manager_kpi_sales: 'إجمالي المبيعات',
      manager_kpi_customers: 'العملاء',
      manager_kpi_inventory: 'عناصر المخزون',
      manager_kpi_inventory_global_catalog: 'الكتالوج العالمي — ليس مخزوناً مملوكاً للمستأجر',
      manager_kpi_treasury: 'معاملات الخزينة',
      manager_quick_sales: 'المبيعات',
      manager_quick_sales_desc: 'عرض وإدارة فواتير المبيعات',
      manager_quick_customers: 'العملاء',
      manager_quick_customers_desc: 'عرض وإدارة بيانات العملاء',
      manager_quick_inventory: 'المخزون',
      manager_quick_inventory_desc: 'عرض وإدارة أصناف المخزون',
      manager_quick_products: 'المنتجات',
      manager_quick_products_desc: 'عرض وإدارة بيانات المنتجات',
      manager_quick_services: 'الكتالوج الموحد',
      manager_quick_services_desc: 'استكشاف جميع الخدمات المتاحة',
      manager_quick_reports: 'التقارير',
      manager_quick_reports_desc: 'عرض التقارير المالية والتشغيلية',
      manager_no_actions_title: 'لا توجد إجراءات متاحة لدورك',
      manager_no_actions_desc: 'دورك الحالي لا يشمل إجراءات سريعة مخصصة في هذه المساحة.',
      manager_view_profile: 'عرض الملف الشخصي',
      manager_view_profile_desc: 'عرض معلومات ملفك الشخصي وصلاحياتك.',
      branchmanager_overview: 'نظرة عامة على الفرع',
      branchmanager_welcome: 'أهلاً بك في مساحة إدارة الفرع',
      branchmanager_kpis: 'المؤشرات الرئيسية',
      branchmanager_quick_actions: 'إجراءات سريعة',
      branchmanager_kpi_sales: 'إجمالي المبيعات',
      branchmanager_kpi_customers: 'العملاء',
      branchmanager_kpi_inventory: 'عناصر المخزون',
      branchmanager_kpi_inventory_global_catalog: 'الكتالوج العالمي — ليس مخزوناً مملوكاً للمستأجر',
      branchmanager_kpi_serialized_global_catalog: 'الكتالوج العالمي — ليس مخزوناً مملوكاً للمستأجر',
      branchmanager_kpi_serialized: 'عناصر مسلسلة',
      branchmanager_quick_sales: 'المبيعات',
      branchmanager_quick_sales_desc: 'عرض وإدارة فواتير المبيعات',
      branchmanager_quick_customers: 'العملاء',
      branchmanager_quick_customers_desc: 'عرض وإدارة بيانات العملاء',
      branchmanager_quick_inventory: 'المخزون',
      branchmanager_quick_inventory_desc: 'عرض وإدارة أصناف المخزون',
      branchmanager_quick_products: 'المنتجات',
      branchmanager_quick_products_desc: 'عرض وإدارة بيانات المنتجات',
      branchmanager_quick_services: 'الكتالوج الموحد',
      branchmanager_quick_services_desc: 'استكشاف جميع الخدمات المتاحة',
      branchmanager_no_actions_title: 'لا توجد إجراءات متاحة لدورك',
      branchmanager_no_actions_desc: 'دورك الحالي لا يشمل إجراءات سريعة مخصصة في هذه المساحة.',
      branchmanager_view_profile: 'عرض الملف الشخصي',
      branchmanager_view_profile_desc: 'عرض معلومات ملفك الشخصي وصلاحياتك.',
      nav_manager_profile: 'الملف الشخصي',
      nav_branchmanager_profile: 'الملف الشخصي',
      centerowner_overview: 'نظرة عامة على المركز التعليمي',
      centerowner_welcome: 'أهلاً بك في مساحة إدارة المركز',
      centerowner_kpis: 'المؤشرات الرئيسية',
      centerowner_quick_actions: 'إجراءات سريعة',
      centerowner_kpi_centers: 'إجمالي المراكز',
      centerowner_kpi_teachers: 'المعلمون',
      centerowner_kpi_students: 'الطلاب',
      centerowner_kpi_courses: 'الدورات',
      centerowner_quick_centers: 'المراكز',
      centerowner_quick_centers_desc: 'إدارة المراكز التعليمية',
      centerowner_quick_teachers: 'المعلمون',
      centerowner_quick_teachers_desc: 'إدارة المعلمين والتعيينات',
      centerowner_quick_students: 'الطلاب',
      centerowner_quick_students_desc: 'إدارة الطلاب والتسجيلات',
      centerowner_quick_courses: 'الدورات',
      centerowner_quick_courses_desc: 'إدارة الدورات والبرامج',
      centerowner_quick_classes: 'الفصول',
      centerowner_quick_classes_desc: 'إدارة الفصول والجداول',
      centerowner_quick_reports: 'التقارير',
      centerowner_quick_reports_desc: 'تقارير الحضور والتقييم والتسجيل',
      centerowner_no_actions_title: 'لا توجد إجراءات متاحة لدورك',
      centerowner_no_actions_desc: 'دورك الحالي لا يشمل إجراءات سريعة مخصصة في هذه المساحة.',
      centerowner_view_profile: 'عرض الملف الشخصي',
      centerowner_view_profile_desc: 'عرض معلومات ملفك الشخصي وصلاحياتك.',
      nav_centerowner_profile: 'الملف الشخصي',
      teacher_overview: 'نظرة عامة على المعلم',
      teacher_welcome: 'أهلاً بك في مساحة المعلم',
      teacher_kpis: 'المؤشرات الرئيسية',
      teacher_quick_actions: 'إجراءات سريعة',
      teacher_kpi_courses: 'الدورات',
      teacher_kpi_classes: 'الفصول',
      teacher_kpi_students: 'طلابي',
      teacher_kpi_attendance: 'الحضور',
      teacher_quick_my_classes: 'فصلي',
      teacher_quick_my_classes_desc: 'إدارة الفصول التي أدرسها',
      teacher_quick_my_students: 'طلابي',
      teacher_quick_my_students_desc: 'إدارة الطلاب المسجلين في فصولي',
      teacher_quick_attendance: 'الحضور',
      teacher_quick_attendance_desc: 'تسجيل حضور الطلاب',
      teacher_quick_grading: 'التقييم',
      teacher_quick_grading_desc: 'تسجيل درجات الطلاب',
      teacher_quick_courses: 'دوراتي',
      teacher_quick_courses_desc: 'إدارة الدورات التي أعطيها',
      teacher_no_actions_title: 'لا توجد إجراءات متاحة لدورك',
      teacher_no_actions_desc: 'دورك الحالي لا يشمل إجراءات سريعة مخصصة في هذه المساحة.',
      teacher_view_profile: 'عرض الملف الشخصي',
      teacher_view_profile_desc: 'عرض معلومات ملفك الشخصي وصلاحياتك.',
      nav_teacher_profile: 'الملف الشخصي',
      student_overview: 'نظرة عامة على الطالب',
      student_welcome: 'أهلاً بك في مساحة الطالب',
      student_kpis: 'المؤشرات الرئيسية',
      student_quick_actions: 'إجراءات سريعة',
      student_kpi_enrollments: 'تسجيلاتي',
      student_kpi_courses: 'دوراتي',
      student_kpi_attendance: 'حضرري',
      student_kpi_grades: 'درجاتي',
      student_quick_my_courses: 'دوراتي',
      student_quick_my_courses_desc: 'عرض الدورات المسجلة بها',
      student_quick_my_classes: 'فصلي',
      student_quick_my_classes_desc: 'عرض الفصول والتقويم',
      student_quick_attendance: 'حضرري',
      student_quick_attendance_desc: 'عرض سجل الحضور',
      student_quick_grades: 'درجاتي',
      student_quick_grades_desc: 'عرض الدرجات والتقييمات',
      student_quick_enrollments: 'تسجيلاتي',
      student_quick_enrollments_desc: 'إدارة التسجيلات والتسجيل',
      student_no_actions_title: 'لا توجد إجراءات متاحة لدورك',
      student_no_actions_desc: 'دورك الحالي لا يشمل إجراءات سريعة مخصصة في هذه المساحة.',
      student_view_profile: 'عرض الملف الشخصي',
      student_view_profile_desc: 'عرض معلومات ملفك الشخصي وصلاحياتك.',
      nav_student_profile: 'الملف الشخصي'
    },
    en: {
      master: 'Platform Control Center',
      owner: 'Tenant Owner Workspace',
      employee: 'Employee Workspace',
      manager: 'Manager Workspace',
      branchmanager: 'Branch Manager Workspace',
      centerowner: 'Center Owner Workspace',
      teacher: 'Teacher Workspace',
      student: 'Student Workspace',
      nav_dashboard: 'Dashboard',
      nav_companies: 'Companies',
      nav_users: 'Users',
      nav_licenses: 'Licenses',
      nav_integrations: 'Integrations',
      nav_audit: 'Audit',
      nav_platform: 'Platform',
      nav_overview: 'Overview',
      nav_sales: 'Sales',
      nav_inventory: 'Inventory',
      nav_products: 'Products',
      nav_services: 'Unified catalog',
      nav_logout: 'Sign Out',
      nav_customers: 'Customers',
      nav_suppliers: 'Suppliers',
      nav_treasury: 'Treasury',
      nav_tasks: 'Tasks',
      nav_profile: 'Profile',
      nav_settings: 'Settings',
      lang_ar: 'العربية',
      lang_en: 'English',
      theme_dark: 'Dark mode',
      theme_light: 'Light mode',
      btn_toggle_sidebar: 'Toggle sidebar',
      master_overview: 'Platform overview',
      master_companies_total: 'Total companies',
      master_companies_active: 'Active companies',
      master_users_total: 'Total users',
      master_users_online: 'Online now',
      master_platform_health: 'Platform health',
      master_platform_status: 'Platform status',
      master_recent_activity: 'Recent activity',
      master_no_activity: 'No recent activity',
      master_platform_operational: 'Platform is operational',
      owner_overview: 'Business overview',
      owner_business_status: 'Business status',
      owner_business_active: 'Business active',
      owner_kpi_sales: 'Total sales',
      owner_kpi_inventory: 'Inventory items',
      owner_kpi_customers: 'Customers',
      owner_kpi_suppliers: 'Suppliers',
      owner_kpi_treasury: 'Treasury balance',
      owner_kpi_unavailable: 'Unavailable',
      owner_no_data: 'No data available',
      owner_recent_activity: 'Recent business activity',
      owner_no_recent_activity: 'No recent business activity',
      employee_overview: 'Workspace',
      employee_welcome: 'Welcome to your workspace',
      employee_quick_actions: 'Quick actions',
      employee_view_profile: 'View profile',
      employee_view_profile_desc: 'View your profile information',
      empty_state: 'Empty state',
      nav_employee_quick_actions: 'Quick Actions',
      nav_employee_profile: 'Profile',
      ctx_role: 'Role',
      ctx_role_value: '—',
      ctx_server_verified: 'Server-verified',
      employee_welcome_desc: 'Use the links below to manage your daily tasks.',
      employee_quick_sales: 'Sales',
      employee_quick_sales_desc: 'View and manage sales invoices',
      employee_quick_customers: 'Customers',
      employee_quick_customers_desc: 'View and manage customer data',
      employee_quick_inventory: 'Inventory',
      employee_quick_inventory_desc: 'View and manage stock items',
      employee_quick_products: 'Products',
      employee_quick_products_desc: 'View and manage product data',
      employee_quick_services: 'Unified catalog',
      employee_quick_services_desc: 'Explore all available services',
      employee_no_actions_title: 'No actions available for your role',
      employee_no_actions_desc: 'Your role does not include quick actions in this workspace.',
      manager_overview: 'Business overview',
      manager_welcome: 'Welcome to the store management workspace',
      manager_kpis: 'Key metrics',
      manager_quick_actions: 'Quick actions',
      manager_kpi_sales: 'Total sales',
      manager_kpi_customers: 'Customers',
      manager_kpi_inventory: 'Inventory items',
      manager_kpi_inventory_global_catalog: 'Global catalog — not tenant-owned inventory stock',
      manager_kpi_treasury: 'Treasury transactions',
      manager_quick_sales: 'Sales',
      manager_quick_sales_desc: 'View and manage sales invoices',
      manager_quick_customers: 'Customers',
      manager_quick_customers_desc: 'View and manage customer data',
      manager_quick_inventory: 'Inventory',
      manager_quick_inventory_desc: 'View and manage stock items',
      manager_quick_products: 'Products',
      manager_quick_products_desc: 'View and manage product data',
      manager_quick_services: 'Unified catalog',
      manager_quick_services_desc: 'Explore all available services',
      manager_quick_reports: 'Reports',
      manager_quick_reports_desc: 'View financial and operational reports',
      manager_no_actions_title: 'No actions available for your role',
      manager_no_actions_desc: 'Your role does not include quick actions in this workspace.',
      manager_view_profile: 'View profile',
      manager_view_profile_desc: 'View your profile information and permissions.',
      branchmanager_overview: 'Branch overview',
      branchmanager_welcome: 'Welcome to the branch management workspace',
      branchmanager_kpis: 'Key metrics',
      branchmanager_quick_actions: 'Quick actions',
      branchmanager_kpi_sales: 'Total sales',
      branchmanager_kpi_customers: 'Customers',
      branchmanager_kpi_inventory: 'Inventory items',
      branchmanager_kpi_inventory_global_catalog: 'Global catalog — not tenant-owned inventory stock',
      branchmanager_kpi_serialized_global_catalog: 'Global catalog — not tenant-owned inventory stock',
      branchmanager_kpi_serialized: 'Serialized items',
      branchmanager_quick_sales: 'Sales',
      branchmanager_quick_sales_desc: 'View and manage sales invoices',
      branchmanager_quick_customers: 'Customers',
      branchmanager_quick_customers_desc: 'View and manage customer data',
      branchmanager_quick_inventory: 'Inventory',
      branchmanager_quick_inventory_desc: 'View and manage stock items',
      branchmanager_quick_products: 'Products',
      branchmanager_quick_products_desc: 'View and manage product data',
      branchmanager_quick_services: 'Unified catalog',
      branchmanager_quick_services_desc: 'Explore all available services',
      branchmanager_no_actions_title: 'No actions available for your role',
      branchmanager_no_actions_desc: 'Your role does not include quick actions in this workspace.',
      branchmanager_view_profile: 'View profile',
      branchmanager_view_profile_desc: 'View your profile information and permissions.',
      nav_manager_profile: 'Profile',
      nav_branchmanager_profile: 'Profile',
      centerowner_overview: 'Education center overview',
      centerowner_welcome: 'Welcome to your center management workspace',
      centerowner_kpis: 'Key metrics',
      centerowner_quick_actions: 'Quick actions',
      centerowner_kpi_centers: 'Total centers',
      centerowner_kpi_teachers: 'Teachers',
      centerowner_kpi_students: 'Students',
      centerowner_kpi_courses: 'Courses',
      centerowner_quick_centers: 'Centers',
      centerowner_quick_centers_desc: 'Manage education centers',
      centerowner_quick_teachers: 'Teachers',
      centerowner_quick_teachers_desc: 'Manage teachers and assignments',
      centerowner_quick_students: 'Students',
      centerowner_quick_students_desc: 'Manage students and enrollments',
      centerowner_quick_courses: 'Courses',
      centerowner_quick_courses_desc: 'Manage courses and programs',
      centerowner_quick_classes: 'Classes',
      centerowner_quick_classes_desc: 'Manage classes and schedules',
      centerowner_quick_reports: 'Reports',
      centerowner_quick_reports_desc: 'Attendance, grading, and enrollment reports',
      centerowner_no_actions_title: 'No actions available for your role',
      centerowner_no_actions_desc: 'Your role does not include quick actions in this workspace.',
      centerowner_view_profile: 'View profile',
      centerowner_view_profile_desc: 'View your profile information and permissions.',
      nav_centerowner_profile: 'Profile',
      teacher_overview: 'Teacher overview',
      teacher_welcome: 'Welcome to your teacher workspace',
      teacher_kpis: 'Key metrics',
      teacher_quick_actions: 'Quick actions',
      teacher_kpi_courses: 'Courses',
      teacher_kpi_classes: 'Classes',
      teacher_kpi_students: 'My students',
      teacher_kpi_attendance: 'Attendance',
      teacher_quick_my_classes: 'My classes',
      teacher_quick_my_classes_desc: 'Manage the classes you teach',
      teacher_quick_my_students: 'My students',
      teacher_quick_my_students_desc: 'Manage students enrolled in your classes',
      teacher_quick_attendance: 'Attendance',
      teacher_quick_attendance_desc: 'Record student attendance',
      teacher_quick_grading: 'Grading',
      teacher_quick_grading_desc: 'Record student grades',
      teacher_quick_courses: 'My courses',
      teacher_quick_courses_desc: 'Manage the courses you teach',
      teacher_no_actions_title: 'No actions available for your role',
      teacher_no_actions_desc: 'Your role does not include quick actions in this workspace.',
      teacher_view_profile: 'View profile',
      teacher_view_profile_desc: 'View your profile information and permissions.',
      nav_teacher_profile: 'Profile',
      student_overview: 'Student overview',
      student_welcome: 'Welcome to your student workspace',
      student_kpis: 'Key metrics',
      student_quick_actions: 'Quick actions',
      student_kpi_enrollments: 'My enrollments',
      student_kpi_courses: 'My courses',
      student_kpi_attendance: 'My attendance',
      student_kpi_grades: 'My grades',
      student_quick_my_courses: 'My courses',
      student_quick_my_courses_desc: 'View courses you are enrolled in',
      student_quick_my_classes: 'My classes',
      student_quick_my_classes_desc: 'View classes and schedule',
      student_quick_attendance: 'My attendance',
      student_quick_attendance_desc: 'View attendance record',
      student_quick_grades: 'My grades',
      student_quick_grades_desc: 'View grades and assessments',
      student_quick_enrollments: 'My enrollments',
      student_quick_enrollments_desc: 'Manage enrollments',
      student_no_actions_title: 'No actions available for your role',
      student_no_actions_desc: 'Your role does not include quick actions in this workspace.',
      student_view_profile: 'View profile',
      student_view_profile_desc: 'View your profile information and permissions.',
      nav_student_profile: 'Profile'
    }
  };

  // ---- Role → workspace mapping ----
  const ROLE_WORKSPACE = {
    Owner: '/tenant-owner.html',
    Admin: '/tenant-admin.html',
    Cashier: '/employee-workspace.html',
    Technician: '/employee-workspace.html',
    Manager: '/manager-workspace.html',
    BranchManager: '/branchmanager-workspace.html',
    CenterOwner: '/education/center-owner-workspace.html',
    Teacher: '/education/teacher-workspace.html',
    Student: '/education/student-workspace.html'
  };

  // Roles permitted in the Employee Workspace (verified against registry)
  const EMPLOYEE_ROLES = ['Cashier', 'Technician'];

  // ---- State ----
  const state = {
    lang: 'ar',
    dark: false,
    sidebarOpen: false,
    role: null
  };

  // ---- DOM helpers ----
  function $scope(root) {
    return {
      q: (sel) => root.querySelector(sel),
      qa: (sel) => root.querySelectorAll(sel)
    };
  }

  function t(key, langOverride) {
    const lang = langOverride || state.lang;
    return (DICT[lang] && DICT[lang][key]) || key;
  }

  function setLang(root, lang) {
    state.lang = lang;
    const html = document.documentElement;
    if (html) {
      html.lang = lang;
      html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    }
    root.setAttribute('lang', lang);
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    const { qa } = $scope(root);
    qa('[data-i18n]').forEach(function (el) {
      const key = el.getAttribute('data-i18n');
      if (DICT[lang] && DICT[lang][key]) el.textContent = DICT[lang][key];
    });
    qa('[data-i18n-placeholder]').forEach(function (el) {
      const key = el.getAttribute('data-i18n-placeholder');
      if (DICT[lang] && DICT[lang][key]) el.placeholder = DICT[lang][key];
    });
    updateLangButtons(root);
  }

  function updateLangButtons(root) {
    const { qa } = $scope(root);
    qa('.os-lang-btn').forEach(function (btn) {
      btn.classList.toggle('os-active', btn.dataset.lang === state.lang);
    });
  }

  function toggleDark(root) {
    state.dark = !state.dark;
    const html = document.documentElement;
    if (html) html.classList.toggle('os-dark', state.dark);
    root.classList.toggle('os-dark', state.dark);
    try { localStorage.setItem('omni_workspace_theme', state.dark ? 'dark' : 'light'); } catch (e) {}
  }

  function toggleSidebar(root) {
    state.sidebarOpen = !state.sidebarOpen;
    const sidebar = root.querySelector('.os-sidebar');
    const overlay = root.querySelector('.os-sidebar-overlay');
    if (sidebar) sidebar.classList.toggle('os-open', state.sidebarOpen);
    if (overlay) overlay.classList.toggle('os-open', state.sidebarOpen);
  }

  function closeSidebar(root) {
    state.sidebarOpen = false;
    const sidebar = root.querySelector('.os-sidebar');
    const overlay = root.querySelector('.os-sidebar-overlay');
    if (sidebar) sidebar.classList.remove('os-open');
    if (overlay) overlay.classList.remove('os-open');
  }

  function setRole(role) {
    state.role = role;
    const root = document.querySelector('[data-omni-workspace]');
    if (!root) return;
    const { qa } = $scope(root);
    qa('[data-role]').forEach(function (el) {
      const roles = el.getAttribute('data-role').split(' ');
      el.style.display = roles.includes(role) ? '' : 'none';
    });
  }

  function workspaceForRole(role) {
    return ROLE_WORKSPACE[role] || null;
  }

  function isEmployeeRole(role) {
    return EMPLOYEE_ROLES.includes(role);
  }

  // ---- Init ----
  function init(root) {
    if (!root) return;

    // Restore theme
    try {
      const savedTheme = localStorage.getItem('omni_workspace_theme');
      if (savedTheme === 'dark') toggleDark(root);
    } catch (e) {}

    // Restore lang
    try {
      const savedLang = localStorage.getItem('omni_workspace_lang');
      if (savedLang) setLang(root, savedLang);
      else setLang(root, 'ar');
    } catch (e) {
      setLang(root, 'ar');
    }

    // Language toggle buttons
    const { qa } = $scope(root);
    qa('.os-lang-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const lang = this.dataset.lang;
        setLang(root, lang);
        try { localStorage.setItem('omni_workspace_lang', lang); } catch (e) {}
      });
    });

    // Theme toggle
    const themeBtn = root.querySelector('.os-theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', function () { toggleDark(root); });

    // Sidebar toggle
    const sidebarBtn = root.querySelector('.os-mobile-menu-btn');
    if (sidebarBtn) sidebarBtn.addEventListener('click', function () { toggleSidebar(root); });

    const overlay = root.querySelector('.os-sidebar-overlay');
    if (overlay) overlay.addEventListener('click', function () { closeSidebar(root); });
    // Document-level click handler: close sidebar when clicking outside it and overlay
    document.addEventListener('click', function (e) {
      if (!state.sidebarOpen) return;
      const sb = root.querySelector('.os-sidebar');
      const btn = root.querySelector('button.os-mobile-menu-btn');
      if (btn && (e.target === btn || btn.contains(e.target))) return;
      if (sb && (e.target === sb || sb.contains(e.target))) return;
      if (overlay && (e.target === overlay || overlay.contains(e.target))) return;
      closeSidebar(root);
    });

    const navCollapse = root.querySelector('.os-nav-collapse');
    if (navCollapse) navCollapse.addEventListener('click', function () {
      const sidebar = root.querySelector('.os-sidebar');
      if (sidebar) sidebar.classList.toggle('os-collapsed');
    });

    // Nav link active state
    qa('.os-nav-link').forEach(function (link) {
      link.addEventListener('click', function () {
        qa('.os-nav-link').forEach(function (l) { l.classList.remove('is-active'); });
        this.classList.add('is-active');
        closeSidebar(root);
      });
    });

    // Role-based visibility
    setRole(state.role || 'employee');

    // Close sidebar on resize to desktop
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1024) {
        const sidebar = root.querySelector('.os-sidebar');
        const overlay = root.querySelector('.os-sidebar-overlay');
        if (sidebar) sidebar.classList.remove('os-open');
        if (overlay) overlay.classList.remove('os-open');
        state.sidebarOpen = false;
      }
    });
  }

  // Escape helper
  function esc(str) {
    if (!str) return '';
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // Expose
  window.omniWorkspace = {
    t, setLang, toggleDark, toggleSidebar, closeSidebar, setRole, init,
    esc, workspaceForRole, isEmployeeRole, state
  };

  // Auto-init on the nearest [data-omni-workspace] root
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      const root = document.querySelector('[data-omni-workspace]');
      if (root) init(root);
    });
  } else {
    const root = document.querySelector('[data-omni-workspace]');
    if (root) init(root);
  }
})();
