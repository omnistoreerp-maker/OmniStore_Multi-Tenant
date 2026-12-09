'use strict';
const repo = require('../repositories/carRental.repository');

function withTenant(tenantId, fn) {
  repo.setTenant(tenantId);
  return fn();
}

const CarRentalService = {
  listVehicles: function(opts, tenantId) { return withTenant(tenantId, function() { return repo.listVehicles(opts); }); },
  getVehicle: function(id, tenantId) { return withTenant(tenantId, function() { return repo.getVehicle(id); }); },
  createVehicle: function(data, tenantId) {
    if (!data || !data.vin || !data.licensePlate || !data.make || !data.model || !data.category) throw new Error('vin, licensePlate, make, model, and category are required');
    return withTenant(tenantId, function() { return repo.createVehicle(data); });
  },
  updateVehicle: function(id, data, tenantId) { return withTenant(tenantId, function() { return repo.updateVehicle(id, data); }); },
  deleteVehicle: function(id, tenantId) { return withTenant(tenantId, function() { return repo.deleteVehicle(id); }); },
  checkAvailability: function(vehicleId, from, to, tenantId) { return withTenant(tenantId, function() { return repo.checkAvailability(vehicleId, from, to); }); },
  createReservation: function(data, tenantId) { return withTenant(tenantId, function() { return repo.createReservation(data); }); },
  createReservationIfAvailable: function(data, tenantId) { return withTenant(tenantId, function() { return repo.createReservationIfAvailable(data); }); },
  listReservations: function(opts, tenantId) { return withTenant(tenantId, function() { return repo.listReservations(opts); }); },
  getReservation: function(id, tenantId) { return withTenant(tenantId, function() { return repo.getReservation(id); }); },
  cancelReservation: function(id, tenantId) { return withTenant(tenantId, function() { return repo.updateReservationStatus(id, 'cancelled'); }); },
  getRate: function(vehicleId, tenantId) { return withTenant(tenantId, function() { return repo.getRate(vehicleId); }); },
  setRate: function(vehicleId, data, tenantId) { return withTenant(tenantId, function() { return repo.setRate(vehicleId, data); }); }
};

module.exports = CarRentalService;
SVCEOF