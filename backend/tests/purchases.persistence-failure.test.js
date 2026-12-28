// Purchases persistence failure regression tests.
// Verifies that update/delete surface persistence errors instead of success
// when the underlying storage write returns false or rejects.
// Two paths are covered:
//   - Tenant isolation path (ENABLE_TENANT_PURCHASES_ISOLATION=true) via
//     BaseRepository.updateAsync/deleteAsync -> storageAdapter.writeAsync
//   - Legacy path (isolation off) via _save() -> repository.writeAsync -> storageAdapter.writeAsync
//
// Uses isolated temporary test data and restores mocks/configuration after every test.

'use strict';

const fs = require('fs');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');

const ORIGINAL_ENV = {
  CARRY: process.env.ENABLE_TENANT_CARRY,
  MEM: process.env.ENABLE_TENANT_USER_MEMBERSHIP,
  FILTER: process.env.ENABLE_TENANT_FILTERING,
  ISO: process.env.ENABLE_TENANT_PURCHASES_ISOLATION,
  ENT: process.env.ENABLE_TENANT_ENTITY_ISOLATION,
  SUP: process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION,
  AUTH: process.env.AUTH_REQUIRED,
  DATA: process.env.DIGITRONICS_DATA_DIR,
};

function resetEnv() {
  for (const [key, origKey] of [
    ['ENABLE_TENANT_CARRY', 'CARRY'],
    ['ENABLE_TENANT_USER_MEMBERSHIP', 'MEM'],
    ['ENABLE_TENANT_FILTERING', 'FILTER'],
    ['ENABLE_TENANT_PURCHASES_ISOLATION', 'ISO'],
    ['ENABLE_TENANT_ENTITY_ISOLATION', 'ENT'],
    ['ENABLE_TENANT_SUPPLIERS_ISOLATION', 'SUP'],
    ['AUTH_REQUIRED', 'AUTH'],
    ['DIGITRONICS_DATA_DIR', 'DATA'],
  ]) {
    const orig = ORIGINAL_ENV[origKey];
    if (orig === undefined) delete process.env[key];
    else process.env[key] = orig;
  }
}

function hash(pw) { return bcrypt.hashSync(pw, 10); }

const PATH = '/api/v1/purchases';

function seedUsers(dir) {
  seed(dir, 'users', {
    users: [
      {
        id: 'u-a', username: 'adminA', password: hash('Pass#123'), role: 'Owner',
        fullName: 'Admin A', tenantIds: ['corp-a'], tenantRoles: { 'corp-a': 'Owner' },
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      },
    ],
  });
}

function seedCompanies(dir) {
  seed(dir, 'companies', [
    { id: 'corp-a', name: 'Corp A', code: 'CA', active: true },
  ]);
}

async function loginAs(app, _company) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ username: 'adminA', password: 'Pass#123' });
  return res.body && res.body.data ? res.body.data.accessToken : undefined;
}

describe('Purchases persistence failure — tenant isolation path', () => {
  let app;
  let dir;
  let storageAdapter;
  let token;

  beforeEach(async () => {
    dir = makeTempDataDir('purchases-persist-iso');

    process.env.DIGITRONICS_DATA_DIR = dir;
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.ENABLE_TENANT_FILTERING = 'true';
    process.env.ENABLE_TENANT_PURCHASES_ISOLATION = 'true';
    process.env.ENABLE_TENANT_ENTITY_ISOLATION = 'false';
    process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'true';
    process.env.AUTH_REQUIRED = 'true';

    seed(dir, 'purchases', {
      invoices: [
        { id: 'PO-A-1', invoiceId: 'PA-1001', items: [{ productId: 'p1', qty: 10 }], total: 100, supplier: 'Supplier A', payment: 'cash', tenantId: 'corp-a', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ],
    });
    seed(dir, 'companies', [
      { id: 'corp-a', name: 'Corp A', code: 'CA', active: true },
      { id: 'corp-b', name: 'Corp B', code: 'CB', active: true },
    ]);
    seed(dir, 'suppliers', {
      suppliers: [
        { id: 'SUP-B-1', name: 'Supplier B', phone: '0100000001', tenantId: 'corp-b', balance: 200, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ],
    });
    seed(dir, 'users', {
      users: [
        {
          id: 'u-a', username: 'adminA', password: hash('Pass#123'), role: 'Owner',
          fullName: 'Admin A', tenantIds: ['corp-a'], tenantRoles: { 'corp-a': 'Owner' },
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        },
        {
          id: 'u-b', username: 'adminB', password: hash('Pass#123'), role: 'Owner',
          fullName: 'Admin B', tenantIds: ['corp-b'], tenantRoles: { 'corp-b': 'Owner' },
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        },
      ],
    });

    const s = await startServer(dir, { AUTH_REQUIRED: 'true' });
    app = s.app;
    storageAdapter = require('../repositories/storageAdapter');

    // Login WITHOUT company param so tenant is derived from user's single membership
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'adminA', password: 'Pass#123' });
    token = loginRes.body && loginRes.body.data ? loginRes.body.data.accessToken : undefined;
  });

  afterEach(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    jest.restoreAllMocks();
    resetEnv();
  });

  const put = (p, body) => request(app).put(p).send(body).set('Authorization', `Bearer ${token}`);
  const del = (p) => request(app).delete(p).set('Authorization', `Bearer ${token}`);

  test('writeAsync false causes updateAsync null → HTTP 500 persistence failure, not success', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-A-1`, { supplier: 'Updated' });
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Failed to persist update');
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  test('deleteAsync returns false → HTTP 500 persistence failure, not success', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await del(`${PATH}/PO-A-1`);
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Failed to persist deletion');
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  test('updateAsync rejects → error surfaced as HTTP 500', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    const res = await put(`${PATH}/PO-A-1`, { supplier: 'Updated' });
    expect(res.statusCode).toBe(500);
  });

  test('createAsync writeAsync false → HTTP 500 persistence failure on create', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await request(app)
      .post(PATH)
      .send({ id: 'PO-CREATE-FAIL', items: [{ productId: 'p1', qty: 1 }], total: 10, supplier: 'New Supplier' })
      .set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Failed to persist invoice');
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  test('deleteAsync rejects → error surfaced as HTTP 500', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    const res = await del(`${PATH}/PO-A-1`);
    expect(res.statusCode).toBe(500);
  });

  test('genuinely missing invoice → 404, not 500', async () => {
    const res = await put(`${PATH}/PO-NONEXISTENT`, { supplier: 'Updated' });
    expect(res.statusCode).toBe(404);
  });

  test('successful isolated update refreshes updatedAt to a fresh ISO timestamp', async () => {
    const before = await request(app)
      .get(`${PATH}/PO-A-1`)
      .set('Authorization', `Bearer ${token}`);
    expect(before.statusCode).toBe(200);
    const beforeUpdatedAt = before.body.data.updatedAt;
    await new Promise(resolve => setTimeout(resolve, 5));
    const res = await request(app)
      .put(`${PATH}/PO-A-1`)
      .send({ supplier: 'Updated Supplier' })
      .set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.updatedAt).toBeTruthy();
    expect(res.body.data.updatedAt).not.toBe(beforeUpdatedAt);
    expect(new Date(res.body.data.updatedAt).toISOString()).toBe(res.body.data.updatedAt);
    expect(res.body.data.supplier).toBe('Updated Supplier');
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-A-1');
    expect(rec.supplier).toBe('Updated Supplier');
    expect(rec.updatedAt).toBe(res.body.data.updatedAt);
  });

  test('create purchase with foreign-tenant supplier is rejected before persistence', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await request(app)
      .post(PATH)
      .send({ id: 'PO-FOREIGN-SUP', items: [{ productId: 'p1', qty: 1 }], total: 10, supplier: 'Foreign Supplier', supplierId: 'SUP-B-1' })
      .set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
    const onDisk = readStore(dir, 'purchases');
    expect(onDisk.invoices.find(i => i.id === 'PO-FOREIGN-SUP')).toBeUndefined();
  });

  test('update purchase to reference foreign-tenant supplier is rejected before persistence', async () => {
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await request(app)
      .put(`${PATH}/PO-A-1`)
      .send({ supplierId: 'SUP-B-1' })
      .set('Authorization', `Bearer ${token}`);
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
    const onDisk = readStore(dir, 'purchases');
    const rec = onDisk.invoices.find(i => i.id === 'PO-A-1');
    expect(rec.supplierId).toBeUndefined();
  });
});

describe('Purchases persistence failure — legacy path (isolation off)', () => {
  let app;
  let dir;
  let storageAdapter;
  let token;

  beforeEach(async () => {
    dir = makeTempDataDir('purchases-persist-legacy');

    process.env.DIGITRONICS_DATA_DIR = dir;
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.ENABLE_TENANT_FILTERING = 'true';
    process.env.ENABLE_TENANT_PURCHASES_ISOLATION = 'false';
    process.env.ENABLE_TENANT_ENTITY_ISOLATION = 'false';
    process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'false';
    process.env.AUTH_REQUIRED = 'true';

    seed(dir, 'purchases', {
      invoices: [
        { id: 'PO-A-1', invoiceId: 'PA-1001', items: [{ productId: 'p1', qty: 10 }], total: 100, supplier: 'Supplier A', payment: 'cash', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ],
    });
    seedCompanies(dir);
    seedUsers(dir);

    const s = await startServer(dir, { AUTH_REQUIRED: 'true' });
    app = s.app;
    storageAdapter = require('../repositories/storageAdapter');

    token = await loginAs(app, 'corp-a');
  });

  afterEach(() => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
    jest.restoreAllMocks();
    resetEnv();
  });

  const put = (p, body) => request(app).put(p).send(body).set('Authorization', `Bearer ${token}`);
  const del = (p) => request(app).delete(p).set('Authorization', `Bearer ${token}`);

  test('writeAsync returns false → legacy update HTTP 500 persistence failure', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await put(`${PATH}/PO-A-1`, { supplier: 'Updated' });
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Failed to persist update');
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  test('writeAsync returns false → legacy delete HTTP 500 persistence failure', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockResolvedValue(false);
    const before = JSON.stringify(readStore(dir, 'purchases'));
    const res = await del(`${PATH}/PO-A-1`);
    expect(res.statusCode).toBe(500);
    expect(res.body.message).toBe('Failed to persist deletion');
    expect(JSON.stringify(readStore(dir, 'purchases'))).toBe(before);
  });

  test('writeAsync rejects → legacy update error surfaced as HTTP 500', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    const res = await put(`${PATH}/PO-A-1`, { supplier: 'Updated' });
    expect(res.statusCode).toBe(500);
  });

  test('writeAsync rejects → legacy delete error surfaced as HTTP 500', async () => {
    jest.spyOn(storageAdapter, 'writeAsync').mockRejectedValue(new Error('disk full'));
    const res = await del(`${PATH}/PO-A-1`);
    expect(res.statusCode).toBe(500);
  });

  test('genuinely missing invoice → 404, not 500', async () => {
    const res = await put(`${PATH}/PO-NONEXISTENT`, { supplier: 'Updated' });
    expect(res.statusCode).toBe(404);
  });
});
