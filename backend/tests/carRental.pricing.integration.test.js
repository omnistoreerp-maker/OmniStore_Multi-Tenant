'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omnistore-car-rental-integration-'));
process.env.DIGITRONICS_DATA_DIR = dataDir;

const fileStore = require('../utils/fileStore');
const service = require('../services/carRental.service');

function seed() {
  fileStore.write('car_rental/vehicles', {
    items: [
      { id: 'vehicle-a', tenantId: 'tenant-a', branchId: 'branch-a', dailyRate: 100, depositAmount: 50, status: 'available' },
      { id: 'vehicle-b', tenantId: 'tenant-b', branchId: 'branch-b', dailyRate: 700, depositAmount: 0, status: 'available' }
    ]
  });
  fileStore.write('car_rental/rates', { items: [] });
  fileStore.write('car_rental/service_prices', { items: [] });
  fileStore.write('car_rental/service_prices', 'tenant-a', {
    id: 'gps-price',
    serviceId: 'gps',
    price: 15,
    active: true
  });
  fileStore.write('car_rental/service_prices', 'tenant-a', {
    id: 'child-seat-price',
    serviceId: 'child-seat',
    unitPrice: 20,
    active: true
  });
  fileStore.write('car_rental/service_prices', 'tenant-a', {
    id: 'disabled-addon-price',
    serviceId: 'disabled-addon',
    price: 99,
    active: false
  });
  fileStore.write('car_rental/reservations', { items: [] });
}

function childBooking(from, to) {
  const script = [
    "const svc = require(" + JSON.stringify(path.join(ROOT, 'backend/services/carRental.service.js')) + ");",
    "svc.createReservationIfAvailable({vehicleId:'vehicle-a',branchId:'branch-a',from:" + JSON.stringify(from) + ",to:" + JSON.stringify(to) + "},'tenant-a')",
    ".then(() => process.exit(0))",
    ".catch(err => process.exit(err && /not available for requested period/.test(err.message) ? 2 : 1));"
  ].join('');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', script], {
      cwd: ROOT,
      env: Object.assign({}, process.env, { DIGITRONICS_DATA_DIR: dataDir }),
      stdio: ['ignore', 'ignore', 'pipe']
    });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', code => resolve({ code, stderr }));
  });
}

describe('Car Rental trusted pricing and reservation integrity', () => {
  beforeEach(seed);

  test('quote uses server-side add-on prices and ignores client price fields', () => {
    const quote = service.quote({
      vehicleId: 'vehicle-a',
      from: '2026-12-10',
      to: '2026-12-12',
      services: [
        { serviceId: 'gps', quantity: 2, price: 0, unitPrice: 0 },
        { serviceId: 'child-seat', quantity: 1, price: 0 }
      ]
    }, 'tenant-a');

    expect(quote.rentalCost).toBe(200);
    expect(quote.serviceCost).toBe(50);
    expect(quote.total).toBe(250);
    expect(quote.services.map(item => item.unitPrice)).toEqual([15, 20]);
  });

  test('unknown or inactive add-ons are rejected rather than priced as zero', () => {
    expect(() => service.quote({
      vehicleId: 'vehicle-a',
      from: '2026-12-10',
      to: '2026-12-11',
      services: [{ serviceId: 'made-up', price: 0 }]
    }, 'tenant-a')).toThrow(/unknown service/);

    expect(() => service.quote({
      vehicleId: 'vehicle-a',
      from: '2026-12-10',
      to: '2026-12-11',
      services: ['disabled-addon']
    }, 'tenant-a')).toThrow(/unknown service/);
  });

  test('reservation persists server-calculated total, trusted services and breakdown', async () => {
    const reservation = await service.createReservationIfAvailable({
      vehicleId: 'vehicle-a',
      branchId: 'branch-a',
      from: '2026-12-10',
      to: '2026-12-12',
      services: [{ serviceId: 'gps', quantity: 2, price: 0 }],
      preCalculatedPrice: { total: 1 }
    }, 'tenant-a');

    expect(reservation.price).toBe(230);
    expect(reservation.estimatedTotal).toBe(230);
    expect(reservation.services[0].unitPrice).toBe(15);
    expect(fileStore.get('car_rental/reservations', 'tenant-a', reservation.id).price).toBe(230);
  });

  test('branch-bound user cannot reserve a vehicle from another branch', async () => {
    await expect(service.createReservationIfAvailable({
      vehicleId: 'vehicle-a',
      branchId: 'branch-b',
      from: '2026-12-10',
      to: '2026-12-11'
    }, 'tenant-a')).rejects.toThrow(/vehicle not available for requested branch/);
  });

  test('tenant cannot quote another tenant vehicle or service', () => {
    expect(() => service.quote({
      vehicleId: 'vehicle-b',
      from: '2026-12-10',
      to: '2026-12-11'
    }, 'tenant-a')).toThrow(/vehicle not found/);
  });

  test('adjacent non-overlapping reservations are both accepted', async () => {
    const first = await service.createReservationIfAvailable({
      vehicleId: 'vehicle-a', branchId: 'branch-a',
      from: '2026-12-10', to: '2026-12-12'
    }, 'tenant-a');
    const second = await service.createReservationIfAvailable({
      vehicleId: 'vehicle-a', branchId: 'branch-a',
      from: '2026-12-12', to: '2026-12-14'
    }, 'tenant-a');

    expect(first.id).toBeTruthy();
    expect(second.id).toBeTruthy();
    expect(fileStore.readRaw('car_rental/reservations').items).toHaveLength(2);
  });

  test('reservation writes preserve other tenant records in the shared store', async () => {
    const otherTenantReservation = {
      id: 'tenant-b-reservation',
      tenantId: 'tenant-b',
      vehicleId: 'vehicle-b',
      pickupDate: '2026-12-10',
      returnDate: '2026-12-12',
      status: 'pending',
      price: 1400
    };
    fileStore.write('car_rental/reservations', { items: [otherTenantReservation] });

    await service.createReservationIfAvailable({
      vehicleId: 'vehicle-a',
      branchId: 'branch-a',
      from: '2026-12-10',
      to: '2026-12-12'
    }, 'tenant-a');

    const records = fileStore.readRaw('car_rental/reservations').items;
    expect(records.filter(item => item.tenantId === 'tenant-a')).toHaveLength(1);
    expect(records.find(item => item.id === 'tenant-b-reservation')).toEqual(otherTenantReservation);
  });

  test('separate Node processes serialize overlapping bookings to exactly one winner', async () => {
    const attempts = Array.from({ length: 8 }, () =>
      childBooking('2026-12-20', '2026-12-22')
    );
    const results = await Promise.all(attempts);

    expect(results.filter(result => result.code === 0)).toHaveLength(1);
    expect(results.filter(result => result.code === 2)).toHaveLength(7);
    expect(results.filter(result => result.code !== 0 && result.code !== 2)).toEqual([]);
    expect(fileStore.readRaw('car_rental/reservations').items.filter(item =>
      item.tenantId === 'tenant-a' && item.vehicleId === 'vehicle-a'
    )).toHaveLength(1);
  });
});
