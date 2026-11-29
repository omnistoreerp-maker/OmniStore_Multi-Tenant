const inventoryService = require('../services/inventory.service');
const { success, error } = require('../utils/apiResponse');
const logger = require('../utils/logger');

async function list(req, res) {
  try {
    const result = await inventoryService.list(req.query);
    success(res, result, 'Products retrieved');
  } catch (err) {
    logger.error('inventory.list error:', err.message);
    error(res, 'Failed to retrieve products', 500);
  }
}

async function getById(req, res) {
  try {
    const product = await inventoryService.getById(req.params.id);
    if (!product) return error(res, 'Product not found', 404);
    success(res, product, 'Product retrieved');
  } catch (err) {
    logger.error('inventory.getById error:', err.message);
    error(res, 'Failed to retrieve product', 500);
  }
}

async function getStats(req, res) {
  try {
    const result = await inventoryService.stats();
    // Phase 5: products is a GLOBAL store (BaseRepository.GLOBAL_STORES) — not
    // tenant-owned stock. Do not present the global catalog count as tenant
    // inventory. Return null KPI values so workspaces render the fallback '—',
    // with a scope/message explaining the limitation. The global catalog is
    // unchanged; no second inventory database is introduced.
    success(res, {
      count: null,
      serialized: null,
      categories: null,
      brands: null,
      scope: 'global-catalog',
      message: 'Product catalog count is global — not tenant-owned inventory stock'
    }, 'Product stats retrieved');
  } catch (err) {
    logger.error('inventory.stats error:', err.message);
    error(res, 'Failed to retrieve product stats', 500);
  }
}

async function create(req, res) {
  try {
    const result = await inventoryService.create(req.body);
    if (result.error) return error(res, result.error, 400);
    success(res, result.product, 'Product created', 201);
  } catch (err) {
    logger.error('inventory.create error:', err.message);
    error(res, 'Failed to create product', 500);
  }
}

async function update(req, res) {
  try {
    const result = await inventoryService.update(req.params.id, req.body);
    if (result.error === 'Product not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 400);
    success(res, result.product, 'Product updated');
  } catch (err) {
    logger.error('inventory.update error:', err.message);
    error(res, 'Failed to update product', 500);
  }
}

async function remove(req, res) {
  try {
    const result = await inventoryService.delete(req.params.id);
    if (result.error === 'Product not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 500);
    success(res, null, 'Product deleted');
  } catch (err) {
    logger.error('inventory.delete error:', err.message);
    error(res, 'Failed to delete product', 500);
  }
}

module.exports = { list, getStats, getById, create, update, remove };
