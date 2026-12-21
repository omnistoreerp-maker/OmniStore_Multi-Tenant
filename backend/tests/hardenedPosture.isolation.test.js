'use strict';

// End-to-end regression for the FULLY HARDENED tenant posture
// (docs/security/TENANT_ISOLATION_ROLLOUT.md + MEMBERSHIP_REQUIRED_ROLLOUT.md):
// every isolation flag on, legacy records hidden, strict tenant mode and
// required membership. Two companies, one legacy (unstamped) record per store,
// one membership-less account. If a future change reopens a cross-tenant read
// or write, locks companies out of login, or relaxes a hardened flag, CI fails.

const fs = require('fs');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

const FLAGS = {
  ENABLE_TENANT_ROLES: 'true',
  ENABLE_TENANT_CARRY: 'true',
  ENABLE_MULTI_COMPANY_LOGIN: 'true',
  ENABLE_TENANT_USER_MEMBERSHIP: 'true',
  ENABLE_TENANT_MEMBERSHIP_REQUIRED: 'true',
  ENABLE_TENANT_FILTERING: 'true',
  ENABLE_TENANT_METADATA: 'true',
  ENABLE_TENANT_ENTITY_ISOLATION: 'true',
  ENABLE_TENANT_SALES_ISOLATION: 'true',
  ENABLE_TENANT_PURCHASES_ISOLATION: 'true',
  ENABLE_TENANT_SUPPLIERS_ISOLATION: 'true',
  ENABLE_TENANT_HIDE_LEGACY: 'true',
  ENABLE_TENANT_STRICT: 'true',
  AUTH_REQUIRED: 'true'
};
const SAVED = {};
Object.keys(FLAGS).concat(['DIGITRONICS_DATA_DIR']).forEach(k => { SAVED[k] = process.env[k]; });
function restoreEnv() {
  Object.keys(SAVED).forEach(k => { if (SAVED[k] === undefined) delete process.env[k]; else process.env[k] = SAVED[k]; });
}

const NOW = new Date().toISOString();
const hash = (pw) => bcrypt.hashSync(pw, 10);
const user = (id, username, extra) => Object.assign({ id, username, password: hash('Pass#123'), role: 'Owner', fullName: username, createdAt: NOW, updatedAt: NOW }, extra);
const rec = (id, name, tenantId) => Object.assign({ id, name, phone: '010' + id.length, balance: 1, createdAt: NOW, updatedAt: NOW }, tenantId ? { tenantId } : {});

function seedAll(dir) {
  seed(dir, 'companies', [
    { id: 'corp-a', name: 'Corp A', code: 'CA', active: true },
    { id: 'corp-b', name: 'Corp B', code: 'CB', active: true },
    { id: 'corp-old', name: 'Retired', code: 'CO', active: false }
  ]);
  seed(dir, 'users', { users: [
    user('u-a', 'adminA', { tenantIds: ['corp-a'], tenantRoles: { 'corp-a': 'Owner' } }),
    user('u-b', 'adminB', { tenantIds: ['corp-b'], tenantRoles: { 'corp-b': 'Owner' } }),
    user('u-orphan', 'orphan', { role: 'Viewer' }),
    user('u-master', 'master')
  ] });
  seed(dir, 'customers', { customers: [rec('cust-a1', 'Alice A', 'corp-a'), rec('cust-b1', 'Bob B', 'corp-b'), rec('cust-legacy', 'Legacy L')] });
  seed(dir, 'suppliers', { suppliers: [rec('supp-a1', 'Supply A', 'corp-a'), rec('supp-b1', 'Supply B', 'corp-b'), rec('supp-legacy', 'Supply L')] });
}

const ids = (res) => {
  const d = res.body && res.body.data;
  const arr = Array.isArray(d) ? d : (d && (d.items || d.customers || d.suppliers || d.data)) || [];
  return arr.map(x => x.id);
};

describe('hardened tenant posture (all isolation flags on)', () => {
  let app;
  let dir;
  let tokenA;
  let tokenB;

  const login = (username, company) => request(app).post('/api/v1/auth/login').send({ username, password: 'Pass#123', company });
  const as = (token) => ({
    get: (p) => request(app).get(p).set('Authorization', `Bearer ${token}`),
    post: (p, b) => request(app).post(p).send(b).set('Authorization', `Bearer ${token}`),
    put: (p, b) => request(app).put(p).send(b).set('Authorization', `Bearer ${token}`),
    del: (p) => request(app).delete(p).set('Authorization', `Bearer ${token}`)
  });

  beforeAll(async () => {
    Object.assign(process.env, FLAGS);
    dir = makeTempDataDir('hardened-posture');
    seedAll(dir);
    ({ app } = await startServer(dir, { AUTH_REQUIRED: 'true' }));
    const la = await login('adminA', 'corp-a');
    const lb = await login('adminB', 'corp-b');
    if (!la.body || !la.body.data) throw new Error('company login failed under the hardened flags: ' + la.statusCode + ' ' + JSON.stringify(la.body));
    tokenA = la.body.data.accessToken;
    tokenB = lb.body.data.accessToken;
  });

  afterAll(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    restoreEnv();
  });

  test('company login works with legacy hiding on (identity store is not hidden)', () => {
    expect(tokenA).toBeTruthy();
    expect(tokenB).toBeTruthy();
  });

  describe.each([
    ['customers', 'cust-a1', 'cust-b1', 'cust-legacy'],
    ['suppliers', 'supp-a1', 'supp-b1', 'supp-legacy']
  ])('%s', (route, ownA, ownB, legacy) => {
    test('each company lists only its own records; legacy and foreign are hidden', async () => {
      const a = ids(await as(tokenA).get(`/api/v1/${route}`));
      const b = ids(await as(tokenB).get(`/api/v1/${route}`));
      expect(a).toContain(ownA);
      expect(a).not.toContain(ownB);
      expect(a).not.toContain(legacy);
      expect(b).toContain(ownB);
      expect(b).not.toContain(ownA);
      expect(b).not.toContain(legacy);
    });

    test('foreign and legacy records cannot be read by id', async () => {
      expect((await as(tokenA).get(`/api/v1/${route}/${ownB}`)).statusCode).not.toBe(200);
      expect((await as(tokenA).get(`/api/v1/${route}/${legacy}`)).statusCode).not.toBe(200);
    });

    test('a foreign record cannot be updated or deleted, and stays intact on disk', async () => {
      const find = () => readStore(dir, route)[route].find(r => r.id === ownB);
      const before = JSON.stringify(find());
      const upd = await as(tokenA).put(`/api/v1/${route}/${ownB}`, { name: 'HACKED', phone: '0999' });
      const del = await as(tokenA).del(`/api/v1/${route}/${ownB}`);
      expect(upd.statusCode).toBeGreaterThanOrEqual(400);
      expect(del.statusCode).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(find())).toBe(before);
    });
  });

  test('a record created by company A is stamped with A and invisible to B', async () => {
    const created = await as(tokenA).post('/api/v1/customers', { name: 'New A', phone: '0100000099' });
    expect(created.statusCode).toBeGreaterThanOrEqual(200);
    expect(created.statusCode).toBeLessThan(300);
    const id = created.body.data && created.body.data.id;
    expect(id).toBeTruthy();
    expect(readStore(dir, 'customers').customers.find(r => r.id === id).tenantId).toBe('corp-a');
    expect(ids(await as(tokenB).get('/api/v1/customers'))).not.toContain(id);
  });

  test('a company cannot forge a foreign tenantId on create', async () => {
    const created = await as(tokenA).post('/api/v1/customers', { name: 'Forged', phone: '0100000098', tenantId: 'corp-b' });
    const id = created.body.data && created.body.data.id;
    if (id) expect(readStore(dir, 'customers').customers.find(r => r.id === id).tenantId).toBe('corp-a');
    expect(ids(await as(tokenB).get('/api/v1/customers'))).not.toContain(id);
  });

  test('membership is required: a membership-less account cannot enter a company', async () => {
    expect((await login('orphan', 'corp-a')).statusCode).toBe(403);
  });

  test('membership is enforced across companies: A cannot log into B', async () => {
    expect((await login('adminA', 'corp-b')).statusCode).toBe(403);
  });

  test('strict mode: an inactive or unknown company is refused', async () => {
    expect((await login('adminA', 'corp-old')).statusCode).toBe(403);
    expect((await login('adminA', 'ghost')).statusCode).toBe(403);
  });

  test('the platform master keeps (audited) break-glass entry', async () => {
    expect((await login('master', 'corp-a')).statusCode).toBe(200);
  });

  test('unauthenticated requests are refused', async () => {
    expect((await request(app).get('/api/v1/customers')).statusCode).toBe(401);
  });
});

describe('hardened posture config guard', () => {
  test('every hardened flag is recognised by the config module', () => {
    jest.resetModules();
    Object.assign(process.env, FLAGS);
    const config = require('../config');
    expect(config.tenantMembershipRequired).toBe(true);
    expect(config.tenantHideLegacyEnabled).toBe(true);
    expect(config.tenantStrictEnabled).toBe(true);
    expect(config.tenantFilteringEnabled).toBe(true);
    expect(config.tenantEntityIsolationEnabled).toBe(true);
    expect(config.tenantSalesIsolationEnabled).toBe(true);
    expect(config.tenantPurchasesIsolationEnabled).toBe(true);
    expect(config.tenantSuppliersIsolationEnabled).toBe(true);
    restoreEnv();
  });
});
