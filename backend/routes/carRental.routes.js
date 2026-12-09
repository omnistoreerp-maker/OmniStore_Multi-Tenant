'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/carRental.controller');
const svc = require('../services/carRental.service');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');
const { success, error } = require('../utils/apiResponse');

function _tenant(req) {
  return (req.tenantContext && req.tenantContext.tenantId) || (req.user && req.user.tenantId) || null;
}
function _branch(req) {
  return (req.user && req.user.branchId) || (req.tenantContext && req.tenantContext.branchId) || null;
}

// ---------- Vehicles (svc for branch context, wrapped with envelope) ----------
router.get('/vehicles', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const items = await svc.listVehicles(Object.assign({}, req.query, { branchId: _branch(req) }), t);
  success(res, { items, count: items.length }, 'Vehicles retrieved');
}));
router.post('/vehicles', requirePermission('car_rental.vehicles.create'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const vehicleData = Object.assign({}, req.body, { branchId: _branch(req) });
  const v = await svc.createVehicle(vehicleData, t);
  success(res, v, 'Vehicle created', 201);
}));
router.get('/vehicles/:id', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const v = await svc.getVehicle(req.params.id, t, b);
  if (!v) return error(res, 'not found', 404);
  success(res, v, 'Vehicle retrieved');
}));
router.put('/vehicles/:id', requirePermission('car_rental.vehicles.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const v = await svc.updateVehicle(req.params.id, req.body, t, b);
  if (v === null) return error(res, 'not found or branch mismatch', 404);
  if (v && v.error === 'Not found') return error(res, 'not found', 404);
  if (v && v.error === 'Persistence failed') return error(res, 'Persistence failed', 500);
  if (!v || (v && v.error)) return error(res, (v && v.error) || 'not found', 404);
  success(res, v, 'Vehicle updated');
}));
router.delete('/vehicles/:id', requirePermission('car_rental.vehicles.delete'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const ok = await svc.deleteVehicle(req.params.id, t, b);
  if (ok === true) return success(res, { ok: true }, 'Vehicle deleted');
  if (ok && ok.error === 'Not found') return error(res, 'not found', 404);
  if (ok === null) return error(res, 'not found or branch mismatch', 404);
  error(res, 'Persistence failed', 500);
}));

// ---------- Availability & Quote ----------
router.get('/availability', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const { vehicleId, from, to } = req.query;
  const available = await svc.checkAvailability(vehicleId, from, to, t, b);
  success(res, { available }, 'Availability checked');
}));
router.post('/quote', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  success(res, await svc.quote(req.body, t, b), 'Quote calculated');
}));

// ---------- Reservations ----------
router.get('/reservations', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const items = await svc.listReservations(Object.assign({}, req.query, { branchId: _branch(req) }), t);
  success(res, { items, count: items.length }, 'Reservations retrieved');
}));
router.post('/reservations', requirePermission('car_rental.reservations.create'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const resData = Object.assign({}, req.body, { branchId: _branch(req) });
  try {
    const r = await svc.createReservationIfAvailable(resData, t);
    success(res, r, 'Reservation created', 201);
  } catch (e) {
    error(res, e.message || 'Failed to create reservation', 409);
  }
}));
router.get('/reservations/:id', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const r = await svc.getReservation(req.params.id, t, b);
  if (!r) return error(res, 'not found', 404);
  success(res, r, 'Reservation retrieved');
}));
router.post('/reservations/:id/confirm', requirePermission('car_rental.reservations.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const r = await svc.confirmReservation(req.params.id, t, b);
  if (r === null) return error(res, 'not found or branch mismatch', 404);
  if (r && r.error === 'Not found') return error(res, 'not found', 404);
  success(res, r, 'Reservation confirmed');
}));
router.put('/reservations/:id', requirePermission('car_rental.reservations.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const existing = await svc.getReservation(req.params.id, t, b);
  if (!existing) return error(res, 'not found', 404);
  const updated = await svc.updateReservation(req.params.id, req.body, t, b);
  if (updated === null) return error(res, 'not found or branch mismatch', 404);
  if (updated && updated.error) return error(res, updated.error, 404);
  success(res, updated, 'Reservation updated');
}));
router.post('/reservations/:id/cancel', requirePermission('car_rental.reservations.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const r = await svc.cancelReservation(req.params.id, t, b);
  if (r === null) return error(res, 'not found or branch mismatch', 404);
  if (r && r.error === 'Not found') return error(res, 'not found', 404);
  success(res, r, 'Reservation cancelled');
}));

// ---------- Contracts ----------
router.get('/contracts', requirePermission('car_rental.contracts.view'), asyncHandler(ctrl.listContracts));
router.post('/contracts', requirePermission('car_rental.contracts.create'), asyncHandler(ctrl.createContract));

// ---------- Customers ----------
router.get('/customers', requirePermission('car_rental.customers.view'), asyncHandler(ctrl.listCustomers));
router.post('/customers', requirePermission('car_rental.customers.create'), asyncHandler(ctrl.createCustomer));

// ---------- Payments ----------
router.get('/payments', requirePermission('car_rental.payments.view'), asyncHandler(ctrl.listPayments));
router.post('/payments', requirePermission('car_rental.payments.create'), asyncHandler(ctrl.createPayment));

// ---------- Deposits ----------
router.get('/deposits', requirePermission('car_rental.payments.view'), asyncHandler(ctrl.listDeposits));
router.post('/deposits/refund', requirePermission('car_rental.payments.create'), asyncHandler(ctrl.refundDeposit));

// ---------- Maintenance ----------
router.get('/maintenance', requirePermission('car_rental.vehicles.view'), asyncHandler(ctrl.listMaintenance));
router.post('/maintenance', requirePermission('car_rental.vehicles.edit'), asyncHandler(ctrl.createMaintenance));

// ---------- Expenses ----------
router.get('/expenses', requirePermission('car_rental.expenses.view'), asyncHandler(ctrl.listExpenses));
router.post('/expenses', requirePermission('car_rental.expenses.create'), asyncHandler(ctrl.createExpense));

// ---------- Rates ----------
router.get('/rates/:vehicleId', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const r = await svc.getRate(req.params.vehicleId, t, b);
  success(res, r || {}, 'Rate retrieved');
}));
router.put('/rates/:vehicleId', requirePermission('car_rental.vehicles.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return error(res, 'tenant required', 401);
  const b = _branch(req);
  const r = await svc.setRate(req.params.vehicleId, req.body, t, b);
  if (r === null) return error(res, 'not found or branch mismatch', 404);
  if (r && r.error === 'Not found') return error(res, 'not found', 404);
  success(res, r, 'Rate updated');
}));

// ---------- Stats ----------
router.get('/stats', requirePermission('car_rental.reports.view'), asyncHandler(ctrl.stats));

module.exports = router;