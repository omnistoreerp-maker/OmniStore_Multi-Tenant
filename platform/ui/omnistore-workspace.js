/* OmniStore Workspace JS — shared helpers for My Services and role-based pages. */

(function () {
  'use strict';

  window.OmniWorkspace = window.OmniWorkspace || {};

  // Resolve the post-login destination based on platform role.
  // Mirrors the server-authoritative /platform/me probe; client-side only
  // as a hint — every route re-checks server-side.
  window.OmniWorkspace.resolvePostLoginTarget = function (platformRole) {
    const targets = {
      MASTER_OWNER: { href: 'master-control-center.html', postLoginPage: 'platform-master' },
      PLATFORM_ADMIN: { href: 'master-control-center.html', postLoginPage: 'platform-admin' },
      OWNER: { href: 'owner-workspace.html', postLoginPage: 'owner' },
      ADMIN: { href: 'admin-workspace.html', postLoginPage: 'admin' },
      MANAGER: { href: 'manager-workspace.html', postLoginPage: 'manager' },
      BRANCH_MANAGER: { href: 'branch-manager-workspace.html', postLoginPage: 'branch-manager' },
      EMPLOYEE: { href: 'employee-workspace.html', postLoginPage: 'employee' },
      VIEWER: { href: 'platform.html', postLoginPage: 'viewer' },
      null: { href: 'platform.html', postLoginPage: null },
      undefined: { href: 'platform.html', postLoginPage: null }
    };
    return targets[platformRole] || targets[null];
  };

  // Returns true when the given role should see Master services.
  window.OmniWorkspace.isMasterRole = function (platformRole) {
    return platformRole === 'MASTER_OWNER' || platformRole === 'PLATFORM_ADMIN';
  };

  // Returns true when the given role is a tenant-scoped company user.
  window.OmniWorkspace.isTenantRole = function (platformRole) {
    return ['OWNER', 'ADMIN', 'MANAGER', 'BRANCH_MANAGER', 'EMPLOYEE', 'VIEWER'].includes(platformRole);
  };

})();
