'use strict';

// Platform Integration — Availability Contract
//
// Platform MUST NOT calculate stock independently.
// This contract delegates to the authoritative ERP inventory service.
//
// The ERP inventory service stores products as a GLOBAL collection (no tenantId).
// Products expose only a safe public projection (name, description, category,
// sellPrice, currency, active). Internal inventory fields (buyPrice, stockQty,
// lowStockThreshold, serial tracking, etc.) are never exposed.
// Branch-level stock is not yet modeled in the ERP — availability is reported
// as a safe public status only (available/unavailable).
// Future branch-level inventory will extend this contract without changing
// the public interface.
//
// COMPANY PARAMETER SEMANTICS:
// - companyId identifies the public company context for the availability lookup.
// - It is NOT a tenant ownership filter.
// - It is NOT a branch stock selector.
// - The only company-side validation is existence/activity, which is performed
//   upstream by the integration controller before calling this contract.
// - This contract does not consult tenant/branch authorization.
// - Availability is a safe public status only: available/unavailable.
//   Exact stock quantity, low-stock threshold, and inventory metadata are
//   never exposed through the public API.

const inventoryService = require('../inventory.service');
const productIntegration = require('./productIntegration.service');

/**
 * Get availability for a product by productId.
 * This is the core availability lookup. It does not perform tenant/branch
 * authorization; that is the caller's responsibility.
 *
 * @param {string} productId - The ERP product identifier.
 * @returns {{ available: boolean, reason: string|null }}
 */
async function getAvailability(productId) {
  if (!productId) {
    return { available: false, reason: 'PRODUCT_NOT_FOUND' };
  }
  const product = await productIntegration.getProductById(productId);
  if (!product) {
    return { available: false, reason: 'PRODUCT_NOT_FOUND' };
  }
  return {
    available: product.sellPrice !== null,
    reason: product.sellPrice !== null ? null : 'NOT_AVAILABLE'
  };
}

/**
 * Get availability for a product within a company context.
 *
 * COMPANY PARAMETER SEMANTICS:
 * - companyId identifies the public company context for the availability lookup.
 * - It is NOT a tenant ownership filter.
 * - It is NOT a branch stock selector.
 * - The only company-side validation is existence/activity, which is performed
 *   upstream by the integration controller before calling this contract.
 * - This contract does not consult tenant/branch authorization.
 *
 * @param {string} companyId - Public company identifier for context validation.
 * @param {string} productId - The ERP product identifier.
 * @returns {{ available: boolean, reason: string|null }}
 */
async function getAvailabilityForCompany(companyId, productId) {
  if (!companyId) {
    return { available: false, reason: 'COMPANY_NOT_FOUND' };
  }
  return getAvailability(productId);
}

module.exports = {
  getAvailability,
  getAvailabilityForCompany
};
