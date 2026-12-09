'use strict';
const repo = require('../repositories/carRental.repository');

const CarRentalService = {
  async listVehicles(opts) { return repo.listVehicles(opts); },
  async getVehicle(id) { return repo.getVehicle(id); },
  async createVehicle(data) {
    if (!data.name || !data.branchId) throw new Error('name and branchId required');
    return repo.createVehicle(data);
  },
  async updateVehicle(id, data) { return repo.updateVehicle(id, data); },
  async deleteVehicle(id) { return repo.deleteVehicle(id); },
  async checkAvailability(vehicleId, from, to) {
    if (!from || !to || new Date(from) >= new Date(to)) throw new Error('invalid date range');
    return repo.checkAvailability(vehicleId, from, to);
  },
  async createReservation(data) {
    const available = await repo.checkAvailability(data.vehicleId, data.from, data.to);
    if (!available) throw new Error('vehicle not available for requested period');
    return repo.createReservation(data);
  },
  async listReservations(opts) { return repo.listReservations(opts); },
  async getReservation(id) { return repo.getReservation(id); },
  async cancelReservation(id) { return repo.updateReservationStatus(id, 'cancelled'); },
  async getRate(vehicleId) { return repo.getRate(vehicleId); },
  async setRate(vehicleId, data) { return repo.setRate(vehicleId, data); }
};

module.exports = CarRentalService;
