'use strict';

const { success, error } = require('../utils/apiResponse');
const onlineStore = require('../services/onlineStore.service');
const marketCatalog = require('../services/marketCatalog.service');
const logger = require('../utils/logger');

function _resolveTenantId(req) {
  if (req.tenantContext && req.tenantContext.tenantId) return String(req.tenantContext.tenantId);
  if (req.user && req.user.tenantId) return String(req.user.tenantId);
  return null;
}

function getStoreConfig(req, res) {
  try {
    const tenantId = _resolveTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);
    const config = onlineStore.getStoreConfig({ tenantId });
    success(res, config || null, 'Store config retrieved');
  } catch (err) {
    logger.error('onlineStore.getStoreConfig error:', err.message);
    error(res, 'Failed to retrieve store config', 500);
  }
}

function upsertStoreConfig(req, res) {
  try {
    const tenantId = _resolveTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);
    const data = req.body || {};
    const config = onlineStore.upsertStoreConfig({ tenantId }, data);
    success(res, config, 'Store config saved');
  } catch (err) {
    logger.error('onlineStore.upsertStoreConfig error:', err.message);
    error(res, err.message || 'Failed to save store config', 400);
  }
}

// Public projections are deliberately allowlisted. The directory must never
// expose tenant ids or WhatsApp phone numbers for every merchant.
function _publicStoreSummary(config, includeContact) {
  const summary = {
    storeName: String(config.storeName || ''),
    storeSlug: String(config.storeSlug || ''),
    bannerUrl: config.bannerUrl || null,
    deliveryFee: Number(config.deliveryFee) || 0,
    minOrderAmount: Number(config.minOrderAmount) || 0,
    currency: String(config.currency || 'EGP')
  };
  if (includeContact) summary.whatsappNumber = String(config.whatsappNumber || '');
  return summary;
}

function listStoreConfigs(req, res) {
  try {
    const configs = onlineStore.listActiveStoreConfigs()
      .map(config => _publicStoreSummary(config, false));
    success(res, { storeConfigs: configs }, 'Store configs retrieved');
  } catch (err) {
    logger.error('onlineStore.listStoreConfigs error:', err.message);
    error(res, 'Failed to retrieve store configs', 500);
  }
}

function getStoreBySlug(req, res) {
  try {
    const config = onlineStore.getStoreConfigBySlug(req.params.storeSlug);
    if (!config) return error(res, 'Store not found', 404);
    success(res, { storeConfig: _publicStoreSummary(config, true) }, 'Store retrieved');
  } catch (err) {
    logger.error('onlineStore.getStoreBySlug error:', err.message);
    error(res, 'Failed to retrieve store', 500);
  }
}

async function getStoreProductsBySlug(req, res) {
  try {
    const config = onlineStore.getStoreConfigBySlug(req.params.storeSlug);
    if (!config) return error(res, 'Store not found', 404);

    // Resolve the tenant from the active storefront slug on the server. The
    // visitor does not provide a tenant id; Market's fail-closed product
    // visibility overlay remains the only product publication authority.
    const result = await marketCatalog.listProducts(String(config.tenantId), {
      page: 1,
      limit: 100
    });
    success(res, {
      products: result.products,
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages
    }, 'Store products retrieved');
  } catch (err) {
    logger.error('onlineStore.getStoreProductsBySlug error:', err.message);
    error(res, 'Failed to retrieve store products', 500);
  }
}

async function createOrder(req, res) {
  try {
    const data = req.body || {};
    let tenantId = _resolveTenantId(req);
    if (!tenantId && data.storeSlug) {
      const storeConfig = onlineStore.getStoreConfigBySlug(data.storeSlug);
      if (storeConfig) tenantId = String(storeConfig.tenantId || '');
    }
    if (!tenantId) return error(res, 'Tenant context required', 400);
    const result = await onlineStore.createOnlineOrder({ tenantId }, data);
    success(res, result, 'Order created', 201);
  } catch (err) {
    logger.error('onlineStore.createOrder error:', err.message);
    error(res, 'Failed to create order: invalid request', 400);
  }
}

function getOrder(req, res) {
  try {
    const tenantId = _resolveTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);
    const { id } = req.params;
    const order = onlineStore.getOnlineOrder({ tenantId }, id);
    if (!order) return error(res, 'Order not found', 404);
    success(res, order, 'Order retrieved');
  } catch (err) {
    logger.error('onlineStore.getOrder error:', err.message);
    error(res, 'Failed to retrieve order', 500);
  }
}

function listOrders(req, res) {
  try {
    const tenantId = _resolveTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);
    const query = {
      status: req.query.status,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit
    };
    const result = onlineStore.listOnlineOrders({ tenantId }, query);
    success(res, result, 'Orders retrieved');
  } catch (err) {
    logger.error('onlineStore.listOrders error:', err.message);
    error(res, 'Failed to retrieve orders', 500);
  }
}

function updateOrderStatus(req, res) {
  try {
    const tenantId = _resolveTenantId(req);
    if (!tenantId) return error(res, 'Tenant context required', 400);
    const { id } = req.params;
    const { status } = req.body || {};
    const order = onlineStore.updateOnlineOrderStatus({ tenantId }, id, status);
    if (!order) return error(res, 'Order not found', 404);
    success(res, order, 'Order status updated');
  } catch (err) {
    logger.error('onlineStore.updateOrderStatus error:', err.message);
    error(res, err.message || 'Failed to update order status', 400);
  }
}

module.exports = {
  getStoreConfig,
  upsertStoreConfig,
  listStoreConfigs,
  getStoreBySlug,
  getStoreProductsBySlug,
  createOrder,
  getOrder,
  listOrders,
  updateOrderStatus
};

