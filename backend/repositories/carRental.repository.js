'use strict';

const path = require('path');
const fileStore = require('../utils/fileStore');
const fileLock = require('../utils/fileLock');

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
    const writeResult = fileStore.write(VEHICLE_STORE, t, vehicle);
    if (!writeResult) throw new Error('fileStore.write failed');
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
    const existing = fileStore.get(VEHICLE_STORE, t, id);
    if (!existing) return { error: 'Not found' };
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

  _assertReservableVehicle(vehicle, data) {
    if (!vehicle) throw new Error('vehicle not found');
    if (data.branchId && vehicle.branchId !== data.branchId) {
      throw new Error('vehicle does not belong to active branch');
    }
    if (vehicle.status === 'maintenance' || vehicle.status === 'off_road' || vehicle.status === 'sold') {
      throw new Error('vehicle not available for rental');
    }
  }

  _reservationLockPath() {
    return fileStore._path(RESERVATION_STORE) + '.lock';
  }

  _withReservationLock(fn) {
    return fileLock.withLock(this._reservationLockPath(), fn, {
      timeout: 10000,
      stale: 10000,
      retry: 20
    });
  }

  _readReservationsDocument() {
    const raw = fileStore.readRaw(RESERVATION_STORE);
    const document = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? raw
      : { items: Array.isArray(raw) ? raw.slice() : [] };
    if (!Array.isArray(document.items)) document.items = [];
    return document;
  }

  _persistReservation(document, reservation) {
    document.items.push(reservation);
    const persisted = fileStore.write(RESERVATION_STORE, document);
    if (!persisted) throw new Error('fileStore.write failed');
    return reservation;
  }

  _buildReservation(tenantId, data, vehicle) {
    const quote = data.preCalculatedPrice;
    if (!quote || !Number.isFinite(Number(quote.total)) || Number(quote.total) < 0) {
      throw new Error('server-calculated reservation price required');
    }

    return {
      id: 'res-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: tenantId,
      vehicleId: vehicle.id,
      branchId: data.branchId || vehicle.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: Number(quote.total),
      estimatedTotal: Number(quote.total),
      currency: quote.currency || 'SAR',
      priceBreakdown: quote.breakdown || null,
      services: Array.isArray(quote.services) ? quote.services : [],
      additionalDrivers: Array.isArray(data.additionalDrivers) ? data.additionalDrivers : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  createReservation(tenantId, data) {
    const t = this._tenant(tenantId);
    return this._withReservationLock(() => {
      const vehicle = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
      this._assertReservableVehicle(vehicle, data);
      const reservation = this._buildReservation(t, data, vehicle);
      return this._persistReservation(this._readReservationsDocument(), reservation);
    });
  }

  updateReservationStatus(tenantId, id, status) {
    const t = this._tenant(tenantId);
    return this._withReservationLock(() => {
      const document = this._readReservationsDocument();
      const reservation = document.items.find(function(item) {
        return String(item.id) === String(id) && item.tenantId === t;
      });
      if (!reservation) return { error: 'Not found' };
      reservation.status = status;
      reservation.updatedAt = new Date().toISOString();
      if (!fileStore.write(RESERVATION_STORE, document)) return { error: 'Persistence failed' };
      return reservation;
    });
  }

  // Cross-process reservation lock covers the fresh read, overlap check and
  // durable write. It uses the same lock file for every app process sharing
  // this fileStore directory.
  createReservationIfAvailable(tenantId, data) {
    const t = this._tenant(tenantId);
    return this._withReservationLock(() => {
      const vehicle = fileStore.get(VEHICLE_STORE, t, data.vehicleId);
      this._assertReservableVehicle(vehicle, data);

      const fromD = new Date(data.from || data.pickupDate);
      const toD = new Date(data.to || data.returnDate);
      if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) {
        throw new Error('invalid date range');
      }

      const document = this._readReservationsDocument();
      const active = document.items.filter(function(reservation) {
        return reservation.tenantId === t &&
          reservation.vehicleId === data.vehicleId &&
          reservation.status !== 'cancelled' &&
          reservation.status !== 'no_show';
      });
      for (let i = 0; i < active.length; i++) {
        const existing = active[i];
        const existingFrom = new Date(existing.pickupDate || existing.from);
        const existingTo = new Date(existing.returnDate || existing.to);
        if (isNaN(existingFrom.getTime()) || isNaN(existingTo.getTime())) continue;
        if (fromD < existingTo && toD > existingFrom) {
          throw new Error('vehicle not available for requested period');
        }
      }

      const reservation = this._buildReservation(t, data, vehicle);
      return this._persistReservation(document, reservation);
    });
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
    const writeResult = fileStore.write(RATE_STORE, t, rate);
    if (!writeResult) throw new Error('fileStore.write failed');
    return rate;
  }
}

module.exports = new CarRentalRepository();