const dotenv = require('dotenv');
const path = require('path');
dotenv.config();

const env = process.env.NODE_ENV || 'development';

// TRUST_PROXY -> Express 'trust proxy' value.
//   unset            -> 'loopback' (legacy behaviour, unchanged)
//   false|off|0|none -> false (trust nobody, use the socket address)
//   N (integer >= 1) -> trust N proxy hops
//   a,b,c            -> list of IPs / CIDRs / keywords (loopback, linklocal, uniquelocal)
// 'true' is rejected on purpose: it trusts every X-Forwarded-For hop, which lets any
// client spoof its IP and defeat the rate limiters. Invalid values fall back to the
// default and are reported as a startup warning.
function parseTrustProxy(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { value: 'loopback', warning: null };
  const v = String(raw).trim();
  const lower = v.toLowerCase();
  if (['false', 'off', 'no', 'none', '0'].includes(lower)) return { value: false, warning: null };
  if (/^\d+$/.test(v)) return { value: parseInt(v, 10), warning: null };
  if (lower === 'true') {
    return { value: 'loopback', warning: 'TRUST_PROXY=true is not allowed (it trusts every X-Forwarded-For hop and lets clients spoof their IP); falling back to loopback. Use a hop count such as 1, or a list of proxy IPs/CIDRs.' };
  }
  const parts = v.split(',').map(x => x.trim()).filter(Boolean);
  const ok = parts.length > 0 && parts.every(p => /^[0-9a-fA-F:.\/]+$/.test(p) || ['loopback', 'linklocal', 'uniquelocal'].includes(p.toLowerCase()));
  if (!ok) return { value: 'loopback', warning: 'TRUST_PROXY has an invalid value; falling back to loopback.' };
  return { value: parts.length === 1 ? parts[0] : parts, warning: null };
}
const trustProxyParsed = parseTrustProxy(process.env.TRUST_PROXY);

// Universal Google Login challenge TTL — the ONE authoritative value for
// both the signed JWT expiration and the SQLite row expiration, so the two
// can never drift apart (P6.66 L-3). Accepts an ms-style duration string
// ("5m", "90s", "1h") exactly like jsonwebtoken does.
const _DURATION_UNITS_MS = {
  ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000, y: 31557600000
};

function durationToMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value == null ? "" : value).trim().toLowerCase();
  if (!text) return null;
  let index = 0;
  while (index < text.length && (text[index] === "." || (text[index] >= "0" && text[index] <= "9"))) index++;
  if (index === 0) return null;
  const amount = Number(text.slice(0, index));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const unit = text.slice(index) || "ms";
  if (!Object.prototype.hasOwnProperty.call(_DURATION_UNITS_MS, unit)) return null;
  return Math.round(amount * _DURATION_UNITS_MS[unit]);
}

const loginChallengeTtl = process.env.LOGIN_CHALLENGE_TTL || "5m";
const loginChallengeTtlMs = durationToMs(loginChallengeTtl);
if (!loginChallengeTtlMs || loginChallengeTtlMs <= 0) {
  throw new Error(`LOGIN_CHALLENGE_TTL is not a valid duration: ${loginChallengeTtl}`);
}

// Authoritative data directory for JSON stores and the legacy revocation file.
// TOKEN_STORE_PATH may relocate the SQLite store to a dedicated volume, but the
// data directory itself stays the source of truth for file-based state.
const dataDir = process.env.DIGITRONICS_DATA_DIR
  ? path.resolve(process.env.DIGITRONICS_DATA_DIR)
  : path.join(__dirname, '..', 'data');

module.exports = {
  env,
  isProduction: env === 'production',
  // Public self-service company signup (POST /platform-public/onboarding/provision).
  // Default ON (unchanged). Set ENABLE_PUBLIC_PROVISIONING=false to close it;
  // create companies with scripts/provision-company.js instead.
  publicProvisioningEnabled: String(process.env.ENABLE_PUBLIC_PROVISIONING || '').trim().toLowerCase() !== 'false',
  trustProxy: trustProxyParsed.value,
  trustProxyWarning: trustProxyParsed.warning,
  // Fail-closed environment classification. Only 'development' and 'test' are
  // treated as unprotected; every other NODE_ENV value (staging, prod typos,
  // preview, ...) is treated as protected so a misspelled or non-standard value
  // can never silently serve the legacy open mode. NODE_ENV unset resolves to
  // 'development' above (unprotected) - set NODE_ENV explicitly on every deploy.
  isProtectedEnv: !['development', 'test'].includes(env),
  port: parseInt(process.env.PORT, 10) || 3001,
  dataDir,

  // Authoritative application version (single source of truth — read from the
  // backend package.json). Used by the in-app update rail.
  appVersion: require('../package.json').version,

  // In-app update rail (Phase C).
  update: {
    enabled: process.env.UPDATE_ENABLED !== 'false',
    manifestPath: process.env.UPDATE_MANIFEST_PATH || path.join(__dirname, '..', 'data', 'updateManifest.json'),
    checkIntervalMs: parseInt(process.env.UPDATE_CHECK_INTERVAL_MS, 10) || 21600000, // 6h default
    appRoot: path.resolve(__dirname, '..', '..')
  },

  // Authentication / JWT
  // Production requires explicit configuration: no development fallbacks.
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || (process.env.JWT_SECRET || 'dev-secret') + ':refresh',
  jwtRefreshSecretExplicit: !!process.env.JWT_REFRESH_SECRET,
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || '15m',
  jwtRefreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  // F4/F5 — refresh token TTL in milliseconds for token store expiration tracking
  jwtRefreshTtlMs: durationToMs(process.env.JWT_REFRESH_TTL || '7d'),
  loginChallengeTtl,
  loginChallengeTtlMs,
  // F5 — Token revocation store (SQLite). Must be an absolute path to a .sqlite
  // file in a writable directory. In production-like environments (env !==
  // 'development'), this MUST be explicitly set via env var. In development,
  // a default under data/ is used. The startup gate in server.js refuses to
  // boot if the directory is missing or not writable.
  tokenStorePath: process.env.TOKEN_STORE_PATH || path.join(dataDir, 'tokenStore.sqlite'),
  tokenStoreExplicit: Boolean(process.env.TOKEN_STORE_PATH),
  // Legacy JSON revocation file, migrated into SQLite at startup. Derived from
  // the configured data directory (never a hardcoded backend/data path).
  legacyRevocationPath: path.join(dataDir, 'revoked-tokens.json'),
  authRequired: process.env.AUTH_REQUIRED === 'true',

  // API security
  corsOrigins: process.env.CORS_ORIGINS || '',
  rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX, 10) || 1000,

  // Tenant payments gateway webhook (O2). When PAYMENTS_WEBHOOK_SECRET is
  // configured, POST /api/v1/payments/webhook is only accepted with a valid
  // hex HMAC-SHA256 signature of the RAW request body in the
  // x-payments-signature header. When it is NOT configured the webhook is
  // disabled entirely (403) — an unsigned payment webhook must never be able
  // to flip a transaction to paid and activate add-ons.
  paymentsWebhookSecret: process.env.PAYMENTS_WEBHOOK_SECRET || '',
  apiKeyRateLimitMax: parseInt(process.env.API_KEY_RATE_LIMIT_MAX, 10) || 500,
  bodyLimit: process.env.BODY_LIMIT || '10mb',

  // Password policy (Phase D). Every flag defaults to false so the minimum
  // length is the only rule enforced out of the box; legacy credentials and
  // existing test data are unaffected unless a site explicitly opts in.
  passwordPolicy: {
    minLength: parseInt(process.env.PASSWORD_POLICY_MIN_LENGTH, 10) || 8,
    uppercase: process.env.PASSWORD_POLICY_UPPERCASE === 'true',
    lowercase: process.env.PASSWORD_POLICY_LOWERCASE === 'true',
    number: process.env.PASSWORD_POLICY_NUMBER === 'true',
    special: process.env.PASSWORD_POLICY_SPECIAL === 'true'
  },

  // Platform / Master Control Center (Phase 33).
  // PLATFORM_ADMINS: comma-separated usernames granted MASTER_OWNER at first
  // boot of the platform store (server-authoritative; the store can be edited
  // directly for additional admins). Never derived from tenant state.
  platformAdmins: (process.env.PLATFORM_ADMINS || '').split(',').map(s => s.trim()).filter(Boolean),
  // Presence online window: a heartbeat within this many ms counts as online.
  platformOnlineTimeoutMs: parseInt(process.env.PLATFORM_ONLINE_TIMEOUT_MS, 10) || 90000,

  // Observability / integration
  metricsEnabled: process.env.METRICS_ENABLED !== 'false',
  etagEnabled: process.env.ETAG_ENABLED !== 'false',
  requestContextEnabled: process.env.ENABLE_REQUEST_CONTEXT === 'true',
  tenantResolutionEnabled: process.env.ENABLE_TENANT_RESOLUTION === 'true',
  tenantMetadataEnabled: process.env.ENABLE_TENANT_METADATA === 'true',
  tenantFilteringEnabled: process.env.ENABLE_TENANT_FILTERING === 'true',
  multiCompanyLoginEnabled: process.env.ENABLE_MULTI_COMPANY_LOGIN === 'true',
  tenantUserMembershipEnabled: process.env.ENABLE_TENANT_USER_MEMBERSHIP === 'true',
  // OPT-IN (default off). Only meaningful together with
  // ENABLE_TENANT_USER_MEMBERSHIP. When on, an account with NO tenant membership
  // is no longer allowed into any company by its global role: only active
  // platform operators (MASTER_OWNER / PLATFORM_ADMIN) may enter without a
  // membership ("break-glass"), and every such login is audited as
  // TENANT_BREAK_GLASS_LOGIN. Run scripts/list-membershipless-users.js first.
  tenantMembershipRequired: process.env.ENABLE_TENANT_MEMBERSHIP_REQUIRED === 'true',
  // OPT-IN (default 'off'). 'report' logs staff requests that carry no tenant
  // without blocking; 'true'/'enforce' refuses them (403). Requires
  // ENABLE_MULTI_COMPANY_LOGIN. See middleware/requireTenantContext.js.
  tenantRequireContext: (() => {
    const v = String(process.env.ENABLE_TENANT_REQUIRE_CONTEXT || '').trim().toLowerCase();
    if (v === 'report') return 'report';
    return (v === 'true' || v === 'enforce') ? 'enforce' : 'off';
  })(),
  tenantRolesEnabled: process.env.ENABLE_TENANT_ROLES === 'true',
  // P1 (Education completion) — a NORMAL login must establish the trusted
  // tenant claim that every tenant-scoped API (Education above all) requires,
  // or shipped settings answer `400 Tenant context required` forever. The
  // claim is resolved server-side at login (services/loginTenant.service.js)
  // and only ever bound when unambiguous, so the safe posture is ON by
  // default; ENABLE_TENANT_CARRY=false restores the legacy no-tenant behavior
  // explicitly (opt-out, never implicit).
  tenantCarryEnabled: process.env.ENABLE_TENANT_CARRY !== 'false',
  // Strict tenant mode (OPT-IN, default off = legacy behavior unchanged).
  // When on: a token bound to an unknown/inactive company is rejected (403)
  // instead of continuing without a tenant, and a login that selects an
  // unknown/inactive company is rejected instead of silently falling back to
  // the legacy default.
  tenantStrictEnabled: process.env.ENABLE_TENANT_STRICT === 'true',
  // OPT-IN (default off). Records WITHOUT a tenantId are legacy data that every
  // tenant can read. When on, a tenant only sees records stamped with its own
  // tenantId. Run scripts/assign-legacy-tenant.js FIRST, otherwise unstamped
  // records disappear for every tenant.
  tenantHideLegacyEnabled: process.env.ENABLE_TENANT_HIDE_LEGACY === 'true',
  customDomainResolutionEnabled: process.env.ENABLE_CUSTOM_DOMAIN_RESOLUTION === 'true',
  platformDomain: process.env.PLATFORM_DOMAIN || 'app.omnistoreerp.com',
  // Branch-level isolation (Phase F). OPT-IN via ENABLE_BRANCH_ISOLATION.
  // When enabled, branch-scoped users (users with a trusted `branchId`) are
  // confined to their own branch: the trusted branch is taken from the STORED
  // user record (never from client input), list reads are scoped to it, new
  // sales/purchases are server-stamped with it, and any client claim of a
  // different branch is rejected. When off, every guard is a no-op.
  branchIsolationEnabled: process.env.ENABLE_BRANCH_ISOLATION === 'true',
  tenantEntityIsolationEnabled: process.env.ENABLE_TENANT_ENTITY_ISOLATION === 'true',
  tenantSalesIsolationEnabled: process.env.ENABLE_TENANT_SALES_ISOLATION === 'true',
  tenantPurchasesIsolationEnabled: process.env.ENABLE_TENANT_PURCHASES_ISOLATION === 'true',
  tenantSuppliersIsolationEnabled: process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION === 'true',
  defaultTenantId: process.env.DEFAULT_TENANT_ID || 'default',
  webhookTimeout: parseInt(process.env.WEBHOOK_TIMEOUT, 10) || 10000,
  webhookMaxRetries: parseInt(process.env.WEBHOOK_MAX_RETRIES, 10) || 3,

  // Logging
  logFile: process.env.LOG_FILE || '',
  slowRequestMs: parseInt(process.env.SLOW_REQUEST_MS, 10) || 1000,

  supabase: {
    url: process.env.SUPABASE_URL || '',
    key: process.env.SUPABASE_KEY || ''
  }
};

// Production safety validation (Phase 37). Pure and side-effect free so it can
// be unit-tested without booting the server. Returns { fatal, warnings }.
// Development / test environments always pass (no-op).
//
// Policy:
//   - FATAL (refuse to boot): the weak development JWT secret in production.
//     No documented production flow ever uses 'dev-secret'; an attacker who
//     knows it can forge any access token.
//   - WARN (loud, non-fatal): authentication disabled or open CORS. These are
//     legitimate in two documented flows — the Koyeb bootstrap creates the
//     first Owner with AUTH_REQUIRED=false, and the single-process Windows
//     install serves same-origin with CORS_ORIGINS empty — so they must not
//     block boot, but they must never be silent.
function validateProductionConfig(cfg = module.exports) {
  const fatal = [];
  const warnings = [];
  if (!cfg.isProduction && !cfg.isProtectedEnv) return { fatal, warnings };
  if (!cfg.jwtSecret || cfg.jwtSecret === 'dev-secret') {
    fatal.push('JWT_SECRET is not set to a strong value in production (the development default is unsafe). Set JWT_SECRET before boot.');
  } else if (cfg.jwtSecret.length < 32) {
    fatal.push('JWT_SECRET is shorter than 32 characters in production. Set a strong random value before boot.');
  }
  // F3 — the refresh secret must be independently configured. In production a
  // missing, default, or access-derived refresh secret lets an attacker who
  // holds one credential mint the other. The setting name is named; the value
  // is never printed.
  if (!cfg.jwtRefreshSecret) {
    fatal.push('JWT_REFRESH_SECRET is not set in production. Configure it independently of JWT_SECRET.');
  } else if (!cfg.jwtRefreshSecretExplicit) {
    // The value was derived from JWT_SECRET at config time. In production the
    // refresh secret must be an independently provided value: an attacker who
    // compromises one credential can derive the other. The setting name is
    // named; the value is never printed.
    fatal.push('JWT_REFRESH_SECRET is derived from JWT_SECRET in production. Set an independent JWT_REFRESH_SECRET before boot.');
  } else if (cfg.jwtRefreshSecret === 'dev-secret') {
    fatal.push('JWT_REFRESH_SECRET is still the development default. Set an independent random value before boot.');
  } else if (cfg.jwtRefreshSecret === cfg.jwtSecret) {
    fatal.push('JWT_REFRESH_SECRET must differ from JWT_SECRET. Identical values let one compromised credential mint the other.');
  } else if (cfg.jwtRefreshSecret.length < 32) {
    fatal.push('JWT_REFRESH_SECRET is shorter than 32 characters in production. Set a strong random value before boot.');
  }
  // AUTH_REQUIRED must be explicitly enabled in production. The legacy open
  // mode (AUTH_REQUIRED=false) leaves every /api/v1 business route unauthenticated
  // and is only acceptable during the first Owner bootstrap — never in steady-state
  // production. Refuse to boot rather than silently serve open routes.
  if (!cfg.authRequired) {
    fatal.push('AUTH_REQUIRED must be true in production. All /api/v1 business routes require authentication. Set AUTH_REQUIRED=true before boot.');
  }
  // Tenant data isolation is opt-in per flag. A multi-company deployment that
  // enables company login but none of the data-isolation flags carries the
  // tenant identity without filtering records by it. Non-fatal (some installs
  // are single-tenant), but never silent.
  if (cfg.multiCompanyLoginEnabled) {
    const isolationOn = cfg.tenantFilteringEnabled || cfg.tenantEntityIsolationEnabled
      || cfg.tenantSalesIsolationEnabled || cfg.tenantPurchasesIsolationEnabled
      || cfg.tenantSuppliersIsolationEnabled;
    if (!isolationOn) {
      warnings.push('ENABLE_MULTI_COMPANY_LOGIN is on but no tenant data-isolation flag is enabled (ENABLE_TENANT_FILTERING / ENABLE_TENANT_ENTITY_ISOLATION / ENABLE_TENANT_SALES_ISOLATION / ENABLE_TENANT_PURCHASES_ISOLATION / ENABLE_TENANT_SUPPLIERS_ISOLATION): companies may see each other\'s records.');
    }
    if (!cfg.tenantHideLegacyEnabled) {
      warnings.push('ENABLE_TENANT_HIDE_LEGACY is off: records without a tenantId are visible to every company (run scripts/assign-legacy-tenant.js, then enable it).');
    }
    if (!cfg.tenantStrictEnabled) {
      warnings.push('ENABLE_TENANT_STRICT is off: tokens bound to an unknown or inactive company continue without a tenant (legacy fail-open).');
    }
  }
  if (!cfg.corsOrigins) {
    warnings.push('CORS_ORIGINS is empty in production: CORS is open. Set a comma-separated allowlist unless the API is served same-origin.');
  }
  // F5 — token store path must be explicit in production-like environments.
  // If it falls back to the dev default, warn (not fatal) because the gate
  // in server.js will also validate directory existence and writability.
  if (cfg.tokenStoreExplicit === false) {
    warnings.push('TOKEN_STORE_PATH not explicitly set in production; using default data/tokenStore.sqlite. Set TOKEN_STORE_PATH to a dedicated volume.');
  }
  if (cfg.trustProxyWarning) warnings.push(cfg.trustProxyWarning);
  if (cfg.tenantRequireContext && cfg.tenantRequireContext !== 'off' && !cfg.multiCompanyLoginEnabled) {
    warnings.push('ENABLE_TENANT_REQUIRE_CONTEXT has no effect without ENABLE_MULTI_COMPANY_LOGIN=true.');
  }
  if (cfg.multiCompanyLoginEnabled && cfg.tenantRequireContext === 'off') {
    warnings.push('ENABLE_TENANT_REQUIRE_CONTEXT is off: a staff token without a tenant (login without selecting a company) reads UNFILTERED data (try report first, then true).');
  }
  // Tenant membership posture (non-fatal, never silent).
  if (cfg.multiCompanyLoginEnabled && !cfg.tenantUserMembershipEnabled) {
    warnings.push('ENABLE_MULTI_COMPANY_LOGIN is on but ENABLE_TENANT_USER_MEMBERSHIP is off: any account can log into any active company.');
  }
  if (cfg.tenantUserMembershipEnabled && !cfg.tenantMembershipRequired) {
    warnings.push('ENABLE_TENANT_MEMBERSHIP_REQUIRED is off: accounts WITHOUT a tenant membership can enter any company with their global role (run scripts/list-membershipless-users.js, then enable it).');
  }
  if (cfg.tenantMembershipRequired && !cfg.tenantUserMembershipEnabled) {
    warnings.push('ENABLE_TENANT_MEMBERSHIP_REQUIRED has no effect without ENABLE_TENANT_USER_MEMBERSHIP=true.');
  }
  return { fatal, warnings };
}

// F3 — production startup gate. Pure and side-effect free: it returns the
// validation result instead of exiting the process, so callers (server.js
// and tests) can decide how to enforce it. The actual refusal to boot stays
// in backend/server.js, which logs every fatal message and calls
// process.exit(1). Passing a custom `log` lets tests capture output without
// touching the real logger or binding a port.
function runProductionStartupGate(cfg, log) {
  const { fatal, warnings } = validateProductionConfig(cfg);
  const ok = fatal.length === 0;
  if (!ok) {
    if (log) log.error('Refusing to start: unsafe production configuration.');
    if (log) fatal.forEach((msg) => log.error('  - ' + msg));
  }
  if (log) warnings.forEach((msg) => log.warn('Production warning: ' + msg));
  return { ok, fatal, warnings };
}

module.exports.validateProductionConfig = validateProductionConfig;
module.exports.runProductionStartupGate = runProductionStartupGate;
module.exports.durationToMs = durationToMs;

module.exports.parseTrustProxy = parseTrustProxy;
