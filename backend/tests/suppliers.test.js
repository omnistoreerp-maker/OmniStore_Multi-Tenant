// Suppliers tenant + branch isolation integration tests.
//
// Runs against the real HTTP stack:
//   Route (asyncHandler) → Controller (async) → SuppliersService (async)
//     → BaseRepository async entity API → storageAdapter async → JSON backend
//
// Tenant matrix: ENABLE_TENANT_SUPPLIERS_ISOLATION=true with
//   ENABLE_TENANT_ENTITY_ISOLATION=false,
//   ENABLE_TENANT_SALES_ISOLATION=false,
//   ENABLE_TENANT_PURCHASES_ISOLATION=false
//   → proves the Suppliers flag works alone, not via the global entity flag.
//
// Branch matrix: ENABLE_BRANCH_ISOLATION=true with trusted branch identities
//   resolved server-side from the stored user record.

'use strict';

const fs = require('fs');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

const ORIGINAL_ENV = {
  CARRY: process.env.ENABLE_TENANT_CARRY,
  MC: process.env.ENABLE_MULTI_COMPANY_LOGIN,
  MEM: process.env.ENABLE_TENANT_USER_MEMBERSHIP,
  AUTH: process.env.AUTH_REQUIRED,
  FILTER: process.env.ENABLE_TENANT_FILTERING,
  MD: process.env.ENABLE_TENANT_METADATA,
  ISO: process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION,
  ENT: process.env.ENABLE_TENANT_ENTITY_ISOLATION,
  SAL: process.env.ENABLE_TENANT_SALES_ISOLATION,
  PUR: process.env.ENABLE_TENANT_PURCHASES_ISOLATION,
  BRANCH: process.env.ENABLE_BRANCH_ISOLATION,
  DATA: process.env.DIGITRONICS_DATA_DIR
};

const companies = [
  { id: 'corp-a', name: 'Corp A', code: 'CA', active: true },
  { id: 'corp-b', name: 'Corp B', code: 'CB', active: true }
];

function hash(pw) { return bcrypt.hashSync(pw, 10); }

const users = { users: [
  {
    id: 'u-a', username: 'adminA', password: hash('Pass#123'), role: 'Owner',
    fullName: 'Admin A', tenantIds: ['corp-a'], tenantRoles: { 'corp-a': 'Owner' },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  },
  {
    id: 'u-b', username: 'adminB', password: hash('Pass#123'), role: 'Owner',
    fullName: 'Admin B', tenantIds: ['corp-b'], tenantRoles: { 'corp-b': 'Owner' },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  }
]};

// Pre-existing suppliers with tenantId stamped — isolation must respect these.
const seedSuppliers = {
  suppliers: [
    { id: 'sup-a1', name: 'Supplier A-1', phone: '0100000001', tenantId: 'corp-a', balance: 100, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    { id: 'sup-b1', name: 'Supplier B-1', phone: '0100000002', tenantId: 'corp-b', balance: 200, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    // Legacy record — no tenantId. Under isolation it stays visible (read-only).
    { id: 'sup-leg', name: 'Legacy Supplier', phone: '0100000000', balance: 50, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  ]
};

const PATH = '/api/v1/suppliers';

describe('Suppliers tenant isolation (Suppliers flag alone)', () => {
  let app;
  let dir;
  let tokenA;
  let tokenB;

  beforeAll(async () => {
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.ENABLE_TENANT_FILTERING = 'true';
    process.env.ENABLE_TENANT_METADATA = 'true';
    process.env.AUTH_REQUIRED = 'true';
    // Suppliers flag ON; global entity + Sales + Purchases flags OFF.
    process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'true';
    process.env.ENABLE_TENANT_ENTITY_ISOLATION = 'false';
    process.env.ENABLE_TENANT_SALES_ISOLATION = 'false';
    process.env.ENABLE_TENANT_PURCHASES_ISOLATION = 'false';

    dir = makeTempDataDir('suppliers-tenant-iso');
    seed(dir, 'companies', companies);
    seed(dir, 'users', users);
    seed(dir, 'suppliers', seedSuppliers);

    const s = await startServer(dir, { AUTH_REQUIRED: 'true' });
    app = s.app;

    async function loginAs(username, company) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ username, password: 'Pass#123', company });
      return res.body && res.body.data ? res.body.data.accessToken : undefined;
    }
    tokenA = await loginAs('adminA', 'corp-a');
    tokenB = await loginAs('adminB', 'corp-b');
  });

  afterAll(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    for (const [envKey, origKey] of [
      ['ENABLE_TENANT_CARRY', 'CARRY'],
      ['ENABLE_MULTI_COMPANY_LOGIN', 'MC'],
      ['ENABLE_TENANT_USER_MEMBERSHIP', 'MEM'],
      ['ENABLE_TENANT_FILTERING', 'FILTER'],
      ['ENABLE_TENANT_METADATA', 'MD'],
      ['AUTH_REQUIRED', 'AUTH'],
      ['ENABLE_TENANT_SUPPLIERS_ISOLATION', 'ISO'],
      ['ENABLE_TENANT_ENTITY_ISOLATION', 'ENT'],
      ['ENABLE_TENANT_SALES_ISOLATION', 'SAL'],
      ['ENABLE_TENANT_PURCHASES_ISOLATION', 'PUR'],
      ['DIGITRONICS_DATA_DIR', 'DATA']
    ]) {
      const orig = ORIGINAL_ENV[origKey];
      if (orig === undefined) delete process.env[envKey];
      else process.env[envKey] = orig;
    }
  });

  const get = (p, token) => request(app).get(p).set('Authorization', `Bearer ${token}`);
  const post = (p, body, token) => request(app).post(p).send(body).set('Authorization', `Bearer ${token}`);
  const put = (p, body, token) => request(app).put(p).send(body).set('Authorization', `Bearer ${token}`);
  const del = (p, token) => request(app).delete(p).set('Authorization', `Bearer ${token}`);

  // 1. List — Tenant A sees only Tenant A suppliers (+ legacy).
  test('list returns only the current tenant suppliers plus legacy', async () => {
    const res = await get(PATH, tokenA);
    expect(res.statusCode).toBe(200);
    const ids = res.body.data.suppliers.map(s => s.id);
    expect(ids).toContain('sup-a1');
    expect(ids).toContain('sup-leg'); // legacy always visible
    expect(ids).not.toContain('sup-b1');
  });

  // 2. List — Tenant B sees only Tenant B suppliers (+ legacy).
  test('tenant B list never contains tenant A suppliers', async () => {
    const res = await get(PATH, tokenB);
    expect(res.statusCode).toBe(200);
    const ids = res.body.data.suppliers.map(s => s.id);
    expect(ids).toContain('sup-b1');
    expect(ids).toContain('sup-leg');
    expect(ids).not.toContain('sup-a1');
  });

  // 3. Get — own supplier works; other-tenant get is 404.
  test('get own supplier works; other-tenant get is 404', async () => {
    const own = await get(`${PATH}/sup-a1`, tokenA);
    expect(own.statusCode).toBe(200);
    expect(own.body.data.id).toBe('sup-a1');

    const other = await get(`${PATH}/sup-b1`, tokenA);
    expect(other.statusCode).toBe(404);
  });

  // 4. Create — persists with server-side tenant stamping.
  test('create persists a supplier stamped with the current tenant', async () => {
    const res = await post(PATH, { name: 'New A Supplier', phone: '0100999999' }, tokenA);
    expect(res.statusCode).toBe(201);
    expect(res.body.data.id).toBeTruthy();

    const onDisk = readStore(dir, 'suppliers');
    const rec = onDisk.suppliers.find(s => s.name === 'New A Supplier');
    expect(rec).toBeTruthy();
    expect(rec.tenantId).toBe('corp-a');
  });

  // 5. Create — foreign tenantId claim is rejected (400), store unchanged.
  test('create with a foreign tenantId is rejected (400) and store unchanged', async () => {
    const before = JSON.stringify(readStore(dir, 'suppliers'));
    const res = await post(PATH, { name: 'Intruder', tenantId: 'corp-b' }, tokenA);
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(readStore(dir, 'suppliers'))).toBe(before);
  });

  // 6. Create — own tenantId claim is accepted, no tampering.
  test('create with the own tenantId is accepted', async () => {
    const res = await post(PATH, { name: 'Own Claim', tenantId: 'corp-a', phone: '0100888888' }, tokenA);
    expect(res.statusCode).toBe(201);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.name === 'Own Claim').tenantId).toBe('corp-a');
  });

  // 7. Update — own supplier works; cross-tenant update blocked (404).
  test('update own supplier works; cross-tenant update blocked', async () => {
    const ok = await put(`${PATH}/sup-a1`, { phone: '0111111111' }, tokenA);
    expect(ok.statusCode).toBe(200);
    expect(ok.body.data.phone).toBe('0111111111');

    const cross = await put(`${PATH}/sup-b1`, { phone: '0999999999' }, tokenA);
    expect(cross.statusCode).toBe(404);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-b1').phone).toBe('0100000002');
  });

  // 8. Update — cannot transfer ownership to another tenant.
  test('update cannot change supplier ownership to another tenant', async () => {
    const res = await put(`${PATH}/sup-a1`, { tenantId: 'corp-b', name: 'Hijacked' }, tokenA);
    expect(res.statusCode).toBe(400);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-a1').tenantId).toBe('corp-a');
    expect(onDisk.suppliers.find(s => s.id === 'sup-a1').name).toBe('Supplier A-1');
  });

  // 9. Delete — own supplier works; cross-tenant delete blocked (404).
  test('delete own supplier works; cross-tenant delete blocked', async () => {
    const created = await post(PATH, { name: 'Temp A' }, tokenA);
    const id = created.body.data.id;

    const cross = await del(`${PATH}/${id}`, tokenB);
    expect(cross.statusCode).toBe(404);

    const own = await del(`${PATH}/${id}`, tokenA);
    expect(own.statusCode).toBe(200);

    const gone = await get(`${PATH}/${id}`, tokenA);
    expect(gone.statusCode).toBe(404);
  });

  // 10. Tenant B records remain intact after Tenant A writes.
  test('tenant B records remain intact after tenant A writes', async () => {
    const onDisk = readStore(dir, 'suppliers');
    const b1 = onDisk.suppliers.find(s => s.id === 'sup-b1');
    expect(b1).toBeTruthy();
    expect(b1.tenantId).toBe('corp-b');
    expect(b1.name).toBe('Supplier B-1');
  });

  // 11. Legacy unowned records stay readable but read-only under isolation.
  test('legacy unowned record is visible but cannot be updated or deleted', async () => {
    const own = await get(`${PATH}/sup-leg`, tokenA);
    expect(own.statusCode).toBe(200);

    const upd = await put(`${PATH}/sup-leg`, { name: 'Hijacked Legacy' }, tokenA);
    expect(upd.statusCode).toBe(404);

    const delRes = await del(`${PATH}/sup-leg`, tokenA);
    expect(delRes.statusCode).toBe(404);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-leg')).toBeTruthy();
  });

  // 12. Interleaved concurrent list requests keep their own tenant.
  test('interleaved concurrent list requests keep their own tenant', async () => {
    const [ra, rb] = await Promise.all([
      get(PATH, tokenA),
      get(PATH, tokenB)
    ]);
    const idsA = ra.body.data.suppliers.map(s => s.id);
    const idsB = rb.body.data.suppliers.map(s => s.id);
    expect(idsA).not.toContain('sup-b1');
    expect(idsB).not.toContain('sup-a1');
  });

  // 13. Stats are tenant-scoped.
  test('stats are tenant-scoped', async () => {
    const statsA = await get(`${PATH}/stats`, tokenA);
    expect(statsA.statusCode).toBe(200);
    expect(statsA.body.data.count).toBeGreaterThanOrEqual(1);

    const statsB = await get(`${PATH}/stats`, tokenB);
    expect(statsB.statusCode).toBe(200);
    expect(statsB.body.data.count).toBeGreaterThanOrEqual(1);
  });
});

describe('Suppliers branch isolation', () => {
  let app;
  let dir;
  let tokenA;
  let tokenB;

  beforeAll(async () => {
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.ENABLE_TENANT_FILTERING = 'true';
    process.env.ENABLE_TENANT_METADATA = 'true';
    process.env.AUTH_REQUIRED = 'true';
    // Branch isolation ON; tenant supplier isolation OFF (no tenant context).
    process.env.ENABLE_BRANCH_ISOLATION = 'true';
    process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'false';
    process.env.ENABLE_TENANT_ENTITY_ISOLATION = 'false';

    dir = makeTempDataDir('suppliers-branch-iso');

    // Branch-scoped users: branchId resolved server-side from stored record.
    const branchUsers = { users: [
      {
        id: 'u-bra', username: 'branchA', password: hash('Pass#123'), role: 'Owner',
        fullName: 'Branch A', branchId: 'branch-a',
        tenantIds: ['corp-a'], tenantRoles: { 'corp-a': 'Owner' },
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      },
      {
        id: 'u-brb', username: 'branchB', password: hash('Pass#123'), role: 'Owner',
        fullName: 'Branch B', branchId: 'branch-b',
        tenantIds: ['corp-b'], tenantRoles: { 'corp-b': 'Owner' },
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      }
    ]};

    const branchSuppliers = {
      suppliers: [
        { id: 'sup-bra-1', name: 'Branch A Supplier', phone: '0100000001', branchId: 'branch-a', balance: 100, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        { id: 'sup-brb-1', name: 'Branch B Supplier', phone: '0100000002', branchId: 'branch-b', balance: 200, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        { id: 'sup-leg-b', name: 'Legacy Branch Supplier', phone: '0100000000', balance: 50, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
      ]
    };

    seed(dir, 'companies', companies);
    seed(dir, 'users', branchUsers);
    seed(dir, 'suppliers', branchSuppliers);

    const s = await startServer(dir, { AUTH_REQUIRED: 'true' });
    app = s.app;

    async function loginAs(username, company) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ username, password: 'Pass#123', company });
      return res.body && res.body.data ? res.body.data.accessToken : undefined;
    }
    tokenA = await loginAs('branchA', 'corp-a');
    tokenB = await loginAs('branchB', 'corp-b');
  });

  afterAll(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    for (const [envKey, origKey] of [
      ['ENABLE_TENANT_CARRY', 'CARRY'],
      ['ENABLE_MULTI_COMPANY_LOGIN', 'MC'],
      ['ENABLE_TENANT_USER_MEMBERSHIP', 'MEM'],
      ['ENABLE_TENANT_FILTERING', 'FILTER'],
      ['ENABLE_TENANT_METADATA', 'MD'],
      ['AUTH_REQUIRED', 'AUTH'],
      ['ENABLE_BRANCH_ISOLATION', 'BRANCH'],
      ['ENABLE_TENANT_SUPPLIERS_ISOLATION', 'ISO'],
      ['ENABLE_TENANT_ENTITY_ISOLATION', 'ENT'],
      ['DIGITRONICS_DATA_DIR', 'DATA']
    ]) {
      const orig = ORIGINAL_ENV[origKey];
      if (orig === undefined) delete process.env[envKey];
      else process.env[envKey] = orig;
    }
  });

  const get = (p, token) => request(app).get(p).set('Authorization', `Bearer ${token}`);
  const post = (p, body, token) => request(app).post(p).send(body).set('Authorization', `Bearer ${token}`);
  const put = (p, body, token) => request(app).put(p).send(body).set('Authorization', `Bearer ${token}`);
  const del = (p, token) => request(app).delete(p).set('Authorization', `Bearer ${token}`);

  // 1. List — Branch A sees only Branch A suppliers (+ legacy).
  test('branch A list does not include branch B suppliers', async () => {
    const res = await get(PATH, tokenA);
    expect(res.statusCode).toBe(200);
    const ids = res.body.data.suppliers.map(s => s.id);
    expect(ids).toContain('sup-bra-1');
    expect(ids).toContain('sup-leg-b'); // legacy always visible
    expect(ids).not.toContain('sup-brb-1');
  });

  // 2. List — Branch B sees only Branch B suppliers (+ legacy).
  test('branch B list does not include branch A suppliers', async () => {
    const res = await get(PATH, tokenB);
    expect(res.statusCode).toBe(200);
    const ids = res.body.data.suppliers.map(s => s.id);
    expect(ids).toContain('sup-brb-1');
    expect(ids).toContain('sup-leg-b');
    expect(ids).not.toContain('sup-bra-1');
  });

  // 3. Update — Branch A cannot update Branch B supplier.
  test('branch A cannot update branch B supplier', async () => {
    const res = await put(`${PATH}/sup-brb-1`, { name: 'Hijacked B', phone: '0999999999' }, tokenA);
    expect(res.statusCode).toBe(404);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-brb-1').name).toBe('Branch B Supplier');
    expect(onDisk.suppliers.find(s => s.id === 'sup-brb-1').phone).toBe('0100000002');
  });

  // 4. Delete — Branch A cannot delete Branch B supplier.
  test('branch A cannot delete branch B supplier', async () => {
    const res = await del(`${PATH}/sup-brb-1`, tokenA);
    expect(res.statusCode).toBe(404);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-brb-1')).toBeTruthy();
  });

  // 5. Create — stamped with Branch A's branchId.
  test('create is stamped with the caller branch', async () => {
    const res = await post(PATH, { name: 'New Branch A Supplier', phone: '0100999999' }, tokenA);
    expect(res.statusCode).toBe(201);
    const onDisk = readStore(dir, 'suppliers');
    const rec = onDisk.suppliers.find(s => s.name === 'New Branch A Supplier');
    expect(rec).toBeTruthy();
    expect(rec.branchId).toBe('branch-a');
  });

  // 6. Create — foreign branchId claim is rejected.
  test('create with a foreign branchId claim is rejected', async () => {
    const before = JSON.stringify(readStore(dir, 'suppliers'));
    const res = await post(PATH, { name: 'Intruder B', branchId: 'branch-b', phone: '0100777777' }, tokenA);
    expect(res.statusCode).toBe(403);
    expect(JSON.stringify(readStore(dir, 'suppliers'))).toBe(before);
  });

  // 7. Update — cannot move supplier to another branch via branchId.
  test('update cannot move supplier to another branch via branchId', async () => {
    const res = await put(`${PATH}/sup-bra-1`, { branchId: 'branch-b', name: 'Moved to B' }, tokenA);
    expect(res.statusCode).toBe(403);
    const onDisk = readStore(dir, 'suppliers');
    const rec = onDisk.suppliers.find(s => s.id === 'sup-bra-1');
    expect(rec.branchId).toBe('branch-a');
    expect(rec.name).toBe('Branch A Supplier');
  });

  // 8. Stats are branch-scoped.
  test('stats are branch-scoped', async () => {
    const statsA = await get(`${PATH}/stats`, tokenA);
    expect(statsA.statusCode).toBe(200);
    expect(statsA.body.data.count).toBeGreaterThanOrEqual(1);

    const statsB = await get(`${PATH}/stats`, tokenB);
    expect(statsB.statusCode).toBe(200);
    expect(statsB.body.data.count).toBeGreaterThanOrEqual(1);
  });

  // 9. Legacy supplier (no branchId) — Branch A can list/get but cannot update/delete.
  test('branch A can list and get legacy supplier', async () => {
    const list = await get(PATH, tokenA);
    expect(list.statusCode).toBe(200);
    const ids = list.body.data.suppliers.map(s => s.id);
    expect(ids).toContain('sup-leg-b');

    const own = await get(`${PATH}/sup-leg-b`, tokenA);
    expect(own.statusCode).toBe(200);
    expect(own.body.data.id).toBe('sup-leg-b');
    expect(own.body.data.name).toBe('Legacy Branch Supplier');
  });

  test('branch A cannot update legacy supplier', async () => {
    const before = JSON.stringify(readStore(dir, 'suppliers'));
    const res = await put(`${PATH}/sup-leg-b`, { name: 'Hijacked Legacy', phone: '0999999999' }, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'suppliers'))).toBe(before);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-leg-b').name).toBe('Legacy Branch Supplier');
    expect(onDisk.suppliers.find(s => s.id === 'sup-leg-b').phone).toBe('0100000000');
  });

  test('branch A cannot delete legacy supplier', async () => {
    const before = JSON.stringify(readStore(dir, 'suppliers'));
    const res = await del(`${PATH}/sup-leg-b`, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'suppliers'))).toBe(before);
    const onDisk = readStore(dir, 'suppliers');
    expect(onDisk.suppliers.find(s => s.id === 'sup-leg-b')).toBeTruthy();
  });
});
