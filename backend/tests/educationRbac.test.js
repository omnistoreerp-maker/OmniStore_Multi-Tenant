'use strict';

// Phase C — Education RBAC & Membership Model security unit tests.
//
// Tests the new education roles (CenterOwner, Teacher, Student) and their
// permission baselines against the authorization engine.
const registry = require('../permissions/registry');

describe('Education RBAC', () => {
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

<<<<<<< HEAD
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

  let expected = EDUCATION_PERMISSIONS;

  describe('education permission group', () => {
    test('education exists exactly once as an enforceable group', () => {
      const matches = registry.groups().filter(g => g.group === 'education');
      expect(matches).toHaveLength(1);
    });

    test('education exposes exactly 17 view/edit permission pairs', () => {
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
      for (const permission of expected) {
        expect(registered).toContain(permission);
        expect(registry.isKnown(permission)).toBe(true);
        expect(registry.isEnforceable(permission)).toBe(true);
      }
    });

    test('only privileged roles carry education permissions by default', () => {
      for (const role of ['Owner', 'Admin']) {
        const baseline = registry.getRoleBaseline(role);
        for (const permission of expected) {
          expect(baseline).toContain(permission);
        }
      }
    });

    test('Manager, BranchManager, Cashier, Technician, WarehouseSales, Viewer, Sales, Support, Sudo do NOT inherit education permissions', () => {
      const noEduRoles = ['Manager', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Viewer', 'Sales', 'Support', 'Sudo'];
      for (const role of noEduRoles) {
        const baseline = registry.getRoleBaseline(role);
        expect(baseline.filter(p => p.startsWith('education.'))).toEqual([]);
      }
    });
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
=======
  test('all 34 education permission names are registered and enforceable', () => {
    const expected = [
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
    const registered = registry.groups().flatMap(g => g.permissions);
    for (const permission of expected) {
      expect(registered).toContain(permission);
      expect(registry.isKnown(permission)).toBe(true);
      expect(registry.isEnforceable(permission)).toBe(true);
    }
  });

  test('only privileged roles carry education permissions by default', () => {
    for (const role of ['Owner', 'Admin']) {
      const baseline = registry.getRoleBaseline(role);
      for (const permission of expected) {
        expect(baseline).toContain(permission);
      }
    }
  });

  test('no operator or unknown role inherits education permissions', () => {
    for (const role of ['Manager', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Viewer', 'Sales', 'Support', 'Sudo', 'Teacher', 'Student', 'CenterOwner']) {
      const baseline = registry.getRoleBaseline(role);
      expect(baseline.filter(p => p.startsWith('education.'))).toEqual([]);
    }
  });

  test('knownRoles covers all canonical and legacy roles including education', () => {
    const known = registry.knownRoles();
    for (const role of ['Owner', 'Admin', 'CenterOwner', 'Manager', 'Teacher', 'BranchManager', 'Cashier', 'Technician', 'WarehouseSales', 'Sales', 'Student', 'Support', 'Viewer', 'Sales', 'Support', 'Sudo']) {
      expect(known).toContain(role);
    }
>>>>>>> ff51e14 (sync feature branch with origin/main)
  });
});
