'use strict';
const repo = require('../repositories/carRental.repository');
const pricing = require('./carRental.pricing');

const CarRentalService = {
  listVehicles: function(opts, tenantId, branchId) { return repo.listVehicles(tenantId, Object.assign({}, opts, { branchId })); },
  getVehicle: function(id, tenantId, branchId) { return repo.getVehicle(tenantId, id, branchId); },
  createVehicle: function(data, tenantId, branchId) {
    if (!data || !data.vin || !data.licensePlate || !data.make || !data.model || !data.category) throw new Error('vin, licensePlate, make, model, and category are required');
    data.branchId = branchId || data.branchId || null;
    return repo.createVehicle(tenantId, data);
  },
  updateVehicle: function(id, data, tenantId, branchId) { return repo.updateVehicle(tenantId, id, data, branchId); },
  deleteVehicle: function(id, tenantId, branchId) { return repo.deleteVehicle(tenantId, id, branchId); },
  checkAvailability: function(vehicleId, from, to, tenantId, branchId) { return repo.checkAvailability(tenantId, vehicleId, from, to, branchId); },
  createReservation: function(data, tenantId, branchId) {
    data.branchId = branchId || data.branchId || null;
    const vehicle = repo.getVehicle(tenantId, data.vehicleId, branchId);
    const rate = repo.getRate(tenantId, data.vehicleId, branchId);
    const quoteResult = pricing.quote(vehicle, rate, data.from || data.pickupDate, data.to || data.returnDate, data.services, tenantId);
    return repo.createReservation(tenantId, data, quoteResult.total);
  },
  createReservationIfAvailable: function(data, tenantId, branchId) {
    data.branchId = branchId || data.branchId || null;
    const vehicle = repo.getVehicle(tenantId, data.vehicleId, branchId);
    const rate = repo.getRate(tenantId, data.vehicleId, branchId);
    const quoteResult = pricing.quote(vehicle, rate, data.from || data.pickupDate, data.to || data.returnDate, data.services, tenantId);
    return repo.createReservationIfAvailable(tenantId, data, quoteResult.total);
  },
  listReservations: function(opts, tenantId, branchId) { return repo.listReservations(tenantId, Object.assign({}, opts, { branchId })); },
  getReservation: function(id, tenantId, branchId) { return repo.getReservation(tenantId, id, branchId); },
  cancelReservation: function(id, tenantId, branchId) { return repo.updateReservationStatus(tenantId, id, 'cancelled', branchId); },
  confirmReservation: function(id, tenantId, branchId) { return repo.updateReservationStatus(tenantId, id, 'confirmed', branchId); },
  updateReservation: function(id, data, tenantId, branchId) { return repo.updateReservationStatus(tenantId, id, data.status, branchId); },
  getRate: function(vehicleId, tenantId, branchId) { return repo.getRate(tenantId, vehicleId, branchId); },
  setRate: function(vehicleId, data, tenantId, branchId) { return repo.setRate(tenantId, vehicleId, data, branchId); },
  quote: function(data, tenantId, branchId) {
    const vehicle = repo.getVehicle(tenantId, data.vehicleId, branchId);
    const rate = repo.getRate(tenantId, data.vehicleId, branchId);
    return pricing.quote(vehicle, rate, data.from || data.pickupDate, data.to || data.returnDate, data.services, tenantId);
  }
};

module.exports = CarRentalService;