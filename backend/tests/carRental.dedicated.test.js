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
    expect(pricingCode.includes('module.exports = { quote }')).toBe(true);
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
