'use strict';
const express = require('express');
const router = express.Router();
const svc = require('../services/carRental.service');

router.get('/vehicles', async (req, res) => {
  try { res.json(await svc.listVehicles(req.query)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
router.post('/vehicles', async (req, res) => {
  try { res.status(201).json(await svc.createVehicle(req.body)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
router.get('/vehicles/:id', async (req, res) => {
  const v = await svc.getVehicle(req.params.id);
  if (!v) return res.status(404).json({ error: 'not found' });
  res.json(v);
});
router.put('/vehicles/:id', async (req, res) => {
  const v = await svc.updateVehicle(req.params.id, req.body);
  if (!v) return res.status(404).json({ error: 'not found' });
  res.json(v);
});
router.delete('/vehicles/:id', async (req, res) => {
  const ok = await svc.deleteVehicle(req.params.id);
  if (!ok) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

router.get('/availability', async (req, res) => {
  try {
    const { vehicleId, from, to } = req.query;
    const available = await svc.checkAvailability(vehicleId, from, to);
    res.json({ available });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

router.post('/reservations', async (req, res) => {
  try { res.status(201).json(await svc.createReservation(req.body)); }
  catch (e) { res.status(409).json({ error: e.message }); }
});
router.get('/reservations', async (req, res) => {
  res.json(await svc.listReservations(req.query));
});
router.get('/reservations/:id', async (req, res) => {
  const r = await svc.getReservation(req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});
router.post('/reservations/:id/cancel', async (req, res) => {
  const r = await svc.cancelReservation(req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});

router.get('/rates/:vehicleId', async (req, res) => {
  const r = await svc.getRate(req.params.vehicleId);
  res.json(r || {});
});
router.put('/rates/:vehicleId', async (req, res) => {
  res.json(await svc.setRate(req.params.vehicleId, req.body));
});

module.exports = router;
