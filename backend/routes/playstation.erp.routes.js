'use strict';

// playstation.erp.routes — ERP Operator PlayStation HTTP routes.
//
// Mounted at: /api/v1/erp/playstation (registered in server.js).
//
// SEPARATE from the Market Customer API at /api/v1/playstation. This router is
// gated by ERP authentication and RBAC — never by a Market Customer token:
//   - requireAuth: a valid ERP access token (verifyAccessToken, type 'access')
//   - requirePermission('playstation.manage'): RBAC against the stored ERP user
//
// The trusted tenant comes from req.user.tenantId (signed token claim resolved
// against the stored user record by authMiddleware), never from X-Tenant-Id.
// Branch scope comes from branchStore (resolved from the stored user record).
//
// No Market Customer JWT, no requireMarketTenant, no requireCustomer. The
// Market Customer API and the ERP Operator API are disjoint surfaces.

const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const asyncHandler = require('../utils/asyncHandler');
const ctrl = require('../controllers/playstation.erp.controller');
const { requireAuth } = require('../middleware/auth');
const { requirePermission } = require('../middleware/authorize');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: ipKeyGenerator,
  message: { success: false, message: 'Too many requests, please try again later', data: null }
});

const gw = [requireAuth, requirePermission('playstation.manage'), limiter];

// === Devices ===

router.get('/devices', ...gw, asyncHandler(ctrl.listDevices));
router.get('/devices/:id', ...gw, asyncHandler(ctrl.getDevice));
router.post('/devices', ...gw, asyncHandler(ctrl.createDevice));
router.put('/devices/:id', ...gw, asyncHandler(ctrl.updateDevice));
router.post('/devices/:id/transition', ...gw, asyncHandler(ctrl.transitionDevice));
router.delete('/devices/:id', ...gw, asyncHandler(ctrl.deleteDevice));

// === Pricing ===

router.get('/pricing', ...gw, asyncHandler(ctrl.listPricing));
router.get('/pricing/:id', ...gw, asyncHandler(ctrl.getPricing));
router.post('/pricing', ...gw, asyncHandler(ctrl.createPricing));
router.put('/pricing/:id', ...gw, asyncHandler(ctrl.updatePricing));
router.delete('/pricing/:id', ...gw, asyncHandler(ctrl.deletePricing));

// === Sessions ===

router.get('/sessions', ...gw, asyncHandler(ctrl.listSessions));
router.get('/sessions/:id', ...gw, asyncHandler(ctrl.getSession));
router.post('/sessions', ...gw, asyncHandler(ctrl.createSession));
router.post('/sessions/:id/start', ...gw, asyncHandler(ctrl.startSession));
router.post('/sessions/:id/pause', ...gw, asyncHandler(ctrl.pauseSession));
router.post('/sessions/:id/resume', ...gw, asyncHandler(ctrl.resumeSession));
router.post('/sessions/:id/extend', ...gw, asyncHandler(ctrl.extendSession));
router.post('/sessions/:id/stop', ...gw, asyncHandler(ctrl.stopSession));
router.post('/sessions/:id/cancel', ...gw, asyncHandler(ctrl.cancelSession));
router.post('/sessions/:id/payment', ...gw, asyncHandler(ctrl.finalizeSessionPayment));

module.exports = router;
