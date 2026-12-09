'use strict';
const repo = require('../repositories/carRental.repository');
const pricing = require('./carRental.pricing');

function _quoteForReservation(data, tenantId) {
  if (!data || !data.vehicleId) throw new Error('vehicleId is required');
  const vehicle = repo.getVehicle(tenantId, data.vehicleId);
  if (!vehicle) throw new Error('vehicle not found');

  const rate = repo.getRate(tenantId, data.vehicleId);
  const quote = pricing.quote(
    vehicle,
    rate,
    data.from || data.pickupDate,
    data.to || data.returnDate,
    data.services || [],
    tenantId
  );

  return Object.assign({}, data, {
    branchId: data.branchId || vehicle.branchId || null,
    preCalculatedPrice: quote
  });
}

const CarRentalService = {
  listVehicles: function(opts, tenantId) { return repo.listVehicles(tenantId, opts); },
  getVehicle: function(id, tenantId) { return repo.getVehicle(tenantId, id); },
  createVehicle: function(data, tenantId) {
    if (!data || !data.vin || !data.licensePlate || !data.make || !data.model || !data.category) throw new Error('vin, licensePlate, make, model, and category are required');
    return repo.createVehicle(tenantId, data);
  },
  updateVehicle: function(id, data, tenantId) { return repo.updateVehicle(tenantId, id, data); },
  deleteVehicle: function(id, tenantId) { return repo.deleteVehicle(tenantId, id); },
  checkAvailability: function(vehicleId, from, to, tenantId) { return repo.checkAvailability(tenantId, vehicleId, from, to); },
  createReservation: function(data, tenantId) {
    return repo.createReservation(tenantId, _quoteForReservation(data, tenantId));
  },
  createReservationIfAvailable: function(data, tenantId) {
    return repo.createReservationIfAvailable(tenantId, _quoteForReservation(data, tenantId));
  },
  listReservations: function(opts, tenantId) { return repo.listReservations(tenantId, opts); },
  getReservation: function(id, tenantId) { return repo.getReservation(tenantId, id); },
  cancelReservation: function(id, tenantId) { return repo.updateReservationStatus(tenantId, id, 'cancelled'); },
  getRate: function(vehicleId, tenantId) { return repo.getRate(tenantId, vehicleId); },
  setRate: function(vehicleId, data, tenantId) { return repo.setRate(tenantId, vehicleId, data); },
  quote: function(data, tenantId) {
    if (!data || !data.vehicleId) throw new Error('vehicleId is required');
    const vehicle = repo.getVehicle(tenantId, data.vehicleId);
    const rate = repo.getRate(tenantId, data.vehicleId);
    return pricing.quote(vehicle, rate, data.from || data.pickupDate, data.to || data.returnDate, data.services || [], tenantId);
  }
};

module.exports = CarRentalService;
