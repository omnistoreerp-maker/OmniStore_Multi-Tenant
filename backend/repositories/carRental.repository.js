'use strict';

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
    if (Array.isArray(raw)) return { items: raw.slice() };
    if (raw && typeof raw === 'object') {
      return Object.assign({}, raw, {
        items: Array.isArray(raw.items) ? raw.items.slice() : []
      });
    }
    return { items: [] };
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

  createReservation(tenantId, data, quoteResult) {
    return this.createReservationIfAvailable(tenantId, data, quoteResult);
  }

  _buildReservation(tenantId, data, vehicle, quoteResult) {
    const fromD = new Date(data.from || data.pickupDate);
    const toD = new Date(data.to || data.returnDate);
    const days = Math.ceil((toD - fromD) / (1000 * 60 * 60 * 24));
    const rate = this.getRate(tenantId, vehicle.id, data.branchId);
    let dailyRate = Number((rate && rate.baseRate) || vehicle.dailyRate || 0);
    const baseRate = dailyRate;
    const dateBasedRates = (rate && rate.dateBasedRates) || [];

    for (let i = 0; i < dateBasedRates.length; i++) {
      const period = dateBasedRates[i];
      const periodFrom = new Date(period.from || period.startDate);
      const periodTo = new Date(period.to || period.endDate);
      const candidate = Number(period.rate !== undefined ? period.rate : period.dailyRate);
      if (!isNaN(periodFrom.getTime()) && !isNaN(periodTo.getTime()) &&
          Number.isFinite(candidate) && candidate >= 0 &&
          fromD >= periodFrom && toD <= periodTo) {
        dailyRate = candidate;
        break;
      }
    }

    let quote = quoteResult;
    if (quote && typeof quote !== 'object') quote = { total: Number(quote) };
    if (!quote) {
      if (Array.isArray(data.services) && data.services.length) {
        throw new Error('trusted pricing quote required for reservation services');
      }
      quote = {
        total: dailyRate * days,
        currency: (rate && rate.currency) || 'SAR',
        services: [],
        breakdown: {
          baseRate: baseRate,
          dateBasedRateApplied: dailyRate !== baseRate,
          days: days,
          rentalCost: dailyRate * days,
          serviceCost: 0,
          total: dailyRate * days
        }
      };
    }

    const total = Number(quote.total);
    if (!Number.isFinite(total) || total < 0) throw new Error('invalid server-calculated reservation price');

    return {
      id: 'res-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      tenantId: tenantId,
      vehicleId: vehicle.id,
      branchId: data.branchId || vehicle.branchId || null,
      customerId: data.customerId || null,
      pickupDate: data.from || data.pickupDate,
      returnDate: data.to || data.returnDate,
      status: 'pending',
      price: total,
      estimatedTotal: total,
      currency: quote.currency || (rate && rate.currency) || 'SAR',
      priceBreakdown: quote.breakdown || null,
      services: Array.isArray(quote.services) ? quote.services : [],
      additionalDrivers: Array.isArray(data.additionalDrivers) ? data.additionalDrivers : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  updateReservationStatus(tenantId, id, status, branchId) {
    const t = this._tenant(tenantId);
    return this._withReservationLock(() => {
      const document = this._readReservationsDocument();
      const existing = document.items.find(function(item) {
        return String(item.id) === String(id) && item.tenantId === t;
      });
      if (!existing) return { error: 'Not found' };
      if (branchId && existing.branchId !== branchId) return null;
      existing.status = status;
      existing.updatedAt = new Date().toISOString();
      if (!fileStore.write(RESERVATION_STORE, document)) {
        throw new Error('fileStore.write failed');
      }
      return existing;
    });
  }

  // Cross-process atomic booking: the lock covers a fresh durable read,
  // overlap validation and the final whole-document write. The same lock
  // protects every tenant because all tenant records share one JSON file.
  createReservationIfAvailable(tenantId, data, quoteResult) {
    const t = this._tenant(tenantId);
    return this._withReservationLock(() => {
      const vehicle = this.getVehicle(t, data.vehicleId, data.branchId);
      if (!vehicle) {
        if (data.branchId) throw new Error('vehicle not available for requested branch');
        throw new Error('vehicle not found');
      }

      const fromD = new Date(data.from || data.pickupDate);
      const toD = new Date(data.to || data.returnDate);
      if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) {
        throw new Error('invalid date range');
      }
      if (vehicle.status === 'maintenance' || vehicle.status === 'off_road' || vehicle.status === 'sold') {
        throw new Error('vehicle not available for rental');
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

      const reservation = this._buildReservation(t, data, vehicle, quoteResult);
      document.items.push(reservation);
      if (!fileStore.write(RESERVATION_STORE, document)) {
        throw new Error('fileStore.write failed');
      }
      return reservation;
    });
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