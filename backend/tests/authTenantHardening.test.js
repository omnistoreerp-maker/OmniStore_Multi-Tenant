'use strict';

// Hardening regression tests for the auth/tenant audit
// (docs/security/AUTH_TENANT_ISOLATION_AUDIT_2026-12-19.md):
//   A1  - startup gate applies to every non-development/test NODE_ENV
//   T1  - warn when multi-company login runs without any data-isolation flag
//   T4  - ENABLE_TENANT_STRICT rejects a token bound to an unknown/inactive tenant
//         and a login that selects an unknown/inactive company
//         (default OFF keeps the legacy behaviour asserted by tenantCarry.test.js)

const fs = require('fs');
const express = require('express');
const request = require('supertest');
const { TEST_JWT_SECRET } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');

const GOOD_SECRET = 'a'.repeat(40);
const GOOD_REFRESH = 'b'.repeat(40);

function loadConfig() {
  jest.resetModules();
  return require('../config');
}

function baseCfg(overrides) {
  return Object.assign({
    isProduction: false,
    isProtectedEnv: false,
    jwtSecret: GOOD_SECRET,
    jwtRefreshSecret: GOOD_REFRESH,
    jwtRefreshSecretExplicit: true,
    authRequired: true,
    corsOrigins: 'https://app.example.com',
    tokenStoreExplicit: true
  }, overrides);
}

describe('A1 - startup gate covers every non-development/test environment', () => {
  const ORIGINAL = process.env.NODE_ENV;
  afterEach(() => { process.env.NODE_ENV = ORIGINAL; });

  test.each(['staging', 'prod', 'preview', 'Production'])('NODE_ENV=%s is a protected environment', (value) => {
    process.env.NODE_ENV = value;
    const config = loadConfig();
    expect(config.isProtectedEnv).toBe(true);
  });

  test.each(['development', 'test'])('NODE_ENV=%s stays unprotected', (value) => {
    process.env.NODE_ENV = value;
    const config = loadConfig();
    expect(config.isProtectedEnv).toBe(false);
  });

  test('protected non-production env refuses AUTH_REQUIRED=false', () => {
    process.env.NODE_ENV = 'test';
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ isProtectedEnv: true, authRequired: false }));
    expect(res.fatal.some((m) => /AUTH_REQUIRED/.test(m))).toBe(true);
  });

  test('protected non-production env refuses the dev JWT secret', () => {
    process.env.NODE_ENV = 'test';
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ isProtectedEnv: true, jwtSecret: 'dev-secret' }));
    expect(res.fatal.some((m) => /JWT_SECRET/.test(m))).toBe(true);
  });

  test('unprotected env (development/test) is not gated', () => {
    process.env.NODE_ENV = 'test';
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ authRequired: false, jwtSecret: 'dev-secret' }));
    expect(res.fatal).toEqual([]);
  });

  test('a correctly configured protected env passes', () => {
    process.env.NODE_ENV = 'test';
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ isProtectedEnv: true }));
    expect(res.fatal).toEqual([]);
  });

  test('legacy callers passing only isProduction are still gated', () => {
    process.env.NODE_ENV = 'test';
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ isProduction: true, authRequired: false }));
    expect(res.fatal.some((m) => /AUTH_REQUIRED/.test(m))).toBe(true);
  });
});

describe('T1 - warn when multi-company login has no data-isolation flag', () => {
  test('warns when company login is on and no isolation flag is set', () => {
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ isProtectedEnv: true, multiCompanyLoginEnabled: true }));
    expect(res.fatal).toEqual([]);
    expect(res.warnings.some((m) => /data-isolation flag/.test(m))).toBe(true);
    expect(res.warnings.some((m) => /ENABLE_TENANT_STRICT/.test(m))).toBe(true);
  });

  test('no isolation warning once an isolation flag is enabled', () => {
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({
      isProtectedEnv: true,
      multiCompanyLoginEnabled: true,
      tenantEntityIsolationEnabled: true,
      tenantStrictEnabled: true
    }));
    expect(res.warnings.some((m) => /data-isolation flag/.test(m))).toBe(false);
    expect(res.warnings.some((m) => /ENABLE_TENANT_STRICT/.test(m))).toBe(false);
  });

  test('single-company installs (company login off) get no tenant warnings', () => {
    const config = loadConfig();
    const res = config.validateProductionConfig(baseCfg({ isProtectedEnv: true }));
    expect(res.warnings.some((m) => /TENANT/.test(m))).toBe(false);
  });
});

describe('T4 - ENABLE_TENANT_STRICT on tenantCarry', () => {
  let dir;
  const companies = [
    { id: 'alpha', name: 'Alpha', active: true },
    { id: 'retired', name: 'Retired Co', active: false }
  ];

  beforeAll(() => {
    dir = makeTempDataDir('tenant-strict');
    seed(dir, 'companies', companies);
  });
  afterAll(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    delete process.env.ENABLE_TENANT_STRICT;
  });

  function build(user, strict) {
    jest.resetModules();
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.DIGITRONICS_DATA_DIR = dir;
    if (strict) process.env.ENABLE_TENANT_STRICT = 'true';
    else delete process.env.ENABLE_TENANT_STRICT;
    const { authMiddleware } = require('../middleware/auth');
    const tenantCarry = require('../middleware/tenantCarry');
    const jwt = require('../utils/jwt');
    const app = express();
    app.use(authMiddleware);
    app.use(tenantCarry);
    app.get('/echo', (req, res) => res.status(200).json({ tenantId: req.tenantContext ? req.tenantContext.tenantId : null }));
    return { app, token: jwt.signAccessToken(user) };
  }

  const get = (app, token) => request(app).get('/echo').set('Authorization', `Bearer ${token}`);

  test('default (strict off): inactive tenant keeps legacy behaviour', async () => {
    const { app, token } = build({ id: 'u1', username: 'a', role: 'Admin', tenantId: 'retired' }, false);
    const res = await get(app, token);
    expect(res.statusCode).toBe(200);
    expect(res.body.tenantId).toBeNull();
  });

  test('strict on: inactive tenant is rejected with 403', async () => {
    const { app, token } = build({ id: 'u2', username: 'a', role: 'Admin', tenantId: 'retired' }, true);
    const res = await get(app, token);
    expect(res.statusCode).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('strict on: unknown tenant is rejected with 403', async () => {
    const { app, token } = build({ id: 'u3', username: 'a', role: 'Admin', tenantId: 'ghost' }, true);
    const res = await get(app, token);
    expect(res.statusCode).toBe(403);
  });

  test('strict on: a valid active tenant still works', async () => {
    const { app, token } = build({ id: 'u4', username: 'a', role: 'Admin', tenantId: 'alpha' }, true);
    const res = await get(app, token);
    expect(res.statusCode).toBe(200);
    expect(res.body.tenantId).toBe('alpha');
  });

  test('strict on: legacy token without a tenant claim is unchanged', async () => {
    const { app, token } = build({ id: 'u5', username: 'a', role: 'Admin' }, true);
    const res = await get(app, token);
    expect(res.statusCode).toBe(200);
    expect(res.body.tenantId).toBeNull();
  });
});

describe('T4 - ENABLE_TENANT_STRICT on companyContext (login company selection)', () => {
  let dir;
  beforeAll(() => {
    dir = makeTempDataDir('company-strict');
    seed(dir, 'companies', [
      { id: 'alpha', name: 'Alpha', active: true },
      { id: 'retired', name: 'Retired Co', active: false }
    ]);
  });
  afterAll(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    delete process.env.ENABLE_TENANT_STRICT;
    delete process.env.ENABLE_MULTI_COMPANY_LOGIN;
  });

  function build(strict) {
    jest.resetModules();
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
    process.env.DIGITRONICS_DATA_DIR = dir;
    if (strict) process.env.ENABLE_TENANT_STRICT = 'true';
    else delete process.env.ENABLE_TENANT_STRICT;
    const companyContext = require('../middleware/companyContext');
    const app = express();
    app.use(express.json());
    app.post('/login', companyContext, (req, res) => res.status(200).json({ company: req.company ? req.company.id : null }));
    return app;
  }

  test('default: inactive company falls back to legacy login (200, no company)', async () => {
    const res = await request(build(false)).post('/login').send({ company: 'retired' });
    expect(res.statusCode).toBe(200);
    expect(res.body.company).toBeNull();
  });

  test('strict: inactive company is rejected (403)', async () => {
    const res = await request(build(true)).post('/login').send({ company: 'retired' });
    expect(res.statusCode).toBe(403);
  });

  test('strict: unknown company is rejected (403)', async () => {
    const res = await request(build(true)).post('/login').send({ company: 'ghost' });
    expect(res.statusCode).toBe(403);
  });

  test('strict: valid company is accepted', async () => {
    const res = await request(build(true)).post('/login').send({ company: 'alpha' });
    expect(res.statusCode).toBe(200);
    expect(res.body.company).toBe('alpha');
  });

  test('strict: login without a company selection is unchanged', async () => {
    const res = await request(build(true)).post('/login').send({});
    expect(res.statusCode).toBe(200);
    expect(res.body.company).toBeNull();
  });
});
