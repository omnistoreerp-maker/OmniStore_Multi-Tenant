'use strict';

// Platform Integration — Product Contract
//
// ERP is the source of truth for products.
// Platform consumes via this contract.
// Platform never writes to the ERP product store.
//
// Authoritative source: backend/services/inventory.service.js
// Storage: backend/repositories/products repository (products.json)
//
// PUBLIC QUERY CONTRACT:
// Only the following query parameters are exposed publicly:
//   search, name, categoryId, brandId, hasSerial, sortBy, sortOrder, page, limit
// Any other query parameters are silently ignored to prevent accidental
// exposure of internal ERP filter behavior.

const inventoryService = require('../inventory.service');

const ALLOWED_QUERY_KEYS = new Set([
  'search',
  'name',
  'categoryId',
  'brandId',
  'hasSerial',
  'sortBy',
  'sortOrder',
  'page',
  'limit'
]);

function _sanitizeQuery(query) {
  if (!query || typeof query !== 'object') return {};
  const out = {};
  for (const key of Object.keys(query)) {
    if (ALLOWED_QUERY_KEYS.has(key)) {
      out[key] = query[key];
    }
  }
  return out;
}

// Safe public product projection — only fields approved for public exposure.
// Internal inventory fields are deliberately excluded:
//   buyPrice, stockQty, lowStockThreshold, barcode, sku, serialTracked,
//   trackInventory, createdAt, updatedAt — supplier costs, internal identifiers,
//   serial-tracking details, and inventory metadata must never be public.
function _sanitizeProduct(p) {
  if (!p) return null;
  return {
    id: String(p.id || p._backendId || ''),
    name: String(p.name || ''),
    description: String(p.description || ''),
    category: String(p.category || ''),
    sellPrice: typeof p.sellPrice === 'number' ? p.sellPrice : null,
    currency: String(p.currency || 'USD'),
    active: p.active !== false
  };
}

async function getProductById(productId) {
  if (!productId) return null;
  try {
    const product = await inventoryService.getById(productId);
    if (!product || product.active === false) return null;
    return _sanitizeProduct(product);
  } catch (err) {
    return null;
  }
}

async function listProducts(query) {
  try {
    const sanitized = _sanitizeQuery(query || {});
    const result = await inventoryService.list(sanitized);
    const products = (result && result.products) || [];
    return products.map(_sanitizeProduct).filter(p => p && p.active);
  } catch (err) {
    return [];
  }
}

module.exports = {
  getProductById,
  listProducts
};
