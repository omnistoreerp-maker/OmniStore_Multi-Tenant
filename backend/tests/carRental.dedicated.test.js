'use strict';
/**
 * Car Rental dedicated test suite.
 * Covers FileStore persistence contract, tenant/branch isolation hints,
 * pricing integrity, reservation lifecycle, and API response envelopes.
 * Runs natively with Jest (no server, no browser, no network).
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');

function readFile(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

// ── Test helpers ──────────────────────────────────────────────────────────

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnistore-car-rental-fs-'));
process.env.DIGITRONICS_DATA_DIR = tmpDir;

const fileStore = require(path.join(ROOT, 'backend/utils/fileStore.js'));

// ── 1. FileStore persistence contract tests ───────────────────────────────

describe('FileStore persistence contract', () => {
  beforeEach(() => {
    fileStore.flushAll();
  });

  test('2-arg write returns true on success', () => {
    const r = fileStore.write('test/items', { id: '1', name: 'Item 1' });
    expect(r).toBe(true);
  });

  test('2-arg read returns persisted data', () => {
    fileStore.write('test/items', { id: '1', name: 'Item 1' });
    const rb = fileStore.read('test/items');
    expect(rb.id).toBe('1');
  });

  test('3-arg write returns record on success', () => {
    const r = fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
    expect(r.id).toBe('1');
    expect(r.tenantId).toBe('tenant-a');
  });

  test('3-arg get returns persisted data', () => {
    fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
    const rb = fileStore.get('tenant/items', 'tenant-a', '1');
    expect(rb.id).toBe('1');
  });

  test('update returns updated record', () => {
    fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
    const r = fileStore.update('tenant/items', 'tenant-a', '1', { name: 'Updated' });
    expect(r.name).toBe('Updated');
  });

  test('update persists changes', () => {
    fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
    fileStore.update('tenant/items', 'tenant-a', '1', { name: 'Updated' });
    const rb = fileStore.get('tenant/items', 'tenant-a', '1');
    expect(rb.name).toBe('Updated');
  });

  test('delete returns undefined on success (legacy contract)', () => {
    fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
    const r = fileStore.delete('tenant/items', 'tenant-a', '1');
    expect(r).toBeUndefined();
  });

  test('delete removes record', () => {
    fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
    fileStore.delete('tenant/items', 'tenant-a', '1');
    const rb = fileStore.get('tenant/items', 'tenant-a', '1');
    expect(rb).toBeNull();
  });

  test('delete of unknown id returns undefined', () => {
    const r = fileStore.delete('tenant/items', 'tenant-a', 'nonexistent');
    expect(r).toBeUndefined();
  });
});

// ── 2. Car Rental repository contract checks ──────────────────────────────

describe('Car Rental repository contract', () => {
  const repoCode = readFile('backend/repositories/carRental.repository.js');

  test('Repository has deleteVehicle method', () => {
    expect(repoCode.includes('deleteVehicle')).toBe(true);
  });

  test('Repository deleteVehicle checks persistence failure', () => {
    expect(repoCode.includes('result === false') || repoCode.includes('!persisted') || repoCode.includes('return false')).toBe(true);
  });

  test('Repository createVehicle calls fileStore.write', () => {
    expect(repoCode.includes('fileStore.write')).toBe(true);
  });

  test('Repository createReservationIfAvailable calls fileStore.write', () => {
    expect(repoCode.includes('fileStore.write(RESERVATION_STORE')).toBe(true);
  });
});

// ── 3. Route response envelope checks ─────────────────────────────────────

describe('Route response envelopes', () => {
  const routesCode = readFile('backend/routes/carRental.routes.js');

  test('Routes use success() envelope', () => {
    expect(routesCode.includes('success(')).toBe(true);
  });

  test('Routes use error() envelope', () => {
    expect(routesCode.includes('error(')).toBe(true);
  });

  test('Routes return 201 on vehicle create', () => {
    expect(routesCode.includes('201')).toBe(true);
  });

  test('Routes return 404 on not found', () => {
    expect(routesCode.includes("'not found', 404")).toBe(true);
  });

  test('Routes return 500 on persistence failure', () => {
    expect(routesCode.includes("'Persistence failed', 500")).toBe(true);
  });
});

// ── 4. Pricing integrity checks ───────────────────────────────────────────

describe('Pricing integrity', () => {
  const pricingCode = readFile('backend/services/carRental.pricing.js');

  test('Pricing does not trust client-supplied prices', () => {
    expect(pricingCode.includes('svc.price')).toBe(false);
    expect(pricingCode.includes('services[].price')).toBe(false);
  });

  test('Pricing exports quote function', () => {
    expect(pricingCode.includes('module.exports = { quote, _trustedServicePrice }')).toBe(true);
  });
});

// ── 5. Route coverage checks ──────────────────────────────────────────────

describe('Route coverage', () => {
  const routesCode = readFile('backend/routes/carRental.routes.js');

  const expectedRoutes = [
    '/vehicles', '/vehicles/:id', '/availability', '/quote',
    '/reservations', '/reservations/:id', '/contracts', '/customers',
    '/payments', '/deposits', '/maintenance', '/expenses',
    '/rates/:vehicleId', '/stats'
  ];

  for (const route of expectedRoutes) {
    test(`Route ${route} is registered`, () => {
      expect(routesCode.includes(route)).toBe(true);
    });
  }
});

// ── 6. OSS adoption map sanity ────────────────────────────────────────────

describe('OSS adoption map', () => {
  const ossPath = 'docs/car-rental/OSS_ADOPTION_MAP.md';
  test('OSS map references fileStore', () => {
    const ossCode = readFile(ossPath);
    expect(ossCode.includes('fileStore')).toBe(true);
  });
});

// ── 7. Concurrency booking test ─────────────────────────────────────────────

describe('Concurrency booking', () => {
  const repo = require(path.join(ROOT, 'backend/repositories/carRental.repository'));
  const service = require(path.join(ROOT, 'backend/services/carRental.service'));

  const TENANT = 'tenant-concurrent';
  const BRANCH = 'branch-concurrent';
  const VEHICLE_DATA = {
    vin: 'CONC-VIN-001',
    licensePlate: 'CONC-001',
    make: 'TestMake',
    model: 'TestModel',
    category: 'sedan',
    dailyRate: 100,
    depositAmount: 500,
    branchId: BRANCH,
  };

  function setupVehicle() {
    fileStore.flushAll();
    const vehicle = repo.createVehicle(TENANT, VEHICLE_DATA);
    repo.setRate(TENANT, vehicle.id, { baseRate: 100, currency: 'SAR', dateBasedRates: [] }, BRANCH);
    return vehicle.id;
  }

  test('Overlapping concurrent reservations: exactly one succeeds', () => {
    const vehicleId = setupVehicle();
    const from = '2027-01-10';
    const to = '2027-01-15';

    const results = [];
    const errors = [];

    for (let i = 0; i < 10; i++) {
      try {
        const r = repo.createReservationIfAvailable(TENANT, {
          vehicleId,
          customerId: 'cust-concurrent-' + i,
          branchId: BRANCH,
          from,
          to,
        });
        results.push(r);
      } catch (e) {
        errors.push(e.message);
      }
    }

    expect(results.length).toBe(1);
    expect(errors.length).toBe(9);
    expect(errors.every(function(m) { return m === 'vehicle not available for requested period'; })).toBe(true);
    expect(results[0].tenantId).toBe(TENANT);
    expect(results[0].branchId).toBe(BRANCH);
  });

  test('Non-overlapping concurrent reservations: all succeed', () => {
    const vehicleId = setupVehicle();
    const results = [];
    const errors = [];

    for (let i = 0; i < 5; i++) {
      const startDay = 10 + i * 2;
      const from = '2027-01-' + String(startDay).padStart(2, '0');
      const to = '2027-01-' + String(startDay + 2).padStart(2, '0');
      try {
        const r = repo.createReservationIfAvailable(TENANT, {
          vehicleId,
          customerId: 'cust-nonoverlap-' + i,
          branchId: BRANCH,
          from,
          to,
        });
        results.push(r);
      } catch (e) {
        errors.push(e.message);
      }
    }

    expect(errors.length).toBe(0);
    expect(results.length).toBe(5);
  });

  test('Tenant isolation during concurrency: different tenants can book same vehicle', () => {
    const from = '2027-02-01';
    const to = '2027-02-05';

    const results = [];
    const errors = [];

    const configs = [
      { tenant: 'tenant-a', branch: 'branch-a', customer: 'cust-a' },
      { tenant: 'tenant-b', branch: 'branch-b', customer: 'cust-b' },
      { tenant: 'tenant-c', branch: 'branch-c', customer: 'cust-c' },
    ];

    for (const cfg of configs) {
      const vehicle = repo.createVehicle(cfg.tenant, { ...VEHICLE_DATA, branchId: cfg.branch });
      repo.setRate(cfg.tenant, vehicle.id, { baseRate: 100, currency: 'SAR', dateBasedRates: [] }, cfg.branch);
      try {
        const r = repo.createReservationIfAvailable(cfg.tenant, {
          vehicleId: vehicle.id,
          customerId: cfg.customer,
          branchId: cfg.branch,
          from,
          to,
        });
        results.push(r);
      } catch (e) {
        errors.push(e.message);
      }
    }

    expect(errors.length).toBe(0);
    expect(results.length).toBe(3);
    expect(results.map(function(r) { return r.tenantId; }).sort()).toEqual(['tenant-a', 'tenant-b', 'tenant-c']);
  });

  test('Branch isolation: branch-bound user cannot reserve vehicle from another branch', () => {
    const vehicleId = setupVehicle();
    const from = '2027-03-01';
    const to = '2027-03-05';

    const errors = [];
    try {
      repo.createReservationIfAvailable(TENANT, {
        vehicleId,
        customerId: 'cust-branch-mismatch',
        branchId: 'other-branch',
        from,
        to,
      });
    } catch (e) {
      errors.push(e.message);
    }

    expect(errors.length).toBe(1);
    expect(errors[0]).toBe('vehicle not available for requested branch');
  });

  test('Service layer concurrency: createReservation uses pricing engine', () => {
    const vehicleId = setupVehicle();
    fileStore.write('car_rental/service_prices', TENANT, {
      serviceId: 'gps',
      tenantId: TENANT,
      price: 20,
    });

    const from = '2027-04-01';
    const to = '2027-04-03';

    const results = [];
    const errors = [];

    for (let i = 0; i < 5; i++) {
      try {
        const r = service.createReservationIfAvailable(
          { vehicleId, customerId: 'cust-svc-' + i, branchId: BRANCH, from, to, services: [{ serviceId: 'gps', quantity: 1 }] },
          TENANT,
          BRANCH
        );
        results.push(r);
      } catch (e) {
        errors.push(e.message);
      }
    }

    expect(results.length).toBe(1);
    expect(errors.length).toBe(4);
    expect(results[0].price).toBe(220);
  });

  test('Unknown service ID rejected during reservation', () => {
    const vehicleId = setupVehicle();
    const from = '2027-05-01';
    const to = '2027-05-03';

    let threw = false;
    try {
      service.createReservationIfAvailable(
        { vehicleId, customerId: 'cust-unknown-svc', branchId: BRANCH, from, to, services: [{ serviceId: 'nonexistent-svc', quantity: 1 }] },
        TENANT,
        BRANCH
      );
    } catch (e) {
      threw = true;
      expect(e.message).toBe('unknown service: nonexistent-svc');
    }
    expect(threw).toBe(true);
  });
});
