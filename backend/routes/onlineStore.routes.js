'use strict';

const router = require('express').Router();
const ctrl = require('../controllers/onlineStore.controller');
const asyncHandler = require('../utils/asyncHandler');
const rateLimit = require('express-rate-limit');

const publicStoreLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 10000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many storefront requests, please try again later', data: null }
});

router.get('/store/config', asyncHandler(ctrl.getStoreConfig));
router.put('/store/config', asyncHandler(ctrl.upsertStoreConfig));

// Public read-only storefront discovery. The products endpoint resolves the
// company from the active server-side slug, not from visitor-supplied tenant data.
router.get('/store/public/configs', publicStoreLimiter, asyncHandler(ctrl.listStoreConfigs));
router.get('/store/public/:storeSlug/products', publicStoreLimiter, asyncHandler(ctrl.getStoreProductsBySlug));
router.get('/store/public/:storeSlug', publicStoreLimiter, asyncHandler(ctrl.getStoreBySlug));

// Writes and order-management routes remain behind the global authenticated API gate.
router.post('/store/orders', asyncHandler(ctrl.createOrder));
router.get('/store/orders/:id', asyncHandler(ctrl.getOrder));
router.get('/store/orders', asyncHandler(ctrl.listOrders));
router.patch('/store/orders/:id/status', asyncHandler(ctrl.updateOrderStatus));

module.exports = router;

