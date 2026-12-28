'use strict';

// Issue #147 - ENABLE_TENANT_REQUIRE_CONTEXT: staff requests with no tenant.

const fs = require('fs');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');

const BASE = {
  ENABLE_TENANT_ROLES: 'true', ENABLE_TENANT_CARRY: 'true', ENABLE_MULTI_COMPANY_LOGIN: 'true',
  ENABLE_TENANT_USER_MEMBERSHIP: 'true', ENABLE_TENANT_FILTERING: 'true', ENABLE_TENANT_METADATA: 'true',
  ENABLE_TENANT_ENTITY_ISOLATION: 'true', AUTH_REQUIRED: 'true'
};
const KEYS = Object.keys(BASE).concat(['ENABLE_TENANT_REQUIRE_CONTEXT', 'DIGITRONICS_DATA_DIR']);
const SAVED = {};
KEYS.forEach(k => { SAVED[k] = process.env[k]; });
const dirs = [];
const NOW = new Date().toISOString();
const hash = bcrypt.hashSync('Pass#123', 10);
const user = (id, username, extra) => Object.assign({ id, username, password: hash, role: 'Owner', fullName: username, createdAt: NOW, updatedAt: NOW }, extra);

afterAll(() => {
  KEYS.forEach(k => { if (SAVED[k] === undefined) delete process.env[k]; else process.env[k] = SAVED[k]; });
  dirs.forEach(d => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} });
});

async function boot(mode, multiCompany) {
  Object.assign(process.env, BASE);
  process.env.ENABLE_MULTI_COMPANY_LOGIN = multiCompany === false ? 'false' : 'true';
  if (mode === undefined) delete process.env.ENABLE_TENANT_REQUIRE_CONTEXT; else process.env.ENABLE_TENANT_REQUIRE_CONTEXT = mode;
  const dir = makeTempDataDir('require-context');
  dirs.push(dir);
  seed(dir, 'companies', [{ id: 'corp-a', name: 'Corp A', code: 'CA', active: true }, { id: 'corp-b', name: 'Corp B', code: 'CB', active: true }]);
  seed(dir, 'users', { users: [
    user('u-a', 'adminA', { tenantIds: ['corp-a'], tenantRoles: { 'corp-a': 'Owner' } }),
    user('u-multi', 'multi', { tenantIds: ['corp-a', 'corp-b'], tenantRoles: { 'corp-a': 'Owner', 'corp-b': 'Owner' } }),
    user('u-master', 'master')
  ] });
  seed(dir, 'customers', { customers: [
    { id: 'c-a', name: 'A', phone: '1', tenantId: 'corp-a', createdAt: NOW, updatedAt: NOW },
    { id: 'c-b', name: 'B', phone: '2', tenantId: 'corp-b', createdAt: NOW, updatedAt: NOW }
  ] });
  const { app } = await startServer(dir, { AUTH_REQUIRED: 'true' });
  const login = async (username, company) => {
    const r = await request(app).post('/api/v1/auth/login').send({ username, password: 'Pass#123', company });
    if (!r.body || !r.body.data) throw new Error('login failed ' + r.statusCode + ' ' + JSON.stringify(r.body));
    return r.body.data.accessToken;
  };
  return { app, login, get: (token, p) => request(app).get(p).set('Authorization', `Bearer ${token}`) };
}

describe('ENABLE_TENANT_REQUIRE_CONTEXT', () => {
  test('off (default): a tenantless staff token still reads (legacy behaviour, unchanged)', async () => {
    const { login, get } = await boot(undefined);
    const tokenless = await login('multi');
    expect((await get(tokenless, '/api/v1/customers')).statusCode).toBe(200);
  });

  test('enforce: a tenantless staff token is refused on business routes (403)', async () => {
    const { login, get } = await boot('true');
    const tokenless = await login('multi');
    const res = await get(tokenless, '/api/v1/customers');
    expect(res.statusCode).toBe(403);
    expect(JSON.stringify(res.body)).toMatch(/TENANT_CONTEXT_REQUIRED/);
  });

  test('enforce: a token bound to a company works and sees only its own data', async () => {
    const { login, get } = await boot('enforce');
    const token = await login('adminA', 'corp-a');
    const res = await get(token, '/api/v1/customers');
    expect(res.statusCode).toBe(200);
    const d = res.body.data;
    const arr = Array.isArray(d) ? d : (d && (d.items || d.customers || d.data)) || [];
    const ids = arr.map(x => x.id);
    expect(ids).toContain('c-a');
    expect(ids).not.toContain('c-b');
  });

  test('enforce: the platform operator without a tenant is NOT blocked', async () => {
    const { login, get } = await boot('true');
    const token = await login('master');
    expect((await get(token, '/api/v1/customers')).statusCode).toBe(200);
  });

  test('enforce: exempt route families stay reachable without a tenant (health, auth)', async () => {
    const { app, login, get } = await boot('true');
    const tokenless = await login('multi');
    expect((await request(app).get('/health')).statusCode).toBe(200);
    const me = await get(tokenless, '/api/v1/auth/me');
    expect(me.statusCode).not.toBe(403);
  });

  test('enforce: anonymous requests are unchanged (still 401, not 403)', async () => {
    const { app } = await boot('true');
    expect((await request(app).get('/api/v1/customers')).statusCode).toBe(401);
  });

  test('report: never blocks, but logs the request that would be refused', async () => {
    const { login, get } = await boot('report');
    const tokenless = await login('multi');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await get(tokenless, '/api/v1/customers');
    const logged = warn.mock.calls.some(c => String(c[0]).includes('WOULD REFUSE'));
    warn.mockRestore();
    expect(res.statusCode).toBe(200);
    expect(logged).toBe(true);
  });

  test('without multi-company login the flag is inert (no lock-out of single-company installs)', async () => {
    const { login, get } = await boot('true', false);
    const token = await login('adminA');
    expect((await get(token, '/api/v1/customers')).statusCode).toBe(200);
  });
});

describe('requireTenantContext helpers and config', () => {
  test('isExempt matches families and sub-paths only', () => {
    jest.resetModules();
    const { isExempt } = require('../middleware/requireTenantContext');
    expect(isExempt('/auth/login')).toBe(true);
    expect(isExempt('/platform/admin/x')).toBe(true);
    expect(isExempt('/health')).toBe(true);
    expect(isExempt('/customers')).toBe(false);
    expect(isExempt('/authors')).toBe(false);
    expect(isExempt('/platformer')).toBe(false);
  });

  test.each([[undefined, 'off'], ['', 'off'], ['false', 'off'], ['report', 'report'], ['REPORT', 'report'], ['true', 'enforce'], ['enforce', 'enforce']])('config parses %p as %s', (raw, want) => {
    jest.resetModules();
    if (raw === undefined) delete process.env.ENABLE_TENANT_REQUIRE_CONTEXT; else process.env.ENABLE_TENANT_REQUIRE_CONTEXT = raw;
    expect(require('../config').tenantRequireContext).toBe(want);
  });

  test('startup warnings: off with company login on, and flag without company login', () => {
    jest.resetModules();
    const c = require('../config');
    const mk = (o) => c.validateProductionConfig(Object.assign({ isProduction: true, jwtSecret: 'a'.repeat(40), jwtRefreshSecret: 'b'.repeat(40), jwtRefreshSecretExplicit: true, authRequired: true, corsOrigins: 'https://x.example', tokenStoreExplicit: true }, o)).warnings;
    expect(mk({ multiCompanyLoginEnabled: true, tenantRequireContext: 'off' }).some(w => /REQUIRE_CONTEXT is off/.test(w))).toBe(true);
    expect(mk({ multiCompanyLoginEnabled: false, tenantRequireContext: 'enforce' }).some(w => /no effect without ENABLE_MULTI_COMPANY_LOGIN/.test(w))).toBe(true);
    expect(mk({ multiCompanyLoginEnabled: true, tenantRequireContext: 'enforce' }).some(w => /REQUIRE_CONTEXT/.test(w))).toBe(false);
  });
});
