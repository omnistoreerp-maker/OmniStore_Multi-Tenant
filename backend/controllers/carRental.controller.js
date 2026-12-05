const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');

const STORE = 'car_rental';

function ensureStore() {
  return fileStore._ensureDir();
}

async function listVehicles(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/vehicles`, tenantId);
    success(res, { items, count: items.length }, 'Vehicles retrieved');
  } catch (err) {
    logger.error('car_rental.listVehicles error:', err.message);
    error(res, 'Failed to retrieve vehicles', 500);
  }
}

async function createVehicle(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'available' };
    const result = await fileStore.write(`${STORE}/vehicles`, tenantId, payload);
    success(res, result, 'Vehicle created', 201);
  } catch (err) {
    logger.error('car_rental.createVehicle error:', err.message);
    error(res, 'Failed to create vehicle', 500);
  }
}

async function updateVehicle(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const result = await fileStore.update(`${STORE}/vehicles`, tenantId, req.params.id, req.body);
    if (result.error === 'Not found') return error(res, 'Vehicle not found', 404);
    success(res, result, 'Vehicle updated');
  } catch (err) {
    logger.error('car_rental.updateVehicle error:', err.message);
    error(res, 'Failed to update vehicle', 500);
  }
}

async function deleteVehicle(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    await fileStore.delete(`${STORE}/vehicles`, tenantId, req.params.id);
    success(res, null, 'Vehicle deleted');
  } catch (err) {
    logger.error('car_rental.deleteVehicle error:', err.message);
    error(res, 'Failed to delete vehicle', 500);
  }
}

async function listReservations(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/reservations`, tenantId);
    success(res, { items, count: items.length }, 'Reservations retrieved');
  } catch (err) {
    logger.error('car_rental.listReservations error:', err.message);
    error(res, 'Failed to retrieve reservations', 500);
  }
}

async function createReservation(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'pending' };
    const result = await fileStore.write(`${STORE}/reservations`, tenantId, payload);
    success(res, result, 'Reservation created', 201);
  } catch (err) {
    logger.error('car_rental.createReservation error:', err.message);
    error(res, 'Failed to create reservation', 500);
  }
}

async function updateReservation(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const result = await fileStore.update(`${STORE}/reservations`, tenantId, req.params.id, req.body);
    if (result.error === 'Not found') return error(res, 'Reservation not found', 404);
    success(res, result, 'Reservation updated');
  } catch (err) {
    logger.error('car_rental.updateReservation error:', err.message);
    error(res, 'Failed to update reservation', 500);
  }
}

async function listContracts(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/contracts`, tenantId);
    success(res, { items, count: items.length }, 'Contracts retrieved');
  } catch (err) {
    logger.error('car_rental.listContracts error:', err.message);
    error(res, 'Failed to retrieve contracts', 500);
  }
}

async function createContract(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'draft' };
    const result = await fileStore.write(`${STORE}/contracts`, tenantId, payload);
    success(res, result, 'Contract created', 201);
  } catch (err) {
    logger.error('car_rental.createContract error:', err.message);
    error(res, 'Failed to create contract', 500);
  }
}

async function listCustomers(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/customers`, tenantId);
    success(res, { items, count: items.length }, 'Customers retrieved');
  } catch (err) {
    logger.error('car_rental.listCustomers error:', err.message);
    error(res, 'Failed to retrieve customers', 500);
  }
}

async function createCustomer(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString() };
    const result = await fileStore.write(`${STORE}/customers`, tenantId, payload);
    success(res, result, 'Customer created', 201);
  } catch (err) {
    logger.error('car_rental.createCustomer error:', err.message);
    error(res, 'Failed to create customer', 500);
  }
}

async function listPayments(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/payments`, tenantId);
    success(res, { items, count: items.length }, 'Payments retrieved');
  } catch (err) {
    logger.error('car_rental.listPayments error:', err.message);
    error(res, 'Failed to retrieve payments', 500);
  }
}

async function createPayment(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'paid' };
    const result = await fileStore.write(`${STORE}/payments`, tenantId, payload);
    success(res, result, 'Payment created', 201);
  } catch (err) {
    logger.error('car_rental.createPayment error:', err.message);
    error(res, 'Failed to create payment', 500);
  }
}

async function stats(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const [vehicles, reservations, contracts, payments] = await Promise.all([
      fileStore.list(`${STORE}/vehicles`, tenantId),
      fileStore.list(`${STORE}/reservations`, tenantId),
      fileStore.list(`${STORE}/contracts`, tenantId),
      fileStore.list(`${STORE}/payments`, tenantId)
    ]);
    const revenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    success(res, {
      vehicles: vehicles.length,
      reservations: reservations.length,
      activeContracts: contracts.filter(c => c.status === 'active').length,
      revenue,
      scope: 'tenant'
    }, 'Car rental stats retrieved');
  } catch (err) {
    logger.error('car_rental.stats error:', err.message);
    error(res, 'Failed to retrieve stats', 500);
  }
}

module.exports = {
  listVehicles, createVehicle, updateVehicle, deleteVehicle,
  listReservations, createReservation, updateReservation,
  listContracts, createContract,
  listCustomers, createCustomer,
  listPayments, createPayment,
  stats
};
