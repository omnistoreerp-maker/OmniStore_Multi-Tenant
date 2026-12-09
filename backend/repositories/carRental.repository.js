'use strict';

const BaseRepository = require('./BaseRepository');
const tenantStore = require('../middleware/tenantStore');

const VEHICLE_STATUSES = ['available', 'rented', 'maintenance', 'retired'];
const RESERVATION_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed'];

class CarRentalRepository {
  constructor() {
    this.vehicles = new BaseRepository('carRentalVehicles', tenantStore.createAccessor());
    this.reservations = new BaseRepository('carRentalReservations', tenantStore.createAccessor());
    this.rates = new BaseRepository('carRentalRates', tenantStore.createAccessor());
  }

  async _load(store) {
    const db = await store.readAsync ? await store.readAsync() : store.read();
    if (!db || typeof db !== 'object') return { items: [] };
    if (!Array.isArray(db.items)) db.items = [];
    return db;
  }

  async _save(store, db) {
    return store.writeAsync ? await store.writeAsync(db) : store.write(db);
  }

  // --- Vehicles ---
  async listVehicles({ branchId, status, category } = {}) {
    const db = await this._load(this.vehicles);
    let items = db.items.filter(v => this._isVisible(v));
    if (branchId) items = items.filter(v => v.branchId === branchId);
    if (status) items = items.filter(v => v.status === status);
    if (category) items = items.filter(v => v.category === category);
    return items;
  }

  async getVehicle(id) {
    const db = await this._load(this.vehicles);
    return db.items.find(v => v.id === id && this._isVisible(v)) || null;
  }

  async createVehicle(data) {
    const db = await this._load(this.vehicles);
    const vehicle = {
      id: 'veh_' + Date.now() + '_' + Math.random().toString(36).slice(2,8),
      tenantId: this._tenantId(),
      branchId: data.branchId,
      name: data.name,
      category: data.category || 'sedan',
      registration: data.registration,
      status: 'available',
      availability: 'available',
      metadata: data.metadata || {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.items.push(vehicle);
    await this._save(this.vehicles, db);
    return vehicle;
  }

  async updateVehicle(id, data) {
    const db = await this._load(this.vehicles);
    const idx = db.items.findIndex(v => v.id === id && this._isVisible(v));
    if (idx < 0) return null;
    const v = db.items[idx];
    if (data.name !== undefined) v.name = data.name;
    if (data.category !== undefined) v.category = data.category;
    if (data.status !== undefined) v.status = data.status;
    if (data.availability !== undefined) v.availability = data.availability;
    if (data.branchId !== undefined) v.branchId = data.branchId;
    if (data.metadata !== undefined) v.metadata = data.metadata;
    v.updatedAt = new Date().toISOString();
    db.items[idx] = v;
    await this._save(this.vehicles, db);
    return v;
  }

  async deleteVehicle(id) {
    const db = await this._load(this.vehicles);
    const idx = db.items.findIndex(v => v.id === id && this._isVisible(v));
    if (idx < 0) return false;
    db.items.splice(idx, 1);
    await this._save(this.vehicles, db);
    return true;
  }

  _tenantId() {
    const t = this.vehicles._currentTenantId ? this.vehicles._currentTenantId() : null;
    if (t == null || t === '') throw new Error('tenant context required');
    return t;
  }
  _isVisible(record) {
    if (!record || typeof record !== 'object') return false;
    if (record.tenantId === undefined || record.tenantId === null || record.tenantId === '') return false;
    const current = this._tenantId();
    return String(record.tenantId) === String(current);
  }

  // --- Reservations ---
  async listReservations({ vehicleId, branchId, status } = {}) {
    const db = await this._load(this.reservations);
    let items = db.items.filter(r => this._isVisible(r));
    if (vehicleId) items = items.filter(r => r.vehicleId === vehicleId);
    if (branchId) items = items.filter(r => r.branchId === branchId);
    if (status) items = items.filter(r => r.status === status);
    return items;
  }

  async getReservation(id) {
    const db = await this._load(this.reservations);
    return db.items.find(r => r.id === id && this._isVisible(r)) || null;
  }

  async checkAvailability(vehicleId, from, to) {
    const db = await this._load(this.reservations);
    const active = db.items.filter(r => r.vehicleId === vehicleId && r.status !== 'cancelled' && this._isVisible(r));
    const fromD = new Date(from), toD = new Date(to);
    for (const r of active) {
      const rFrom = new Date(r.from), rTo = new Date(r.to);
      // half-open intervals [start, end): overlap if from < rTo && to > rFrom
      if (fromD < rTo && toD > rFrom) return false;
    }
    return true;
  }

  async createReservation(data) {
    const db = await this._load(this.reservations);
    const reservation = {
      id: 'res_' + Date.now() + '_' + Math.random().toString(36).slice(2,8),
      tenantId: this._tenantId(),
      vehicleId: data.vehicleId,
      branchId: data.branchId,
      customerId: data.customerId,
      from: data.from,
      to: data.to,
      status: 'pending',
      price: data.price || 0,
      services: data.services || [],
      additionalDrivers: data.additionalDrivers || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.items.push(reservation);
    await this._save(this.reservations, db);
    return reservation;
  }

  async updateReservationStatus(id, status) {
    const db = await this._load(this.reservations);
    const idx = db.items.findIndex(r => r.id === id && this._isVisible(r));
    if (idx < 0) return null;
    db.items[idx].status = status;
    db.items[idx].updatedAt = new Date().toISOString();
    await this._save(this.reservations, db);
    return db.items[idx];
  }

  // --- Rates ---
  async getRate(vehicleId) {
    const db = await this._load(this.rates);
    return db.items.find(r => r.vehicleId === vehicleId && this._isVisible(r)) || null;
  }

  async setRate(vehicleId, data) {
    const db = await this._load(this.rates);
    const idx = db.items.findIndex(r => r.vehicleId === vehicleId && this._isVisible(r));
    const rate = {
      vehicleId,
      tenantId: this._tenantId(),
      baseRate: data.baseRate || 0,
      currency: data.currency || 'SAR',
      dateBasedRates: data.dateBasedRates || [],
      updatedAt: new Date().toISOString()
    };
    if (idx >= 0) db.items[idx] = rate; else db.items.push(rate);
    await this._save(this.rates, db);
    return rate;
  }
}

module.exports = new CarRentalRepository();
