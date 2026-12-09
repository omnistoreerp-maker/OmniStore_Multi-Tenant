'use strict';

const repo = require('../repositories/carRental.repository');
const pricing = require('./carRental.pricing');

function _scopedData(data, branchId) {
  if (!data || typeof data !== 'object') throw new Error('reservation data is required');
  return Object.assign({}, data, {
    branchId: branchId || data.branchId || null
  });
}

function _buildQuote(data, tenantId, branchId) {
  if (!data.vehicleId) throw new Error('vehicleId is required');
  const vehicle = repo.getVehicle(tenantId, data.vehicleId, branchId);
  if (!vehicle) {
    if (branchId) throw new Error('vehicle not available for requested branch');
    throw new Error('vehicle not found');
  }
  const rate = repo.getRate(tenantId, data.vehicleId, branchId);
  return pricing.quote(
    vehicle,
    rate,
    data.from || data.pickupDate,
    data.to || data.returnDate,
    data.services || [],
    tenantId
  );
}

const CarRentalService = {
  listVehicles: function(opts, tenantId, branchId) {
    return repo.listVehicles(tenantId, Object.assign({}, opts, { branchId }));
  },
  getVehicle: function(id, tenantId, branchId) {
    return repo.getVehicle(tenantId, id, branchId);
  },
  createVehicle: function(data, tenantId, branchId) {
    if (!data || !data.vin || !data.licensePlate || !data.make || !data.model || !data.category) {
      throw new Error('vin, licensePlate, make, model, and category are required');
    }
    const scoped = Object.assign({}, data, { branchId: branchId || data.branchId || null });
    return repo.createVehicle(tenantId, scoped);
  },
  updateVehicle: function(id, data, tenantId, branchId) {
    return repo.updateVehicle(tenantId, id, data, branchId);
  },
  deleteVehicle: function(id, tenantId, branchId) {
    return repo.deleteVehicle(tenantId, id, branchId);
  },
  checkAvailability: function(vehicleId, from, to, tenantId, branchId) {
    return repo.checkAvailability(tenantId, vehicleId, from, to, branchId);
  },
  createReservation: async function(data, tenantId, branchId) {
    const scoped = _scopedData(data, branchId);
    const quote = _buildQuote(scoped, tenantId, branchId || scoped.branchId);
    return repo.createReservation(tenantId, scoped, quote);
  },
  createReservationIfAvailable: async function(data, tenantId, branchId) {
    const scoped = _scopedData(data, branchId);
    const quote = _buildQuote(scoped, tenantId, branchId || scoped.branchId);
    return repo.createReservationIfAvailable(tenantId, scoped, quote);
  },
  listReservations: function(opts, tenantId, branchId) {
    return repo.listReservations(tenantId, Object.assign({}, opts, { branchId }));
  },
  getReservation: function(id, tenantId, branchId) {
    return repo.getReservation(tenantId, id, branchId);
  },
  cancelReservation: function(id, tenantId, branchId) {
    return repo.updateReservationStatus(tenantId, id, 'cancelled', branchId);
  },
  confirmReservation: function(id, tenantId, branchId) {
    return repo.updateReservationStatus(tenantId, id, 'confirmed', branchId);
  },
  updateReservation: function(id, data, tenantId, branchId) {
    return repo.updateReservationStatus(tenantId, id, data.status, branchId);
  },
  getRate: function(vehicleId, tenantId, branchId) {
    return repo.getRate(tenantId, vehicleId, branchId);
  },
  setRate: function(vehicleId, data, tenantId, branchId) {
    return repo.setRate(tenantId, vehicleId, data, branchId);
  },
  quote: function(data, tenantId, branchId) {
    const scoped = _scopedData(data, branchId);
    return _buildQuote(scoped, tenantId, branchId || scoped.branchId);
  }
};

module.exports = CarRentalService;
