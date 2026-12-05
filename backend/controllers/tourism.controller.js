const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');

const STORE = 'tourism';

async function listCustomers(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/customers`, tenantId);
    success(res, { items, count: items.length }, 'Customers retrieved');
  } catch (err) {
    logger.error('tourism.listCustomers error:', err.message);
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
    logger.error('tourism.createCustomer error:', err.message);
    error(res, 'Failed to create customer', 500);
  }
}

async function listRequests(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/requests`, tenantId);
    success(res, { items, count: items.length }, 'Requests retrieved');
  } catch (err) {
    logger.error('tourism.listRequests error:', err.message);
    error(res, 'Failed to retrieve requests', 500);
  }
}

async function createRequest(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'pending' };
    const result = await fileStore.write(`${STORE}/requests`, tenantId, payload);
    success(res, result, 'Request created', 201);
  } catch (err) {
    logger.error('tourism.createRequest error:', err.message);
    error(res, 'Failed to create request', 500);
  }
}

async function updateRequest(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const result = await fileStore.update(`${STORE}/requests`, tenantId, req.params.id, req.body);
    if (result.error === 'Not found') return error(res, 'Request not found', 404);
    success(res, result, 'Request updated');
  } catch (err) {
    logger.error('tourism.updateRequest error:', err.message);
    error(res, 'Failed to update request', 500);
  }
}

async function listReservations(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/reservations`, tenantId);
    success(res, { items, count: items.length }, 'Reservations retrieved');
  } catch (err) {
    logger.error('tourism.listReservations error:', err.message);
    error(res, 'Failed to retrieve reservations', 500);
  }
}

async function createReservation(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'confirmed' };
    const result = await fileStore.write(`${STORE}/reservations`, tenantId, payload);
    success(res, result, 'Reservation created', 201);
  } catch (err) {
    logger.error('tourism.createReservation error:', err.message);
    error(res, 'Failed to create reservation', 500);
  }
}

async function listQuotations(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/quotations`, tenantId);
    success(res, { items, count: items.length }, 'Quotations retrieved');
  } catch (err) {
    logger.error('tourism.listQuotations error:', err.message);
    error(res, 'Failed to retrieve quotations', 500);
  }
}

async function createQuotation(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'draft' };
    const result = await fileStore.write(`${STORE}/quotations`, tenantId, payload);
    success(res, result, 'Quotation created', 201);
  } catch (err) {
    logger.error('tourism.createQuotation error:', err.message);
    error(res, 'Failed to create quotation', 500);
  }
}

async function listPayments(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/payments`, tenantId);
    success(res, { items, count: items.length }, 'Payments retrieved');
  } catch (err) {
    logger.error('tourism.listPayments error:', err.message);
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
    logger.error('tourism.createPayment error:', err.message);
    error(res, 'Failed to create payment', 500);
  }
}

async function stats(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const [customers, requests, reservations, quotations, payments] = await Promise.all([
      fileStore.list(`${STORE}/customers`, tenantId),
      fileStore.list(`${STORE}/requests`, tenantId),
      fileStore.list(`${STORE}/reservations`, tenantId),
      fileStore.list(`${STORE}/quotations`, tenantId),
      fileStore.list(`${STORE}/payments`, tenantId)
    ]);
    const revenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    success(res, {
      customers: customers.length,
      requests: requests.length,
      reservations: reservations.length,
      quotations: quotations.length,
      revenue,
      scope: 'tenant'
    }, 'Tourism stats retrieved');
  } catch (err) {
    logger.error('tourism.stats error:', err.message);
    error(res, 'Failed to retrieve stats', 500);
  }
}

module.exports = {
  listCustomers, createCustomer,
  listRequests, createRequest, updateRequest,
  listReservations, createReservation,
  listQuotations, createQuotation,
  listPayments, createPayment,
  stats
};
