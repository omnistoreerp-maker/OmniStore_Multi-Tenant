'use strict';
// KPI Tenant Isolation — BranchManager workspace KPI reads
//
// Verifies that the BranchManager workspace KPI endpoints
//   GET /api/v1/sales/stats
//   GET /api/v1/customers/stats
//   GET /api/v1/inventory/stats
// return tenant-scoped aggregates (all branches of the authenticated tenant,
// never another tenant's data) and are not influenced by client-supplied
// tenant/branch claims.
//
// Run with ALL tenant/branch isolation flags OFF (production default) to
// prove the cross-tenant exposure, then with flags ON to confirm filtering
// still works when enabled.
//
// READ-ONLY verification: no production data, no config defaults changed.

const fs = require('fs');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');

function hash(pw) { return bcrypt.hashSync(pw, 10); }

const companies = [
  { id: 'corp-a', name: 'Corp A', code: 'CA', active: true },
  { id: 'corp-b', name: 'Corp B', code: 'CB', active: true }
];

const users = { users: [
  { id: 'u-bm-a', username: 'bma', password: hash('Pass#123'), role: 'BranchManager', fullName: 'BM A', tenantIds: ['corp-a'], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'u-bm-b', username: 'bmb', password: hash('Pass#123'), role: 'BranchManager', fullName: 'BM B', tenantIds: ['corp-b'], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
]};

const salesRecords = { invoices: [
  { id: 'INV-A-1', total: 100, customer: 'A1', payment: 'cash', tenantId: 'corp-a', branchId: 'branch-a1', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'INV-A-2', total: 200, customer: 'A2', payment: 'cash', tenantId: 'corp-a', branchId: 'branch-a2', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'INV-B-1', total: 999, customer: 'B1', payment: 'cash', tenantId: 'corp-b', branchId: 'branch-b1', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'INV-LEG-1', total: 50, customer: 'Legacy', payment: 'cash', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } // legacy: no tenantId
]};

const customerRecords = { customers: [
  { id: 'cust-a-1', name: 'A Customer 1', phone: '111', balance: 100, tenantId: 'corp-a', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'cust-a-2', name: 'A Customer 2', phone: '', balance: 0, tenantId: 'corp-a', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'cust-b-1', name: 'B Customer 1', phone: '222', balance: 500, tenantId: 'corp-b', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
]};

let server, dataDir, tokenBma, tokenBmb;

registerCleanup(() => [server], () => [dataDir]);

beforeAll(async () => {
  // Production defaults: tenant carry ON, all isolation flags OFF
  process.env.ENABLE_TENANT_ROLES = 'true';
  process.env.ENABLE_TENANT_CARRY = 'true';
  process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
  process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
  process.env.AUTH_REQUIRED = 'true';
  delete process.env.ENABLE_TENANT_FILTERING;
  delete process.env.ENABLE_TENANT_METADATA;
  delete process.env.ENABLE_TENANT_SALES_ISOLATION;
  delete process.env.ENABLE_BRANCH_ISOLATION;
  delete process.env.ENABLE_TENANT_ENTITY_ISOLATION;

  dataDir = makeTempDataDir('kpi-tenant-iso');
  seed(dataDir, 'companies', companies);
  seed(dataDir, 'users', users);
  seed(dataDir, 'sales', salesRecords);
  seed(dataDir, 'customers', customerRecords);
  server = await startServer(dataDir, { AUTH_REQUIRED: 'true' });

  const login = async (app, username, password, company) => {
    const res = await request(app).post('/api/v1/auth/login').send({ username, password, company });
    if (res.statusCode !== 200) throw new Error(`login(${username}) failed: ${res.statusCode} ${JSON.stringify(res.body)}`);
    return res.body.data.accessToken;
  };
  tokenBma = await login(server.app, 'bma', 'Pass#123', 'corp-a');
  tokenBmb = await login(server.app, 'bmb', 'Pass#123', 'corp-b');
});

afterAll(() => {
  if (dataDir) { try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {} }
  delete process.env.ENABLE_TENANT_ROLES;
  delete process.env.ENABLE_TENANT_CARRY;
  delete process.env.ENABLE_MULTI_COMPANY_LOGIN;
  delete process.env.ENABLE_TENANT_USER_MEMBERSHIP;
  delete process.env.AUTH_REQUIRED;
});

const get = (app, path, token) => request(app).get(path).set('Authorization', `Bearer ${token}`);

describe('BranchManager KPI tenant isolation (isolation flags OFF — production default)', () => {
  describe('GET /api/v1/sales/stats', () => {
    test('BranchManager A sees tenant-wide sales (A1 + A2 + legacy), excludes Tenant B', async () => {
      const res = await get(server.app, '/api/v1/sales/stats', tokenBma);
      expect(res.statusCode).toBe(200);
      // corp-a invoices INV-A-1 (100) + INV-A-2 (200) + legacy INV-LEG-1 (50) = count 3, total 350
      // Tenant B invoice INV-B-1 (999) MUST be excluded
      expect(res.body.data.count).toBe(3);
      expect(res.body.data.totalSales).toBe(350);
      expect(res.body.data.count).not.toBe(4); // 4 would mean corp-b's invoice leaked in
    });

    test('Tenant B user sees Tenant B sales only, excludes Tenant A', async () => {
      const res = await get(server.app, '/api/v1/sales/stats', tokenBmb);
      expect(res.statusCode).toBe(200);
      // corp-b invoice INV-B-1 (999) + legacy INV-LEG-1 (50) = count 2, total 1049
      expect(res.body.data.count).toBe(2);
      expect(res.body.data.totalSales).toBe(1049);
    });
  });

  describe('GET /api/v1/customers/stats', () => {
    test('BranchManager A sees tenant-wide customers only, excludes Tenant B', async () => {
      const res = await get(server.app, '/api/v1/customers/stats', tokenBma);
      expect(res.statusCode).toBe(200);
      // corp-a customers cust-a-1 (phone) + cust-a-2 (no phone, no balance) = count 2, withPhone 1, withBalance 1
      // Tenant B customer cust-b-1 MUST be excluded
      expect(res.body.data.count).toBe(2);
      expect(res.body.data.withPhone).toBe(1);
      expect(res.body.data.withBalance).toBe(1);
      expect(res.body.data.count).not.toBe(3); // 3 would mean corp-b's customer leaked in
    });

    test('Tenant B user sees Tenant B customers only', async () => {
      const res = await get(server.app, '/api/v1/customers/stats', tokenBmb);
      expect(res.statusCode).toBe(200);
      // corp-b customer cust-b-1 (phone, balance 500) = count 1, withPhone 1, withBalance 1
      expect(res.body.data.count).toBe(1);
      expect(res.body.data.withPhone).toBe(1);
      expect(res.body.data.withBalance).toBe(1);
    });
  });

  describe('GET /api/v1/inventory/stats', () => {
    test('inventory stats are global-catalog (not tenant-scoped): same for both tenants', async () => {
      const a = await get(server.app, '/api/v1/inventory/stats', tokenBma);
      const b = await get(server.app, '/api/v1/inventory/stats', tokenBmb);
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
      // Products store is GLOBAL — both tenants see the identical product catalog count.
      // This is NOT tenant-owned stock; presenting it as tenant-specific inventory
      // would misrepresent data ownership.
      expect(a.body.data.count).toBe(b.body.data.count);
      expect(a.body.data.serialized).toBe(b.body.data.serialized);
    });
  });

  describe('Client tampering cannot change tenant scope (sales/stats)', () => {
    test('query tenantId=corp-b does not reveal Tenant B data to BranchManager A', async () => {
      const res = await request(server.app)
        .get('/api/v1/sales/stats?tenantId=corp-b')
        .set('Authorization', `Bearer ${tokenBma}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.count).toBe(3); // still tenant-a scope
    });

    test('query branchId=branch-b1 does not restrict BranchManager A to one branch', async () => {
      const res = await request(server.app)
        .get('/api/v1/sales/stats?branchId=branch-b1')
        .set('Authorization', `Bearer ${tokenBma}`);
      expect(res.statusCode).toBe(200);
      // BranchManager sees all branches of tenant-a: count stays 3 (tenant-wide)
      expect(res.body.data.count).toBe(3);
    });

    test('x-tenant-id header does not override server-authoritative tenant context', async () => {
      const res = await request(server.app)
        .get('/api/v1/sales/stats')
        .set('Authorization', `Bearer ${tokenBma}`)
        .set('x-tenant-id', 'corp-b');
      expect(res.statusCode).toBe(200);
      expect(res.body.data.count).toBe(3); // still tenant-a scope
    });
  });
});

describe('BranchManager KPI tenant isolation (isolation flags ON)', () => {
  // Same assertions with isolation enabled to confirm filtering still works
  // and is not broken by the fix.
  let serverOn, dataDirOn, tokenBmaOn;

  beforeAll(async () => {
    process.env.ENABLE_TENANT_ROLES = 'true';
    process.env.ENABLE_TENANT_CARRY = 'true';
    process.env.ENABLE_MULTI_COMPANY_LOGIN = 'true';
    process.env.ENABLE_TENANT_USER_MEMBERSHIP = 'true';
    process.env.AUTH_REQUIRED = 'true';
    process.env.ENABLE_TENANT_FILTERING = 'true';
    process.env.ENABLE_TENANT_METADATA = 'true';
    process.env.ENABLE_TENANT_SALES_ISOLATION = 'true';
    delete process.env.ENABLE_BRANCH_ISOLATION;
    delete process.env.ENABLE_TENANT_ENTITY_ISOLATION;

    dataDirOn = makeTempDataDir('kpi-tenant-iso-on');
    seed(dataDirOn, 'companies', companies);
    seed(dataDirOn, 'users', users);
    seed(dataDirOn, 'sales', salesRecords);
    seed(dataDirOn, 'customers', customerRecords);
    const s = await startServer(dataDirOn, { AUTH_REQUIRED: 'true' });
    serverOn = s.app;

    const login = async (username, password, company) => {
      const res = await request(s.app).post('/api/v1/auth/login').send({ username, password, company });
      if (res.statusCode !== 200) throw new Error(`login(${username}) failed: ${res.statusCode} ${JSON.stringify(res.body)}`);
      return res.body.data.accessToken;
    };
    tokenBmaOn = await login('bma', 'Pass#123', 'corp-a');
  });

  afterAll(() => {
    if (dataDirOn) { try { fs.rmSync(dataDirOn, { recursive: true, force: true }); } catch (_) {} }
    delete process.env.ENABLE_TENANT_ROLES;
    delete process.env.ENABLE_TENANT_CARRY;
    delete process.env.ENABLE_MULTI_COMPANY_LOGIN;
    delete process.env.ENABLE_TENANT_USER_MEMBERSHIP;
    delete process.env.AUTH_REQUIRED;
    delete process.env.ENABLE_TENANT_FILTERING;
    delete process.env.ENABLE_TENANT_METADATA;
    delete process.env.ENABLE_TENANT_SALES_ISOLATION;
  });

  const getOn = (path, token) => request(serverOn).get(path).set('Authorization', `Bearer ${token}`);

  test('sales/stats tenant-scoped with isolation ON', async () => {
    const res = await getOn('/api/v1/sales/stats', tokenBmaOn);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.count).toBe(3);
    expect(res.body.data.totalSales).toBe(350);
  });

  test('customers/stats tenant-scoped with isolation ON', async () => {
    const res = await getOn('/api/v1/customers/stats', tokenBmaOn);
    expect(res.statusCode).toBe(200);
    expect(res.body.data.count).toBe(2);
    expect(res.body.data.withPhone).toBe(1);
    expect(res.body.data.withBalance).toBe(1);
  });
});
