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

    const supplier = await api(tokenA).post('/api/v1/contracting/suppliers', {
      name: 'Cairo Building Supplies', phone: '01033333333', trade: 'Building materials'
    });
    expect(supplier.statusCode).toBe(201);
    supplierA = supplier.body.data;
    expect(supplierA.id).toBeTruthy();
    expect(supplierA.tenantId).toBe(TENANT_A);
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

  test('mirrors contracting writes into the existing shared stock, supplier, voucher, and treasury stores', () => {
    const products = readStore(dataDir, 'products');
    const suppliers = readStore(dataDir, 'suppliers');
    const vouchers = readStore(dataDir, 'vouchers');
    const treasury = readStore(dataDir, 'treasury');

    expect(products.products).toEqual(expect.arrayContaining([
      expect.objectContaining({ sku: 'CEM-42', source: 'contracting', tenantId: TENANT_A })
    ]));
    expect(suppliers.suppliers).toEqual(expect.arrayContaining([
      expect.objectContaining({ phone: '01033333333', tenantId: TENANT_A })
    ]));

    const relatedVouchers = vouchers.vouchers.filter((voucher) =>
      voucher.sourceRef === 'contracting_expense:' + expenseA.id ||
      voucher.sourceRef === 'contracting_payment:' + paymentA.id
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
    expect(materials.body.data.items[0].stockQty).toBe(40);
    expect(suppliers.body.data.items[0].id).toBe(supplierA.id);
    expect(expenses.body.data.items[0].supplierId).toBe(supplierA.id);
    expect(payments.body.data.items[0].type).toBe('advance');
    expect(stats.body.data.projects.total).toBe(1);
  });
});
