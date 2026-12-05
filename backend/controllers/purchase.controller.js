const purchaseService = require('../services/purchase.service');
const { success, error } = require('../utils/apiResponse');
const logger = require('../utils/logger');

async function list(req, res) {
  try {
    const result = await purchaseService.list(req.query, req.tenantContext);
    success(res, result, 'Purchase invoices retrieved');
  } catch (err) {
    logger.error('purchase.list error:', err.message);
    error(res, 'Failed to retrieve purchase invoices', 500);
  }
}

async function getStats(req, res) {
  try {
    const result = await purchaseService.stats(req.tenantContext);
    success(res, result, 'Purchase stats retrieved');
  } catch (err) {
    logger.error('purchase.stats error:', err.message);
    error(res, 'Failed to retrieve purchase stats', 500);
  }
}

async function getById(req, res) {
  try {
    const inv = await purchaseService.getById(req.params.id, req.tenantContext);
    if (!inv) return error(res, 'Purchase invoice not found', 404);
    success(res, inv, 'Purchase invoice retrieved');
  } catch (err) {
    logger.error('purchase.getById error:', err.message);
    error(res, 'Failed to retrieve purchase invoice', 500);
  }
}

async function create(req, res) {
  try {
    const result = await purchaseService.create(req.body, req.tenantContext);
    if (result.error === 'Failed to persist invoice') return error(res, result.error, 500);
    if (result.error) return error(res, result.error, 400);
    success(res, result.invoice, 'Purchase invoice created', 201);
  } catch (err) {
    logger.error('purchase.create error:', err.message);
    error(res, 'Failed to create purchase invoice', 500);
  }
}

async function update(req, res) {
  try {
    const result = await purchaseService.update(req.params.id, req.body, req.tenantContext);
    if (result.error === 'Invoice not found') return error(res, result.error, 404);
    if (result.error === 'Failed to persist update') return error(res, result.error, 500);
    if (result.error) return error(res, result.error, 400);
    success(res, result.invoice, 'Purchase invoice updated');
  } catch (err) {
    logger.error('purchase.update error:', err.message);
    error(res, 'Failed to update purchase invoice', 500);
  }
}

async function remove(req, res) {
  try {
    const result = await purchaseService.delete(req.params.id, req.tenantContext);
    if (result.error === 'Invoice not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 500);
    success(res, null, 'Purchase invoice deleted');
  } catch (err) {
    logger.error('purchase.delete error:', err.message);
    error(res, 'Failed to delete purchase invoice', 500);
  }
}

async function listOrders(req, res) {
  try {
    const result = await purchaseService.listOrders(req.query, req.tenantContext);
    success(res, result, 'Purchase orders retrieved');
  } catch (err) {
    logger.error('purchase.listOrders error:', err.message);
    error(res, 'Failed to retrieve purchase orders', 500);
  }
}

async function createOrder(req, res) {
  try {
    const result = await purchaseService.createOrder(req.body, req.tenantContext);
    if (result.error === 'Failed to persist order') return error(res, result.error, 500);
    if (result.error) return error(res, result.error, 400);
    success(res, result.order, 'Purchase order created', 201);
  } catch (err) {
    logger.error('purchase.createOrder error:', err.message);
    error(res, 'Failed to create purchase order', 500);
  }
}

async function getOrderById(req, res) {
  try {
    const ord = await purchaseService.getOrderById(req.params.id, req.tenantContext);
    if (!ord) return error(res, 'Purchase order not found', 404);
    success(res, ord, 'Purchase order retrieved');
  } catch (err) {
    logger.error('purchase.getOrderById error:', err.message);
    error(res, 'Failed to retrieve purchase order', 500);
  }
}

async function updateOrder(req, res) {
  try {
    const result = await purchaseService.updateOrder(req.params.id, req.body, req.tenantContext);
    if (result.error === 'Order not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 400);
    success(res, result.order, 'Purchase order updated');
  } catch (err) {
    logger.error('purchase.updateOrder error:', err.message);
    error(res, 'Failed to update purchase order', 500);
  }
}

async function submitOrder(req, res) {
  try {
    const result = await purchaseService.submitOrder(req.params.id, req.tenantContext);
    if (result.error === 'Order not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 400);
    success(res, result.order, 'Purchase order submitted');
  } catch (err) {
    logger.error('purchase.submitOrder error:', err.message);
    error(res, 'Failed to submit purchase order', 500);
  }
}

async function cancelOrder(req, res) {
  try {
    const result = await purchaseService.cancelOrder(req.params.id, req.tenantContext);
    if (result.error === 'Order not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 400);
    success(res, result.order, 'Purchase order cancelled');
  } catch (err) {
    logger.error('purchase.cancelOrder error:', err.message);
    error(res, 'Failed to cancel purchase order', 500);
  }
}

async function listReceipts(req, res) {
  try {
    const result = await purchaseService.listReceipts(req.params.id, req.tenantContext);
    if (result.error === 'Order not found') return error(res, result.error, 404);
    if (result.error) return error(res, result.error, 400);
    success(res, result, 'Goods receipts retrieved');
  } catch (err) {
    logger.error('purchase.listReceipts error:', err.message);
    error(res, 'Failed to retrieve goods receipts', 500);
  }
}

async function createReceipt(req, res) {
  try {
    const result = await purchaseService.createReceipt(req.params.id, req.body, req.tenantContext);
    if (result.duplicate) {
      return success(res, { receipt: result.receipt, order: result.order }, 'Goods receipt created', 201);
    }
    if (result.error) {
      if (result.status === 409) return error(res, result.error, 409);
      if (result.error === 'Failed to persist receipt') return error(res, result.error, 500);
      return error(res, result.error, 400);
    }
    success(res, { receipt: result.receipt, order: result.order }, 'Goods receipt created', 201);
  } catch (err) {
    logger.error('purchase.createReceipt error:', err.message);
    error(res, 'Failed to create goods receipt', 500);
  }
}

module.exports = { list, getStats, getById, create, update, remove, listOrders, createOrder, getOrderById, updateOrder, submitOrder, cancelOrder, listReceipts, createReceipt };