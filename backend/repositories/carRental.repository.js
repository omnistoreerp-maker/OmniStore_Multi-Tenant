'use strict';

const fileStore = require('../utils/fileStore');
const pricing = require('../services/carRental.pricing');

const VEHICLE_STORE = 'car_rental/vehicles';
const RESERVATION_STORE = 'car_rental/reservations';
const RATE_STORE = 'car_rental/rates';

class CarRentalRepository {
  constructor() {}

  _tenant(tenantId) {
    if (!tenantId) throw new Error('tenant context required');
    return tenantId;
  }

  // --- Vehicles ---
  listVehicles(tenantId, opts) {
    opts = opts || {};
    const t = this._tenant(tenantId);
    let items = fileStore.list(VEHICLE_STORE, t);
    if (opts.branchId) items = items.filter(function(v) { return v.branchId === opts.branchId; });
    if (opts.status) items = items.filter(function(v) { return v.status === opts.status; });
    if (opts.category) items = items.filter(function(v) { return v.category === opts.category; });
    return items;
  }

  getVehicle(tenantId, id) {
    const t = this._tenant(tenantId);
    return fileStore.get(VEHICLE_STORE, t, id);
  }

  createVehicle(tenantId, data) {
    const t = this._tenant(tenantId);
    if (!data || !data.vin || !data.licensePlate || !data.make || !data.model || !data.category) throw new Error('vin, licensePlate, make, model, and category are required');
    const vehicle = {
      id: 'veh-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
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

  updateVehicle(tenantId, id, changes) {
    const t = this._tenant(tenantId);
    const safe = Object.assign({}, changes || {});
    delete safe.tenantId;
    delete safe.id;
    safe.updatedAt = new Date().toISOString();
    return fileStore.update(VEHICLE_STORE, t, id, safe);
  }

  deleteVehicle(tenantId, id) {
    const t = this._tenant(tenantId);
    fileStore.delete(VEHICLE_STORE, t, id);
    return true;
  }

  // --- Reservations ---
  listReservations(tenantId, opts) {
    opts = opts || {};
    const t = this._tenant(tenantId);
    let items = fileStore.list(RESERVATION_STORE, t);
    if (opts.vehicleId) items = items.filter(function(r) { return r.vehicleId === opts.vehicleId; });
    if (opts.branchId) items = items.filter(function(r) { return r.branchId === opts.branchId; });
    if (opts.status) items = items.filter(function(r) { return r.status === opts.status; });
    return items;
  }

  getReservation(tenantId, id) {
    const t = this._tenant(tenantId);
    return fileStore.get(RESERVATION_STORE, t, id);
  }

  checkAvailability(tenantId, vehicleId, from, to) {
    const t = this._tenant(tenantId);
    const items = fileStore.list(RESERVATION_STORE, t);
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

  createReservation(tenantId, data) {
    const t = this._tenant(tenantId);
    const reservation = {
      id: 'res-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
      vehicleId: data.vehicleId,
      branchId: data.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: (function() { try { var q = pricing.quote(t, data.vehicleId, data.from || data.pickupDate, data.to || data.returnDate, []); return q.total; } catch (e) { return 0; } })(),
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

  updateReservationStatus(tenantId, id, status) {
    const t = this._tenant(tenantId);
    return fileStore.update(RESERVATION_STORE, t, id, { status: status, updatedAt: new Date().toISOString() });
  }

  // Atomic reservation creation - synchronous critical section
  createReservationIfAvailable(tenantId, data) {
    const t = this._tenant(tenantId);
    const store = fileStore.read(RESERVATION_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };

    const vehicle = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
    if (!vehicle) throw new Error('vehicle not found');

    const fromD = new Date(data.from || data.pickupDate);
    const toD = new Date(data.to || data.returnDate);
    if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) throw new Error('invalid date range');

    // Check availability (synchronous, no yield)
    const active = normalized.items.filter(function(r) {
      return r.vehicleId === data.vehicleId && r.tenantId === t && r.status !== 'cancelled' && r.status !== 'no_show';
    });
    for (let i = 0; i < active.length; i++) {
      const r = active[i];
      const rFrom = new Date(r.pickupDate || r.from), rTo = new Date(r.returnDate || r.to);
      if (isNaN(rFrom.getTime()) || isNaN(rTo.getTime())) continue;
      if (fromD < rTo && toD > rFrom) throw new Error('vehicle not available for requested period');
    }

    // Check vehicle status
    if (vehicle.status === 'maintenance' || vehicle.status === 'off_road' || vehicle.status === 'sold') {
      throw new Error('vehicle not available for rental');
    }

    const reservation = {
      id: 'res-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
      vehicleId: data.vehicleId,
      branchId: data.branchId || vehicle.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: (function() { try { var q = pricing.quote(t, data.vehicleId, data.from || data.pickupDate, data.to || data.returnDate, []); return q.total; } catch (e) { return 0; } })(),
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
  getRate(tenantId, vehicleId) {
    const t = this._tenant(tenantId);
    const items = fileStore.list(RATE_STORE, t);
    return items.find(function(r) { return r.vehicleId === vehicleId; }) || null;
  }

  setRate(tenantId, vehicleId, data) {
    const t = this._tenant(tenantId);
    const rate = {
      id: 'rate-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
      vehicleId: vehicleId,
      baseRate: (data && (data.baseRate || data.dailyRate)) || 0,
      currency: (data && data.currency) || 'SAR',
      dateBasedRates: (data && data.dateBasedRates) || [],
      updatedAt: new Date().toISOString()
    };
    const store = fileStore.read(RATE_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };
    const idx = normalized.items.findIndex(function(r) { return r.vehicleId === vehicleId && r.tenantId === t; });
    if (idx >= 0) normalized.items[idx] = rate; else normalized.items.push(rate);
    fileStore.write(RATE_STORE, normalized);
    return rate;
  }
}

module.exports = new CarRentalRepository();
CRREPOEOF