const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');
const voucherService = require('../services/voucher.service');
const customersService = require('../services/customers.service');
const suppliersService = require('../services/suppliers.service');
const treasuryService = require('../services/treasury.service');
const { eventBus } = require('../services/eventBus');

const STORE = 'tourism';

const REQUEST_STATUSES = ['pending', 'quoted', 'accepted', 'booked', 'completed', 'cancelled'];
const QUOTATION_STATUSES = ['draft', 'sent', 'accepted', 'expired', 'cancelled'];
const RESERVATION_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'no_show'];
const PAYMENT_TYPES = ['deposit', 'payment', 'refund', 'commission'];

function _tenantId(req) {
  return req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
}

function _now() {
  return new Date().toISOString();
}

// ---------- Customers ----------

async function listCustomers(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/customers`, tenantId);
    success(res, { items, count: items.length }, 'Customers retrieved');
  } catch (err) {
    logger.error('tourism.listCustomers error:', err.message);
    error(res, 'Failed to retrieve customers', 500);
  }
}

async function createCustomer(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { name, email, phone, nationality, passportNumber, address } = req.body;
    if (!name || !phone) {
      return error(res, 'name and phone are required', 400);
    }
    const payload = {
      id: `tour-cust-${Date.now()}`,
      name,
      email: email || '',
      phone,
      nationality: nationality || '',
      passportNumber: passportNumber || '',
      address: address || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/customers`, tenantId, payload);
    success(res, result, 'Customer created', 201);
  } catch (err) {
    logger.error('tourism.createCustomer error:', err.message);
    error(res, 'Failed to create customer', 500);
  }
}

// ---------- Customer Requests (CRM) ----------

async function listRequests(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/requests`, tenantId);
    success(res, { items, count: items.length }, 'Requests retrieved');
  } catch (err) {
    logger.error('tourism.listRequests error:', err.message);
    error(res, 'Failed to retrieve requests', 500);
  }
}

async function createRequest(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { customerId, destination, travelStartDate, travelEndDate, travelers, budget, requirements, notes } = req.body;
    if (!customerId || !destination || !travelStartDate || !travelEndDate) {
      return error(res, 'customerId, destination, travelStartDate, and travelEndDate are required', 400);
    }
    try {
      await customersService.getById(customerId);
    } catch (_) {
      return error(res, 'Customer not found', 404);
    }
    const payload = {
      id: `tour-req-${Date.now()}`,
      customerId,
      destination,
      travelStartDate,
      travelEndDate,
      travelers: Number(travelers) || 1,
      budget: Number(budget) || 0,
      requirements: requirements || '',
      notes: notes || '',
      status: 'pending',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/requests`, tenantId, payload);
    try { eventBus.publish('tourism.request.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Request created', 201);
  } catch (err) {
    logger.error('tourism.createRequest error:', err.message);
    error(res, 'Failed to create request', 500);
  }
}

async function updateRequest(req, res) {
  try {
    const tenantId = _tenantId(req);
    const allowedFields = [
      'destination', 'travelStartDate', 'travelEndDate', 'travelers',
      'budget', 'requirements', 'notes', 'status'
    ];
    const changes = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) changes[field] = req.body[field];
    }
    const result = await fileStore.update(`${STORE}/requests`, tenantId, req.params.id, changes);
    if (result.error === 'Not found') return error(res, 'Request not found', 404);
    try { eventBus.publish('tourism.request.updated', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Request updated');
  } catch (err) {
    logger.error('tourism.updateRequest error:', err.message);
    error(res, 'Failed to update request', 500);
  }
}

// ---------- Quotations ----------

async function listQuotations(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/quotations`, tenantId);
    success(res, { items, count: items.length }, 'Quotations retrieved');
  } catch (err) {
    logger.error('tourism.listQuotations error:', err.message);
    error(res, 'Failed to retrieve quotations', 500);
  }
}

async function createQuotation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { requestId, customerId, items, validUntil, notes, terms } = req.body;
    if (!requestId || !customerId || !items || !Array.isArray(items) || items.length === 0) {
      return error(res, 'requestId, customerId, and items (non-empty array) are required', 400);
    }
    try {
      await customersService.getById(customerId);
    } catch (_) {
      return error(res, 'Customer not found', 404);
    }
    const request = await fileStore.get(`${STORE}/requests`, tenantId, requestId);
    if (!request) return error(res, 'Request not found', 404);
    if (request.status !== 'pending') {
      return error(res, 'Only pending requests can be quoted', 400);
    }
    const subtotal = items.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0);
    const taxRate = Number(items.taxRate) || 0;
    const taxAmount = subtotal * (taxRate / 100);
    const total = subtotal + taxAmount;
    const payload = {
      id: `tour-quo-${Date.now()}`,
      requestId,
      customerId,
      items: items.map((it, idx) => ({
        id: `item-${idx}`,
        description: it.description || '',
        category: it.category || '',
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.price) || 0,
        lineTotal: (Number(it.price) || 0) * (Number(it.quantity) || 1)
      })),
      subtotal,
      taxRate,
      taxAmount,
      total,
      validUntil: validUntil || null,
      notes: notes || '',
      terms: terms || '',
      status: 'draft',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/quotations`, tenantId, payload);
    // Update request status to quoted
    await fileStore.update(`${STORE}/requests`, tenantId, requestId, { status: 'quoted', updatedAt: _now() });
    try { eventBus.publish('tourism.quotation.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Quotation created', 201);
  } catch (err) {
    logger.error('tourism.createQuotation error:', err.message);
    error(res, 'Failed to create quotation', 500);
  }
}

async function acceptQuotation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const quotation = await fileStore.get(`${STORE}/quotations`, tenantId, req.params.id);
    if (!quotation) return error(res, 'Quotation not found', 404);
    if (quotation.status !== 'draft' && quotation.status !== 'sent') {
      return error(res, 'Only draft or sent quotations can be accepted', 400);
    }
    const updated = await fileStore.update(`${STORE}/quotations`, tenantId, req.params.id, {
      status: 'accepted',
      updatedAt: _now()
    });
    // Update request status to accepted
    await fileStore.update(`${STORE}/requests`, tenantId, quotation.requestId, { status: 'accepted', updatedAt: _now() });
    try { eventBus.publish('tourism.quotation.accepted', { ...updated, tenantId }); } catch (_) {}
    success(res, updated, 'Quotation accepted');
  } catch (err) {
    logger.error('tourism.acceptQuotation error:', err.message);
    error(res, 'Failed to accept quotation', 500);
  }
}

// ---------- Reservations / Bookings ----------

async function listReservations(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/reservations`, tenantId);
    success(res, { items, count: items.length }, 'Reservations retrieved');
  } catch (err) {
    logger.error('tourism.listReservations error:', err.message);
    error(res, 'Failed to retrieve reservations', 500);
  }
}

async function createReservation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { quotationId, customerId, travelStartDate, travelEndDate, travelers, totalAmount, depositAmount, notes } = req.body;
    if (!quotationId || !customerId || !travelStartDate || !travelEndDate) {
      return error(res, 'quotationId, customerId, travelStartDate, and travelEndDate are required', 400);
    }
    const quotation = await fileStore.get(`${STORE}/quotations`, tenantId, quotationId);
    if (!quotation) return error(res, 'Quotation not found', 404);
    if (quotation.status !== 'accepted') {
      return error(res, 'Only accepted quotations can be booked', 400);
    }
    const payload = {
      id: `tour-res-${Date.now()}`,
      quotationId,
      customerId,
      travelStartDate,
      travelEndDate,
      travelers: Number(travelers) || 1,
      totalAmount: Number(totalAmount) || Number(quotation.total) || 0,
      depositAmount: Number(depositAmount) || 0,
      notes: notes || '',
      status: 'pending',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/reservations`, tenantId, payload);
    // Update quotation status to booked
    await fileStore.update(`${STORE}/quotations`, tenantId, quotationId, { status: 'accepted', updatedAt: _now() });
    try { eventBus.publish('tourism.reservation.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Reservation created', 201);
  } catch (err) {
    logger.error('tourism.createReservation error:', err.message);
    error(res, 'Failed to create reservation', 500);
  }
}

async function confirmReservation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, req.params.id);
    if (!reservation) return error(res, 'Reservation not found', 404);
    if (reservation.status !== 'pending') {
      return error(res, 'Only pending reservations can be confirmed', 400);
    }
    const updated = await fileStore.update(`${STORE}/reservations`, tenantId, req.params.id, {
      status: 'confirmed',
      updatedAt: _now()
    });
    try { eventBus.publish('tourism.reservation.confirmed', { ...updated, tenantId }); } catch (_) {}
    success(res, updated, 'Reservation confirmed');
  } catch (err) {
    logger.error('tourism.confirmReservation error:', err.message);
    error(res, 'Failed to confirm reservation', 500);
  }
}

// ---------- Payments ----------

async function listPayments(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/payments`, tenantId);
    success(res, { items, count: items.length }, 'Payments retrieved');
  } catch (err) {
    logger.error('tourism.listPayments error:', err.message);
    error(res, 'Failed to retrieve payments', 500);
  }
}

async function createPayment(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { reservationId, quotationId, customerId, amount, type, method, description, reference } = req.body;
    if (!amount || !type || !method) {
      return error(res, 'amount, type, and method are required', 400);
    }
    if (!PAYMENT_TYPES.includes(type)) {
      return error(res, `Invalid payment type. Must be one of: ${PAYMENT_TYPES.join(', ')}`, 400);
    }
    if (reservationId) {
      const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, reservationId);
      if (!reservation) return error(res, 'Reservation not found', 404);
    }
    if (quotationId) {
      const quotation = await fileStore.get(`${STORE}/quotations`, tenantId, quotationId);
      if (!quotation) return error(res, 'Quotation not found', 404);
    }
    const payload = {
      id: `tour-pay-${Date.now()}`,
      reservationId: reservationId || null,
      quotationId: quotationId || null,
      customerId: customerId || null,
      amount: Number(amount),
      type,
      method,
      status: 'paid',
      description: description || '',
      reference: reference || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/payments`, tenantId, payload);
    // Accounting voucher (idempotent via sourceRef)
    try {
      const partyName = customerId ? `Customer:${customerId}` : 'Walk-in Customer';
      await voucherService.create({
        type: type === 'refund' ? 'payment' : 'receipt',
        partyName,
        partyType: 'customer',
        method,
        date: _now(),
        user: req.user ? req.user.id : 'system',
        amount: Number(amount),
        desc: `Tourism ${type}: ${description || reference || ''}`,
        refId: result.id,
        refType: 'tourism_payment',
        sourceRef: `tourism_payment:${result.id}`,
        tenantId
      });
    } catch (_) {}
    // Treasury entry
    try {
      await treasuryService.create({
        type: type === 'refund' ? 'out' : 'in',
        amount: Number(amount),
        method,
        description: `Tourism ${type}`,
        reference: result.id,
        date: _now(),
        tenantId
      });
    } catch (_) {}
    try { eventBus.publish('tourism.payment.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Payment recorded', 201);
  } catch (err) {
    logger.error('tourism.createPayment error:', err.message);
    error(res, 'Failed to record payment', 500);
  }
}

// ---------- Commissions ----------

async function listCommissions(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/commissions`, tenantId);
    success(res, { items, count: items.length }, 'Commissions retrieved');
  } catch (err) {
    logger.error('tourism.listCommissions error:', err.message);
    error(res, 'Failed to retrieve commissions', 500);
  }
}

async function createCommission(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { reservationId, supplierId, amount, rate, description } = req.body;
    if (!reservationId || !supplierId || !amount) {
      return error(res, 'reservationId, supplierId, and amount are required', 400);
    }
    const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, reservationId);
    if (!reservation) return error(res, 'Reservation not found', 404);
    try {
      await suppliersService.getById(supplierId);
    } catch (_) {
      return error(res, 'Supplier not found', 404);
    }
    const payload = {
      id: `tour-comm-${Date.now()}`,
      reservationId,
      supplierId,
      amount: Number(amount),
      rate: Number(rate) || 0,
      description: description || '',
      status: 'pending',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/commissions`, tenantId, payload);
    success(res, result, 'Commission created', 201);
  } catch (err) {
    logger.error('tourism.createCommission error:', err.message);
    error(res, 'Failed to create commission', 500);
  }
}

// ---------- Stats ----------

async function stats(req, res) {
  try {
    const tenantId = _tenantId(req);
    const [customers, requests, reservations, quotations, payments, commissions] = await Promise.all([
      fileStore.list(`${STORE}/customers`, tenantId),
      fileStore.list(`${STORE}/requests`, tenantId),
      fileStore.list(`${STORE}/reservations`, tenantId),
      fileStore.list(`${STORE}/quotations`, tenantId),
      fileStore.list(`${STORE}/payments`, tenantId),
      fileStore.list(`${STORE}/commissions`, tenantId)
    ]);
    const revenue = payments
      .filter(p => p.type !== 'refund')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const refunds = payments
      .filter(p => p.type === 'refund')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const byReqStatus = {};
    requests.forEach(r => { byReqStatus[r.status] = (byReqStatus[r.status] || 0) + 1; });
    const byQuoStatus = {};
    quotations.forEach(q => { byQuoStatus[q.status] = (byQuoStatus[q.status] || 0) + 1; });
    const byResStatus = {};
    reservations.forEach(r => { byResStatus[r.status] = (byResStatus[r.status] || 0) + 1; });
    success(res, {
      customers: customers.length,
      requests: {
        total: requests.length,
        byStatus: byReqStatus
      },
      quotations: {
        total: quotations.length,
        byStatus: byQuoStatus
      },
      reservations: {
        total: reservations.length,
        byStatus: byResStatus
      },
      financial: {
        revenue: Math.round(revenue * 100) / 100,
        refunds: Math.round(refunds * 100) / 100,
        netRevenue: Math.round((revenue - refunds) * 100) / 100,
        pendingCommissions: commissions.filter(c => c.status === 'pending').length
      },
      scope: 'tenant'
    }, 'Tourism stats retrieved');
  } catch (err) {
    logger.error('tourism.stats error:', err.message);
    error(res, 'Failed to retrieve stats', 500);
  }
}

module.exports = {
  listCustomers, createCustomer,
  listRequests, createRequest, updateRequest,
  listQuotations, createQuotation, acceptQuotation,
  listReservations, createReservation, confirmReservation,
  listPayments, createPayment,
  listCommissions, createCommission,
  stats
};
