'use strict';

const request = require('supertest');
const bcrypt = require('bcryptjs');
const { startServer } = require('./helpers/testServer');
const { makeTempDataDir, seed, readStore } = require('./helpers/testData');
const { login } = require('./helpers/authHelper');
const { registerCleanup } = require('./helpers/cleanup');

const TENANT_A = 'default';
const TENANT_B = 'rival';
const NOW = new Date().toISOString();
const ORIGINAL_ENV = Object.fromEntries([
  'ENABLE_TENANT_CARRY',
  'ENABLE_TENANT_FILTERING',
  'ENABLE_TENANT_METADATA',
  'ENABLE_TENANT_SUPPLIERS_ISOLATION',
  'AUTH_REQUIRED'
].map((key) => [key, process.env[key]]));

let server;
let dataDir;
let tokenA;
let tokenB;
let projectA;
let materialA;
let supplierA;
let expenseA;
let paymentA;
let projectB;
let stageB;

const api = (token) => ({
  get: (path) => request(server).get(path).set('Authorization', 'Bearer ' + token),
  post: (path, body) => request(server).post(path).set('Authorization', 'Bearer ' + token).send(body)
});

beforeAll(async () => {
  process.env.ENABLE_TENANT_CARRY = 'true';
  process.env.ENABLE_TENANT_FILTERING = 'true';
  process.env.ENABLE_TENANT_METADATA = 'true';
  process.env.ENABLE_TENANT_SUPPLIERS_ISOLATION = 'true';
  process.env.AUTH_REQUIRED = 'false';

  dataDir = makeTempDataDir('contracting-workflow');
  seed(dataDir, 'companies', { companies: [
    { id: TENANT_A, code: 'DFT', name: 'Contractor A', active: true },
    { id: TENANT_B, code: 'RIVAL', name: 'Contractor B', active: true }
  ]});
  seed(dataDir, 'users', { users: [
    { id: 'contract-owner-a', username: 'contracta', password: bcrypt.hashSync('Passw0rd!', 10), role: 'Owner', fullName: 'Contractor A Owner', tenantId: TENANT_A, createdAt: NOW, updatedAt: NOW },
    { id: 'contract-owner-b', username: 'contractb', password: bcrypt.hashSync('Passw0rd!', 10), role: 'Owner', fullName: 'Contractor B Owner', tenantId: TENANT_B, createdAt: NOW, updatedAt: NOW }
  ]});
  seed(dataDir, 'customers', { customers: [
    { id: 'client-a', name: 'Client A', phone: '01011111111', tenantId: TENANT_A, createdAt: NOW },
    { id: 'client-b', name: 'Client B', phone: '01022222222', tenantId: TENANT_B, createdAt: NOW }
  ]});
  seed(dataDir, 'employees', { employees: [] });
  seed(dataDir, 'suppliers', { suppliers: [] });
  seed(dataDir, 'products', { products: [] });
  seed(dataDir, 'vouchers', { vouchers: [] });
  seed(dataDir, 'treasury', { entries: [] });

  server = startServer(dataDir, { AUTH_REQUIRED: 'false' }).app;
  tokenA = (await login(server, 'contracta', 'Passw0rd!', TENANT_A)).accessToken;
  tokenB = (await login(server, 'contractb', 'Passw0rd!', TENANT_B)).accessToken;
});

afterAll(() => {
  for (const key of Object.keys(ORIGINAL_ENV)) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
});

registerCleanup(() => [server], () => [dataDir]);

describe('contracting workflow API contract', () => {
  test('project creation rejects a customer that does not exist', async () => {
    const res = await api(tokenA).post('/api/v1/contracting/projects', {
      name: 'Invalid Project', customerId: 'missing-client', startDate: '2026-12-01'
    });
    expect(res.statusCode).toBe(404);
    expect(res.body.message).toMatch(/Customer not found/i);
  });

  test('creates a customer-linked project and persists server tenant context', async () => {
    const res = await api(tokenA).post('/api/v1/contracting/projects', {
      name: 'Villa Finishing', customerId: 'client-a', startDate: '2026-12-01',
      endDate: '2027-03-01', budgetAmount: 250000, location: 'Cairo'
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.customerId).toBe('client-a');
    expect(String(res.body.data.tenantId)).toBe(TENANT_A);
    projectA = res.body.data;
  });

  test('creates BOQ, stage and work order using the same tenant project', async () => {
    const boq = await api(tokenA).post('/api/v1/contracting/boq', {
      projectId: projectA.id, itemCode: 'CEM-001', description: 'Concrete work',
      unit: 'm3', quantity: 12, unitPrice: 900
    });
    expect(boq.statusCode).toBe(201);
    expect(boq.body.data.lineTotal).toBe(10800);

    const stage = await api(tokenA).post('/api/v1/contracting/stages', {
      projectId: projectA.id, name: 'Structural', startDate: '2026-12-03',
      endDate: '2026-12-20', order: 1, budgetAmount: 80000
    });
    expect(stage.statusCode).toBe(201);
    expect(stage.body.data.progressPercent).toBe(0);

    const workOrder = await api(tokenA).post('/api/v1/contracting/work_orders', {
      projectId: projectA.id, title: 'Foundation', description: 'Build foundation',
      scheduledStart: '2026-12-05', scheduledEnd: '2026-12-10', estimatedCost: 15000
    });
    expect(workOrder.statusCode).toBe(201);
    expect(workOrder.body.data.title).toBe('Foundation');
    expect(workOrder.body.data.scheduledStart).toBe('2026-12-05');
  });

  test('creates contracting material and supplier with API field names', async () => {
    const material = await api(tokenA).post('/api/v1/contracting/materials', {
      name: 'Portland Cement', sku: 'CEM-42', unit: 'bag', stockQty: 40, unitPrice: 280
    });
    expect(material.statusCode).toBe(201);
    expect(material.body.data.stockQty).toBe(40);
    expect(material.body.data.sku).toBe('CEM-42');
    expect(material.body.data.tenantId).toBe(TENANT_A);
    materialA = material.body.data;

    const supplier = await api(tokenA).post('/api/v1/contracting/suppliers', {
      name: 'Cairo Building Supplies', phone: '01033333333', trade: 'Building materials'
    });
    expect(supplier.statusCode).toBe(201);
    supplierA = supplier.body.data;
    expect(supplierA.id).toBeTruthy();
    expect(supplierA.tenantId).toBe(TENANT_A);
    expect(supplierA.integrationStatus).toBe('synced');
  });

  test('material issue and return are tenant-scoped, bounded, and concurrency-safe', async () => {
    const tenantBCreate = await api(tokenB).post('/api/v1/contracting/materials', { name: 'Private insulation B', sku: 'INS-B-01', unit: 'roll', unitPrice: 12, stockQty: 6 });
    expect(tenantBCreate.statusCode).toBe(201);
    const materialB = tenantBCreate.body.data;
    const hiddenMaterial = await api(tokenB).get('/api/v1/contracting/materials');
    expect(hiddenMaterial.statusCode).toBe(200);
    expect(hiddenMaterial.body.data.items.map(item => item.id)).not.toContain(materialA.id);
    const crossTenantIssue = await api(tokenB).post('/api/v1/contracting/materials/' + materialA.id + '/issue', { quantity: 1, projectId: projectA.id });
    expect(crossTenantIssue.statusCode).toBe(404);

    const projectBResult = await api(tokenB).post('/api/v1/contracting/projects', { name: 'Tenant B material project', customerId: 'client-b', startDate: '2026-12-10' });
    expect(projectBResult.statusCode).toBe(201);
    const [issue, tenantBIssue] = await Promise.all([
      api(tokenA).post('/api/v1/contracting/materials/' + materialA.id + '/issue', { quantity: 10, projectId: projectA.id }),
      api(tokenB).post('/api/v1/contracting/materials/' + materialB.id + '/issue', { quantity: 2, projectId: projectBResult.body.data.id })
    ]);
    expect(tenantBIssue.statusCode).toBe(201);
    expect(tenantBIssue.body.data.material.stockQty).toBe(4);
    expect(issue.statusCode).toBe(201);
    expect(issue.body.data.material.stockQty).toBe(30);
    const issueMovementId = issue.body.data.movement.id;
    expect(issue.body.data.movement.type).toBe('issue');

    const badReturn = await api(tokenA).post('/api/v1/contracting/materials/' + materialA.id + '/return', { quantity: 11, projectId: projectA.id, issueMovementId });
    expect(badReturn.statusCode).toBe(409);
    const returned = await api(tokenA).post('/api/v1/contracting/materials/' + materialA.id + '/return', { quantity: 5, projectId: projectA.id, issueMovementId });
    expect(returned.statusCode).toBe(201);
    expect(returned.body.data.material.stockQty).toBe(35);
    expect(returned.body.data.material.issuedQty).toBe(5);

    const retries = await Promise.all([
      api(tokenA).post('/api/v1/contracting/materials/' + materialA.id + '/issue', { quantity: 20, projectId: projectA.id }),
      api(tokenA).post('/api/v1/contracting/materials/' + materialA.id + '/issue', { quantity: 20, projectId: projectA.id })
    ]);
    expect(retries.map(item => item.statusCode).sort()).toEqual([201, 409]);
    const refreshed = await api(tokenA).get('/api/v1/contracting/materials');
    const finalMaterial = refreshed.body.data.items.find(item => item.id === materialA.id);
    expect(finalMaterial.stockQty).toBe(15);
    expect(finalMaterial.movements.filter(item => item.type === 'issue')).toHaveLength(2);
    expect(finalMaterial.movements.filter(item => item.type === 'return')).toHaveLength(1);
    const tenantBAfter = await api(tokenB).get('/api/v1/contracting/materials');
    expect(tenantBAfter.body.data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: materialB.id, stockQty: 4, tenantId: TENANT_B })]));
  });

  test('supplier synchronization failures are visible and safely retryable in tenant scope', async () => {
    const suppliersServiceForTest = require('../services/suppliers.service');
    const lookup = jest.spyOn(suppliersServiceForTest, 'getById').mockResolvedValue(null);
    const create = jest.spyOn(suppliersServiceForTest, 'create').mockRejectedValueOnce(new Error('simulated supplier repository outage'));
    const created = await api(tokenA).post('/api/v1/contracting/suppliers', {
      name: 'Retry supplier', phone: '01099998888', trade: 'electrical'
    });
    expect(created.statusCode).toBe(202);
    expect(created.body.data.integrationStatus).toBe('failed');
    expect(create).toHaveBeenCalledTimes(1);
    lookup.mockRestore();
    create.mockRestore();

    const retried = await api(tokenA).post('/api/v1/contracting/suppliers/' + created.body.data.id + '/reconcile', {});
    expect(retried.statusCode).toBe(200);
    expect(retried.body.data.integrationStatus).toBe('synced');
    const tenantARecord = await suppliersServiceForTest.getById(created.body.data.id, { tenantId: TENANT_A });
    const tenantBRecord = await suppliersServiceForTest.getById(created.body.data.id, { tenantId: TENANT_B });
    expect(tenantARecord).toEqual(expect.objectContaining({ id: created.body.data.id, tenantId: TENANT_A }));
    expect(tenantBRecord).toBeFalsy();
  });

  test('expense accepts a supplier from the contracting supplier store', async () => {
    const res = await api(tokenA).post('/api/v1/contracting/expenses', {
      projectId: projectA.id, supplierId: supplierA.id, type: 'materials',
      amount: 1200, description: 'Cement delivery'
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.supplierId).toBe(supplierA.id);
    expenseA = res.body.data;
  });

  test('rejects zero or negative expense and payment amounts', async () => {
    const expense = await api(tokenA).post('/api/v1/contracting/expenses', {
      projectId: projectA.id, type: 'materials', amount: -1
    });
    expect(expense.statusCode).toBe(400);

    const payment = await api(tokenA).post('/api/v1/contracting/payments', {
      projectId: projectA.id, customerId: 'client-a', type: 'advance', method: 'cash', amount: 0
    });
    expect(payment.statusCode).toBe(400);
  });

  test('payment rejects a customer ID that does not exist', async () => {
    const res = await api(tokenA).post('/api/v1/contracting/payments', {
      projectId: projectA.id, customerId: 'missing-client', type: 'advance', method: 'cash', amount: 25
    });
    expect(res.statusCode).toBe(404);
  });
  test('payment accepts a real tenant customer and a supported payment type', async () => {
    const res = await api(tokenA).post('/api/v1/contracting/payments', {
      projectId: projectA.id, customerId: 'client-a', type: 'advance',
      method: 'cash', amount: 50000, reference: 'ADV-001'
    });
    expect(res.statusCode).toBe(201);
    expect(res.body.data.customerId).toBe('client-a');
    expect(res.body.data.type).toBe('advance');
    paymentA = res.body.data;
  });

  test('keeps material details private while tenant-scoping suppliers and posting finance ledgers', async () => {
    const products = readStore(dataDir, 'products');
    const vouchers = readStore(dataDir, 'vouchers');
    const treasury = readStore(dataDir, 'treasury');
    // The global product catalog is deliberately not a destination for private project materials.
    expect(products.products).not.toEqual(expect.arrayContaining([expect.objectContaining({ sku: 'CEM-42' })]));
    const suppliersServiceForTest = require('../services/suppliers.service');
    const sharedSupplier = await suppliersServiceForTest.getById(supplierA.id, { tenantId: TENANT_A });
    const hiddenSupplier = await suppliersServiceForTest.getById(supplierA.id, { tenantId: TENANT_B });
    expect(sharedSupplier).toEqual(expect.objectContaining({ id: supplierA.id, tenantId: TENANT_A, phone: '01033333333' }));
    expect(hiddenSupplier).toBeFalsy();

    const relatedVouchers = vouchers.vouchers.filter((voucher) =>
      voucher.sourceRef === 'contracting_expense:' + expenseA.id || voucher.sourceRef === 'contracting_payment:' + paymentA.id
    );
    expect(relatedVouchers).toHaveLength(2);
    relatedVouchers.forEach((voucher) => {
      expect(voucher.status).toBe('posted');
      expect(voucher.totalDebit).toBe(voucher.totalCredit);
      expect(String(voucher.tenantId)).toBe(TENANT_A);
    });
    expect(treasury.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ reference: expenseA.id, type: 'out', amount: 1200, tenantId: TENANT_A }),
      expect.objectContaining({ reference: paymentA.id, type: 'in', amount: 50000, tenantId: TENANT_A })
    ]));
  });
  test('tenant B cannot see or reference tenant A project records', async () => {
    const list = await api(tokenB).get('/api/v1/contracting/projects');
    expect(list.statusCode).toBe(200);
    expect((list.body.data.items || []).map((item) => item.id)).not.toContain(projectA.id);

    const createdProjectB = await api(tokenB).post('/api/v1/contracting/projects', {
      name: 'Tenant B project', customerId: 'client-b', startDate: '2026-12-02'
    });
    expect(createdProjectB.statusCode).toBe(201);
    projectB = createdProjectB.body.data;
    const createdStageB = await api(tokenB).post('/api/v1/contracting/stages', {
      projectId: projectB.id, name: 'Tenant B stage', startDate: '2026-12-03', endDate: '2026-12-04'
    });
    expect(createdStageB.statusCode).toBe(201);
    stageB = createdStageB.body.data;

    const crossTenantSupplierExpense = await api(tokenB).post('/api/v1/contracting/expenses', {
      supplierId: supplierA.id, type: 'materials', amount: 25
    });
    expect(crossTenantSupplierExpense.statusCode).toBe(404);

    const crossTenantCustomerPayment = await api(tokenB).post('/api/v1/contracting/payments', {
      customerId: 'client-a', type: 'advance', method: 'cash', amount: 25
    });
    expect(crossTenantCustomerPayment.statusCode).toBe(404);

    const crossTenantWorkOrderStage = await api(tokenA).post('/api/v1/contracting/work_orders', {
      projectId: projectA.id, stageId: stageB.id, title: 'Invalid cross-tenant stage'
    });
    expect(crossTenantWorkOrderStage.statusCode).toBe(404);

    const mismatchedExpenseStage = await api(tokenA).post('/api/v1/contracting/expenses', {
      projectId: projectA.id, stageId: stageB.id, type: 'materials', amount: 25
    });
    expect(mismatchedExpenseStage.statusCode).toBe(404);

    const order = await api(tokenB).post('/api/v1/contracting/work_orders', {
      projectId: projectA.id, title: 'Cross tenant attempt'
    });
    expect(order.statusCode).toBe(404);
  });

  test('tenant A data reads return API data envelopes used by the frontend', async () => {
    const [projects, boq, stages, workOrders, materials, suppliers, expenses, payments, stats] = await Promise.all([
      api(tokenA).get('/api/v1/contracting/projects'),
      api(tokenA).get('/api/v1/contracting/boq'),
      api(tokenA).get('/api/v1/contracting/stages'),
      api(tokenA).get('/api/v1/contracting/work_orders'),
      api(tokenA).get('/api/v1/contracting/materials'),
      api(tokenA).get('/api/v1/contracting/suppliers'),
      api(tokenA).get('/api/v1/contracting/expenses'),
      api(tokenA).get('/api/v1/contracting/payments'),
      api(tokenA).get('/api/v1/contracting/stats')
    ]);
    for (const res of [projects, boq, stages, workOrders, materials, suppliers, expenses, payments, stats]) {
      expect(res.statusCode).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    }
    expect(projects.body.data.items.length).toBe(1);
    expect(boq.body.data.items[0].lineTotal).toBe(10800);
    expect(stages.body.data.items[0].progressPercent).toBe(0);
    expect(workOrders.body.data.items[0].title).toBe('Foundation');
    expect(materials.body.data.items[0].stockQty).toBe(15);
    expect(suppliers.body.data.items[0].id).toBe(supplierA.id);
    expect(expenses.body.data.items[0].supplierId).toBe(supplierA.id);
    expect(payments.body.data.items[0].type).toBe('advance');
    expect(stats.body.data.projects.total).toBe(1);
  });
  test('a failed treasury posting is visible, safely retryable, and does not duplicate ledgers', async () => {
    // startServer() resets Jest modules, so acquire the service from the active app registry.
    const treasuryServiceForTest = require('../services/treasury.service');
    const treasuryLookup = jest.spyOn(treasuryServiceForTest, 'getById').mockResolvedValue(null);
    const treasuryCreate = jest.spyOn(treasuryServiceForTest, 'create').mockRejectedValueOnce(new Error('simulated treasury outage'));
    const created = await api(tokenA).post('/api/v1/contracting/expenses', {
      projectId: projectA.id, supplierId: supplierA.id, type: 'materials', amount: 75, description: 'Retry posting test'
    });
    expect(created.statusCode).toBe(202);
    expect(created.body.data.postingStatus).toBe('failed');
    expect(created.body.data.status).toBe('pending_posting');
    expect(treasuryCreate).toHaveBeenCalledTimes(1);
    treasuryCreate.mockRestore();
    treasuryLookup.mockRestore();

    const retryPath = '/api/v1/contracting/expenses/' + created.body.data.id + '/reconcile';
    const [retryOne, retryTwo] = await Promise.all([
      api(tokenA).post(retryPath, {}),
      api(tokenA).post(retryPath, {})
    ]);
    expect(retryOne.statusCode).toBe(200);
    expect(retryTwo.statusCode).toBe(200);
    expect(retryOne.body.data.postingStatus).toBe('posted');
    expect(retryTwo.body.data.postingStatus).toBe('posted');

    const secondRetry = await api(tokenA).post(retryPath, {});
    expect(secondRetry.statusCode).toBe(200);
    expect(secondRetry.body.data.postingStatus).toBe('posted');
    const vouchers = readStore(dataDir, 'vouchers').vouchers.filter((v) => v.sourceRef === 'contracting_expense:' + created.body.data.id);
    const treasury = readStore(dataDir, 'treasury').entries.filter((e) => e.id === 'con-treasury-expense-' + created.body.data.id);
    expect(vouchers).toHaveLength(1);
    expect(treasury).toHaveLength(1);

    const projects = await api(tokenA).get('/api/v1/contracting/projects');
    const project = projects.body.data.items.find((item) => item.id === projectA.id);
    expect(project.actualCost).toBe(1275);
  });

  test('period financial report validates ranges and remains tenant scoped', async () => {
    const path = '/api/v1/contracting/reports/period?from=2026-01-01&to=2027-01-01';
    const reportA = await api(tokenA).get(path);
    expect(reportA.statusCode).toBe(200);
    expect(reportA.body.data.scope).toBe('tenant');
    expect(reportA.body.data.totals.expenseAmount).toBe(1275);
    expect(reportA.body.data.totals.receipts).toBe(50000);
    expect(reportA.body.data.totals.expenseCount).toBe(2);
    expect(reportA.body.data.totals.paymentCount).toBe(1);

    const reportB = await api(tokenB).get(path);
    expect(reportB.statusCode).toBe(200);
    expect(reportB.body.data.totals.expenseCount).toBe(0);
    expect(reportB.body.data.totals.paymentCount).toBe(0);
    expect(Object.keys(reportB.body.data.byProject)).toHaveLength(0);

    const invalid = await api(tokenA).get('/api/v1/contracting/reports/period?from=2027-02-01&to=2027-01-01');
    expect(invalid.statusCode).toBe(400);
  });

});

