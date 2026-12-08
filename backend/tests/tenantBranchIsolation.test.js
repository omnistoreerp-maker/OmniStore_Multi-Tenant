// Tenant and Branch Isolation Tests (Phase F.3 / P0)
//
// Verifies:
//   - Cross-tenant: User A cannot read/create/update/delete Tenant B records
//   - Cross-branch: Branch A cannot read/modify Branch B restricted records
//   - Client-supplied tenant/branch identifiers cannot override server-resolved context
//   - Anonymous requests cannot access protected business data
//   - Valid authorized users retain permitted access
//
// Uses isolated temp data directories — never touches production data.
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed } = require('./helpers/testData');
const { registerCleanup } = require('./helpers/cleanup');

function hash(pw) { return bcrypt.hashSync(pw, 10); }

const now = new Date().toISOString();

// Two isolated tenants, each with an Owner and BranchManagers per branch.
const USERS = { users: [
  // Tenant A — Owner
  { id: 'u-a-owner', username: 'aowner', password: hash('Aowner#123'), role: 'Owner', tenantId: 'tenant-a', tenantIds: ['tenant-a'], createdAt: now, updatedAt: now },
  // Tenant A — BranchManager, branch A1
  { id: 'u-a-bm-a1', username: 'abma1', password: hash('AbmA1#123'), role: 'BranchManager', tenantId: 'tenant-a', tenantIds: ['tenant-a'], branchId: 'A1', tenantRoles: { 'tenant-a': 'BranchManager' }, createdAt: now, updatedAt: now },
  // Tenant A — BranchManager, branch A2
  { id: 'u-a-bm-a2', username: 'abma2', password: hash('AbmA2#123'), role: 'BranchManager', tenantId: 'tenant-a', tenantIds: ['tenant-a'], branchId: 'A2', tenantRoles: { 'tenant-a': 'BranchManager' }, createdAt: now, updatedAt: now },
  // Tenant B — Owner
  { id: 'u-b-owner', username: 'bowner', password: hash('Bowner#123'), role: 'Owner', tenantId: 'tenant-b', tenantIds: ['tenant-b'], createdAt: now, updatedAt: now },
  // Tenant B — BranchManager, branch B1
  { id: 'u-b-bm-b1', username: 'bbmb1', password: hash('BbmB1#123'), role: 'BranchManager', tenantId: 'tenant-b', tenantIds: ['tenant-b'], branchId: 'B1', tenantRoles: { 'tenant-b': 'BranchManager' }, createdAt: now, updatedAt: now },
]};

// Seed companies for tenant carry resolution
const COMPANIES = [
  { id: 'tenant-a', code: 'TENA', name: 'Tenant A', active: true },
  { id: 'tenant-b', code: 'TENB', name: 'Tenant B', active: true },
];

let server, dataDir, tokens;

registerCleanup(() => [server], () => [dataDir]);

async function loginAs(app, username, password) {
  const res = await request(app).post('/api/v1/auth/login').send({ username, password });
  if (res.statusCode !== 200) throw new Error(`login(${username}) failed: ${res.statusCode} ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken;
}

function salePayload(id, override) {
  return { id, items: [{ productId: 'p1', qty: 1, price: 10 }], total: 10, customer: 'Test', payment: 'cash', ...override };
}

function getInvoices(res) {
  const data = res.body.data;
  return data && data.invoices ? data.invoices : (Array.isArray(data) ? data : []);
}

beforeAll(async () => {
  process.env.AUTH_REQUIRED = 'true';
  process.env.ENABLE_BRANCH_ISOLATION = 'true';
  process.env.ENABLE_TENANT_SALES_ISOLATION = 'true';
  dataDir = makeTempDataDir('tenant-branch-isolation');
  seed(dataDir, 'users', USERS);
  seed(dataDir, 'companies', COMPANIES);
  server = await startServer(dataDir, { AUTH_REQUIRED: 'true', ENABLE_BRANCH_ISOLATION: 'true', ENABLE_TENANT_SALES_ISOLATION: 'true' });

  tokens = {
    aowner: await loginAs(server.app, 'aowner', 'Aowner#123'),
    abma1: await loginAs(server.app, 'abma1', 'AbmA1#123'),
    abma2: await loginAs(server.app, 'abma2', 'AbmA2#123'),
    bowner: await loginAs(server.app, 'bowner', 'Bowner#123'),
    bbmb1: await loginAs(server.app, 'bbmb1', 'BbmB1#123'),
  };
});

afterAll(() => {
  if (dataDir) { try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (_) {} }
  delete process.env.AUTH_REQUIRED;
  delete process.env.ENABLE_BRANCH_ISOLATION;
  delete process.env.ENABLE_TENANT_SALES_ISOLATION;
});

describe('Cross-tenant isolation', () => {
  test('Tenant A Owner cannot read Tenant B sales', async () => {
    // Tenant B owner creates a sale in tenant B
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner)
      .send(salePayload('B-SALE-1'));
    expect(createRes.statusCode).toBe(201);

    // Tenant A owner lists sales — should only see tenant A sales
    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(res.statusCode).toBe(200);
    const invoices = getInvoices(res);
    const hasBSale = invoices.some(s => s.id === 'B-SALE-1');
    expect(hasBSale).toBe(false);
  });

  test('Tenant A Owner cannot create a sale with tenant-b client claim', async () => {
    const res = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send(salePayload('A-CROSS-1', { tenantId: 'tenant-b' }));
    // Client-supplied tenantId must not override server-resolved tenant context.
    // 400 = validation rejects client-supplied tenantId; 403 = authorization blocks.
    expect([400, 403]).toContain(res.statusCode);
  });

  test('Tenant B Owner cannot read Tenant A sales', async () => {
    // Tenant A owner creates a sale
    await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send(salePayload('A-SALE-1'));

    // Tenant B owner lists sales — should not see tenant A sale
    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner);
    expect(res.statusCode).toBe(200);
    const invoices = getInvoices(res);
    const hasASale = invoices.some(s => s.id === 'A-SALE-1');
    expect(hasASale).toBe(false);
  });

  test('Tenant A Owner cannot update Tenant B sale', async () => {
    // Tenant B owner creates a sale
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner)
      .send(salePayload('B-UPDATE-1'));
    expect(createRes.statusCode).toBe(201);

    // Tenant A owner tries to update it — 404 because not visible in tenant A scope
    const res = await request(server.app).put('/api/v1/sales/B-UPDATE-1')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send({ total: 999 });
    expect(res.statusCode).toBe(404);
  });

  test('Tenant A Owner cannot delete Tenant B sale', async () => {
    // Tenant B owner creates a sale
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner)
      .send(salePayload('B-DELETE-1'));
    expect(createRes.statusCode).toBe(201);

    // Tenant A owner tries to delete it — 404 because not visible in tenant A scope
    const res = await request(server.app).delete('/api/v1/sales/B-DELETE-1')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(res.statusCode).toBe(404);
  });
});

describe('Cross-branch isolation within tenant A', () => {
  test('BranchManager A1 cannot read Branch A2 sales', async () => {
    // BranchManager A2 creates a sale (server-stamped A2)
    await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2)
      .send(salePayload('A2-SALE-1'));

    // BranchManager A1 lists sales — should be scoped to A1 only
    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma1);
    expect(res.statusCode).toBe(200);
    const invoices = getInvoices(res);
    const hasA2Sale = invoices.some(s => s.id === 'A2-SALE-1');
    expect(hasA2Sale).toBe(false);
  });

  test('BranchManager A1 cannot create a sale claiming branch A2', async () => {
    const res = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma1)
      .send(salePayload('A1-CROSS-1', { branchId: 'A2' }));
    // Client-supplied branchId must not override server-resolved branch context.
    expect([400, 403]).toContain(res.statusCode);
  });

  test('BranchManager A1 cannot update Branch A2 sale', async () => {
    // BranchManager A2 creates a sale
    await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2)
      .send(salePayload('A2-UPDATE-1'));

    // BranchManager A1 tries to update it — 404 because not visible in branch A1 scope
    const res = await request(server.app).put('/api/v1/sales/A2-UPDATE-1')
      .set('Authorization', 'Bearer ' + tokens.abma1)
      .send({ total: 999 });
    expect(res.statusCode).toBe(404);
  });

  test('Tenant A Owner (no branch scope) can read all branches', async () => {
    // BranchManager A1 creates a sale
    await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma1)
      .send(salePayload('A1-OWNER-SEE-1'));

    // BranchManager A2 creates a sale
    await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2)
      .send(salePayload('A2-OWNER-SEE-1'));

    // Owner can see both
    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(res.statusCode).toBe(200);
    const invoices = getInvoices(res);
    const ids = invoices.map(s => s.id);
    expect(ids).toContain('A1-OWNER-SEE-1');
    expect(ids).toContain('A2-OWNER-SEE-1');
  });
});

describe('Client override defense', () => {
  test('Client X-Tenant-Id header cannot override server tenant context', async () => {
    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .set('X-Tenant-Id', 'tenant-b');
    expect(res.statusCode).toBe(200);
    // Response should only contain tenant-a data, not tenant-b
    const invoices = getInvoices(res);
    const hasBTenant = invoices.some(s => s.tenantId === 'tenant-b');
    expect(hasBTenant).toBe(false);
  });

  test('Client X-Branch-Id header cannot override server branch context', async () => {
    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma1)
      .set('X-Branch-Id', 'A2');
    expect(res.statusCode).toBe(200);
    // BranchManager A1 should only see A1-scoped sales regardless of header
    const invoices = getInvoices(res);
    const hasA2Branch = invoices.some(s => s.branchId === 'A2');
    expect(hasA2Branch).toBe(false);
  });

  test('Anonymous request cannot access protected business API', async () => {
    const res = await request(server.app).get('/api/v1/sales');
    expect(res.statusCode).toBe(401);
  });

  test('Anonymous request cannot create protected resource', async () => {
    const res = await request(server.app).post('/api/v1/sales')
      .send(salePayload('ANON-1'));
    expect(res.statusCode).toBe(401);
  });

  test('Valid authenticated user retains permitted access to own tenant', async () => {
    // Tenant A owner creates and reads their own sale
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send(salePayload('A-OWN-1'));
    expect(createRes.statusCode).toBe(201);

    const res = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(res.statusCode).toBe(200);
    const invoices = getInvoices(res);
    const hasOwn = invoices.some(s => s.id === 'A-OWN-1');
    expect(hasOwn).toBe(true);
  });
});

describe('Cross-tenant create — persistence verification', () => {
  test('Tenant A Owner create to tenant-b is rejected AND no record persisted in tenant-b', async () => {
    // Tenant A owner attempts to create a sale claiming tenant-b
    const res = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send(salePayload('A-TO-B-CREATE', { tenantId: 'tenant-b' }));
    expect([400, 403]).toContain(res.statusCode);

    // Verify no record was persisted in tenant-b by listing tenant-b sales
    const listRes = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner);
    expect(listRes.statusCode).toBe(200);
    const invoices = getInvoices(listRes);
    const hasCrossTenant = invoices.some(s => s.id === 'A-TO-B-CREATE');
    expect(hasCrossTenant).toBe(false);
  });

  test('Tenant B Owner create to tenant-a is rejected AND no record persisted in tenant-a', async () => {
    const res = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner)
      .send(salePayload('B-TO-A-CREATE', { tenantId: 'tenant-a' }));
    expect([400, 403]).toContain(res.statusCode);

    const listRes = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(listRes.statusCode).toBe(200);
    const invoices = getInvoices(listRes);
    const hasCrossTenant = invoices.some(s => s.id === 'B-TO-A-CREATE');
    expect(hasCrossTenant).toBe(false);
  });
});

describe('Cross-tenant update/delete — foreign record unchanged verification', () => {
  test('Tenant A Owner update to Tenant B sale is rejected AND foreign record unchanged', async () => {
    // Tenant B owner creates a sale
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.bowner)
      .send(salePayload('B-FOREIGN-UPDATE'));
    expect(createRes.statusCode).toBe(201);

    // Capture original total before attempted update
    const beforeRes = await request(server.app).get('/api/v1/sales/B-FOREIGN-UPDATE')
      .set('Authorization', 'Bearer ' + tokens.bowner);
    expect(beforeRes.statusCode).toBe(200);
    const beforeTotal = beforeRes.body.data.total;

    // Tenant A owner attempts to update tenant B's sale
    const updateRes = await request(server.app).put('/api/v1/sales/B-FOREIGN-UPDATE')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send({ total: 9999 });
    expect([403, 404]).toContain(updateRes.statusCode);

    // Verify foreign record is unchanged
    const afterRes = await request(server.app).get('/api/v1/sales/B-FOREIGN-UPDATE')
      .set('Authorization', 'Bearer ' + tokens.bowner);
    expect(afterRes.statusCode).toBe(200);
    expect(afterRes.body.data.total).toBe(beforeTotal);
  });

  test('Tenant B Owner delete of Tenant A sale is rejected AND foreign record still exists', async () => {
    // Tenant A owner creates a sale
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send(salePayload('A-FOREIGN-DELETE'));
    expect(createRes.statusCode).toBe(201);

    // Tenant B owner attempts to delete tenant A's sale
    const delRes = await request(server.app).delete('/api/v1/sales/A-FOREIGN-DELETE')
      .set('Authorization', 'Bearer ' + tokens.bowner);
    expect([403, 404]).toContain(delRes.statusCode);

    // Verify foreign record still exists
    const getRes = await request(server.app).get('/api/v1/sales/A-FOREIGN-DELETE')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body.data.id).toBe('A-FOREIGN-DELETE');
  });
});

describe('Cross-branch create — persistence verification', () => {
  test('BranchManager A1 create claiming branch A2 is rejected AND no cross-branch record persisted', async () => {
    const res = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma1)
      .send(salePayload('A1-TO-A2-CREATE', { branchId: 'A2' }));
    expect([400, 403]).toContain(res.statusCode);

    // Verify no record with branch A2 was persisted by BranchManager A1
    const listRes = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma1);
    expect(listRes.statusCode).toBe(200);
    const invoices = getInvoices(listRes);
    const hasCrossBranch = invoices.some(s => s.id === 'A1-TO-A2-CREATE');
    expect(hasCrossBranch).toBe(false);
  });

  test('BranchManager A2 create claiming branch A1 is rejected AND no cross-branch record persisted', async () => {
    const res = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2)
      .send(salePayload('A2-TO-A1-CREATE', { branchId: 'A1' }));
    expect([400, 403]).toContain(res.statusCode);

    const listRes = await request(server.app).get('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2);
    expect(listRes.statusCode).toBe(200);
    const invoices = getInvoices(listRes);
    const hasCrossBranch = invoices.some(s => s.id === 'A2-TO-A1-CREATE');
    expect(hasCrossBranch).toBe(false);
  });
});

describe('Cross-branch update/delete — original record unchanged verification', () => {
  test('BranchManager A1 update to Branch A2 sale is rejected AND original record unchanged', async () => {
    // BranchManager A2 creates a sale
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2)
      .send(salePayload('A2-FOREIGN-UPDATE'));
    expect(createRes.statusCode).toBe(201);

    const beforeRes = await request(server.app).get('/api/v1/sales/A2-FOREIGN-UPDATE')
      .set('Authorization', 'Bearer ' + tokens.abma2);
    expect(beforeRes.statusCode).toBe(200);
    const beforeTotal = beforeRes.body.data.total;

    const updateRes = await request(server.app).put('/api/v1/sales/A2-FOREIGN-UPDATE')
      .set('Authorization', 'Bearer ' + tokens.abma1)
      .send({ total: 8888 });
    expect([403, 404]).toContain(updateRes.statusCode);

    const afterRes = await request(server.app).get('/api/v1/sales/A2-FOREIGN-UPDATE')
      .set('Authorization', 'Bearer ' + tokens.abma2);
    expect(afterRes.statusCode).toBe(200);
    expect(afterRes.body.data.total).toBe(beforeTotal);
  });

  test('BranchManager A1 delete of Branch A2 sale is rejected AND original record still exists', async () => {
    const createRes = await request(server.app).post('/api/v1/sales')
      .set('Authorization', 'Bearer ' + tokens.abma2)
      .send(salePayload('A2-FOREIGN-DELETE'));
    expect(createRes.statusCode).toBe(201);

    const delRes = await request(server.app).delete('/api/v1/sales/A2-FOREIGN-DELETE')
      .set('Authorization', 'Bearer ' + tokens.abma1);
    expect([403, 404]).toContain(delRes.statusCode);

    const getRes = await request(server.app).get('/api/v1/sales/A2-FOREIGN-DELETE')
      .set('Authorization', 'Bearer ' + tokens.abma2);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body.data.id).toBe('A2-FOREIGN-DELETE');
  });
});

describe('Second resource type — Purchases cross-tenant isolation', () => {
  test('Tenant A Owner cannot create a purchase for tenant-b AND no record persisted', async () => {
    const res = await request(server.app).post('/api/v1/purchases')
      .set('Authorization', 'Bearer ' + tokens.aowner)
      .send({ id: 'A-TO-B-PURCHASE', supplierId: 's1', total: 50, tenantId: 'tenant-b' });
    expect([400, 403]).toContain(res.statusCode);

    const listRes = await request(server.app).get('/api/v1/purchases')
      .set('Authorization', 'Bearer ' + tokens.bowner);
    expect(listRes.statusCode).toBe(200);
    const data = listRes.body.data;
    const purchases = data && data.purchases ? data.purchases : (Array.isArray(data) ? data : []);
    const hasCrossTenant = purchases.some(p => p.id === 'A-TO-B-PURCHASE');
    expect(hasCrossTenant).toBe(false);
  });

  test('Tenant A Owner cannot read Tenant B purchases', async () => {
    await request(server.app).post('/api/v1/purchases')
      .set('Authorization', 'Bearer ' + tokens.bowner)
      .send({ id: 'B-PURCHASE-1', supplierId: 's1', total: 50 });
    const res = await request(server.app).get('/api/v1/purchases')
      .set('Authorization', 'Bearer ' + tokens.aowner);
    expect(res.statusCode).toBe(200);
    const data = res.body.data;
    const purchases = data && data.purchases ? data.purchases : (Array.isArray(data) ? data : []);
    const hasBPurchase = purchases.some(p => p.id === 'B-PURCHASE-1');
    expect(hasBPurchase).toBe(false);
  });
});

// Test environment classification: isolated file-backed API integration.
// Uses temporary data directories seeded with fixture users/companies.
// Does NOT use a live production database or real database integration.
