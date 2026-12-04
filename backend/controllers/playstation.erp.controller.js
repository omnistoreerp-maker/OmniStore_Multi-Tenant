'use strict';

// playstation.erp.controller — ERP Operator PlayStation HTTP layer.
//
// Separate from the Market Customer API at /api/v1/playstation. This controller
// is mounted at /api/v1/erp/playstation and is gated by ERP authentication
// (authMiddleware -> requireAuth -> requirePermission('playstation.manage')).
//
// The trusted tenant/branch come exclusively from the server-side user record
// (req.user populated by authMiddleware) and the branch store — never from the
// client body/query/headers. The actor is req.user (an ERP staff member), not a
// market customer.
//
// Architecture:
//   Frontend (ERP operator UI)
//      ↓
//   authMiddleware + requireAuth + requirePermission('playstation.manage')
//      ↓
//   Controller (this file)
//      ↓
//   Service (playstationDevices / playstationSessions / playstationPricing)
//      ↓
//   Persistence (storageAdapter)
//
// Session lifecycle enforced by the service:
//   create -> start -> active -> [pause <-> resume] -> [extend] -> stop/end ->
//   finalizePayment (server-priced, idempotent) -> audit

const { success, error } = require('../utils/apiResponse');
const config = require('../config');
const devicesService = require('../services/playstationDevices.service');
const sessionsService = require('../services/playstationSessions.service');
const pricingService = require('../services/playstationPricing.service');
const branchStore = require('../middleware/branchStore');

function _tenantContext(req) {
  return { tenantId: req.user && req.user.tenantId != null ? String(req.user.tenantId) : null };
}

function _branchId() {
  return branchStore.get();
}

// Rejects any ERP PlayStation request that lacks trusted tenant context.
// Tenant context always required (multi-tenant API). Branch context required
// only when ENABLE_BRANCH_ISOLATION is true (opt-in). Both values come
// exclusively from server-side sources (req.user populated by authMiddleware,
// branchStore resolved from the stored user record) — never from client
// body/query/headers. Returns false (and sends the error response) when
// context is missing so callers can early-return.
function _assertContext(req, res) {
  const ctx = _tenantContext(req);
  const bid = _branchId();
  if (!ctx.tenantId) {
    error(res, 'Missing tenant context', 400);
    return false;
  }
  if (config.branchIsolationEnabled && !bid) {
    error(res, 'Missing branch context', 400);
    return false;
  }
  return true;
}

function _actor(req) {
  if (!req.user) return null;
  return {
    id: req.user.id,
    username: req.user.username,
    role: req.user.role
  };
}

// === Devices ===

async function listDevices(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const devices = devicesService.list({
      tenantContext: _tenantContext(req),
      branchId: _branchId(),
      status: req.query.status || null
    });
    return success(res, { devices }, 'Devices retrieved');
  } catch (err) {
    return error(res, 'Failed to list devices', 500);
  }
}

async function getDevice(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const device = devicesService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!device) return error(res, 'Device not found', 404);
    return success(res, device, 'Device retrieved');
  } catch (err) {
    return error(res, 'Failed to get device', 500);
  }
}

async function createDevice(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const data = Object.assign({}, req.body || {});
    data.tenant_id = _tenantContext(req).tenantId;
    data.branch_id = _branchId();
    const result = await devicesService.create({ data, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error) return error(res, result.error, 400);
    return success(res, result.device, 'Device created', 201);
  } catch (err) {
    return error(res, 'Failed to create device', 500);
  }
}

async function updateDevice(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = devicesService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Device not found', 404);
    const result = await devicesService.update({ id: req.params.id, data: req.body, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error === 'Device not found') return error(res, 'Device not found', 404);
    if (result.error) return error(res, result.error, 400);
    return success(res, result.device, 'Device updated');
  } catch (err) {
    return error(res, 'Failed to update device', 500);
  }
}

async function transitionDevice(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = devicesService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Device not found', 404);
    const targetStatus = req.body && req.body.status ? String(req.body.status) : null;
    if (!targetStatus) return error(res, 'status is required in body', 400);
    const result = await devicesService.transitionStatus({ id: req.params.id, to: targetStatus, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error) {
      const code = result.error === 'Device not found' ? 404 : (result.allowed ? 409 : 400);
      return error(res, result.error, code);
    }
    return success(res, result.device, 'Device status updated');
  } catch (err) {
    return error(res, 'Failed to transition device', 500);
  }
}

async function deleteDevice(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = devicesService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Device not found', 404);
    const result = await devicesService.remove({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error === 'Device not found') return error(res, 'Device not found', 404);
    if (result.error) return error(res, result.error, 500);
    return success(res, { deleted: true }, 'Device deleted');
  } catch (err) {
    return error(res, 'Failed to delete device', 500);
  }
}

// === Pricing ===

async function listPricing(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const profiles = pricingService.list({ tenantContext: _tenantContext(req), branchId: _branchId() });
    return success(res, { pricing: profiles }, 'Pricing profiles retrieved');
  } catch (err) {
    return error(res, 'Failed to list pricing profiles', 500);
  }
}

async function getPricing(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const profile = pricingService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!profile) return error(res, 'Pricing profile not found', 404);
    return success(res, profile, 'Pricing profile retrieved');
  } catch (err) {
    return error(res, 'Failed to get pricing profile', 500);
  }
}

async function createPricing(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const data = Object.assign({}, req.body || {});
    data.tenant_id = _tenantContext(req).tenantId;
    data.branch_id = _branchId();
    const result = await pricingService.create({ data, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (result.error) return error(res, result.error, 400);
    return success(res, result.pricing, 'Pricing profile created', 201);
  } catch (err) {
    return error(res, 'Failed to create pricing profile', 500);
  }
}

async function updatePricing(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = pricingService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Pricing profile not found', 404);
    const result = await pricingService.update({ id: req.params.id, data: req.body, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (result.error === 'Pricing profile not found') return error(res, 'Pricing profile not found', 404);
    if (result.error) return error(res, result.error, 400);
    return success(res, result.pricing, 'Pricing profile updated');
  } catch (err) {
    return error(res, 'Failed to update pricing profile', 500);
  }
}

async function deletePricing(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = pricingService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Pricing profile not found', 404);
    const result = pricingService.remove({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (result.error === 'Pricing profile not found') return error(res, 'Pricing profile not found', 404);
    if (result.error) return error(res, result.error, 500);
    return success(res, { deleted: true }, 'Pricing profile deleted');
  } catch (err) {
    return error(res, 'Failed to delete pricing profile', 500);
  }
}

// === Sessions ===

async function listSessions(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const customerId = req.query && req.query.customerId ? String(req.query.customerId) : null;
    const sessions = sessionsService.list({
      tenantContext: _tenantContext(req),
      branchId: _branchId(),
      deviceId: req.query.deviceId || null,
      customerId,
      status: req.query.status || null
    });
    return success(res, { sessions }, 'Sessions retrieved');
  } catch (err) {
    return error(res, 'Failed to list sessions', 500);
  }
}

async function getSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const session = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!session) return error(res, 'Session not found', 404);
    return success(res, session, 'Session retrieved');
  } catch (err) {
    return error(res, 'Failed to get session', 500);
  }
}

async function createSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const data = Object.assign({}, req.body || {});
    data.tenant_id = _tenantContext(req).tenantId;
    data.branch_id = _branchId();
    if (data.customer_id == null || String(data.customer_id).trim() === '') {
      return error(res, 'customer_id is required', 400);
    }
    data.customer_id = String(data.customer_id).trim();
    const result = await sessionsService.create({ data, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error) return error(res, result.error, 400);
    return success(res, result.session, 'Session created', 201);
  } catch (err) {
    return error(res, 'Failed to create session', 500);
  }
}

async function startSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Session not found', 404);
    const result = await sessionsService.start({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error) {
      const code = result.error === 'Session not found' ? 404 : (result.code === 'DEVICE_BUSY' ? 409 : 400);
      return error(res, result.error, code);
    }
    return success(res, { session: result.session, device: result.device }, 'Session started');
  } catch (err) {
    return error(res, 'Failed to start session', 500);
  }
}

async function pauseSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Session not found', 404);
    const reason = req.body && req.body.reason ? String(req.body.reason) : null;
    const result = await sessionsService.pause({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req), reason });
    if (result.error === 'Session not found') return error(res, 'Session not found', 404);
    if (result.error) return error(res, result.error, 400);
    return success(res, { session: result.session }, 'Session paused');
  } catch (err) {
    return error(res, 'Failed to pause session', 500);
  }
}

async function resumeSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Session not found', 404);
    const result = await sessionsService.resume({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error === 'Session not found') return error(res, 'Session not found', 404);
    if (result.error) return error(res, result.error, 400);
    return success(res, { session: result.session, device: result.device }, 'Session resumed');
  } catch (err) {
    return error(res, 'Failed to resume session', 500);
  }
}

async function extendSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Session not found', 404);
    const additionalMinutes = req.body && req.body.additionalMinutes != null ? Number(req.body.additionalMinutes) : null;
    const result = await sessionsService.extend({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req), additionalMinutes });
    if (result.error === 'Session not found') return error(res, 'Session not found', 404);
    if (result.error) return error(res, result.error, 400);
    return success(res, { session: result.session, charges: result.charges }, 'Session extended');
  } catch (err) {
    return error(res, 'Failed to extend session', 500);
  }
}

async function stopSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Session not found', 404);
    const result = await sessionsService.stop({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req) });
    if (result.error === 'Session not found') return error(res, 'Session not found', 404);
    if (result.error) return error(res, result.error, 400);
    return success(res, { session: result.session, charges: result.charges }, 'Session stopped');
  } catch (err) {
    return error(res, 'Failed to stop session', 500);
  }
}

async function cancelSession(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const existing = sessionsService.getById({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId() });
    if (!existing) return error(res, 'Session not found', 404);
    const reason = req.body && req.body.reason ? String(req.body.reason) : null;
    const result = await sessionsService.cancel({ id: req.params.id, tenantContext: _tenantContext(req), branchId: _branchId(), actor: _actor(req), reason });
    if (result.error === 'Session not found') return error(res, 'Session not found', 404);
    if (result.error) {
      const code = result.allowed ? 409 : 400;
      return error(res, result.error, code);
    }
    return success(res, { session: result.session, charges: result.charges }, 'Session cancelled');
  } catch (err) {
    return error(res, 'Failed to cancel session', 500);
  }
}

async function finalizeSessionPayment(req, res) {
  if (!_assertContext(req, res)) return;
  try {
    const idempotencyKey = req.body && req.body.idempotencyKey ? String(req.body.idempotencyKey) : null;
    if (!idempotencyKey) return error(res, 'idempotencyKey is required in body', 400);

    const result = await sessionsService.finalizePayment({
      id: req.params.id,
      tenantContext: _tenantContext(req),
      branchId: _branchId(),
      actor: _actor(req),
      idempotencyKey
    });

    if (result.error === 'Session not found') return error(res, 'Session not found', 404);
    if (result.error === 'idempotencyKey is required') return error(res, 'idempotencyKey is required in body', 400);
    if (result.error === 'Session already finalized with a different idempotency key') return error(res, result.error, 409);
    if (result.error === 'Invalid session state for finalization') return error(res, result.error, 400);
    if (result.error === 'Session has no computed charges') return error(res, result.error, 400);
    if (result.recovery_required) {
      return error(res, 'Financial finalization requires recovery. Please contact support.', 202, {
        session: result.session,
        saleId: result.saleId || null,
        treasuryEntryId: result.treasuryEntryId || null,
        recovery_required: true,
        error: result.error || null,
        detail: result.detail || null
      });
    }
    if (result.error) return error(res, result.error || 'Financial finalization failed', 500);
    const paymentBody = {
      session: result.session,
      saleId: result.saleId,
      treasuryEntryId: result.treasuryEntryId,
      recovery_required: false
    };
    if (result.idempotent) paymentBody.idempotent = true;
    return success(res, paymentBody, 'Payment finalized');
  } catch (err) {
    return error(res, 'Failed to finalize payment', 500);
  }
}

module.exports = {
  // Devices
  listDevices,
  getDevice,
  createDevice,
  updateDevice,
  transitionDevice,
  deleteDevice,
  // Pricing
  listPricing,
  getPricing,
  createPricing,
  updatePricing,
  deletePricing,
  // Sessions
  listSessions,
  getSession,
  createSession,
  startSession,
  pauseSession,
  resumeSession,
  extendSession,
  stopSession,
  cancelSession,
  finalizeSessionPayment
};
