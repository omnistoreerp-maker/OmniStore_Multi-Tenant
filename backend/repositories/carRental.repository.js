'use strict';

const fileStore = require('../utils/fileStore');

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

  getVehicle(tenantId, id, branchId) {
    const t = this._tenant(tenantId);
    const v = fileStore.get(VEHICLE_STORE, t, id);
    if (!v) return null;
    if (branchId && v.branchId !== branchId) return null;
    return v;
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
    const writeResult = fileStore.write(VEHICLE_STORE, t, vehicle);
    if (!writeResult) throw new Error('fileStore.write failed');
    return vehicle;
  }

  updateVehicle(tenantId, id, changes, branchId) {
    const t = this._tenant(tenantId);
    const existing = fileStore.get(VEHICLE_STORE, t, id);
    if (!existing) return { error: 'Not found' };
    if (branchId && existing.branchId !== branchId) return null;
    const safe = Object.assign({}, changes || {});
    delete safe.tenantId;
    delete safe.id;
    delete safe.branchId;
    safe.updatedAt = new Date().toISOString();
    return fileStore.update(VEHICLE_STORE, t, id, safe);
  }

  deleteVehicle(tenantId, id, branchId) {
    const t = this._tenant(tenantId);
    const existing = fileStore.get(VEHICLE_STORE, t, id);
    if (!existing) return { error: 'Not found' };
    if (branchId && existing.branchId !== branchId) return null;
    const result = fileStore.delete(VEHICLE_STORE, t, id);
    if (result === false) return false;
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

  getReservation(tenantId, id, branchId) {
    const t = this._tenant(tenantId);
    const r = fileStore.get(RESERVATION_STORE, t, id);
    if (!r) return null;
    if (branchId && r.branchId !== branchId) return null;
    return r;
  }

  checkAvailability(tenantId, vehicleId, from, to, branchId) {
    const t = this._tenant(tenantId);
    const vehicle = fileStore.get(VEHICLE_STORE, t, vehicleId);
    if (!vehicle) return false;
    if (branchId && vehicle.branchId !== branchId) return false;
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

  createReservation(tenantId, data, preCalculatedPrice) {
    const t = this._tenant(tenantId);
    const vehicle = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
    if (!vehicle) throw new Error('vehicle not found');

    const fromD = new Date(data.from || data.pickupDate);
    const toD = new Date(data.to || data.returnDate);
    if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) throw new Error('invalid date range');

    // Branch-bound users cannot reserve vehicles from another branch
    if (data.branchId && vehicle.branchId !== data.branchId) throw new Error('vehicle not available for requested branch');

    const reservation = {
      id: 'res-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
      vehicleId: data.vehicleId,
      branchId: data.branchId || vehicle.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: preCalculatedPrice !== undefined ? preCalculatedPrice : (function() {
        var v = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
        if (!v) return 0;
        var fD = new Date(data.from || data.pickupDate);
        var tD = new Date(data.to || data.returnDate);
        if (isNaN(fD.getTime()) || isNaN(tD.getTime()) || fD >= tD) return 0;
        var msPerDay = 1000 * 60 * 60 * 24;
        var days = Math.ceil((tD - fD) / msPerDay);
        if (days < 1) return 0;
        var rate = null;
        var rateStore = fileStore.read(RATE_STORE);
        var rateItems = (rateStore && Array.isArray(rateStore.items)) ? rateStore.items : [];
        for (var i = 0; i < rateItems.length; i++) { if (rateItems[i].vehicleId === data.vehicleId && rateItems[i].tenantId === t) { rate = rateItems[i]; break; } }
        var baseRate = (rate && rate.baseRate) || v.dailyRate || 0;
        var dailyRate = baseRate;
        var dateBasedRates = (rate && rate.dateBasedRates) || [];
        for (var j = 0; j < dateBasedRates.length; j++) {
          var dbr = dateBasedRates[j];
          var dbrFrom = new Date(dbr.from); var dbrTo = new Date(dbr.to);
          if (!isNaN(dbrFrom.getTime()) && !isNaN(dbrTo.getTime()) && fD >= dbrFrom && tD <= dbrTo) { dailyRate = dbr.rate; break; }
        }
        return dailyRate * days;
      })(),
      services: data.services || [],
      additionalDrivers: data.additionalDrivers || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const writeResult = fileStore.write(RESERVATION_STORE, t, reservation);
    if (!writeResult) throw new Error('fileStore.write failed');
    return reservation;
  }

  updateReservationStatus(tenantId, id, status, branchId) {
    const t = this._tenant(tenantId);
    const existing = fileStore.get(RESERVATION_STORE, t, id);
    if (!existing) return { error: 'Not found' };
    if (branchId && existing.branchId !== branchId) return null;
    return fileStore.update(RESERVATION_STORE, t, id, { status: status, updatedAt: new Date().toISOString() });
  }

  // Atomic reservation creation - synchronous critical section
  createReservationIfAvailable(tenantId, data, preCalculatedPrice) {
    const t = this._tenant(tenantId);
    const store = fileStore.read(RESERVATION_STORE);
    const normalized = (store && Array.isArray(store.items)) ? store : { items: [] };

    const vehicle = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
    if (!vehicle) throw new Error('vehicle not found');

    const fromD = new Date(data.from || data.pickupDate);
    const toD = new Date(data.to || data.returnDate);
    if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) throw new Error('invalid date range');

    // Branch-bound users cannot reserve vehicles from another branch
    if (data.branchId && vehicle.branchId !== data.branchId) throw new Error('vehicle not available for requested branch');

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

    // Use pre-calculated price from service (pricing engine), fall back to inline calculation
    const reservationPrice = preCalculatedPrice !== undefined ? preCalculatedPrice : (function() {
      var v = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
      if (!v) return 0;
      var fD = new Date(data.from || data.pickupDate);
      var tD = new Date(data.to || data.returnDate);
      if (isNaN(fD.getTime()) || isNaN(tD.getTime()) || fD >= tD) return 0;
      var msPerDay = 1000 * 60 * 60 * 24;
      var days = Math.ceil((tD - fD) / msPerDay);
      if (days < 1) return 0;
      var rate = null;
      var rateStore = fileStore.read(RATE_STORE);
      var rateItems = (rateStore && Array.isArray(rateStore.items)) ? rateStore.items : [];
      for (var i = 0; i < rateItems.length; i++) { if (rateItems[i].vehicleId === data.vehicleId && rateItems[i].tenantId === t) { rate = rateItems[i]; break; } }
      var baseRate = (rate && rate.baseRate) || v.dailyRate || 0;
      var dailyRate = baseRate;
      var dateBasedRates = (rate && rate.dateBasedRates) || [];
      for (var j = 0; j < dateBasedRates.length; j++) {
        var dbr = dateBasedRates[j];
        var dbrFrom = new Date(dbr.from); var dbrTo = new Date(dbr.to);
        if (!isNaN(dbrFrom.getTime()) && !isNaN(dbrTo.getTime()) && fD >= dbrFrom && tD <= dbrTo) { dailyRate = dbr.rate; break; }
      }
      return dailyRate * days;
    })();

    const reservation = {
      id: 'res-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
      vehicleId: data.vehicleId,
      branchId: data.branchId || vehicle.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: reservationPrice,
      services: data.services || [],
      additionalDrivers: data.additionalDrivers || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const writeResult = fileStore.write(RESERVATION_STORE, t, reservation);
    if (!writeResult) throw new Error('fileStore.write failed');
    return reservation;
  }

  // --- Rates ---
  getRate(tenantId, vehicleId, branchId) {
    const t = this._tenant(tenantId);
    const vehicle = fileStore.get(VEHICLE_STORE, t, vehicleId);
    if (!vehicle) return null;
    if (branchId && vehicle.branchId !== branchId) return null;
    const items = fileStore.list(RATE_STORE, t);
    return items.find(function(r) { return r.vehicleId === vehicleId; }) || null;
  }

  setRate(tenantId, vehicleId, data, branchId) {
    const t = this._tenant(tenantId);
    const vehicle = fileStore.get(VEHICLE_STORE, t, vehicleId);
    if (!vehicle) return { error: 'Not found' };
    if (branchId && vehicle.branchId !== branchId) return null;
    const rate = {
      id: 'rate-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: t,
      vehicleId: vehicleId,
      baseRate: (data && (data.baseRate || data.dailyRate)) || 0,
      currency: (data && data.currency) || 'SAR',
      dateBasedRates: (data && data.dateBasedRates) || [],
      updatedAt: new Date().toISOString()
    };
    const writeResult = fileStore.write(RATE_STORE, t, rate);
    if (!writeResult) throw new Error('fileStore.write failed');
    return rate;
  }
}

module.exports = new CarRentalRepository();