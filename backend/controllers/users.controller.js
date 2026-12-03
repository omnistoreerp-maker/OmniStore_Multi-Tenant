const usersService = require('../services/users.service');
const { success, error } = require('../utils/apiResponse');
const logger = require('../utils/logger');
const auditService = require('../services/audit.service');
const { validatePassword } = require('../utils/passwordPolicy');
const { trustedTenantId } = require('../middleware/authorize');
const authorization = require('../services/authorization.service');
const registry = require('../permissions/registry');
const CompanyService = require('../services/company.service');
const tenantMembership = require('../services/tenantMembership.service');
const tenantRole = require('../services/tenantRole.service');
const config = require('../config');

// Phase: company-scoped user management — authenticated READ access to the
// user directory requires `users.view` (Owner/Admin/Manager). Unauthenticated
// requests keep the historical legacy view exactly as before (backward
// compatible; the userDto suite exercises it). Permission is checked against
// the trusted tenant so it can never be bypassed with a forged tenant header.
function _requireReadPermission(req, res) {
  if (!req.user) return true;
  const tenantId = trustedTenantId(req);
  if (authorization.hasPermission(req.user, 'users.view', tenantId)) return true;
  error(res, 'Insufficient permission', 403, { code: 'PERMISSION_DENIED' });
  return false;
}

function list(req, res) {
  try {
    if (!_requireReadPermission(req, res)) return;
    const scope = _readTenantScope(req);
    const result = usersService.list(req.query, scope);
    result.users = result.users.map(usersService.sanitizeUser);
    success(res, result, 'Users retrieved');
  } catch (err) {
    logger.error('users.list error:', err.message);
    error(res, 'Failed to retrieve users', 500);
  }
}

function getById(req, res) {
  try {
    if (!_requireReadPermission(req, res)) return;
    const user = usersService.getById(req.params.id);
    if (!user) return error(res, 'User not found', 404);
    // Phase G — trusted-tenant read scope: a record bound to another tenant is
    // indistinguishable from missing (no existence leak).
    const scope = _readTenantScope(req);
    if (scope !== undefined && scope !== null && !isTargetInTenant(user, scope)) {
      return error(res, 'User not found', 404);
    }
    success(res, usersService.sanitizeUser(user), 'User retrieved');
  } catch (err) {
    logger.error('users.getById error:', err.message);
    error(res, 'Failed to retrieve user', 500);
  }
}

function getStats(req, res) {
  try {
    if (!_requireReadPermission(req, res)) return;
    const scope = _readTenantScope(req);
    const result = usersService.stats(scope);
    success(res, result, 'User stats retrieved');
  } catch (err) {
    logger.error('users.stats error:', err.message);
    error(res, 'Failed to retrieve user stats', 500);
  }
}

// Phase G — a READ surface is tenant-scoped ONLY when the request carries an
// authenticated trusted tenant (never client-supplied). Legacy/unauthenticated
// requests keep the global view exactly as before.
function _readTenantScope(req) {
  if (!req.user) return undefined;
  const tenantId = trustedTenantId(req);
  return tenantId === undefined || tenantId === null ? undefined : tenantId;
}

function _collectTenantClaims(body) {
  const claimed = [];
  if (body.tenantId !== undefined && body.tenantId !== null) claimed.push(body.tenantId);
  if (Array.isArray(body.tenantIds)) claimed.push(...body.tenantIds);
  else if (body.tenantIds !== undefined && body.tenantIds !== null) claimed.push(body.tenantIds);
  if (body.tenantRoles && typeof body.tenantRoles === 'object' && !Array.isArray(body.tenantRoles)) {
    claimed.push(...Object.keys(body.tenantRoles));
  }
  return claimed;
}

function create(req, res) {
  try {
    const tenantId = trustedTenantId(req);

    // Tenant mode — creating a user inside the current company. The server
    // binds the new user to the TRUSTED tenant (never a client-chosen one),
    // validates the role and branch, and records USER_CREATED.
    if (tenantId !== undefined && tenantId !== null) {
      return createTenantScoped(req, res, String(tenantId));
    }

    // Legacy / unauthenticated — exactly the historical behavior, unchanged.
    if (req.user && _collectTenantClaims(req.body || {}).length > 0) {
      return error(res, 'Tenant membership must be assigned by the platform company route', 403, { code: 'PERMISSION_DENIED' });
    }

    const result = usersService.create(req.body);
    if (result.error) return error(res, result.error, 400);
    success(res, usersService.sanitizeUser(result.user), 'User created', 201);
  } catch (err) {
    logger.error('users.create error:', err.message);
    error(res, 'Failed to create user', 500);
  }
}

// Company-scoped user creation. The signed JWT tenantId / tenantContext is the
// ONLY authority for the tenant; the client can never choose the company the
// user is created in. Enforces: authentication, cross-tenant POST protection,
// role-assignment rank, branch membership, and secret-free audit.
function createTenantScoped(req, res, tenantId) {
  if (!req.user) return error(res, 'Authentication required', 401);

  const body = req.body || {};
  const role = String(body.role || 'Cashier');
  const branchId = body.branchId === undefined || body.branchId === null ? undefined : String(body.branchId);

  // 0. ERP role allowlist: only canonical ERP roles may be assigned through
  //    the user management surface. Education workspace roles (Teacher,
  //    Student, CenterOwner) and any unknown value are rejected even for
  //    Owner/Admin. This check runs before canManageRole() and before any
  //    tenantRoles/role write.
  if (!registry.isERPRole(role)) {
    return error(res, 'Invalid role for ERP assignment', 400, { code: 'INVALID_ERP_ROLE' });
  }

  // 1. Cross-tenant POST protection: any client-supplied tenant identity must
  //    agree with the trusted tenant. A foreign tenantId/tenantIds/tenantRoles
  //    is rejected outright — membership is bound server-side only.
  const claimed = [];
  if (body.tenantId !== undefined && body.tenantId !== null) claimed.push(body.tenantId);
  if (Array.isArray(body.tenantIds)) claimed.push(...body.tenantIds);
  else if (body.tenantIds !== undefined && body.tenantIds !== null) claimed.push(body.tenantIds);
  if (body.tenantRoles && typeof body.tenantRoles === 'object' && !Array.isArray(body.tenantRoles)) {
    claimed.push(...Object.keys(body.tenantRoles));
  }
  for (const c of claimed) {
    if (c != null && String(c) !== tenantId) {
      return error(res, 'Cannot create a user outside the current tenant', 403, { code: 'PERMISSION_DENIED' });
    }
  }

  // 2. The actor needs the users.create permission in this tenant
  //    (Owner/Admin bypass via hasPermission), then role assignment must be
  //    rank-permitted (a Manager can never create an equal-or-higher role).
  if (!authorization.hasPermission(req.user, 'users.create', tenantId)) {
    return error(res, 'Insufficient permission to create users', 403, { code: 'PERMISSION_DENIED' });
  }
  if (!authorization.canManageRole(req.user, role, tenantId)) {
    return error(res, 'Insufficient permission to assign this role', 403, { code: 'PERMISSION_DENIED' });
  }

  // 3. Branch (when provided) must belong to the current company — never to
  //    another company.
  if (branchId && branchId !== '') {
    const company = CompanyService.getCompany(tenantId);
    const branches = (company && Array.isArray(company.branches)) ? company.branches : [];
    const valid = branches.some(b => b && (String(b.id || '') === branchId || String(b.code || '') === branchId));
    if (!valid) {
      return error(res, 'Branch does not belong to the current company', 400, { code: 'INVALID_BRANCH' });
    }
  }

  // 4. Server-authoritative payload: strip any client tenant claims and stamp
  //    the trusted tenant's membership + role onto the record.
  const payload = { ...body };
  delete payload.tenantId;
  payload.tenantIds = [tenantId];
  payload.tenantRoles = { ...(body.tenantRoles && typeof body.tenantRoles === 'object' ? body.tenantRoles : {}), [tenantId]: role };
  if (branchId) payload.branchId = branchId;

  const result = usersService.create(payload);
  if (result.error) {
    const status = /^Duplicate /.test(result.error) ? 409 : 400;
    return error(res, result.error, status);
  }

  try {
    auditService.record({
      method: 'POST',
      path: '/api/v1/users',
      statusCode: 201,
      userId: req.user.id,
      action: 'USER_CREATED',
      resource: 'user',
      resourceId: result.user.id,
      changes: { tenantId, role, branchId: branchId || null, targetUsername: result.user.username }
    });
  } catch (err) {
    logger.error('users.create audit error:', err.message);
  }

  success(res, usersService.sanitizeUser(result.user), 'User created', 201);
}

function _canonicalTenantIds(value) {
  if (value === undefined || value === null) return '';
  const items = Array.isArray(value) ? value : [value];
  return items.map((v) => String(v).trim()).filter(Boolean).sort().join(',');
}

function _canonicalTenantRoles(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  return Object.keys(value)
    .map((k) => String(k).trim() + ':' + String(value[k]).trim())
    .filter((p) => p !== ':')
    .sort()
    .join(',');
}

function _tenantScopeChanged(target, payload) {
  if (payload.tenantIds !== undefined) {
    const before = _canonicalTenantIds(target.tenantIds);
    const after = _canonicalTenantIds(config.tenantUserMembershipEnabled ? tenantMembership.normalize(payload.tenantIds) : payload.tenantIds);
    if (before !== after) return true;
  }
  if (payload.tenantRoles !== undefined) {
    const before = _canonicalTenantRoles(target.tenantRoles);
    const after = _canonicalTenantRoles(config.tenantRolesEnabled ? tenantRole.normalize(payload.tenantRoles) : payload.tenantRoles);
    if (before !== after) return true;
  }
  return false;
}

// Generic user update protection.
//
// `PUT /users/:id` accepts a free-form profile payload. Identity bindings and
// session state must never be writable through it:
//   - oauth/oauthProvider are bound only by /auth/link/google after a verified
//     provider token, so a users.edit holder cannot forge or duplicate a
//     Google subject through this route;
//   - tenantId is owned by provisioning, not by user edits;
//   - tokenVersion is only bumped by the password/MFA/tenant-revocation flows
//     that revoke sessions (main's _tenantScopeChanged handling is preserved).
// Administrative fields stay editable, but only through the existing
// authorization model: tenant mode keeps canManageUser/canManageRole; legacy
// mode requires a global Owner/Admin so a Manager with users.edit cannot
// escalate their own role or rewrite membership/permissions.
const NON_EDITABLE_USER_FIELDS = ['oauth', 'oauthProvider', 'tenantId', 'tokenVersion', 'tenantPermissions'];
// Administration surfaces: users.edit is NOT users.permissions.grant. Only an
// Owner/Admin may touch these through PUT; everyone else must use the dedicated
// /users/:id/permissions endpoint (which enforces canGrantPermission,
// self-modification refusal and last-Owner protection).
const PRIVILEGED_ONLY_USER_FIELDS = ['permissions', 'tenantIds', 'tenantRoles'];
// Legacy (no tenant context) role changes stay Owner/Admin-only. In tenant mode
// role changes keep main's canManageRole path (Managers may assign lower roles).
const LEGACY_ADMIN_ONLY_USER_FIELDS = ['role'];

function _changedAnyField(body, target, fields) {
  return fields.some((field) => {
    if (body[field] === undefined) return false;
    try {
      return JSON.stringify(body[field]) !== JSON.stringify(target[field]);
    } catch (_) {
      return true;
    }
  });
}

function update(req, res) {
  try {
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);

    // Phase G — write (update/delete/role) surface: in tenant mode the actor
    // must be privileged OR hold users.edit for the target's tenant, and the
    // target must actually belong to that tenant (cross-tenant + vertical
    // escalation closure). Mirrors the Phase E sub-resource endpoints.
    if (tenantId && req.user && !authorization.canManageUser(req.user, target, tenantId)) {
      return error(res, 'Insufficient permission to modify this user', 403, { code: 'PERMISSION_DENIED' });
    }

    // ERP role allowlist: reject non-ERP roles (Teacher, Student,
    // CenterOwner, unknown) before any rank or permission check.
    // Applies to both legacy mode (no tenant) and tenant-scoped role changes.
    if (req.body && req.body.role !== undefined && req.body.role !== target.role) {
      if (!registry.isERPRole(req.body.role)) {
        return error(res, 'Invalid role for ERP assignment', 400, { code: 'INVALID_ERP_ROLE' });
      }
    }

    if (tenantId && req.body && req.body.role !== undefined && req.body.role !== target.role) {
      const targetRole = authorization.resolveEffectiveRole(target, tenantId);
      if (targetRole === 'Owner') {
        const allUsers = usersService.list().users;
        const tenantUsers = allUsers.filter(u => isTargetInTenant(u, tenantId));
        const owners = tenantUsers.filter(u => authorization.resolveEffectiveRole(u, tenantId) === 'Owner');
        if (owners.length <= 1) {
          return error(res, 'Cannot change role of the last Owner in the tenant', 409, { code: 'LAST_OWNER_PROTECTION' });
        }
      }
      if (!authorization.canManageRole(req.user, req.body.role, tenantId)) {
        return error(res, 'Insufficient permission to assign this role', 403, { code: 'PERMISSION_DENIED' });
      }
    }

    // Phase: company-scoped user management — a role change on a user that has
    // an explicit per-tenant role must also update that tenant's entry, or the
    // change would be a silent no-op (effective role resolves from tenantRoles).
    // Legacy users WITHOUT a per-tenant role keep the historical global-role
    // update exactly as before (record shape untouched).
    // Block identity/session fields entirely and gate administrative changes
    // to authorized actors (see NON_EDITABLE_USER_FIELDS above). Fields are
    // stripped rather than rejected so a client that round-trips a full user
    // object keeps working without being able to write them.
    const body = (req.body && typeof req.body === 'object') ? req.body : {};
    if (req.user) {
      // Effective role of the ACTOR in this request's tenant (the authorize
      // middleware sets it when tenant roles resolve); falls back to the
      // signed global role. A user whose global role is Manager but whose
      // tenant role is Owner therefore still administers their tenant.
      const actorRole = tenantId
        ? String(req.user.effectiveRole || authorization.resolveEffectiveRole(req.user, tenantId) || '')
        : String(req.user.role || '');
      const privilegedActor = actorRole === 'Owner' || actorRole === 'Admin';

      if (!privilegedActor && _changedAnyField(body, target, PRIVILEGED_ONLY_USER_FIELDS)) {
        return error(res, 'Insufficient permission to modify permissions or tenant membership', 403, { code: 'PERMISSION_DENIED' });
      }

      if (!tenantId && !privilegedActor && _changedAnyField(body, target, LEGACY_ADMIN_ONLY_USER_FIELDS)) {
        return error(res, 'Insufficient permission to modify roles, membership or permissions', 403, { code: 'PERMISSION_DENIED' });
      }
    }

    const updatePayload = { ...body };
    for (const field of NON_EDITABLE_USER_FIELDS) delete updatePayload[field];
    if (tenantId && req.body && req.body.role !== undefined && req.body.role !== target.role) {
      // Tenant-scoped role change: never write the global role field.
      // Always set/overwrite the per-tenant role entry for this tenant only.
      // Legacy users (no tenantRoles) get their first tenant-scoped entry here;
      // their global role is preserved as the fallback for other tenants.
      delete updatePayload.role;
      const existing = (target.tenantRoles && typeof target.tenantRoles === 'object') ? { ...target.tenantRoles } : {};
      updatePayload.tenantRoles = { ...existing, [tenantId]: req.body.role };
    }

    const scopeRevoked = _tenantScopeChanged(target, updatePayload);
    const result = usersService.update(targetId, updatePayload, tenantId);
    if (result.error === 'User not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 400);

    // Tenant membership/role revocation must invalidate existing sessions: a
    // genuine tenantIds/tenantRoles change bumps tokenVersion so outstanding
    // access/refresh tokens fail closed. Omitted fields are never treated as
    // removals, and identical values do not bump.
    if (scopeRevoked) {
      const bump = usersService.bumpTokenVersion(targetId);
      if (bump.error) return error(res, bump.error, 400);
    }

    if (tenantId && req.body && req.body.role !== undefined && req.body.role !== target.role) {
      try {
        const beforeEffective = authorization.resolveEffectiveRole(target, tenantId);
        auditService.record({
          method: 'PUT',
          path: '/api/v1/users/' + targetId,
          statusCode: 200,
          userId: req.user.id,
          action: 'USER_ROLE_CHANGED',
          resource: 'user',
          resourceId: targetId,
          tenantId,
          changes: { before: { role: beforeEffective }, after: { role: req.body.role } }
        });
      } catch (err) {
        logger.error('users.update audit error:', err.message);
      }
    }

    success(res, usersService.sanitizeUser(result.user), 'User updated');
  } catch (err) {
    logger.error('users.update error:', err.message);
    error(res, 'Failed to update user', 500);
  }
}

function remove(req, res) {
  try {
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);

    // Phase G — tenant-mode write gate (see update): reject cross-tenant and
    // vertical-escalation deletes before any ownership check runs.
    if (tenantId && req.user && !authorization.canManageUser(req.user, target, tenantId)) {
      return error(res, 'Insufficient permission to delete this user', 403, { code: 'PERMISSION_DENIED' });
    }

    if (tenantId) {
      const targetRole = authorization.resolveEffectiveRole(target, tenantId);
      if (targetRole === 'Owner') {
        const allUsers = usersService.list().users;
        const tenantUsers = allUsers.filter(u => isTargetInTenant(u, tenantId));
        const owners = tenantUsers.filter(u => authorization.resolveEffectiveRole(u, tenantId) === 'Owner');
        if (owners.length <= 1) {
          return error(res, 'Cannot delete the last Owner in the tenant', 409, { code: 'LAST_OWNER_PROTECTION' });
        }
      }
    }

    const result = usersService.delete(targetId);
    if (result.error === 'User not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 500);
    success(res, null, 'User deleted');
  } catch (err) {
    logger.error('users.remove error:', err.message);
    error(res, 'Failed to delete user', 500);
  }
}

// Does the TARGET user actually belong to the trusted tenant? Unbound targets
// live in the shared legacy space and stay reachable. Tenant membership derives
// from the stored record (tenantIds / tenantRoles) only.
function isTargetInTenant(target, tenantId) {
  if (tenantId === undefined || tenantId === null) return true;
  const tenants = new Set();
  if (target && Array.isArray(target.tenantIds)) {
    for (const t of target.tenantIds) if (t != null) tenants.add(String(t));
  }
  if (target && target.tenantRoles && typeof target.tenantRoles === 'object') {
    for (const t of Object.keys(target.tenantRoles)) tenants.add(String(t));
  }
  if (tenants.size === 0) return true;
  return tenants.has(String(tenantId));
}

// Phase D — admin password reset. Requires `users.password.reset`. The target
// must (a) exist, (b) not be the caller themselves (self-service uses
// change-password), and (c) belong to the trusted tenant when tenant features
// are active. On success the password is updated, tokenVersion bumped, and a
// USER_PASSWORD_RESET audit event recorded without the new password.
function resetPassword(req, res) {
  try {
    if (!req.user) return error(res, 'Authentication required', 401);
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);
    if (String(targetId) === String(req.user.id)) {
      return error(res, 'Self-reset is not allowed; use change-password for your own account', 400);
    }

    const { newPassword } = req.body || {};
    if (newPassword === undefined || newPassword === null) {
      return error(res, 'newPassword is required', 400);
    }

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);
    if (!isTargetInTenant(target, tenantId)) {
      return error(res, 'Target user is outside the current tenant', 403, { code: 'PERMISSION_DENIED' });
    }

    const policy = validatePassword(newPassword);
    if (!policy.valid) {
      return error(res, 'Password does not meet policy requirements: ' + policy.errors.join('; '), 400, { code: 'PASSWORD_POLICY_VIOLATION' });
    }

    const updated = usersService.update(targetId, { password: newPassword });
    if (updated.error === 'User not found') return error(res, updated.error, 404);
    if (updated.error) return error(res, updated.error, 400);

    const bump = usersService.bumpTokenVersion(targetId);
    if (bump.error) return error(res, bump.error, 400);

    try {
      auditService.record({
        method: 'POST',
        path: '/api/v1/users/' + targetId + '/reset-password',
        statusCode: 200,
        userId: req.user.id,
        action: 'USER_PASSWORD_RESET',
        resource: 'user',
        resourceId: targetId,
        changes: { before: {}, after: { tokenVersion: bump.tokenVersion, passwordRedacted: true } }
      });
    } catch (err) {
      logger.error('users.resetPassword audit error:', err.message);
    }

    return success(res, null, 'Password reset successfully');
  } catch (err) {
    logger.error('users.resetPassword error:', err.message);
    error(res, 'Failed to reset password', 500);
  }
}

function getPermissions(req, res) {
  try {
    if (!req.user) return error(res, 'Authentication required', 401);
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);

    if (!isTargetInTenant(target, tenantId)) {
      return error(res, 'Target user is outside the current tenant', 403, { code: 'PERMISSION_DENIED' });
    }

    const effectiveRole = authorization.resolveEffectiveRole(target, tenantId);
    const baseline = registry.getRoleBaseline(effectiveRole);
    const effective = authorization.getEffectivePermissions(target, tenantId);
    const overrides = target.tenantPermissions && target.tenantPermissions[tenantId] ? target.tenantPermissions[tenantId] : {};

    const permissionGroups = registry.groups().map(g => ({
      group: g.group,
      permissions: g.permissions.map(p => ({
        name: p,
        baseline: baseline.includes(p),
        effective: effective.includes(p),
        overridden: overrides.hasOwnProperty(p) ? overrides[p] : undefined
      }))
    }));

    success(res, {
      tenantId,
      targetUser: { id: target.id, username: target.username, role: effectiveRole },
      permissionGroups,
      effective,
      overrides
    }, 'Permissions retrieved');
  } catch (err) {
    logger.error('users.getPermissions error:', err.message);
    error(res, 'Failed to retrieve permissions', 500);
  }
}

function updatePermissions(req, res) {
  try {
    if (!req.user) return error(res, 'Authentication required', 401);
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);
    if (String(targetId) === String(req.user.id)) {
      return error(res, 'Self-permission modification is not allowed', 403, { code: 'PERMISSION_DENIED' });
    }

    const { overrides } = req.body || {};
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
      return error(res, 'overrides must be an object mapping permission to boolean', 400);
    }

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);

    if (!isTargetInTenant(target, tenantId)) {
      return error(res, 'Target user is outside the current tenant', 403, { code: 'PERMISSION_DENIED' });
    }

    if (!authorization.canManageUser(req.user, target, tenantId)) {
      return error(res, 'Insufficient permission to manage this user', 403, { code: 'PERMISSION_DENIED' });
    }

    const actorEffectiveRole = authorization.resolveEffectiveRole(req.user, tenantId);
    const targetEffectiveRole = authorization.resolveEffectiveRole(target, tenantId);

    if (authorization.isPrivilegedRole(targetEffectiveRole)) {
      // Only an Owner may manage Owners; Admin/Manager never touch Owner.
      if (targetEffectiveRole === 'Owner' && actorEffectiveRole !== 'Owner') {
        return error(res, 'Only an Owner may modify permissions of an Owner', 403, { code: 'PERMISSION_DENIED' });
      }
      // Last-Owner protection: the sole Owner's permission set is immutable.
      if (targetEffectiveRole === 'Owner') {
        const allUsers = usersService.list().users;
        const tenantUsers = allUsers.filter(u => isTargetInTenant(u, tenantId));
        const owners = tenantUsers.filter(u => authorization.resolveEffectiveRole(u, tenantId) === 'Owner');
        if (owners.length <= 1) {
          return error(res, 'Cannot modify the permission set of the last Owner in the tenant', 409, { code: 'LAST_OWNER_PROTECTION' });
        }
      }
    }

    const { clean, errors } = authorization.validatePermissionMap(overrides);
    if (errors.length) {
      return error(res, errors.join('; '), 400);
    }

    for (const perm of Object.keys(clean)) {
      if (!authorization.canGrantPermission(req.user, perm, tenantId)) {
        return error(res, 'Insufficient permission to grant: ' + perm, 403, { code: 'PERMISSION_DENIED' });
      }
    }

    const mergedOverrides = { ...(target.tenantPermissions && target.tenantPermissions[tenantId] ? target.tenantPermissions[tenantId] : {}), ...clean };
    const updated = usersService.update(targetId, { tenantPermissions: { ...target.tenantPermissions, [tenantId]: mergedOverrides } });
    if (updated.error) return error(res, updated.error, 400);

    try {
      auditService.record({
        method: 'PUT',
        path: '/api/v1/users/' + targetId + '/permissions',
        statusCode: 200,
        userId: req.user.id,
        action: 'USER_PERMISSIONS_CHANGED',
        resource: 'user',
        resourceId: targetId,
        changes: { before: { overrides: target.tenantPermissions && target.tenantPermissions[tenantId] ? target.tenantPermissions[tenantId] : {} }, after: { overrides: clean } }
      });
    } catch (err) {
      logger.error('users.updatePermissions audit error:', err.message);
    }

    success(res, usersService.sanitizeUser(updated.user), 'Permissions updated');
  } catch (err) {
    logger.error('users.updatePermissions error:', err.message);
    error(res, 'Failed to update permissions', 500);
  }
}

function disableUser(req, res) {
  try {
    if (!req.user) return error(res, 'Authentication required', 401);
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);
    if (String(targetId) === String(req.user.id)) {
      return error(res, 'Self-disable is not allowed', 403, { code: 'PERMISSION_DENIED' });
    }

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);

    if (!isTargetInTenant(target, tenantId)) {
      return error(res, 'Target user is outside the current tenant', 403, { code: 'PERMISSION_DENIED' });
    }

    if (!authorization.canManageUser(req.user, target, tenantId)) {
      return error(res, 'Insufficient permission to disable this user', 403, { code: 'PERMISSION_DENIED' });
    }

    const actorEffectiveRole = authorization.resolveEffectiveRole(req.user, tenantId);
    const targetRole = authorization.resolveEffectiveRole(target, tenantId);
    if (targetRole === 'Owner') {
      // Only an Owner may disable an Owner (vertical escalation guard).
      if (actorEffectiveRole !== 'Owner') {
        return error(res, 'Only an Owner may disable an Owner', 403, { code: 'PERMISSION_DENIED' });
      }
      const allUsers = usersService.list().users;
      const tenantUsers = allUsers.filter(u => isTargetInTenant(u, tenantId));
      const owners = tenantUsers.filter(u => authorization.resolveEffectiveRole(u, tenantId) === 'Owner');
      if (owners.length <= 1) {
        return error(res, 'Cannot disable the last Owner in the tenant', 409, { code: 'LAST_OWNER_PROTECTION' });
      }
    }

    if (target.status === 'disabled') {
      return success(res, usersService.sanitizeUser(target), 'User already disabled');
    }

    const updated = usersService.update(targetId, { status: 'disabled' });
    if (updated.error) return error(res, updated.error, 400);

    const bump = usersService.bumpTokenVersion(targetId);
    if (bump.error) return error(res, bump.error, 400);

    try {
      auditService.record({
        method: 'POST',
        path: '/api/v1/users/' + targetId + '/disable',
        statusCode: 200,
        userId: req.user.id,
        action: 'USER_DISABLED',
        resource: 'user',
        resourceId: targetId,
        changes: { before: { status: target.status }, after: { status: 'disabled', tokenVersion: bump.tokenVersion } }
      });
    } catch (err) {
      logger.error('users.disableUser audit error:', err.message);
    }

    success(res, usersService.sanitizeUser(updated.user), 'User disabled');
  } catch (err) {
    logger.error('users.disableUser error:', err.message);
    error(res, 'Failed to disable user', 500);
  }
}

function enableUser(req, res) {
  try {
    if (!req.user) return error(res, 'Authentication required', 401);
    const targetId = String(req.params.id || '');
    if (!targetId) return error(res, 'Missing user id', 400);

    const target = usersService.getById(targetId);
    if (!target) return error(res, 'User not found', 404);

    const tenantId = trustedTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);

    if (!isTargetInTenant(target, tenantId)) {
      return error(res, 'Target user is outside the current tenant', 403, { code: 'PERMISSION_DENIED' });
    }

    if (!authorization.canManageUser(req.user, target, tenantId)) {
      return error(res, 'Insufficient permission to enable this user', 403, { code: 'PERMISSION_DENIED' });
    }

    const actorEffectiveRole = authorization.resolveEffectiveRole(req.user, tenantId);
    const targetRole = authorization.resolveEffectiveRole(target, tenantId);
    if (targetRole === 'Owner' && actorEffectiveRole !== 'Owner') {
      return error(res, 'Only an Owner may enable an Owner', 403, { code: 'PERMISSION_DENIED' });
    }

    if (target.status !== 'disabled') {
      return success(res, usersService.sanitizeUser(target), 'User already active');
    }

    const updated = usersService.update(targetId, { status: 'active' });
    if (updated.error) return error(res, updated.error, 400);

    try {
      auditService.record({
        method: 'POST',
        path: '/api/v1/users/' + targetId + '/enable',
        statusCode: 200,
        userId: req.user.id,
        action: 'USER_ENABLED',
        resource: 'user',
        resourceId: targetId,
        changes: { before: { status: 'disabled' }, after: { status: 'active' } }
      });
    } catch (err) {
      logger.error('users.enableUser audit error:', err.message);
    }

    success(res, usersService.sanitizeUser(updated.user), 'User enabled');
  } catch (err) {
    logger.error('users.enableUser error:', err.message);
    error(res, 'Failed to enable user', 500);
  }
}

module.exports = { list, getById, getStats, create, update, remove, resetPassword, getPermissions, updatePermissions, disableUser, enableUser };
