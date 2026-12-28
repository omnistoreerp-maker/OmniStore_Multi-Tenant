'use strict';
// M5 Objectives 1-2 regression tests (unit level).
//
// Objective 1: sales.service.stats(tenantContext, role) — role-specific
//   branch scope. BranchManager skips _branchVisibleInvoices() (sees all
//   branches of the tenant). Branch-scoped roles (Cashier) respect branch
//   isolation when active.
// Objective 2: customers.service.stats(tenantId) — fail-closed tenant
//   isolation. Zeroed stats when no tenantId; tenant-scoped filter when
//   tenantId supplied; legacy records excluded.

const config = require('../config');
const branchStore = require('../middleware/branchStore');
const repository = require('../repositories');

const salesService = require('../services/sales.service');
const customersService = require('../services/customers.service');

const invoices = [
  { id: 'INV-A-1', total: 100, profit: 20, payment: 'cash', tenantId: 'corp-a', branchId: 'branch-a1' },
  { id: 'INV-A-2', total: 200, profit: 40, payment: 'credit', tenantId: 'corp-a', branchId: 'branch-a2' },
  { id: 'INV-B-1', total: 999, profit: 100, payment: 'cash', tenantId: 'corp-b', branchId: 'branch-b1' },
  { id: 'INV-LEG-1', total: 50, profit: 10, payment: 'cash', branchId: 'branch-a1' } // legacy: no tenantId
];

const customers = [
  { id: 'cust-a-1', name: 'A1', phone: '111', balance: 100, tenantId: 'corp-a' },
  { id: 'cust-a-2', name: 'A2', phone: '', balance: 0, tenantId: 'corp-a' },
  { id: 'cust-b-1', name: 'B1', phone: '222', balance: 500, tenantId: 'corp-b' },
  { id: 'cust-leg-1', name: 'Legacy', phone: '', balance: 0 } // legacy: no tenantId
];

describe('Objective 1 — sales KPI role-specific branch scope', () => {
  const tenantContext = { tenantId: 'corp-a' };

  let origSalesReadAsync, origBranchEnabled, origBranchGet;

  beforeEach(() => {
    origSalesReadAsync = repository.sales.readAsync;
    repository.sales.readAsync = async () => ({ invoices: [...invoices] });
    origBranchEnabled = config.branchIsolationEnabled;
    origBranchGet = branchStore.get;
    config.branchIsolationEnabled = false;
    branchStore.get = () => null;
    delete process.env.ENABLE_TENANT_SALES_ISOLATION;
  });

  afterEach(() => {
    repository.sales.readAsync = origSalesReadAsync;
    config.branchIsolationEnabled = origBranchEnabled;
    branchStore.get = origBranchGet;
  });

  test('BranchManager skips branch filter → tenant-wide KPI (all tenant branches, legacy excluded)', async () => {
    const res = await salesService.stats(tenantContext, 'BranchManager');
    expect(res.count).toBe(2); // INV-A-1 + INV-A-2 only (corp-b & legacy excluded)
    expect(res.totalSales).toBe(300);
  });

  test('BranchManager sees all tenant branches even when branch isolation is ON', async () => {
    config.branchIsolationEnabled = true;
    branchStore.get = () => 'branch-a1';
    const res = await salesService.stats(tenantContext, 'BranchManager');
    expect(res.count).toBe(2); // still tenant-wide: A-1 + A-2
    expect(res.totalSales).toBe(300);
  });

  test('Cashier respects branch isolation when active → own branch only', async () => {
    config.branchIsolationEnabled = true;
    branchStore.get = () => 'branch-a1';
    const res = await salesService.stats(tenantContext, 'Cashier');
    expect(res.count).toBe(1); // INV-A-1 only (branch-a1)
    expect(res.totalSales).toBe(100);
  });

  test('Cashier with branch isolation OFF sees all tenant branches', async () => {
    config.branchIsolationEnabled = false;
    branchStore.get = () => null;
    const res = await salesService.stats(tenantContext, 'Cashier');
    expect(res.count).toBe(2); // A-1 + A-2
    expect(res.totalSales).toBe(300);
  });

  test('non-BranchManager role without tenant context still gets branch filter (no tenant scope)', async () => {
    config.branchIsolationEnabled = true;
    branchStore.get = () => 'branch-a1';
    const res = await salesService.stats({}, 'Cashier');
    // no tenantId → no tenant filter (legacy visible), then branch filter applied
    // invoices: INV-A-1(branch-a1), INV-A-2(branch-a2), INV-B-1(branch-b1),
    // INV-LEG-1(branch-a1, legacy) → branch filter branch-a1 → INV-A-1 + INV-LEG-1 = 2
    expect(res.count).toBe(2);
  });
});

describe('Objective 2 — customer KPI fail-closed tenant isolation', () => {
  let origCustomersReadAsync;

  beforeEach(() => {
    origCustomersReadAsync = repository.customers.readAsync;
    repository.customers.readAsync = async () => ({ customers: [...customers] });
  });

  afterEach(() => {
    repository.customers.readAsync = origCustomersReadAsync;
  });

  test('fail closed: stats() with no tenantId returns zeroed counts', async () => {
    const res = await customersService.stats();
    expect(res).toEqual({ count: 0, withPhone: 0, withBalance: 0 });
  });

  test('stats(null) returns zeroed counts', async () => {
    const res = await customersService.stats(null);
    expect(res).toEqual({ count: 0, withPhone: 0, withBalance: 0 });
  });

  test('stats(tenantId) filters to tenant, excludes legacy', async () => {
    const res = await customersService.stats('corp-a');
    expect(res.count).toBe(2); // cust-a-1 + cust-a-2
    expect(res.withPhone).toBe(1); // cust-a-1 only
    expect(res.withBalance).toBe(1); // cust-a-1 only (balance 100)
  });

  test('stats(tenantId) for corp-b excludes corp-a and legacy', async () => {
    const res = await customersService.stats('corp-b');
    expect(res.count).toBe(1); // cust-b-1 only
    expect(res.withPhone).toBe(1);
    expect(res.withBalance).toBe(1); // balance 500
  });
});
