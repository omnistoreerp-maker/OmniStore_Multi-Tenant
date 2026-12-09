'use strict';

const fileStore = require('../utils/fileStore');

const VEHICLE_STORE = 'car_rental/vehicles';
const RESERVATION_STORE = 'car_rental/reservations';
const RATE_STORE = 'car_rental/rates';

class CarRentalRepository {
  constructor() {
    this._currentTenant = null;
  }

  setTenant(tenantId) {
    this._currentTenant = tenantId;
  }

  _tenant() {
    if (!this._currentTenant) throw new Error('tenant context required');
    return this._currentTenant;
  }

  // --- Vehicles ---
  listVehicles(opts) {
    opts = opts || {};
    const tenantId = this._tenant();
    let items = fileStore.list(VEHICLE_STORE, tenantId);
    if (opts.branchId) items = items.filter(function(v) { return v.branchId === opts.branchId; });
    if (opts.status) items = items.filter(function(v) { return v.status === opts.status; });
    if (opts.category) items = items.filter(function(v) { return v.category === opts.category; });
    return items;
  }

  getVehicle(id) {
    const tenantId = this._tenant();
    return fileStore.get(VEHICLE_STORE, tenantId, id);
  }

  createVehicle(data) {
    const tenantId = this._tenant();
    const vehicle = {
      id: 'veh-' + Date.now(),
      tenantId: tenantId,
      branchId: (data && data.branchId) || null,
      vin: (data && data.vin) || '',
      licensePlate: (data && data.licensePlate) || '',
      make: (data && data.make) || '',
      model: (data && data.model) || '',
      year: (data && data.year) || new Date().getFullYear(),
      category: (data && data.category) || 'sedan',
      dailyRate: (data && data.dailyRate) || 0,
      depositAmount: (data && data.depositAmount) || 0,
      color: (data && data.color) || '',
      mileage: (data && data.mileage) || 0,
      status: 'available',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const store = fileStore.read(VEHICLE_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };
    normalized.items.push(vehicle);
    fileStore.write(VEHICLE_STORE, normalized);
    return vehicle;
  }

  updateVehicle(id, changes) {
    const tenantId = this._tenant();
    const safe = Object.assign({}, changes || {});
    delete safe.tenantId;
    delete safe.id;
    safe.updatedAt = new Date().toISOString();
    return fileStore.update(VEHICLE_STORE, tenantId, id, safe);
  }

  deleteVehicle(id) {
    const tenantId = this._tenant();
    fileStore.delete(VEHICLE_STORE, tenantId, id);
    return true;
  }

  // --- Reservations ---
  listReservations(opts) {
    opts = opts || {};
    const tenantId = this._tenant();
    let items = fileStore.list(RESERVATION_STORE, tenantId);
    if (opts.vehicleId) items = items.filter(function(r) { return r.vehicleId === opts.vehicleId; });
    if (opts.branchId) items = items.filter(function(r) { return r.branchId === opts.branchId; });
    if (opts.status) items = items.filter(function(r) { return r.status === opts.status; });
    return items;
  }

  getReservation(id) {
    const tenantId = this._tenant();
    return fileStore.get(RESERVATION_STORE, tenantId, id);
  }

  checkAvailability(vehicleId, from, to) {
    const tenantId = this._tenant();
    const items = fileStore.list(RESERVATION_STORE, tenantId);
    const active = items.filter(function(r) { return r.vehicleId === vehicleId && r.status !== 'cancelled' && r.status !== 'no_show'; });
    const fromD = new Date(from), toD = new Date(to);
    if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) return false;
    for (let i = 0; i < active.length; i++) {
      const r = active[i];
      const rFrom = new Date(r.pickupDate || r.from), rTo = new Date(r.returnDate || r.to);
      if (isNaN(rFrom.getTime()) || isNaN(rTo.getTime())) continue;
      if (fromD < rTo && toD > rFrom) return false;
    }
    return true;
  }

  createReservation(data) {
    const tenantId = this._tenant();
    const reservation = {
      id: 'res-' + Date.now(),
      tenantId: tenantId,
      vehicleId: data.vehicleId,
      branchId: data.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: data.price || 0,
      services: data.services || [],
      additionalDrivers: data.additionalDrivers || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const store = fileStore.read(RESERVATION_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };
    normalized.items.push(reservation);
    fileStore.write(RESERVATION_STORE, normalized);
    return reservation;
  }

  updateReservationStatus(id, status) {
    const tenantId = this._tenant();
    return fileStore.update(RESERVATION_STORE, tenantId, id, { status: status, updatedAt: new Date().toISOString() });
  }

  // Atomic reservation creation - synchronous critical section
  createReservationIfAvailable(data) {
    const tenantId = this._tenant();
    // Load latest durable state synchronously
    const store = fileStore.read(RESERVATION_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };

    // Validate vehicle
    const vehicle = fileStore.get(VEHICLE_STORE, tenantId, data.vehicleId);
    if (!vehicle) throw new Error('vehicle not found');

    // Validate dates
    const fromD = new Date(data.from || data.pickupDate);
    const toD = new Date(data.to || data.returnDate);
    if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) throw new Error('invalid date range');

    // Check availability (synchronous, no yield)
    const active = normalized.items.filter(function(r) {
      return r.vehicleId === data.vehicleId && r.tenantId === tenantId && r.status !== 'cancelled' && r.status !== 'no_show';
    });
    for (let i = 0; i < active.length; i++) {
      const r = active[i];
      const rFrom = new Date(r.pickupDate || r.from), rTo = new Date(r.returnDate || r.to);
      if (isNaN(rFrom.getTime()) || isNaN(rTo.getTime())) continue;
      if (fromD < rTo && toD > rFrom) throw new Error('vehicle not available for requested period');
    }

    // Create reservation
    const reservation = {
      id: 'res-' + Date.now(),
      tenantId: tenantId,
      vehicleId: data.vehicleId,
      branchId: data.branchId || vehicle.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: data.price || 0,
      services: data.services || [],
      additionalDrivers: data.additionalDrivers || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    normalized.items.push(reservation);
    fileStore.write(RESERVATION_STORE, normalized);
    return reservation;
  }

  // --- Rates ---
  getRate(vehicleId) {
    const tenantId = this._tenant();
    const items = fileStore.list(RATE_STORE, tenantId);
    return items.find(function(r) { return r.vehicleId === vehicleId; }) || null;
  }

  setRate(vehicleId, data) {
    const tenantId = this._tenant();
    const rate = {
      id: 'rate-' + Date.now(),
      tenantId: tenantId,
      vehicleId: vehicleId,
      baseRate: (data && (data.baseRate || data.dailyRate)) || 0,
      currency: (data && data.currency) || 'SAR',
      dateBasedRates: (data && data.dateBasedRates) || [],
      updatedAt: new Date().toISOString()
    };
    const store = fileStore.read(RATE_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };
    const idx = normalized.items.findIndex(function(r) { return r.vehicleId === vehicleId && r.tenantId === tenantId; });
    if (idx >= 0) normalized.items[idx] = rate; else normalized.items.push(rate);
    fileStore.write(RATE_STORE, normalized);
    return rate;
  }
}

module.exports = new CarRentalRepository();
REPOEOF
echo "written via Write tool"