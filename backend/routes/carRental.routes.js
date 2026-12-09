'use strict';
const express = require('express');
const router = express.Router();
const svc = require('../services/carRental.service');

function _tenant(req) {
  return (req.tenantContext && req.tenantContext.tenantId) || (req.user && req.user.tenantId) || null;
}

router.get('/vehicles', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  try { res.json(await svc.listVehicles(req.query, t)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
router.post('/vehicles', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  try { res.status(201).json(await svc.createVehicle(req.body, t)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
router.get('/vehicles/:id', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const v = await svc.getVehicle(req.params.id, t);
  if (!v) return res.status(404).json({ error: 'not found' });
  res.json(v);
});
router.put('/vehicles/:id', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const v = await svc.updateVehicle(req.params.id, req.body, t);
  if (!v || (v && v.error)) return res.status(404).json({ error: (v && v.error) || 'not found' });
  res.json(v);
});
router.delete('/vehicles/:id', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const ok = await svc.deleteVehicle(req.params.id, t);
  if (!ok) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

router.get('/availability', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  try {
    const { vehicleId, from, to } = req.query;
    const available = await svc.checkAvailability(vehicleId, from, to, t);
    res.json({ available });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/reservations', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  try { res.status(201).json(await svc.createReservationIfAvailable(req.body, t)); }
  catch (e) { res.status(409).json({ error: e.message }); }
});
router.get('/reservations', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.listReservations(req.query, t));
});
router.get('/reservations/:id', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const r = await svc.getReservation(req.params.id, t);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});
router.post('/reservations/:id/cancel', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const r = await svc.cancelReservation(req.params.id, t);
  if (!r || (r && r.error)) return res.status(404).json({ error: (r && r.error) || 'not found' });
  res.json(r);
});

router.get('/rates/:vehicleId', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  const r = await svc.getRate(req.params.vehicleId, t);
  res.json(r || {});
});
router.put('/rates/:vehicleId', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  res.json(await svc.setRate(req.params.vehicleId, req.body, t));
});

router.post('/quote', async (req, res) => {
  const t = _tenant(req);
  if (!t) return res.status(401).json({ error: 'tenant required' });
  try { res.json(await svc.quote(req.body, t)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

module.exports = router;
CRROUTES