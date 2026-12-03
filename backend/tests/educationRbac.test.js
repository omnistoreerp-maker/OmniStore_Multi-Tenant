'use strict';

// Phase C — Education RBAC & Membership Model security unit tests.
//
// Tests the education permission group and its enforceable permissions
// against the authorization registry. CenterOwner, Teacher, and Student are
// intentionally NOT in ROLE_RANK/ROLE_DEFAULTS/knownRoles() — education roles
// are isolated from the main RBAC registry and resolved server-side via
// education middleware (attachTeacherActor / attachStudentActor).
const registry = require('../permissions/registry');

describe('Education RBAC', () => {
  const EDUCATION_PERMISSIONS = [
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
  ];

  test('education group exists exactly once as an enforceable group', () => {
    const matches = registry.groups().filter(g => g.group === 'education');
    expect(matches).toHaveLength(1);
  });

  test('education exposes exactly 34 view/edit permission pairs', () => {
    const perms = registry.groups().find(g => g.group === 'education').permissions;
    expect(perms).toHaveLength(34);

    const resources = perms.map(p => p.split('.')[1]);
    expect(new Set(resources).size).toBe(17);

    for (const resource of resources) {
      expect(perms).toContain(`education.${resource}.view`);
      expect(perms).toContain(`education.${resource}.edit`);
    }
  });

  test('all 34 education permission names are registered and enforceable', () => {
    const registered = registry.groups().flatMap(g => g.permissions);
    for (const permission of EDUCATION_PERMISSIONS) {
      expect(registered).toContain(permission);
      expect(registry.isKnown(permission)).toBe(true);
      expect(registry.isEnforceable(permission)).toBe(true);
    }
  });

  test('only Owner and Admin carry education permissions by default', () => {
    for (const role of ['Owner', 'Admin']) {
      const baseline = registry.getRoleBaseline(role);
      for (const permission of EDUCATION_PERMISSIONS) {
        expect(baseline).toContain(permission);
      }
    }
  });

  test('no operator or unknown role inherits education permissions', () => {
    const noEduRoles = ['Manager', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Viewer', 'Sales', 'Support', 'Sudo', 'CenterOwner', 'Teacher', 'Student'];
    for (const role of noEduRoles) {
      const baseline = registry.getRoleBaseline(role);
      expect(baseline.filter(p => p.startsWith('education.'))).toEqual([]);
    }
  });

  test('unknown role resolves to empty baseline, never Owner', () => {
    expect(registry.getRoleBaseline('Sudo')).toEqual([]);
    expect(registry.getRoleBaseline()).toEqual([]);
    expect(registry.getRoleBaseline(null)).toEqual([]);
  });

  test('Cashier baseline includes sales.view but not sales.delete', () => {
    const baseline = registry.getRoleBaseline('Cashier');
    expect(baseline).toContain('sales.view');
    expect(baseline).not.toContain('sales.delete');
  });

  test('Manager baseline includes user management but not permission editing', () => {
    const baseline = registry.getRoleBaseline('Manager');
    expect(baseline).toContain('users.edit');
    expect(baseline).toContain('users.delete');
    expect(baseline).not.toContain('users.permissions.edit');
    expect(baseline).not.toContain('users.password.reset');
  });

  test('knownRoles excludes isolated education roles', () => {
    const known = registry.knownRoles();
    for (const role of ['Owner', 'Admin', 'Manager', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Sales', 'Support', 'Viewer', 'Sudo']) {
      expect(known).toContain(role);
    }
    expect(known).not.toContain('CenterOwner');
    expect(known).not.toContain('Teacher');
    expect(known).not.toContain('Student');
  });

  describe('isERPRole — ERP role allowlist', () => {
    test('returns true for all canonical ERP roles', () => {
      for (const role of ['Owner', 'Admin', 'Manager', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Sales', 'Support', 'Viewer']) {
        expect(registry.isERPRole(role)).toBe(true);
      }
    });

    test('returns false for education workspace roles', () => {
      for (const role of ['Teacher', 'Student', 'CenterOwner']) {
        expect(registry.isERPRole(role)).toBe(false);
      }
    });

    test('returns false for Sudo and unknown roles', () => {
      expect(registry.isERPRole('Sudo')).toBe(false);
      expect(registry.isERPRole('UnknownRole')).toBe(false);
      expect(registry.isERPRole()).toBe(false);
      expect(registry.isERPRole(null)).toBe(false);
    });

    test('resolves legacy aliases correctly', () => {
      expect(registry.isERPRole('Sales')).toBe(true);   // alias -> Cashier
      expect(registry.isERPRole('Support')).toBe(true); // alias -> Viewer
    });
  });
});
