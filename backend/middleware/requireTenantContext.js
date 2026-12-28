'use strict';

// requireTenantContext - fail-closed guard for authenticated STAFF requests that
// carry no tenant (issue #147).
//
// Problem: a staff token without a bound tenant (login without selecting a
// company, or a pre-tenant legacy token) reaches the business routes with no
// tenant context, and the repositories then return UNFILTERED data for every
// company.
//
// ENABLE_TENANT_REQUIRE_CONTEXT (default off = no behaviour change):
//   report  -> never blocks; logs each request that WOULD be refused, so the
//              owner can see exactly what enforcing would affect.
//   true / enforce -> refuses such requests with 403 TENANT_CONTEXT_REQUIRED.
//
// Only active when ENABLE_MULTI_COMPANY_LOGIN is on (single-company installs
// never carry a tenant, so enforcing there would lock everyone out).
//
// Never applies to: anonymous/public requests (other mechanisms), tokens that
// carry a tenant, active platform operators (MASTER_OWNER / PLATFORM_ADMIN),
// and platform/identity/public route families (EXEMPT_PREFIXES).

const config = require('../config');
const tenantStore = require('./tenantStore');
const tenantMembership = require('../services/tenantMembership.service');
const { error: apiError } = require('../utils/apiResponse');

const EXEMPT_PREFIXES = [
  '/auth', '/platform', '/platform-public', '/platform-integration',
  '/companies', '/companies-public', '/market', '/customer',
  '/health', '/liveness', '/ready', '/permissions', '/metrics',
  '/errors', '/update', '/internal'
];

function isExempt(pathname) {
  const p = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  return EXEMPT_PREFIXES.some(prefix => p === prefix || p.startsWith(prefix + '/'));
}

function requireTenantContext(req, res, next) {
  const mode = config.tenantRequireContext;
  if (mode === 'off' || !config.multiCompanyLoginEnabled) return next();
  if (!req.user) return next();                       // anonymous: not this guard's job
  const tenant = tenantStore.get();
  if (tenant && tenant.tenantId) return next();       // tenant bound: normal path
  if (isExempt(req.path)) return next();
  if (tenantMembership.isPlatformOperator(req.user)) return next();

  if (mode === 'report') {
    console.warn('[tenant-context] WOULD REFUSE (report mode): user=%s %s %s', req.user.username || req.user.id, req.method, req.path);
    return next();
  }
  return apiError(res, 'Tenant context required: sign in to a company first', 403, { code: 'TENANT_CONTEXT_REQUIRED' });
}

module.exports = requireTenantContext;
module.exports.isExempt = isExempt;
module.exports.EXEMPT_PREFIXES = EXEMPT_PREFIXES;
