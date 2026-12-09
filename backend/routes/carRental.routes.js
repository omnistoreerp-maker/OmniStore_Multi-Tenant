'use strict';
const express = require('express');
const router = express.Router();
const svc = require('../services/carRental.service');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');

function _tenant(req) {
  return (req.tenantContext && req.tenantContext.tenantId) || (req.user && req.user.tenantId) || null;
}
function _branch(req) {
  return (req.user && req.user.branchId) || (req.tenantContext && req.tenantContext.branchId) || null;
}

router.get('/vehicles', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.listVehicles(Object.assign({}, req.query, { branchId: _branch(req) }), t));
}));
router.post('/vehicles', requirePermission('car_rental.vehicles.create'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const vehicleData = Object.assign({}, req.body, { branchId: _branch(req) }); res.status(201).json(await svc.createVehicle(vehicleData, t));
}));
router.get('/vehicles/:id', requirePermission('car_rental.vehicles.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const v = await svc.getVehicle(req.params.id, t);
  if (!v) return res.status(404).json({ error: 'not found' });
  res.json(v);
}));
router.put('/vehicles/:id', requirePermission('car_rental.vehicles.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const v = await svc.updateVehicle(req.params.id, req.body, t);
  if (!v || (v && v.error)) return res.status(404).json({ error: (v && v.error) || 'not found' });
  res.json(v);
}));
router.delete('/vehicles/:id', requirePermission('car_rental.vehicles.delete'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const ok = await svc.deleteVehicle(req.params.id, t);
  if (!ok) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
}));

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

router.post('/reservations', requirePermission('car_rental.reservations.create'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const resData = Object.assign({}, req.body, { branchId: _branch(req) }); res.status(201).json(await svc.createReservationIfAvailable(resData, t));
}));
router.get('/reservations', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.listReservations(Object.assign({}, req.query, { branchId: _branch(req) }), t));
}));
router.get('/reservations/:id', requirePermission('car_rental.reservations.view'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const r = await svc.getReservation(req.params.id, t);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
}));
router.post('/reservations/:id/cancel', requirePermission('car_rental.reservations.edit'), asyncHandler(async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const r = await svc.cancelReservation(req.params.id, t);
  if (!r || (r && r.error)) return res.status(404).json({ error: (r && r.error) || 'not found' });
  res.json(r);
}));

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

module.exports = router;
CRROUTES2