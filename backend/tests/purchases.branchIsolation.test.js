// Purchases branch isolation tests.
// Verifies that branch-scoped users can read legacy and own-branch purchases
// but cannot write to legacy (no branchId) or cross-branch purchases.
// Uses the real HTTP stack with server-resolved branch scope from user records.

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

// Purchases with branch stamps + legacy (no branchId).
const seedPurchases = {
  invoices: [
    { id: 'PO-BRA-1', invoiceId: 'PB-1001', items: [{ productId: 'p1', qty: 1 }], total: 100, supplier: 'Branch A Supplier', payment: 'cash', branchId: 'branch-a', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    { id: 'PO-BRB-1', invoiceId: 'PB-2001', items: [{ productId: 'p2', qty: 2 }], total: 200, supplier: 'Branch B Supplier', payment: 'credit', branchId: 'branch-b', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    { id: 'PO-LEG-1', invoiceId: 'PL-0001', items: [{ productId: 'pX', qty: 1 }], total: 50, supplier: 'Legacy Supplier', payment: 'cash', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  ]
};

const PATH = '/api/v1/purchases';

describe('Purchases branch isolation', () => {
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
    process.env.ENABLE_BRANCH_ISOLATION = 'true';

    dir = makeTempDataDir('purchases-branch-iso');
    seed(dir, 'companies', companies);
    seed(dir, 'users', users);
    seed(dir, 'purchases', seedPurchases);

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

  // 1. List — Branch A sees Branch A purchases + legacy.
  test('branch A list includes own purchases + legacy, not branch B', async () => {
    const res = await get(PATH, tokenA);
    expect(res.statusCode).toBe(200);
    const ids = res.body.data.invoices.map(i => i.id);
    expect(ids).toContain('PO-BRA-1');
    expect(ids).toContain('PO-LEG-1'); // legacy always visible
    expect(ids).not.toContain('PO-BRB-1');
  });

  // 2. List — Branch B sees Branch B purchases + legacy.
  test('branch B list includes own purchases + legacy, not branch A', async () => {
    const res = await get(PATH, tokenB);
    expect(res.statusCode).toBe(200);
    const ids = res.body.data.invoices.map(i => i.id);
    expect(ids).toContain('PO-BRB-1');
    expect(ids).toContain('PO-LEG-1');
    expect(ids).not.toContain('PO-BRA-1');
  });

  // 3. Get — Branch A can get legacy purchase (read-only visibility).
  test('branch A can get legacy purchase', async () => {
    const res = await get(`${PATH}/PO-LEG-1`, tokenA);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.id).toBe('PO-LEG-1');
    expect(res.body.data.supplier).toBe('Legacy Supplier');
  });

  // 4. Update — Branch A cannot update legacy purchase.
  test('branch A cannot update legacy purchase', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-LEG-1`, { supplier: 'Hijacked Legacy', total: 999 }, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
    const onDisk = readStore(dir, 'purchases');
    expect(onDisk.invoices.find(i => i.id === 'PO-LEG-1').supplier).toBe('Legacy Supplier');
    expect(onDisk.invoices.find(i => i.id === 'PO-LEG-1').total).toBe(50);
  });

  // 5. Delete — Branch A cannot delete legacy purchase.
  test('branch A cannot delete legacy purchase', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await del(`${PATH}/PO-LEG-1`, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
    const onDisk = readStore(dir, 'purchases');
    expect(onDisk.invoices.find(i => i.id === 'PO-LEG-1')).toBeTruthy();
  });

  // 6. Update — Branch A cannot update Branch B purchase.
  test('branch A cannot update branch B purchase', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-BRB-1`, { supplier: 'Hijacked B', total: 999 }, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
    const onDisk = readStore(dir, 'purchases');
    expect(onDisk.invoices.find(i => i.id === 'PO-BRB-1').supplier).toBe('Branch B Supplier');
  });

  // 7. Delete — Branch A cannot delete Branch B purchase.
  test('branch A cannot delete branch B purchase', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await del(`${PATH}/PO-BRB-1`, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
    const onDisk = readStore(dir, 'purchases');
    expect(onDisk.invoices.find(i => i.id === 'PO-BRB-1')).toBeTruthy();
  });

  // 8. Update — Branch A can update own purchase.
  test('branch A can update own purchase', async () => {
    const res = await put(`${PATH}/PO-BRA-1`, { supplier: 'Updated A Supplier', total: 150 }, tokenA);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.supplier).toBe('Updated A Supplier');
    const onDisk = readStore(dir, 'purchases');
    expect(onDisk.invoices.find(i => i.id === 'PO-BRA-1').supplier).toBe('Updated A Supplier');
    expect(onDisk.invoices.find(i => i.id === 'PO-BRA-1').branchId).toBe('branch-a');
  });

  // 11. Update — Branch A cannot transfer own purchase to foreign branch via branchId claim.
  test('branch A cannot transfer own purchase to foreign branch via update', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-BRA-1`, { supplier: 'Updated Again', branchId: 'branch-b' }, tokenA);
    expect(res.statusCode).toBe(403);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  // 12. Update — Branch A cannot null out branchId on own purchase.
  test('branch A cannot remove branchId on own purchase via null', async () => {
    const res = await put(`${PATH}/PO-BRA-1`, { supplier: 'Updated Once More', branchId: null }, tokenA);
    expect(res.statusCode).toBe(200);
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-BRA-1');
    expect(rec.supplier).toBe('Updated Once More');
    expect(rec.branchId).toBe('branch-a');
  });

  // 13. Update — Branch A cannot drop branchId on own purchase by omitting it.
  test('branch A cannot drop branchId on own purchase by omitting it', async () => {
    const res = await put(`${PATH}/PO-BRA-1`, { supplier: 'Final Update' }, tokenA);
    expect(res.statusCode).toBe(200);
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-BRA-1');
    expect(rec.supplier).toBe('Final Update');
    expect(rec.branchId).toBe('branch-a');
  });

  // 9. Create — stamped with caller branch.
  test('create is stamped with caller branch', async () => {
    const res = await post(PATH, { id: 'PO-NEW-A', items: [{ productId: 'p1', qty: 1, price: 10 }], total: 10, supplier: 'New A Supplier' }, tokenA);
    expect(res.statusCode).toBe(201);
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-NEW-A');
    expect(rec).toBeTruthy();
    expect(rec.branchId).toBe('branch-a');
  });

  // 10. Create — foreign branchId claim rejected.
  test('create with foreign branchId claim rejected', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await post(PATH, { id: 'PO-INTRUDER', items: [{ productId: 'p1', qty: 1, price: 5 }], total: 5, branchId: 'branch-b', supplier: 'Intruder' }, tokenA);
    expect(res.statusCode).toBe(403);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });
});

describe('Purchases combined branch + tenant isolation', () => {
  // Verifies update/delete behavior when both ENABLE_BRANCH_ISOLATION and
  // ENABLE_TENANT_PURCHASES_ISOLATION are active simultaneously. Cross-branch
  // and legacy-record write protections must hold under the combined path.
  'use strict';

  const fs = require('fs');
  const request = require('supertest');
  const bcrypt = require('bcryptjs');
  const { startServer } = require('./helpers/testServer');
  const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

  const PATH = '/api/v1/purchases';

  function hash(pw) { return bcrypt.hashSync(pw, 10); }

  const ORIGINAL_ENV_COMBINED = {
    CARRY: process.env.ENABLE_TENANT_CARRY,
    MEM: process.env.ENABLE_TENANT_USER_MEMBERSHIP,
    FILTER: process.env.ENABLE_TENANT_FILTERING,
    ISO: process.env.ENABLE_TENANT_PURCHASES_ISOLATION,
    ENT: process.env.ENABLE_TENANT_ENTITY_ISOLATION,
    SUP: process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION,
    AUTH: process.env.AUTH_REQUIRED,
    BRANCH: process.env.ENABLE_BRANCH_ISOLATION,
    DATA: process.env.DIGITRONICS_DATA_DIR,
  };

  const companies = [
    { id: 'corp-a', name: 'Corp A', code: 'CA', active: true },
    { id: 'corp-b', name: 'Corp B', code: 'CB', active: true }
  ];

  const users = { users: [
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

  const seedPurchases = {
    invoices: [
      { id: 'PO-BRA-1', invoiceId: 'PB-1001', items: [{ productId: 'p1', qty: 1 }], total: 100, supplier: 'Branch A Supplier', payment: 'cash', tenantId: 'corp-a', branchId: 'branch-a', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      { id: 'PO-BRB-1', invoiceId: 'PB-2001', items: [{ productId: 'p2', qty: 2 }], total: 200, supplier: 'Branch B Supplier', payment: 'credit', tenantId: 'corp-b', branchId: 'branch-b', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      { id: 'PO-LEG-1', invoiceId: 'PL-0001', items: [{ productId: 'pX', qty: 1 }], total: 50, supplier: 'Legacy Supplier', payment: 'cash', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
    ]
  };

  let app;
  let dir;
  let tokenA;

  beforeAll(async () => {
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.ENABLE_TENANT_FILTERING = 'true';
    process.env.ENABLE_TENANT_PURCHASES_ISOLATION = 'true';
    process.env.ENABLE_TENANT_ENTITY_ISOLATION = 'false';
    process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'true';
    process.env.AUTH_REQUIRED = 'true';
    process.env.ENABLE_BRANCH_ISOLATION = 'true';

    dir = makeTempDataDir('purchases-combined-iso');
    seed(dir, 'companies', companies);
    seed(dir, 'users', users);
    seed(dir, 'purchases', seedPurchases);

    const s = await startServer(dir, { AUTH_REQUIRED: 'true' });
    app = s.app;

    async function loginAs(username, company) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ username, password: 'Pass#123', company });
      return res.body && res.body.data ? res.body.data.accessToken : undefined;
    }
    tokenA = await loginAs('branchA', 'corp-a');
  });

  afterAll(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    for (const [envKey, origKey] of [
      ['ENABLE_TENANT_CARRY', 'CARRY'],
      ['ENABLE_TENANT_USER_MEMBERSHIP', 'MEM'],
      ['ENABLE_TENANT_FILTERING', 'FILTER'],
      ['ENABLE_TENANT_PURCHASES_ISOLATION', 'ISO'],
      ['ENABLE_TENANT_ENTITY_ISOLATION', 'ENT'],
      ['ENABLE_TENANT_SUPPLIERS_ISOLATION', 'SUP'],
      ['AUTH_REQUIRED', 'AUTH'],
      ['ENABLE_BRANCH_ISOLATION', 'BRANCH'],
      ['DIGITRONICS_DATA_DIR', 'DATA']
    ]) {
      const orig = ORIGINAL_ENV_COMBINED[origKey];
      if (orig === undefined) delete process.env[envKey];
      else process.env[envKey] = orig;
    }
  });

  const put = (p, body, token) => request(app).put(p).send(body).set('Authorization', `Bearer ${token}`);
  const del = (p, token) => request(app).delete(p).set('Authorization', `Bearer ${token}`);

  // 1. Cross-branch update rejection under combined isolation.
  test('branch A cannot update branch B purchase (combined isolation)', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-BRB-1`, { supplier: 'Hijacked B', total: 999 }, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  // 2. Cross-branch delete rejection under combined isolation.
  test('branch A cannot delete branch B purchase (combined isolation)', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await del(`${PATH}/PO-BRB-1`, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  // 3. Legacy record write protection under combined isolation (no tenantId).
  test('branch A cannot update legacy purchase (combined isolation)', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-LEG-1`, { supplier: 'Hijacked Legacy', total: 999 }, tokenA);
    expect(res.statusCode).toBe(404);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  // 4. Own-branch update succeeds with branchId preserved under combined isolation.
  test('branch A can update own purchase with branchId preserved (combined isolation)', async () => {
    const res = await put(`${PATH}/PO-BRA-1`, { supplier: 'Updated A Supplier', total: 150 }, tokenA);
    expect(res.statusCode).toBe(200);
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-BRA-1');
    expect(rec.supplier).toBe('Updated A Supplier');
    expect(rec.branchId).toBe('branch-a');
    expect(rec.tenantId).toBe('corp-a');
  });

  // 5. BranchId cannot be nulled via update under combined isolation.
  test('branch A cannot null branchId on own purchase (combined isolation)', async () => {
    const res = await put(`${PATH}/PO-BRA-1`, { supplier: 'Updated Again', branchId: null }, tokenA);
    expect(res.statusCode).toBe(200);
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-BRA-1');
    expect(rec.supplier).toBe('Updated Again');
    expect(rec.branchId).toBe('branch-a');
  });
});
