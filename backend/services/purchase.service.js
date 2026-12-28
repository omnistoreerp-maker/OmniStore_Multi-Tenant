const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const { eventBus } = require('./eventBus');
const config = require('../config');
const BaseRepository = require('../repositories/BaseRepository');
const repository = require('../repositories').purchases;
const suppliersService = require('./suppliers.service');
const branchStore = require('../middleware/branchStore');

// Idempotency mutex: serializes concurrent requests with the same key+order
// to prevent TOCTOU duplicate receipts. The file-storage layer has no
// transaction support, so this in-memory lock is the only guard available.
const _idempotencyMutexes = new Map();

// Order-level mutex: serializes all operations that mutate a purchase order
// to prevent lost-update races (e.g. concurrent receipts with different
// idempotency keys, receipt vs cancellation). Process-level only — no
// multi-process or multi-server safety.
const _orderMutexes = new Map();

async function _withIdempotencyLock(key, fn) {
    if (!_idempotencyMutexes.has(key)) {
        _idempotencyMutexes.set(key, Promise.resolve());
    }
    let nextResolve;
    const next = new Promise(resolve => { nextResolve = resolve; });
    const chain = _idempotencyMutexes.get(key);
    _idempotencyMutexes.set(key, next);
    await chain;
    try {
        return await fn();
    } finally {
        nextResolve();
    }
}

async function _withOrderLock(orderId, fn) {
    if (!_orderMutexes.has(orderId)) {
        _orderMutexes.set(orderId, Promise.resolve());
    }
    let nextResolve;
    const next = new Promise(resolve => { nextResolve = resolve; });
    const chain = _orderMutexes.get(orderId);
    _orderMutexes.set(orderId, next);
    await chain;
    try {
        return await fn();
    } finally {
        nextResolve();
    }
}

// Purchase Order state machine
const ORDER_STATUSES = ['draft', 'submitted', 'partially_received', 'received', 'cancelled'];

const VALID_ORDER_TRANSITIONS = {
  draft: ['submitted', 'cancelled'],
  submitted: ['partially_received', 'received', 'cancelled'],
  partially_received: ['received'],
  received: [],
  cancelled: []
};

function _isValidOrderStatus(status) {
  return ORDER_STATUSES.includes(status);
}

function _isValidTransition(from, to) {
  const allowed = VALID_ORDER_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

class PurchaseService {
  async _load(tenantContext) {
    const repo = this._repoFor(tenantContext);
    return repo.readAsync();
  }
  async _save(db) { return repository.writeAsync(db); }

  // FULL, unfiltered store document for WRITES (BaseRepository._rawStore
  // rule): a write must never persist a tenant-filtered snapshot that could
  // drop other tenants' records from the shared document. Ownership is gated
  // explicitly below. Used by the legacy (isolation-off) read-modify-write
  // path; the Phase 25 isolation path uses the async entity API instead.
  async _loadRaw(tenantContext) {
    const repo = this._repoFor(tenantContext);
    const db = await repo._rawStoreAsync();
    if (!db || typeof db !== 'object') return { invoices: [], orders: [], receipts: [] };
    if (!Array.isArray(db.invoices)) db.invoices = [];
    if (!Array.isArray(db.orders)) db.orders = [];
    if (!Array.isArray(db.receipts)) db.receipts = [];
    return db;
  }

  // Cross-tenant write guard (same rule as Customers / InventoryTransactions /
  // Sales): a record claiming a DIFFERENT tenantId is never modified/deleted
  // by this request — treated as not-found (404). Legacy records (no tenantId)
  // stay writable. No-op when no tenant is carried (legacy single-company
  // mode).
  _ownershipBlocked(invoice) {
    if (!repository.hasTenant()) return false;
    if (!invoice || typeof invoice !== 'object') return true;
    const tid = invoice.tenantId;
    if (tid === undefined || tid === null || tid === '') return false;
    const current = repository.getCurrentTenant();
    const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
    return currentId == null || String(tid) !== String(currentId);
  }

  // Phase 25 — Purchases tenant isolation. OPT-IN via
  // ENABLE_TENANT_PURCHASES_ISOLATION and active only when a TRUSTED tenant
  // context is present. The tenant id is taken exclusively from
  // `req.tenantContext` (reconstructed from the signed JWT by tenantCarry) —
  // never from body/query/headers. Mirrors the proven Phase 24 Sales pattern:
  // delegate to the existing Phase 21/22 entity API on an accessor-wired
  // repository. No storageAdapter / fileStore / JWT changes are involved.
  _isIsolationActive(tenantContext) {
    return config.tenantPurchasesIsolationEnabled && !!(tenantContext && tenantContext.tenantId != null);
  }

  _repoFor(tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return repository;
    const tenantId = String(tenantContext.tenantId);
    return new BaseRepository('purchases', { getCurrentTenant: () => ({ tenantId }) });
  }

  // Phase 25 — READ-scope the loaded invoice list to the trusted tenant using
  // the exact Phase 13/22 rule:
  //   - record with NO tenantId  -> legacy -> ALWAYS visible (read-only)
  //   - record tenantId == current -> visible
  //   - record tenantId != current -> hidden (never leaks)
  _visibleInvoices(invoices, tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return invoices;
    const tenantId = String(tenantContext.tenantId);
    return invoices.filter(inv => {
      if (!inv || typeof inv !== 'object') return true;
      if (inv.tenantId === undefined || inv.tenantId === null || inv.tenantId === '') return true;
      return String(inv.tenantId) === tenantId;
    });
  }

  // Phase F — Branch isolation. OPT-IN via ENABLE_BRANCH_ISOLATION. Mirrors the
  // Phase 25 tenant-read-scope rules and the Phase F sales branch rules:
  //   - record with NO branchId -> legacy -> always visible (read-only)
  //   - record branchId == branch scope -> visible / writable
  //   - record branchId != branch scope -> hidden (never leaks), not found
  // User without a branch scope (Owner/Admin/Manager/…) is never restricted.
  _branchActive() {
    return config.branchIsolationEnabled && !!branchStore.get();
  }

  _branchBlocked(record) {
    if (!config.branchIsolationEnabled) return false;
    if (!record || typeof record !== 'object') return true;
    const bid = record.branchId;
    if (bid === undefined || bid === null || bid === '') return false; // legacy
    const scope = branchStore.get();
    if (!scope) return false; // unscoped user -> not enforced
    return String(bid) !== String(scope);
  }

  // Write-authorization guard for branch-scoped users.
  // Legacy records (no branchId) remain READABLE to scoped users but are
  // NOT updatable or deletable by them. Users without a branch scope are
  // never blocked beyond existing policy.
  _branchWriteBlocked(record) {
    if (!config.branchIsolationEnabled) return false;
    if (!record || typeof record !== 'object') return true;
    const scope = branchStore.get();
    if (!scope) return false; // unscoped user -> not enforced
    const bid = record.branchId;
    if (bid === undefined || bid === null || bid === '') return true; // legacy -> read-only for scoped users
    return String(bid) !== String(scope);
  }

  // Reject client-supplied tenantId claims that would forge ownership.
  // Returns null when no claim or claim matches trusted context.
  // When isolation is active, the tenantId is taken exclusively from tenantContext;
  // a body claim that differs is rejected before persistence.
  _rejectForeignTenantClaim(data, tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return null;
    if (!data || typeof data !== 'object') return null;
    const claim = data.tenantId;
    if (claim === undefined || claim === null || claim === '') return null;
    const trusted = String(tenantContext && tenantContext.tenantId);
    if (String(claim) !== trusted) return 'Foreign tenantId claim rejected';
    return null;
  }

  _branchVisibleInvoices(invoices) {
    if (!this._branchActive()) return invoices;
    const scope = branchStore.get();
    return invoices.filter(inv => {
      if (!inv || typeof inv !== 'object') return true;
      if (inv.branchId === undefined || inv.branchId === null || inv.branchId === '') return true; // legacy
      return String(inv.branchId) === scope;
    });
  }

  // Server-authoritative branch stamping for creates + rejection of a create
  // that claims a branch the user does not own (defence-in-depth behind the
  // branchScope middleware).
  _applyBranchToCreate(data) {
    if (!config.branchIsolationEnabled) return null;
    const scope = branchStore.get();
    if (!scope) return null;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      if (data.branchId != null && data.branchId !== '' && String(data.branchId) !== String(scope)) {
        return 'Branch scope denied';
      }
      if (data.branchId === undefined || data.branchId === null || data.branchId === '') {
        data.branchId = scope;
      }
    }
    return null;
  }

  _validateRequired(data, forCreate) {
    const errors = [];
    if (forCreate && !data.items) errors.push('items is required');
    if (forCreate && (!data.items || data.items.length === 0)) errors.push('items must be a non-empty array');
    if (forCreate && data.total === undefined) errors.push('total is required');
    if (data.total !== undefined && typeof data.total !== 'number') errors.push('total must be a number');
    if (data.discount !== undefined && typeof data.discount !== 'number') errors.push('discount must be a number');
    if (data.items && !Array.isArray(data.items)) errors.push('items must be an array');
    return errors;
  }

  async _validateSupplierOwnership(supplierId, tenantContext) {
    if (!supplierId && supplierId !== 0) return null;
    const strId = String(supplierId).trim();
    if (!strId) return null;
    if (!this._isIsolationActive(tenantContext)) return null;
    const supplier = await suppliersService.getById(strId, tenantContext);
    if (!supplier) return 'Supplier not found';
    if (suppliersService._ownershipBlocked(supplier)) return 'Supplier not found';
    return null;
  }

  _normalizeId(id) {
    const str = String(id).trim();
    if (/^INV-\d{6}$/i.test(str)) return str.toUpperCase();
    return str;
  }

  async list(query = {}, tenantContext) {
    const db = await this._load(tenantContext);
    let invoices = this._visibleInvoices(db.invoices || [], tenantContext);
    invoices = this._branchVisibleInvoices(invoices);

    if (query.supplier) {
      const q = query.supplier.toLowerCase();
      invoices = invoices.filter(inv => (inv.supplier || '').toLowerCase().includes(q));
    }
    if (query.branch) {
      const q = query.branch.toLowerCase();
      invoices = invoices.filter(inv => String(inv.branchId || inv.branch || '').toLowerCase() === q || (inv.branchName || '').toLowerCase().includes(q));
    }
    if (query.payment) {
      invoices = invoices.filter(inv => String(inv.payment || inv.paymentType || '').toLowerCase() === query.payment.toLowerCase());
    }
    if (query.invoiceNumber || query.inv) {
      const q = (query.invoiceNumber || query.inv || '').toLowerCase();
      invoices = invoices.filter(inv => String(inv.id || inv.invoiceId || '').toLowerCase().includes(q));
    }
    if (query.dateFrom) {
      const from = new Date(query.dateFrom).getTime();
      if (!isNaN(from)) invoices = invoices.filter(inv => new Date(inv.date || inv.createdAt).getTime() >= from);
    }
    if (query.dateTo) {
      const to = new Date(query.dateTo).getTime();
      if (!isNaN(to)) invoices = invoices.filter(inv => new Date(inv.date || inv.createdAt).getTime() <= to);
    }

    const sortBy = query.sortBy || 'date';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    invoices.sort((a, b) => {
      let va = a[sortBy], vb = b[sortBy];
      if (sortBy === 'date' || sortBy === 'createdAt' || sortBy === 'updatedAt') {
        va = new Date(va || 0).getTime();
        vb = new Date(vb || 0).getTime();
      } else if (sortBy === 'total' || sortBy === 'profit' || sortBy === 'discount') {
        va = Number(va) || 0;
        vb = Number(vb) || 0;
      } else {
        va = String(va || '').toLowerCase();
        vb = String(vb || '').toLowerCase();
      }
      return va < vb ? -sortOrder : va > vb ? sortOrder : 0;
    });

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
    const total = invoices.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const paginated = invoices.slice(start, start + limit);

    return { invoices: paginated, total, page, limit, totalPages };
  }

  async stats(tenantContext) {
    const db = await this._load(tenantContext);
    let invoices = this._visibleInvoices(db.invoices || [], tenantContext);
    invoices = this._branchVisibleInvoices(invoices);
    const count = invoices.length;
    let totalPurchases = 0, cashPurchases = 0, creditPurchases = 0;
    invoices.forEach(inv => {
      const t = Number(inv.total) || 0;
      totalPurchases += t;
      const pay = String(inv.payment || inv.paymentType || inv.invoiceType || 'cash').toLowerCase();
      if (pay === 'cash' || pay === 'cash') cashPurchases += t;
      else creditPurchases += t;
    });
    return { count, totalPurchases: Math.round(totalPurchases * 100) / 100, cashPurchases: Math.round(cashPurchases * 100) / 100, creditPurchases: Math.round(creditPurchases * 100) / 100 };
  }

  async getById(id, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const found = await repo.findAsync('invoices', this._normalizeId(id));
      if (found && this._branchBlocked(found)) return null;
      return found;
    }
    const db = await this._load(tenantContext);
    const normalized = this._normalizeId(id);
    const found = (db.invoices || []).find(inv => this._normalizeId(inv.id) === normalized || this._normalizeId(inv.invoiceId) === normalized) || null;
    if (found && this._branchBlocked(found)) return null;
    return found;
  }

  async create(data, tenantContext) {
    const branchError = this._applyBranchToCreate(data);
    if (branchError) return { error: branchError };
    const errors = this._validateRequired(data, true);
    if (errors.length) return { error: errors.join('; ') };

    if (data.supplierId !== undefined && data.supplierId !== null && data.supplierId !== '') {
      const supplierError = await this._validateSupplierOwnership(data.supplierId, tenantContext);
      if (supplierError) return { error: supplierError };
    }

    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const invoice = {
        id: data.id || data.invoiceId || 'INV-' + String(Date.now()).slice(-6),
        ...data,
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const tenantClaimError = this._rejectForeignTenantClaim(data, tenantContext);
      if (tenantClaimError) return { error: tenantClaimError };
      const created = await repo.createAsync('invoices', invoice);
      if (!created) return { error: 'Failed to persist invoice' };
      try { eventBus.publish('purchase.created', created); } catch (_) {}
      return { invoice: created };
    }

    const db = await this._loadRaw(tenantContext);
    const invoice = {
      id: data.id || data.invoiceId || 'INV-' + String(Date.now()).slice(-6),
      ...data,
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const normalized = this._normalizeId(invoice.id);
    if ((db.invoices || []).some(inv => this._normalizeId(inv.id) === normalized)) {
      return { error: 'Duplicate invoice ID: ' + invoice.id };
    }

    if (!Array.isArray(db.invoices)) db.invoices = [];
    db.invoices.push(invoice);
    if (await this._save(db)) return { invoice };
    return { error: 'Failed to persist invoice' };
  }

  async update(id, data, tenantContext) {
    const errors = this._validateRequired(data, false);
    if (errors.length) return { error: errors.join('; ') };

    if (data.supplierId !== undefined && data.supplierId !== null && data.supplierId !== '') {
      const supplierError = await this._validateSupplierOwnership(data.supplierId, tenantContext);
      if (supplierError) return { error: supplierError };
    }

    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const existing = await repo.findAsync('invoices', this._normalizeId(id));
      if (!existing) return { error: 'Invoice not found' };
      if (this._branchWriteBlocked(existing)) return { error: 'Invoice not found' };
      // Legacy invoices without tenant ownership stay read-only under isolation
      const existingTenantId = existing.tenantId;
      if (existingTenantId === undefined || existingTenantId === null || existingTenantId === '') {
        return { error: 'Invoice not found' };
      }
      const tenantClaimError = this._rejectForeignTenantClaim(data, tenantContext);
      if (tenantClaimError) return { error: tenantClaimError };
      const errors = this._validateRequired(data, false);
      if (errors.length) return { error: errors.join('; ') };
      const patch = { ...data, id: existing.id, tenantId: existing.tenantId, updatedAt: new Date().toISOString() };
      if (branchStore.get()) patch.branchId = existing.branchId;
      const merged = await repo.updateAsync('invoices', this._normalizeId(id), patch);
      if (!merged) return { error: 'Failed to persist update' };
      return { invoice: merged };
    }

    const db = await this._loadRaw(tenantContext);
    const normalized = this._normalizeId(id);
    const idx = (db.invoices || []).findIndex(inv => this._normalizeId(inv.id) === normalized);
    if (idx === -1) return { error: 'Invoice not found' };
    if (this._ownershipBlocked(db.invoices[idx]) || this._branchWriteBlocked(db.invoices[idx])) return { error: 'Invoice not found' };

    const merged = { ...db.invoices[idx], ...data, id: db.invoices[idx].id, updatedAt: new Date().toISOString() };
    if (branchStore.get()) merged.branchId = db.invoices[idx].branchId;
    db.invoices[idx] = merged;
    if (await this._save(db)) return { invoice: db.invoices[idx] };
    return { error: 'Failed to persist update' };
  }

  async delete(id, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const existing = await repo.findAsync('invoices', this._normalizeId(id));
      if (!existing) return { error: 'Invoice not found' };
      if (this._branchWriteBlocked(existing)) return { error: 'Invoice not found' };
      // Legacy invoices without tenant ownership stay read-only under isolation
      const existingTenantId = existing.tenantId;
      if (existingTenantId === undefined || existingTenantId === null || existingTenantId === '') {
        return { error: 'Invoice not found' };
      }
      const ok = await repo.deleteAsync('invoices', this._normalizeId(id));
      if (!ok) return { error: 'Failed to persist deletion' };
      return { success: true };
    }

    const db = await this._loadRaw(tenantContext);
    const normalized = this._normalizeId(id);
    const idx = (db.invoices || []).findIndex(inv => this._normalizeId(inv.id) === normalized);
    if (idx === -1) return { error: 'Invoice not found' };
    if (this._ownershipBlocked(db.invoices[idx]) || this._branchWriteBlocked(db.invoices[idx])) return { error: 'Invoice not found' };
    db.invoices.splice(idx, 1);
    if (await this._save(db)) return { success: true };
    return { error: 'Failed to persist deletion' };
  }

  // ============================================================
  // PURCHASE ORDERS — independent cycle (draft→submitted→partially_received→received→cancelled)
  // Stored in the same purchases store document under the `orders` collection.
  // ============================================================

  _ensureOrdersArray(db) {
    if (!db || typeof db !== 'object') return { orders: [], receipts: [] };
    if (!Array.isArray(db.orders)) db.orders = [];
    if (!Array.isArray(db.receipts)) db.receipts = [];
    return db;
  }

  _visibleOrders(orders, tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return orders;
    const tenantId = String(tenantContext.tenantId);
    return orders.filter(o => {
      if (!o || typeof o !== 'object') return true;
      if (o.tenantId === undefined || o.tenantId === null || o.tenantId === '') return true;
      return String(o.tenantId) === tenantId;
    });
  }

  _branchVisibleOrders(orders) {
    if (!this._branchActive()) return orders;
    const scope = branchStore.get();
    return orders.filter(o => {
      if (!o || typeof o !== 'object') return true;
      if (o.branchId === undefined || o.branchId === null || o.branchId === '') return true;
      return String(o.branchId) === scope;
    });
  }

  _branchReadBlockedOrder(order) {
    return this._branchBlocked(order);
  }

  _branchWriteBlockedOrder(order) {
    if (!config.branchIsolationEnabled) return false;
    if (!order || typeof order !== 'object') return true;
    const bid = order.branchId;
    const scope = branchStore.get();
    if (!scope) return false; // unscoped user -> not enforced
    if (bid === undefined || bid === null || bid === '') return true; // legacy record, branch-scoped user can't write
    return String(bid) !== String(scope);
  }

  _rejectForeignTenantClaimOrder(data, tenantContext) {
    if (data && data.tenantId !== undefined && data.tenantId !== null && data.tenantId !== '') {
      if (tenantContext && String(data.tenantId) !== String(tenantContext.tenantId)) {
        return 'tenantId claim does not match the trusted tenant';
      }
    }
    return null;
  }

  _applyBranchToOrder(data) {
    return this._applyBranchToCreate(data);
  }

  _validateOrderLineItem(item, idx) {
    const errors = [];
    if (!item || typeof item !== 'object') {
      errors.push(`item[${idx}] must be an object`);
      return errors;
    }
    if (!item.productId || String(item.productId).trim() === '') errors.push(`item[${idx}].productId is required`);
    if (item.qty === undefined || item.qty === null) errors.push(`item[${idx}].qty is required`);
    else if (typeof item.qty !== 'number' || item.qty <= 0) errors.push(`item[${idx}].qty must be a positive number`);
    if (item.price === undefined || item.price === null) errors.push(`item[${idx}].price is required`);
    else if (typeof item.price !== 'number' || item.price < 0) errors.push(`item[${idx}].price must be a non-negative number`);
    if (!item.lineId || String(item.lineId).trim() === '') errors.push(`item[${idx}].lineId is required`);
    return errors;
  }

  _computeOrderTotals(items) {
    let total = 0;
    const normalized = items.map(item => ({
      lineId: String(item.lineId).trim(),
      productId: String(item.productId).trim(),
      qty: Number(item.qty),
      price: Number(item.price),
      lineTotal: Math.round(Number(item.qty) * Number(item.price) * 100) / 100,
      receivedQty: 0
    }));
    normalized.forEach(item => { total += item.lineTotal; });
    return { items: normalized, total: Math.round(total * 100) / 100 };
  }

  _orderOwnershipBlocked(order, tenantContext) {
    if (!repository.hasTenant()) return false;
    if (!order || typeof order !== 'object') return true;
    const tid = order.tenantId;
    if (tid === undefined || tid === null || tid === '') return false;
    const current = repository.getCurrentTenant();
    const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
    return currentId == null || String(tid) !== String(currentId);
  }

  async listOrders(query = {}, tenantContext) {
    const db = await this._loadRaw(tenantContext);
    this._ensureOrdersArray(db);
    let orders = this._visibleOrders(db.orders || [], tenantContext);
    orders = this._branchVisibleOrders(orders);

    if (query.supplier) {
      const q = query.supplier.toLowerCase();
      orders = orders.filter(o => (o.supplier || '').toLowerCase().includes(q));
    }
    if (query.status) {
      const q = String(query.status).toLowerCase();
      orders = orders.filter(o => String(o.status || '').toLowerCase() === q);
    }
    if (query.branch) {
      const q = query.branch.toLowerCase();
      orders = orders.filter(o => String(o.branchId || o.branch || '').toLowerCase() === q);
    }
    if (query.id || query.orderId || query.orderNumber) {
      const q = (query.id || query.orderId || query.orderNumber || '').toLowerCase();
      orders = orders.filter(o => String(o.id || o.orderId || '').toLowerCase().includes(q));
    }
    if (query.dateFrom) {
      const from = new Date(query.dateFrom).getTime();
      if (!isNaN(from)) orders = orders.filter(o => new Date(o.createdAt || o.date).getTime() >= from);
    }
    if (query.dateTo) {
      const to = new Date(query.dateTo).getTime();
      if (!isNaN(to)) orders = orders.filter(o => new Date(o.createdAt || o.date).getTime() <= to);
    }

    const sortBy = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    orders.sort((a, b) => {
      let va = a[sortBy], vb = b[sortBy];
      if (sortBy === 'date' || sortBy === 'createdAt' || sortBy === 'updatedAt' || sortBy === 'submittedAt') {
        va = new Date(va || 0).getTime();
        vb = new Date(vb || 0).getTime();
      } else if (sortBy === 'total') {
        va = Number(va) || 0;
        vb = Number(vb) || 0;
      } else {
        va = String(va || '').toLowerCase();
        vb = String(vb || '').toLowerCase();
      }
      return va < vb ? -sortOrder : va > vb ? sortOrder : 0;
    });

    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 50));
    const total = orders.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const paginated = orders.slice(start, start + limit);

    return { orders: paginated, total, page, limit, totalPages };
  }

  async createOrder(data, tenantContext) {
    const branchError = this._applyBranchToOrder(data);
    if (branchError) return { error: branchError };

    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'Invalid order data' };
    if (!data.items || !Array.isArray(data.items) || data.items.length === 0) return { error: 'items must be a non-empty array' };

    const lineErrors = [];
    data.items.forEach((item, idx) => {
      lineErrors.push(...this._validateOrderLineItem(item, idx));
    });
    if (lineErrors.length) return { error: lineErrors.join('; ') };

    const lineIds = new Set();
    for (const item of data.items) {
      if (lineIds.has(String(item.lineId).trim())) return { error: `Duplicate lineId: ${item.lineId}` };
      lineIds.add(String(item.lineId).trim());
    }

    if (data.supplierId !== undefined && data.supplierId !== null && data.supplierId !== '') {
      const supplierError = await this._validateSupplierOwnership(data.supplierId, tenantContext);
      if (supplierError) return { error: supplierError };
    }

    const { items, total } = this._computeOrderTotals(data.items);

    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const order = {
        id: data.id || data.orderId || 'ORD-' + String(Date.now()).slice(-6),
        orderId: data.id || data.orderId || 'ORD-' + String(Date.now()).slice(-6),
        supplier: data.supplier || '',
        supplierId: data.supplierId || null,
        items,
        status: 'draft',
        total,
        receivedTotal: 0,
        tenantId: tenantContext.tenantId,
        branchId: data.branchId || null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        submittedAt: null
      };
      const tenantClaimError = this._rejectForeignTenantClaimOrder(data, tenantContext);
      if (tenantClaimError) return { error: tenantClaimError };
      const created = await repo.createAsync('orders', order);
      if (!created) return { error: 'Failed to persist order' };
      try { eventBus.publish('purchase.order.created', created); } catch (_) {}
      return { order: created };
    }

    const db = await this._loadRaw(tenantContext);
    this._ensureOrdersArray(db);
    const order = {
      id: data.id || data.orderId || 'ORD-' + String(Date.now()).slice(-6),
      orderId: data.id || data.orderId || 'ORD-' + String(Date.now()).slice(-6),
      supplier: data.supplier || '',
      supplierId: data.supplierId || null,
      items,
      status: 'draft',
      total,
      receivedTotal: 0,
      tenantId: data.tenantId || null,
      branchId: data.branchId || null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      submittedAt: null
    };

    if ((db.orders || []).some(o => this._normalizeId(o.id) === this._normalizeId(order.id))) {
      return { error: 'Duplicate order ID: ' + order.id };
    }

    db.orders.push(order);
    if (await this._save(db)) return { order };
    return { error: 'Failed to persist order' };
  }

  async getOrderById(id, tenantContext) {
    const normalized = this._normalizeId(id);

    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const found = await repo.findAsync('orders', normalized);
      if (!found) return null;
      if (this._orderOwnershipBlocked(found, tenantContext)) return null;
      if (this._branchReadBlockedOrder(found)) return null;
      return found;
    }

    const db = await this._loadRaw(tenantContext);
    this._ensureOrdersArray(db);
    const found = (db.orders || []).find(o => this._normalizeId(o.id) === normalized) || null;
    if (!found) return null;
    if (this._orderOwnershipBlocked(found, tenantContext)) return null;
    if (this._branchReadBlockedOrder(found)) return null;
    return found;
  }

  async updateOrder(id, data, tenantContext) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'Invalid order data' };

    if (data.supplierId !== undefined && data.supplierId !== null && data.supplierId !== '') {
      const supplierError = await this._validateSupplierOwnership(data.supplierId, tenantContext);
      if (supplierError) return { error: supplierError };
    }

    if (this._isIsolationActive(tenantContext)) {
      const normalized = this._normalizeId(id);
      return _withOrderLock(normalized, async () => {
        const repo = this._repoFor(tenantContext);
        const existing = await repo.findAsync('orders', normalized);
        if (!existing) return { error: 'Order not found' };
        if (existing.status !== 'draft') return { error: 'Only draft orders can be updated' };
        if (this._orderOwnershipBlocked(existing, tenantContext)) return { error: 'Order not found' };
        if (this._branchWriteBlockedOrder(existing)) return { error: 'Order not found' };

        const tenantClaimError = this._rejectForeignTenantClaimOrder(data, tenantContext);
        if (tenantClaimError) return { error: tenantClaimError };

        const updated = { ...existing, ...data, id: existing.id, tenantId: existing.tenantId, updatedAt: new Date().toISOString() };
        if (branchStore.get()) updated.branchId = existing.branchId;

        if (data.items) {
          const lineErrors = [];
          data.items.forEach((item, idx) => {
            lineErrors.push(...this._validateOrderLineItem(item, idx));
          });
          if (lineErrors.length) return { error: lineErrors.join('; ') };
          const { items, total } = this._computeOrderTotals(data.items);
          updated.items = items;
          updated.total = total;
        }

        const merged = await repo.updateAsync('orders', normalized, updated);
        if (!merged) return { error: 'Failed to persist order' };
        return { order: merged };
      });
    }

    const normalized = this._normalizeId(id);
    return _withOrderLock(normalized, async () => {
      const db = await this._loadRaw(tenantContext);
      this._ensureOrdersArray(db);
      const idx = (db.orders || []).findIndex(o => this._normalizeId(o.id) === normalized);
      if (idx === -1) return { error: 'Order not found' };
      if (this._orderOwnershipBlocked(db.orders[idx], tenantContext)) return { error: 'Order not found' };
      if (this._branchWriteBlockedOrder(db.orders[idx])) return { error: 'Order not found' };
      if (db.orders[idx].status !== 'draft') return { error: 'Only draft orders can be updated' };

      const merged = { ...db.orders[idx], ...data, id: db.orders[idx].id, updatedAt: new Date().toISOString() };
      if (branchStore.get()) merged.branchId = db.orders[idx].branchId;

      if (data.items) {
        const lineErrors = [];
        data.items.forEach((item, idx2) => {
          lineErrors.push(...this._validateOrderLineItem(item, idx2));
        });
        if (lineErrors.length) return { error: lineErrors.join('; ') };
        const { items, total } = this._computeOrderTotals(data.items);
        merged.items = items;
        merged.total = total;
      }

      db.orders[idx] = merged;
      if (await this._save(db)) return { order: db.orders[idx] };
      return { error: 'Failed to persist order' };
    });
  }

  async submitOrder(id, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const normalized = this._normalizeId(id);
      return _withOrderLock(normalized, async () => {
        const repo = this._repoFor(tenantContext);
        const existing = await repo.findAsync('orders', normalized);
        if (!existing) return { error: 'Order not found' };
        if (this._orderOwnershipBlocked(existing, tenantContext)) return { error: 'Order not found' };
        if (this._branchWriteBlockedOrder(existing)) return { error: 'Order not found' };
        if (existing.status !== 'draft') return { error: 'Only draft orders can be submitted' };

        const updated = { ...existing, status: 'submitted', submittedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        if (branchStore.get()) updated.branchId = existing.branchId;

        const merged = await repo.updateAsync('orders', normalized, updated);
        if (!merged) return { error: 'Failed to persist order' };
        try { eventBus.publish('purchase.order.submitted', merged); } catch (_) {}
        return { order: merged };
      });
    }

    const normalized = this._normalizeId(id);
    return _withOrderLock(normalized, async () => {
      const db = await this._loadRaw(tenantContext);
      this._ensureOrdersArray(db);
      const idx = (db.orders || []).findIndex(o => this._normalizeId(o.id) === normalized);
      if (idx === -1) return { error: 'Order not found' };
      if (this._orderOwnershipBlocked(db.orders[idx], tenantContext)) return { error: 'Order not found' };
      if (this._branchWriteBlockedOrder(db.orders[idx])) return { error: 'Order not found' };
      if (db.orders[idx].status !== 'draft') return { error: 'Only draft orders can be submitted' };

      db.orders[idx] = { ...db.orders[idx], status: 'submitted', submittedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      if (branchStore.get()) db.orders[idx].branchId = db.orders[idx].branchId;
      if (await this._save(db)) return { order: db.orders[idx] };
      return { error: 'Failed to persist order' };
    });
  }

  async cancelOrder(id, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const normalized = this._normalizeId(id);
      return _withOrderLock(normalized, async () => {
        const repo = this._repoFor(tenantContext);
        const existing = await repo.findAsync('orders', normalized);
        if (!existing) return { error: 'Order not found' };
        if (this._orderOwnershipBlocked(existing, tenantContext)) return { error: 'Order not found' };
        if (this._branchWriteBlockedOrder(existing)) return { error: 'Order not found' };
        if (!VALID_ORDER_TRANSITIONS[existing.status] || !VALID_ORDER_TRANSITIONS[existing.status].includes('cancelled')) {
          return { error: `Order in ${existing.status} cannot be cancelled` };
        }
        if (existing.status === 'submitted') {
          const rawDb = await this._loadRaw(tenantContext);
          this._ensureOrdersArray(rawDb);
          const hasReceipts = (rawDb.receipts || []).some(r => this._normalizeId(r.orderId) === normalized);
          if (hasReceipts) {
            return { error: `Order in ${existing.status} cannot be cancelled: goods receipts already recorded` };
          }
        }

        const updated = { ...existing, status: 'cancelled', updatedAt: new Date().toISOString() };
        if (branchStore.get()) updated.branchId = existing.branchId;

        const merged = await repo.updateAsync('orders', normalized, updated);
        if (!merged) return { error: 'Failed to persist order' };
        try { eventBus.publish('purchase.order.cancelled', merged); } catch (_) {}
        return { order: merged };
      });
    }

    const normalized = this._normalizeId(id);
    return _withOrderLock(normalized, async () => {
      const db = await this._loadRaw(tenantContext);
      this._ensureOrdersArray(db);
      const idx = (db.orders || []).findIndex(o => this._normalizeId(o.id) === normalized);
      if (idx === -1) return { error: 'Order not found' };
      if (this._orderOwnershipBlocked(db.orders[idx], tenantContext)) return { error: 'Order not found' };
      if (this._branchWriteBlockedOrder(db.orders[idx])) return { error: 'Order not found' };
      if (!VALID_ORDER_TRANSITIONS[db.orders[idx].status] || !VALID_ORDER_TRANSITIONS[db.orders[idx].status].includes('cancelled')) {
        return { error: `Order in ${db.orders[idx].status} cannot be cancelled` };
      }
      if (db.orders[idx].status === 'submitted') {
        const hasReceipts = (db.receipts || []).some(r => this._normalizeId(r.orderId) === normalized);
        if (hasReceipts) {
          return { error: `Order in ${db.orders[idx].status} cannot be cancelled: goods receipts already recorded` };
        }
      }

      db.orders[idx] = { ...db.orders[idx], status: 'cancelled', updatedAt: new Date().toISOString() };
      if (branchStore.get()) db.orders[idx].branchId = db.orders[idx].branchId;
      if (await this._save(db)) return { order: db.orders[idx] };
      return { error: 'Failed to persist order' };
    });
  }

  // ============================================================
  // GOODS RECEIPTS — linked to purchase orders
  // Stored in the same purchases store document under the `receipts` collection.
  // ============================================================

  async listReceipts(orderId, tenantContext) {
    const db = await this._loadRaw(tenantContext);
    this._ensureOrdersArray(db);
    const normalizedOrderId = this._normalizeId(orderId);

    const orderIdx = (db.orders || []).findIndex(o => this._normalizeId(o.id) === normalizedOrderId);
    if (orderIdx === -1) return { error: 'Order not found' };

    let receipts = (db.receipts || []).filter(r => r.orderId === normalizedOrderId);

    if (this._isIsolationActive(tenantContext)) {
      const tenantId = String(tenantContext.tenantId);
      receipts = receipts.filter(r => {
        if (!r || typeof r !== 'object') return true;
        if (r.tenantId === undefined || r.tenantId === null || r.tenantId === '') return true;
        return String(r.tenantId) === tenantId;
      });
    }

    if (this._branchActive()) {
      const scope = branchStore.get();
      receipts = receipts.filter(r => {
        if (!r || typeof r !== 'object') return true;
        if (r.branchId === undefined || r.branchId === null || r.branchId === '') return true;
        return String(r.branchId) === scope;
      });
    }

    receipts.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    return { receipts, total: receipts.length };
  }

  async createReceipt(orderId, data, tenantContext) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'Invalid receipt data' };
    const normalizedOrderId = this._normalizeId(orderId);
    const idempotencyKey = data.idempotencyKey || null;

    // Serialize all receipt mutations at the purchase-order level so that
    // concurrent receipts with different idempotency keys cannot interleave
    // their read → validate → save cycle and cause a lost update.
    return _withOrderLock(normalizedOrderId, () => this._createReceiptLocked(orderId, normalizedOrderId, data, idempotencyKey, tenantContext));
  }

  async _createReceiptLocked(orderId, normalizedOrderId, data, idempotencyKey, tenantContext) {
    const db = await this._loadRaw(tenantContext);
    this._ensureOrdersArray(db);
    const orderIdx = (db.orders || []).findIndex(o => this._normalizeId(o.id) === normalizedOrderId);
    if (orderIdx === -1) return { error: 'Order not found' };
    const order = db.orders[orderIdx];

    if (this._orderOwnershipBlocked(order, tenantContext)) return { error: 'Order not found' };
    if (this._branchWriteBlockedOrder(order)) return { error: 'Order not found' };

    if (order.status === 'draft') return { error: 'Cannot receive against a draft order' };
    if (order.status === 'cancelled') return { error: 'Cannot receive against a cancelled order' };

    // Idempotency: if same key already used, compare payloads (checked before
    // item validation so a conflict returns 409, not a quantity error).
    if (idempotencyKey) {
      const existing = (db.receipts || []).find(r => r.idempotencyKey === idempotencyKey && r.orderId === normalizedOrderId);
      if (existing) {
        const samePayload = JSON.stringify(existing.items || []) === JSON.stringify(data.items || []);
        return samePayload
          ? { error: 'Duplicate receipt idempotencyKey', receipt: existing, duplicate: true }
          : { error: 'IdempotencyKey conflict with different data', status: 409 };
      }
    }

    // Validate receipt items against order lines
    const orderLineMap = new Map();
    order.items.forEach(item => orderLineMap.set(String(item.lineId).trim(), item));

    const receiptItems = [];
    let totalReceived = 0;

    for (const item of data.items || []) {
      if (!item || typeof item !== 'object') return { error: 'Invalid receipt item' };
      if (!item.lineId || String(item.lineId).trim() === '') return { error: 'receipt item lineId is required' };
      const lineId = String(item.lineId).trim();
      const orderLine = orderLineMap.get(lineId);
      if (!orderLine) return { error: `Receipt lineId ${lineId} not found in order` };

      const qtyReceived = Number(item.qtyReceived);
      if (!isFinite(qtyReceived) || qtyReceived <= 0) return { error: `Receipt lineId ${lineId} qtyReceived must be positive` };

      const remaining = Number(orderLine.qty) - Number(orderLine.receivedQty);
      // Scale-aware floating-point comparison: tolerate IEEE-754 representation
      // noise proportional to quantity magnitude, but reject genuine over-receiving
      // at any scale (including very small quantities).
      const magnitude = Math.max(Math.abs(remaining), Math.abs(qtyReceived));
      const relativeTolerance = magnitude * Number.EPSILON * 8;
      if (qtyReceived > remaining + relativeTolerance) {
        return { error: `Receipt lineId ${lineId} qtyReceived exceeds remaining quantity (${remaining})` };
      }

      receiptItems.push({ lineId, qtyReceived });
      totalReceived += qtyReceived;
    }

    if (receiptItems.length === 0) return { error: 'receipt items must be a non-empty array' };

    // Check idempotency conflict (same key, different data) using validated items
    if (idempotencyKey) {
      const existing = (db.receipts || []).find(r => r.idempotencyKey === idempotencyKey && r.orderId === normalizedOrderId);
      if (existing) {
        const samePayload = JSON.stringify(existing.items || []) === JSON.stringify(receiptItems);
        if (!samePayload) {
          return { error: 'IdempotencyKey conflict with different data', status: 409 };
        }
        return { error: 'Duplicate receipt idempotencyKey', receipt: existing, duplicate: true };
      }
    }

    const receipt = {
      id: data.id || data.receiptId || 'REC-' + String(Date.now()).slice(-6),
      receiptId: data.id || data.receiptId || 'REC-' + String(Date.now()).slice(-6),
      orderId: normalizedOrderId,
      items: receiptItems,
      receivedAt: new Date().toISOString(),
      receivedBy: data.receivedBy || null,
      tenantId: order.tenantId || null,
      branchId: order.branchId || null,
      idempotencyKey: idempotencyKey || null,
      inventoryPostingStatus: 'not_posted',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Receipt + order update persisted in a single file write. The file
    // storage layer has no transaction support: if the write fails, neither
    // the receipt nor the order update is persisted. If it succeeds, both
    // are. There is no atomic rollback beyond this single-write boundary.
    const updatedOrder = { ...order };
    const updatedItems = updatedOrder.items.map(item => {
      const receiptItem = receiptItems.find(ri => ri.lineId === item.lineId);
      if (receiptItem) {
        return { ...item, receivedQty: Number(item.receivedQty) + receiptItem.qtyReceived };
      }
      return item;
    });
    updatedOrder.items = updatedItems;

    const allReceipts = [...(db.receipts || []), receipt];
    const orderReceipts = allReceipts.filter(r => r.orderId === normalizedOrderId);
    const itemReceivedMap = new Map();
    orderReceipts.forEach(r => {
      (r.items || []).forEach(ri => {
        const cur = itemReceivedMap.get(ri.lineId) || 0;
        itemReceivedMap.set(ri.lineId, cur + ri.qtyReceived);
      });
    });

    let allReceived = true;
    let anyReceived = false;
    updatedOrder.items.forEach(item => {
      const received = itemReceivedMap.get(item.lineId) || 0;
      item.receivedQty = received;
      if (received > 0) anyReceived = true;
      if (received < Number(item.qty)) allReceived = false;
    });

    if (order.status === 'submitted' && anyReceived) {
      updatedOrder.status = 'partially_received';
    }
    if (allReceived && order.items.length > 0) {
      updatedOrder.status = 'received';
    }
    updatedOrder.receivedTotal = (updatedOrder.receivedTotal || 0) + totalReceived;
    updatedOrder.updatedAt = new Date().toISOString();

    db.orders[orderIdx] = updatedOrder;
    db.receipts.push(receipt);

    if (await this._save(db)) {
      try { eventBus.publish('purchase.receipt.created', { order: updatedOrder, receipt }); } catch (_) {}
      return { receipt, order: updatedOrder };
    }
    return { error: 'Failed to persist receipt' };
  }
}

module.exports = new PurchaseService();