'use strict';

// ENABLE_TENANT_MEMBERSHIP_REQUIRED (Option A of docs/security review of the
// empty-membership tenant exemption): an account WITHOUT a tenant membership may
// no longer enter a company with its global role. Only active platform operators
// (MASTER_OWNER / PLATFORM_ADMIN) keep break-glass entry, audited.
// Default OFF keeps the legacy rule unchanged.

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { spawnSync } = require('child_process');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

const KEYS = ['ENABLE_TENANT_USER_MEMBERSHIP', 'ENABLE_TENANT_MEMBERSHIP_REQUIRED', 'ENABLE_MULTI_COMPANY_LOGIN', 'AUTH_REQUIRED'];
const ORIGINAL = {};
KEYS.forEach(k => { ORIGINAL[k] = process.env[k]; });
const dirs = [];

afterAll(() => {
  KEYS.forEach(k => { if (ORIGINAL[k] === undefined) delete process.env[k]; else process.env[k] = ORIGINAL[k]; });
  dirs.forEach(d => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} });
});

// ---------------------------------------------------------------------------
// Unit level: the decision function
// ---------------------------------------------------------------------------
describe('isTenantDenied / isBreakGlassEntry', () => {
  function load(required, roleFor) {
    jest.resetModules();
    if (required) process.env.ENABLE_TENANT_MEMBERSHIP_REQUIRED = 'true';
    else delete process.env.ENABLE_TENANT_MEMBERSHIP_REQUIRED;
    jest.doMock('../services/platformAdmin.service', () => ({
      platformRoleFor: (u) => { if (roleFor === 'throw') throw new Error('store down'); return roleFor ? roleFor[u] || null : null; }
    }));
    return require('../services/tenantMembership.service');
  }
  afterAll(() => { jest.dontMock('../services/platformAdmin.service'); });
  const nomember = { id: '1', username: 'viewer', role: 'Viewer' };
  const owner = { id: '2', username: 'bigowner', role: 'Owner', tenantIds: [] };

  test('default (off): empty membership is never denied (legacy rule)', () => {
    const m = load(false, { bigowner: 'MASTER_OWNER' });
    expect(m.isTenantDenied(nomember, 'co-a')).toBe(false);
    expect(m.isTenantDenied(owner, 'co-a')).toBe(false);
    expect(m.isBreakGlassEntry(owner, 'co-a')).toBe(false);
  });

  test('required: plain account with no membership is denied, whatever its global role', () => {
    const m = load(true, {});
    expect(m.isTenantDenied(nomember, 'co-a')).toBe(true);
    expect(m.isTenantDenied(owner, 'co-a')).toBe(true);
  });

  test.each(['MASTER_OWNER', 'PLATFORM_ADMIN'])('required: active %s may enter without membership (break-glass)', (role) => {
    const m = load(true, { bigowner: role });
    expect(m.isTenantDenied(owner, 'co-a')).toBe(false);
    expect(m.isBreakGlassEntry(owner, 'co-a')).toBe(true);
  });

  test.each(['DEVELOPER', 'DATA_ENTRY'])('required: platform role %s is NOT enough', (role) => {
    const m = load(true, { bigowner: role });
    expect(m.isTenantDenied(owner, 'co-a')).toBe(true);
  });

  test('required: lookup failure fails closed', () => {
    const m = load(true, 'throw');
    expect(m.isTenantDenied(owner, 'co-a')).toBe(true);
  });

  test('required: real members are unaffected', () => {
    const m = load(true, {});
    expect(m.isTenantDenied({ username: 'u', tenantIds: ['co-a'] }, 'co-a')).toBe(false);
    expect(m.isTenantDenied({ username: 'u', tenantIds: ['co-b'] }, 'co-a')).toBe(true);
    expect(m.isBreakGlassEntry({ username: 'u', tenantIds: ['co-a'] }, 'co-a')).toBe(false);
  });

  test('required: no tenant selected is never denied', () => {
    const m = load(true, {});
    expect(m.isTenantDenied(nomember, null)).toBe(false);
    expect(m.isTenantDenied(nomember, undefined)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// End to end: POST /api/v1/auth/login with a company selection
// ---------------------------------------------------------------------------
describe('login with a company selection', () => {
  const HASH = bcrypt.hashSync('Pass#123', 10);
  const STAMP = '2026-01-01T00:00:00.000Z';

  function boot(required) {
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
    if (required) process.env.ENABLE_TENANT_MEMBERSHIP_REQUIRED = 'true';
    else delete process.env.ENABLE_TENANT_MEMBERSHIP_REQUIRED;
    const dir = makeTempDataDir('membership-required');
    dirs.push(dir);
    seed(dir, 'companies', [
      { id: 'co-a', name: 'Alpha', code: 'COA', active: true },
      { id: 'co-b', name: 'Beta', code: 'COB', active: true }
    ]);
    seed(dir, 'users', { users: [
      { id: 'u-member', username: 'member', password: HASH, role: 'Viewer', tenantIds: ['co-a'], createdAt: STAMP, updatedAt: STAMP },
      { id: 'u-none', username: 'nomember', password: HASH, role: 'Viewer', createdAt: STAMP, updatedAt: STAMP },
      { id: 'u-owner', username: 'ownernomember', password: HASH, role: 'Owner', createdAt: STAMP, updatedAt: STAMP },
      // 'master' is the dev/test bootstrap platform owner (MASTER_OWNER)
      { id: 'u-master', username: 'master', password: HASH, role: 'Owner', createdAt: STAMP, updatedAt: STAMP }
    ] });
    jest.dontMock('../services/platformAdmin.service');
    const { app } = startServer(dir, { AUTH_REQUIRED: 'true' });
    return { app, dir };
  }
  function auditEntries(dir) {
    const file = fs.readdirSync(dir).find(f => /^audit/i.test(f) && f.endsWith('.json'));
    if (!file) return [];
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8'));
    return Array.isArray(doc) ? doc : (doc.entries || []);
  }
  const login = (app, username, company) =>
    request(app).post('/api/v1/auth/login').send({ username, password: 'Pass#123', company });

  afterEach(() => {
    delete process.env.ENABLE_TENANT_MEMBERSHIP_REQUIRED;
    delete process.env.ENABLE_TENANT_USER_MEMBERSHIP;
    delete process.env.ENABLE_MULTI_COMPANY_LOGIN;
  });

  test('default (off): legacy behaviour - membership-less accounts still enter', async () => {
    const { app } = boot(false);
    expect((await login(app, 'nomember', 'co-a')).statusCode).toBe(200);
    expect((await login(app, 'ownernomember', 'co-b')).statusCode).toBe(200);
  });

  test('required: membership-less Viewer and Owner are refused (403)', async () => {
    const { app } = boot(true);
    const a = await login(app, 'nomember', 'co-a');
    const b = await login(app, 'ownernomember', 'co-b');
    expect(a.statusCode).toBe(403);
    expect(b.statusCode).toBe(403);
    expect(a.body.data && a.body.data.accessToken).toBeUndefined();
  });

  test('required: a real member still logs in to its own company and is refused elsewhere', async () => {
    const { app } = boot(true);
    expect((await login(app, 'member', 'co-a')).statusCode).toBe(200);
    expect((await login(app, 'member', 'co-b')).statusCode).toBe(403);
  });

  test('required: the platform master still enters (break-glass) and the entry is audited', async () => {
    const { app, dir } = boot(true);
    const res = await login(app, 'master', 'co-a');
    expect(res.statusCode).toBe(200);
    const rows = auditEntries(dir);
    const hit = rows.filter(r => r && r.action === 'TENANT_BREAK_GLASS_LOGIN');
    expect(hit.length).toBe(1);
    expect(JSON.stringify(hit[0])).toContain('co-a');
    expect(JSON.stringify(hit[0])).not.toMatch(/Pass#123|password/i);
  });

  test('required: members are never recorded as break-glass', async () => {
    const { app, dir } = boot(true);
    await login(app, 'member', 'co-a');
    expect(JSON.stringify(auditEntries(dir))).not.toContain('TENANT_BREAK_GLASS_LOGIN');
  });
});

// ---------------------------------------------------------------------------
// Pre-flight script
// ---------------------------------------------------------------------------
describe('scripts/list-membershipless-users.js', () => {
  const SCRIPT = path.join(__dirname, '..', 'scripts', 'list-membershipless-users.js');
  function run(dir) {
    const r = spawnSync(process.execPath, [SCRIPT, '--data-dir', dir], { encoding: 'utf-8', env: Object.assign({}, process.env, { PLATFORM_ADMINS: '' }) });
    return { code: r.status, out: r.stdout + r.stderr };
  }

  test('lists who would be denied, never prints password hashes, exit code 3', () => {
    const dir = makeTempDataDir('membership-list'); dirs.push(dir);
    seed(dir, 'users', { users: [
      { username: 'member', password: 'HASH-SECRET-1', role: 'Viewer', tenantIds: ['co-a'] },
      { username: 'orphan', password: 'HASH-SECRET-2', role: 'Owner' },
      { username: 'boss', password: 'HASH-SECRET-3', role: 'Owner', tenantIds: [] }
    ] });
    seed(dir, 'platformAdmins', { admins: [{ username: 'boss', platformRole: 'MASTER_OWNER' }] });
    const res = run(dir);
    expect(res.code).toBe(3);
    expect(res.out).toMatch(/orphan.*WOULD BE DENIED/);
    expect(res.out).toMatch(/boss.*ALLOWED/);
    expect(res.out).not.toMatch(/member \|/);
    expect(res.out).not.toMatch(/HASH-SECRET/);
  });

  test('exit code 0 when nobody would be locked out', () => {
    const dir = makeTempDataDir('membership-list2'); dirs.push(dir);
    seed(dir, 'users', { users: [{ username: 'member', role: 'Viewer', tenantIds: ['co-a'] }] });
    expect(run(dir).code).toBe(0);
  });
});

describe('startup warnings for the membership posture', () => {
  function validate(cfg) {
    jest.resetModules();
    const config = require('../config');
    return config.validateProductionConfig(Object.assign({
      isProduction: true,
      jwtSecret: 'a'.repeat(40),
      jwtRefreshSecret: 'b'.repeat(40),
      jwtRefreshSecretExplicit: true,
      authRequired: true,
      corsOrigins: 'https://app.example.com',
      tokenStoreExplicit: true
    }, cfg));
  }
  test('warns when company login runs without membership enforcement', () => {
    expect(validate({ multiCompanyLoginEnabled: true }).warnings.some(m => /any account can log into any active company/.test(m))).toBe(true);
  });
  test('warns when membership is enabled but not required', () => {
    expect(validate({ tenantUserMembershipEnabled: true }).warnings.some(m => /ENABLE_TENANT_MEMBERSHIP_REQUIRED is off/.test(m))).toBe(true);
  });
  test('warns when required has no effect', () => {
    expect(validate({ tenantMembershipRequired: true }).warnings.some(m => /no effect without/.test(m))).toBe(true);
  });
  test('fully configured: no membership warnings', () => {
    const w = validate({ multiCompanyLoginEnabled: true, tenantUserMembershipEnabled: true, tenantMembershipRequired: true }).warnings;
    expect(w.some(m => /MEMBERSHIP|any account/.test(m))).toBe(false);
  });
  test('single-company installs get none of them', () => {
    expect(validate({}).warnings.some(m => /MEMBERSHIP|any account/.test(m))).toBe(false);
  });
});
