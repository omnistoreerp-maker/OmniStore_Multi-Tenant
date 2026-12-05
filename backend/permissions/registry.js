'use strict';

// Phase C — Permission Registry: the single source of truth for permission
// names, their operational groups, and the default permission set per role.
//
// REAL groups map to route families that already exist and are enforceable by
// requirePermission. PLANNED groups are registered for forward-compatibility
// only; they are intentionally NOT wired to any middleware and must never be
// treated as granted-at-route-level by the codebase.
//
// Aliasing: legacy role names (Sales, Support) resolve to a modern baseline so
// pre-existing records keep sensible defaults without being migrated. Unknown
// roles resolve to an EMPTY baseline (never an invented Owner access).

const REAL_GROUPS = [
  { group: 'sales', permissions: ['sales.view', 'sales.create', 'sales.edit', 'sales.delete'] },
  { group: 'purchases', permissions: ['purchases.view', 'purchases.create', 'purchases.edit', 'purchases.delete'] },
  { group: 'inventory', permissions: ['inventory.view', 'inventory.create', 'inventory.edit', 'inventory.delete'] },
  { group: 'products', permissions: ['products.view', 'products.create', 'products.edit', 'products.delete'] },
  { group: 'customers', permissions: ['customers.view', 'customers.create', 'customers.edit', 'customers.delete'] },
  { group: 'suppliers', permissions: ['suppliers.view', 'suppliers.create', 'suppliers.edit', 'suppliers.delete'] },
  { group: 'partners', permissions: ['partners.view', 'partners.create', 'partners.edit', 'partners.delete'] },
  { group: 'vouchers', permissions: ['vouchers.view', 'vouchers.create', 'vouchers.edit', 'vouchers.delete'] },
  {
    group: 'employees',
    permissions: ['employees.view', 'employees.create', 'employees.edit', 'employees.delete']
  },
  { group: 'treasury', permissions: ['treasury.view', 'treasury.create', 'treasury.edit', 'treasury.delete'] },
  { group: 'reports', permissions: ['reports.view', 'reports.financial.view'] },
  { group: 'dashboard', permissions: ['dashboard.view'] },
  {
    group: 'users',
    permissions: [
      'users.view', 'users.create', 'users.edit', 'users.delete',
      'users.password.reset', 'users.permissions.view', 'users.permissions.edit',
      'users.enable', 'users.disable'
    ]
  },
  { group: 'audit', permissions: ['audit.view'] },
  { group: 'company', permissions: ['company.view', 'company.create'] },
  { group: 'settings', permissions: ['settings.view', 'settings.edit'] },
  // Education (STU-1 to STU-10). Names mirror the requirePermission calls on the
  // routers mounted at /api/v1/tenant/education verbatim — no aliases, no
  // wildcard. Owner/Admin inherit these via REAL_PERMISSIONS; every operator
  // role stays on its existing baseline and must be granted explicitly.
  {
    group: 'education',
    permissions: [
      'education.academicYears.view', 'education.academicYears.edit',
      'education.attendance.view', 'education.attendance.edit',
      'education.bookings.view', 'education.bookings.edit',
      'education.centers.view', 'education.centers.edit',
      'education.classes.view', 'education.classes.edit',
      'education.courses.view', 'education.courses.edit',
      'education.enrollments.view', 'education.enrollments.edit',
      'education.grading.view', 'education.grading.edit',
      'education.groups.view', 'education.groups.edit',
      'education.pack.view', 'education.pack.edit',
      'education.programs.view', 'education.programs.edit',
      'education.ratings.view', 'education.ratings.edit',
      'education.scheduling.view', 'education.scheduling.edit',
      'education.students.view', 'education.students.edit',
      'education.subjects.view', 'education.subjects.edit',
      'education.teachers.view', 'education.teachers.edit',
      'education.terms.view', 'education.terms.edit'
    ]
  },
  {
    group: 'playstation',
    permissions: ['playstation.manage']
  },
  {
    group: 'retail',
    permissions: [
      'retail.view', 'retail.create', 'retail.edit', 'retail.delete',
      'retail.products.view', 'retail.products.create', 'retail.products.edit', 'retail.products.delete',
      'retail.sales.view', 'retail.sales.create', 'retail.sales.edit',
      'retail.inventory.view', 'retail.inventory.create', 'retail.inventory.edit',
      'retail.customers.view', 'retail.customers.create', 'retail.customers.edit',
      'retail.suppliers.view', 'retail.suppliers.create', 'retail.suppliers.edit'
    ]
  },
  {
    group: 'car_rental',
    permissions: [
      'car_rental.view', 'car_rental.create', 'car_rental.edit', 'car_rental.delete',
      'car_rental.vehicles.view', 'car_rental.vehicles.create', 'car_rental.vehicles.edit', 'car_rental.vehicles.delete',
      'car_rental.reservations.view', 'car_rental.reservations.create', 'car_rental.reservations.edit', 'car_rental.reservations.delete',
      'car_rental.contracts.view', 'car_rental.contracts.create', 'car_rental.contracts.edit',
      'car_rental.customers.view', 'car_rental.customers.create', 'car_rental.customers.edit',
      'car_rental.payments.view', 'car_rental.payments.create', 'car_rental.payments.edit',
      'car_rental.expenses.view', 'car_rental.expenses.create',
      'car_rental.reports.view'
    ]
  },
  {
    group: 'tourism',
    permissions: [
      'tourism.view', 'tourism.create', 'tourism.edit', 'tourism.delete',
      'tourism.customers.view', 'tourism.customers.create', 'tourism.customers.edit',
      'tourism.requests.view', 'tourism.requests.create', 'tourism.requests.edit', 'tourism.requests.delete',
      'tourism.reservations.view', 'tourism.reservations.create', 'tourism.reservations.edit', 'tourism.reservations.delete',
      'tourism.quotations.view', 'tourism.quotations.create', 'tourism.quotations.edit',
      'tourism.payments.view', 'tourism.payments.create', 'tourism.payments.edit',
      'tourism.commissions.view', 'tourism.commissions.create',
      'tourism.reports.view'
    ]
  },
  {
    group: 'contracting',
    permissions: [
      'contracting.view', 'contracting.create', 'contracting.edit', 'contracting.delete',
      'contracting.projects.view', 'contracting.projects.create', 'contracting.projects.edit', 'contracting.projects.delete',
      'contracting.work_orders.view', 'contracting.work_orders.create',
      'contracting.boq.view', 'contracting.boq.create', 'contracting.boq.edit',
      'contracting.materials.view', 'contracting.materials.create', 'contracting.materials.edit',
      'contracting.suppliers.view', 'contracting.suppliers.create', 'contracting.suppliers.edit',
      'contracting.stages.view', 'contracting.stages.create', 'contracting.stages.edit',
      'contracting.expenses.view', 'contracting.expenses.create', 'contracting.expenses.edit',
      'contracting.payments.view', 'contracting.payments.create', 'contracting.payments.edit',
      'contracting.reports.view'
    ]
  }
];

const PLANNED_GROUPS = [
  { group: 'sales', permissions: ['sales.refund', 'sales.print', 'sales.export'] },
  { group: 'purchases', permissions: ['purchases.approve', 'purchases.export'] },
  { group: 'inventory', permissions: ['inventory.adjust', 'inventory.transfer'] },
  { group: 'expenses', permissions: ['expenses.view', 'expenses.create', 'expenses.edit', 'expenses.delete'] },
  { group: 'audit', permissions: ['audit.export'] },
  { group: 'license', permissions: ['license.view', 'license.manage'] },
  { group: 'company', permissions: ['company.settings.view', 'company.settings.edit'] }
];

const ALL_PERMISSIONS = Array.from(
  new Set([...REAL_GROUPS, ...PLANNED_GROUPS].flatMap(g => g.permissions))
);

const REAL_PERMISSIONS = Array.from(new Set(REAL_GROUPS.flatMap(g => g.permissions)));

// Legacy role names map to a modern baseline without mutating the record.
const ROLE_ALIASES = { Sales: 'Cashier', Support: 'Viewer' };

// Role rank: higher outranks lower when deciding who may manage whom.
const ROLE_RANK = {
  Owner: 4,
  Admin: 3,
  Manager: 2,
  BranchManager: 1,
  Cashier: 1,
  Technician: 1,
  WarehouseSales: 1,
  Sales: 1,
  Support: 0,
  Viewer: 0
};

// Default grant per role. Owner and Admin short-circuit in the authorization
// engine; their baselines are the full enforceable set so /auth/me stays a
// truthful reflection of what the engine permits.
const ROLE_DEFAULTS = {
  Owner: REAL_PERMISSIONS,
  Admin: REAL_PERMISSIONS,
  Manager: [
    'sales.view', 'sales.create', 'sales.edit',
    'purchases.view', 'purchases.create', 'purchases.edit',
    'inventory.view', 'inventory.create', 'inventory.edit',
    'products.view', 'products.create', 'products.edit',
    'customers.view', 'customers.create', 'customers.edit',
    'suppliers.view', 'suppliers.create', 'suppliers.edit',
    'partners.view', 'partners.create', 'partners.edit', 'partners.delete',
    'vouchers.view', 'vouchers.create', 'vouchers.edit', 'vouchers.delete',
    'employees.view', 'employees.create', 'employees.edit', 'employees.delete',
    'treasury.view', 'treasury.create', 'treasury.edit',
    'reports.view', 'dashboard.view',
    'users.view', 'users.create', 'users.edit', 'users.delete',
    'audit.view', 'company.view', 'settings.view'
  ],
  BranchManager: [
    'sales.view', 'sales.create', 'sales.edit',
    'purchases.view', 'purchases.create', 'purchases.edit',
    'customers.view', 'customers.create', 'customers.edit',
    'suppliers.view', 'suppliers.create', 'suppliers.edit',
    'partners.view', 'partners.create', 'partners.edit',
    'vouchers.view', 'vouchers.create', 'vouchers.edit',
    'employees.view',
    'inventory.view', 'inventory.create', 'inventory.edit',
    'products.view',
    'dashboard.view'
  ],
  Cashier: ['sales.view', 'sales.create', 'customers.view', 'customers.create', 'dashboard.view', 'treasury.view', 'reports.view'],
  Technician: ['inventory.view', 'inventory.create', 'inventory.edit', 'products.view', 'dashboard.view'],
  WarehouseSales: ['inventory.view', 'inventory.create', 'inventory.edit', 'products.view', 'products.create', 'products.edit', 'sales.view', 'dashboard.view'],
  Viewer: ['dashboard.view', 'reports.view', 'sales.view', 'purchases.view', 'inventory.view', 'products.view', 'customers.view', 'suppliers.view', 'partners.view', 'vouchers.view', 'treasury.view', 'company.view']
};

// Legacy verb synonyms -> canonical permission verbs. read/update/list are
// historical spellings of the canonical view/edit verbs.
const PERMISSION_SYNONYMS = { read: 'view', update: 'edit', list: 'view' };

// ERP canonical roles — the only role values that may be assigned through the
// ERP user management surface (create/update user, tenant-scoped role change).
// Education workspace roles (Teacher, Student, CenterOwner) are membership
// roles resolved server-side via linkUser/unlinkUser and must NEVER be written
// as a user's ERP role. Sudo is not an ERP canonical role and is excluded.
const ERP_ROLES = [
  'Owner', 'Admin', 'Manager', 'BranchManager', 'Cashier', 'Technician',
  'WarehouseSales', 'Sales', 'Support', 'Viewer'
];

function normalizePermission(name) {
  if (name === undefined || name === null) return '';
  const raw = String(name).trim();
  if (raw === '*' ) return 'all';
  if (raw.toLowerCase() === 'all') return 'all';
  const parts = raw.split('.');
  if (parts.length > 1 && PERMISSION_SYNONYMS[parts[parts.length - 1]]) {
    parts[parts.length - 1] = PERMISSION_SYNONYMS[parts[parts.length - 1]];
    return parts.join('.');
  }
  return raw;
}

function isKnown(name) {
  if (name === undefined || name === null) return false;
  const normalized = normalizePermission(name);
  return normalized === 'all' || ALL_PERMISSIONS.includes(normalized);
}

function isEnforceable(name) {
  if (name === undefined || name === null) return false;
  const normalized = normalizePermission(name);
  return normalized === 'all' || REAL_PERMISSIONS.includes(normalized);
}

function canonicalRole(role) {
  if (role === undefined || role === null) return '';
  const raw = String(role).trim();
  return ROLE_ALIASES[raw] || raw;
}

function isERPRole(role) {
  if (role === undefined || role === null) return false;
  const canonical = canonicalRole(role);
  return ERP_ROLES.includes(canonical);
}

function getRoleBaseline(role) {
  const canonical = canonicalRole(role);
  return Array.isArray(ROLE_DEFAULTS[canonical]) ? ROLE_DEFAULTS[canonical].slice() : [];
}

function roleRank(role) {
  const canonical = canonicalRole(role);
  return ROLE_RANK[canonical] !== undefined ? ROLE_RANK[canonical] : 0;
}

function groups() {
  return REAL_GROUPS.map(g => ({ group: g.group, permissions: g.permissions.slice() }));
}

function plannedGroups() {
  return PLANNED_GROUPS.map(g => ({ group: g.group, permissions: g.permissions.slice() }));
}

function allPermissions() {
  return ALL_PERMISSIONS.slice();
}

function realPermissions() {
  return REAL_PERMISSIONS.slice();
}

function knownRoles() {
  return ['Owner', 'Admin', 'Manager', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Sales', 'Support', 'Viewer'];
}

module.exports = {
  REAL_GROUPS,
  PLANNED_GROUPS,
  ROLE_ALIASES,
  ERP_ROLES,
  ROLE_RANK,
  ROLE_DEFAULTS,
  normalizePermission,
  isKnown,
  isEnforceable,
  canonicalRole,
  isERPRole,
  getRoleBaseline,
  roleRank,
  groups,
  plannedGroups,
  allPermissions,
  realPermissions,
  knownRoles
};