'use strict';
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/carRental.controller');
const svc = require('../services/carRental.service');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');

function _tenant(req) {
  return (req.tenantContext && req.tenantContext.tenantId) || (req.user && req.user.tenantId) || null;
}
function _branch(req) {
  return (req.user && req.user.branchId) || (req.tenantContext && req.tenantContext.branchId) || null;
}

// ---------- Vehicles ----------
router.get('/vehicles', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.listVehicles(Object.assign({}, req.query, { branchId: _branch(req) }), t));
}));
router.post('/vehicles', requirePermission('car_rental.vehicles.create'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const vehicleData = Object.assign({}, req.body, { branchId: _branch(req) });
  res.status(201).json(await svc.createVehicle(vehicleData, t));
}));
router.get('/vehicles/:id', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const v = await svc.getVehicle(req.params.id, t);
  if (!v) return res.status(404).json({ error: 'not found' });
  res.json(v);
}));
router.put('/vehicles/:id', requirePermission('car_rental.vehicles.edit'), asyncHandler(ctrl.updateVehicle));
router.delete('/vehicles/:id', requirePermission('car_rental.vehicles.delete'), asyncHandler(ctrl.deleteVehicle));

// ---------- Availability & Quote ----------
router.get('/availability', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const { vehicleId, from, to } = req.query;
  const available = await svc.checkAvailability(vehicleId, from, to, t);
  res.json({ available });
}));
router.post('/quote', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.quote(req.body, t));
}));

// ---------- Reservations ----------
router.get('/reservations', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.listReservations(Object.assign({}, req.query, { branchId: _branch(req) }), t));
}));
router.post('/reservations', requirePermission('car_rental.reservations.create'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const resData = Object.assign({}, req.body, { branchId: _branch(req) });
  res.status(201).json(await svc.createReservationIfAvailable(resData, t));
}));
router.get('/reservations/:id', requirePermission('car_rental.reservations.view'), asyncHandler(ctrl.getReservation));
router.post('/reservations/:id/confirm', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.confirmReservation));
router.put('/reservations/:id', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.updateReservation));
router.post('/reservations/:id/cancel', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.cancelReservation));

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
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const r = await svc.getRate(req.params.vehicleId, t);
  res.json(r || {});
}));
router.put('/rates/:vehicleId', requirePermission('car_rental.vehicles.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.setRate(req.params.vehicleId, req.body, t));
}));

// ---------- Stats ----------
router.get('/stats', requirePermission('car_rental.reports.view'), asyncHandler(ctrl.stats));

module.exports = router;