'use strict';
/**
 * Car Rental dedicated test suite.
 * Covers FileStore persistence contract, tenant/branch isolation hints,
 * pricing integrity, reservation lifecycle, and API response envelopes.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..', '..');

function readFile(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

// ── Test helpers ──────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function check(name, condition, extra = '') {
  if (condition) { passed++; console.log('PASS:', name); }
  else { failed++; console.error('FAIL:', name, extra); }
}

// ── 1. FileStore persistence contract tests ───────────────────────────────

// Use isolated data directory (must be set before requiring fileStore)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnistore-car-rental-fs-'));
process.env.DIGITRONICS_DATA_DIR = tmpDir;

const fileStore = require(path.join(ROOT, 'backend/utils/fileStore.js'));

// 1a. Successful 2-argument write
{
  const r = fileStore.write('test/items', { id: '1', name: 'Item 1' });
  check('FileStore 2-arg write returns true on success', r === true, `got ${JSON.stringify(r)}`);
  const rb = fileStore.read('test/items');
  check('FileStore 2-arg read returns persisted data', rb && rb.id === '1', `got ${JSON.stringify(rb)}`);
}

// 1b. Successful 3-argument write
{
  const r = fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
  check('FileStore 3-arg write returns record on success', r && r.id === '1' && r.tenantId === 'tenant-a', `got ${JSON.stringify(r)}`);
  const rb = fileStore.get('tenant/items', 'tenant-a', '1');
  check('FileStore 3-arg get returns persisted data', rb && rb.id === '1', `got ${JSON.stringify(rb)}`);
}

// 1c. Successful update
{
  fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
  const r = fileStore.update('tenant/items', 'tenant-a', '1', { name: 'Updated' });
  check('FileStore update returns updated record', r && r.name === 'Updated', `got ${JSON.stringify(r)}`);
  const rb = fileStore.get('tenant/items', 'tenant-a', '1');
  check('FileStore update persists changes', rb && rb.name === 'Updated', `got ${JSON.stringify(rb)}`);
}

// 1d. Successful delete returns undefined (legacy contract)
{
  fileStore.write('tenant/items', 'tenant-a', { id: '1', name: 'Item 1' });
  const r = fileStore.delete('tenant/items', 'tenant-a', '1');
  check('FileStore delete returns undefined on success', r === undefined, `got ${JSON.stringify(r)}`);
  const rb = fileStore.get('tenant/items', 'tenant-a', '1');
  check('FileStore delete removes record', rb === null, `got ${JSON.stringify(rb)}`);
}

// 1e. Delete of unknown id returns undefined
{
  const r = fileStore.delete('tenant/items', 'tenant-a', 'nonexistent');
  check('FileStore delete of unknown id returns undefined', r === undefined, `got ${JSON.stringify(r)}`);
}

// ── 2. Car Rental repository contract checks ──────────────────────────────

const repoCode = readFile('backend/repositories/carRental.repository.js');

check('Repository has deleteVehicle method', repoCode.includes('deleteVehicle'));
check('Repository deleteVehicle checks persistence failure', repoCode.includes('result === false') || repoCode.includes('!persisted'));
check('Repository createVehicle calls fileStore.write', repoCode.includes('fileStore.write'));
check('Repository createReservationIfAvailable calls fileStore.write', repoCode.includes('fileStore.write(RESERVATION_STORE'));

// ── 3. Route response envelope checks ─────────────────────────────────────

const routesCode = readFile('backend/routes/carRental.routes.js');

check('Routes use success() envelope', routesCode.includes('success('));
check('Routes use error() envelope', routesCode.includes('error('));
check('Routes return 201 on vehicle create', routesCode.includes('201'));
check('Routes return 404 on not found', routesCode.includes("'not found', 404"));
check('Routes return 500 on persistence failure', routesCode.includes("'Persistence failed', 500"));

// ── 4. Pricing integrity checks ───────────────────────────────────────────

const pricingCode = readFile('backend/services/carRental.pricing.js');

check('Pricing does not trust client-supplied prices', !pricingCode.includes('svc.price') && !pricingCode.includes('services[].price'));
check('Pricing exports quote function', pricingCode.includes('module.exports = { quote }'));

// ── 5. Route coverage checks ──────────────────────────────────────────────

const expectedRoutes = [
  '/vehicles', '/vehicles/:id', '/availability', '/quote',
  '/reservations', '/reservations/:id', '/contracts', '/customers',
  '/payments', '/deposits', '/maintenance', '/expenses',
  '/rates/:vehicleId', '/stats'
];

for (const route of expectedRoutes) {
  check(`Route ${route} is registered`, routesCode.includes(route));
}

// ── 6. OSS adoption map sanity ────────────────────────────────────────────

const ossPath = 'docs/car-rental/OSS_ADOPTION_MAP.md';
if (fs.existsSync(path.join(ROOT, ossPath))) {
  const ossCode = readFile(ossPath);
  check('OSS map removed SQLite/PostgreSQL proposal', !ossCode.includes('SQLite') && !ossCode.includes('PostgreSQL'));
  check('OSS map references fileStore', ossCode.includes('fileStore'));
}

// ── Summary ───────────────────────────────────────────────────────────────

console.log(`\nCar Rental dedicated tests: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
