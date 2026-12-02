/* OmniStore Route-by-Role — client-side role-based routing hints.
   Server-side enforcement remains authoritative; this module only
   guides the UI to the correct entry point after login. */

(function () {
  'use strict';

  window.OmniRouteByRole = window.OmniRouteByRole || {};

  // Map of platform role → default landing page.
  const LANDING_BY_ROLE = {
    MASTER_OWNER: 'master-control-center.html',
    PLATFORM_ADMIN: 'master-control-center.html',
    OWNER: 'owner-workspace.html',
    ADMIN: 'admin-workspace.html',
    MANAGER: 'manager-workspace.html',
    BRANCH_MANAGER: 'branch-manager-workspace.html',
    EMPLOYEE: 'employee-workspace.html',
    VIEWER: 'platform.html'
  };

  // Roles that should NOT see Master Control Center services.
  window.OmniRouteByRole.isMasterRole = function (platformRole) {
    return platformRole === 'MASTER_OWNER' || platformRole === 'PLATFORM_ADMIN';
  };

  // Roles that are tenant-scoped company users.
  window.OmniRouteByRole.isTenantRole = function (platformRole) {
    return ['OWNER', 'ADMIN', 'MANAGER', 'BRANCH_MANAGER', 'EMPLOYEE', 'VIEWER'].includes(platformRole);
  };

  // Resolve the landing page for a role. Falls back to platform.html.
  window.OmniRouteByRole.landingPage = function (platformRole) {
    return LANDING_BY_ROLE[platformRole] || 'platform.html';
  };

  // Returns the set of visible service scopes for a role.
  // Master roles see master + tenant + internal (admin only).
  // Tenant roles see tenant only.
  window.OmniRouteByRole.visibleScopes = function (platformRole) {
    if (platformRole === 'MASTER_OWNER') return ['master', 'tenant', 'internal'];
    if (platformRole === 'PLATFORM_ADMIN') return ['master', 'tenant', 'internal'];
    if (window.OmniRouteByRole.isTenantRole(platformRole)) return ['tenant'];
    return [];
  };

})();
