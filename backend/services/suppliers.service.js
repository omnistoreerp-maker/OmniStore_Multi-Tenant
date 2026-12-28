const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const { eventBus } = require('./eventBus');
const config = require('../config');
const BaseRepository = require('../repositories/BaseRepository');
const repository = require('../repositories').suppliers;
const branchStore = require('../middleware/branchStore');

class SuppliersService {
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
    if (!db || typeof db !== 'object') return { suppliers: [] };
    if (!Array.isArray(db.suppliers)) db.suppliers = [];
    return db;
  }

  // Cross-tenant write guard. When a tenant context is active, a record
  // that claims a DIFFERENT tenantId must never be modified or deleted by
  // this request — it is treated as not-found, never touched. Legacy
  // records (no tenantId) remain writable, matching the Phase 13 read rule.
  _ownershipBlocked(record) {
    if (!repository.hasTenant()) return false;
    if (!record || typeof record !== 'object') return true;
    const tid = record.tenantId;
    if (tid === undefined || tid === null || tid === '') return false;
    const current = repository.getCurrentTenant();
    const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
    return currentId == null || String(tid) !== String(currentId);
  }

  _validateRequired(data, forCreate) {
    const errors = [];
    if (forCreate && (data.name === undefined || data.name === null || String(data.name).trim() === '')) errors.push('name is required');
    if (data.name !== undefined && typeof data.name !== 'string') errors.push('name must be a string');
    if (data.phone !== undefined && typeof data.phone !== 'string') errors.push('phone must be a string');
    if (data.phone2 !== undefined && typeof data.phone2 !== 'string') errors.push('phone2 must be a string');
    if (data.email !== undefined && typeof data.email !== 'string') errors.push('email must be a string');
    if (data.address !== undefined && typeof data.address !== 'string') errors.push('address must be a string');
    if (data.balance !== undefined && typeof data.balance !== 'number') errors.push('balance must be a number');
    return errors;
  }

  _normalizeId(id) {
    return String(id).trim();
  }

  _matchesId(supplier, normalized) {
    return this._normalizeId(supplier.id) === normalized || this._normalizeId(supplier._backendId || '') === normalized;
  }

  // Phase 25 — Suppliers tenant isolation. OPT-IN via
  // ENABLE_TENANT_SUPPLIERS_ISOLATION and active only when a TRUSTED tenant
  // context is present. The tenant id is taken exclusively from
  // `req.tenantContext` (reconstructed from the signed JWT by tenantCarry) —
  // never from body/query/headers. Mirrors the proven Phase 24 Sales / Phase 25
  // Purchases pattern.
  _isIsolationActive(tenantContext) {
    return config.tenantSuppliersIsolationEnabled && !!(tenantContext && tenantContext.tenantId != null);
  }

  _repoFor(tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return repository;
    const tenantId = String(tenantContext.tenantId);
    return new BaseRepository('suppliers', { getCurrentTenant: () => ({ tenantId }) });
  }

  // Phase 25 — READ-scope the loaded supplier list to the trusted tenant using
  // the exact Phase 13/22 rule:
  //   - record with NO tenantId  -> legacy -> ALWAYS visible (read-only)
  //   - record tenantId == current -> visible
  //   - record tenantId != current -> hidden (never leaks)
  _visibleSuppliers(suppliers, tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return suppliers;
    const tenantId = String(tenantContext.tenantId);
    return suppliers.filter(s => {
      if (!s || typeof s !== 'object') return true;
      if (s.tenantId === undefined || s.tenantId === null || s.tenantId === '') return true;
      return String(s.tenantId) === tenantId;
    });
  }

  // Phase F — Branch isolation. OPT-IN via ENABLE_BRANCH_ISOLATION. Mirrors the
  // Phase 25 tenant-read-scope rules and the Phase F sales/purchases branch rules:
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
    if (bid === undefined || bid === null || bid === '') return false;
    const scope = branchStore.get();
    if (!scope) return false;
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
    if (!scope) return false;
    const bid = record.branchId;
    if (bid === undefined || bid === null || bid === '') return true;
    return String(bid) !== String(scope);
  }

  _branchVisibleSuppliers(suppliers) {
    if (!this._branchActive()) return suppliers;
    const scope = branchStore.get();
    return suppliers.filter(s => {
      if (!s || typeof s !== 'object') return true;
      if (s.branchId === undefined || s.branchId === null || s.branchId === '') return true;
      return String(s.branchId) === scope;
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

  // Reject a client-supplied tenantId that does not match the trusted context.
  // Preserves original tenant ownership; never allows transfer to another tenant.
  _rejectForeignTenantClaim(data, tenantContext) {
    if (!this._isIsolationActive(tenantContext)) return null;
    const claimed = data && typeof data === 'object' ? data.tenantId : undefined;
    if (claimed === undefined || claimed === null || claimed === '') return null;
    const tenantId = String(tenantContext.tenantId);
    if (String(claimed) !== String(tenantId)) return 'Invalid tenant claim';
    return null;
  }

  async list(query = {}, tenantContext) {
    const db = await this._load(tenantContext);
    let suppliers = this._visibleSuppliers(db.suppliers || [], tenantContext);
    suppliers = this._branchVisibleSuppliers(suppliers);

    if (query.search) {
      const q = String(query.search).toLowerCase();
      suppliers = suppliers.filter(s =>
        String(s.name || '').toLowerCase().includes(q) ||
        String(s.phone || '').toLowerCase().includes(q) ||
        String(s.phone2 || '').toLowerCase().includes(q) ||
        String(s.email || '').toLowerCase().includes(q) ||
        String(s.address || '').toLowerCase().includes(q)
      );
    }
    if (query.name) {
      const q = String(query.name).toLowerCase();
      suppliers = suppliers.filter(s => String(s.name || '').toLowerCase().includes(q));
    }
    if (query.phone) {
      const q = String(query.phone).replace(/\s/g, '');
      suppliers = suppliers.filter(s => String(s.phone || '').replace(/\s/g, '') === q || String(s.phone2 || '').replace(/\s/g, '') === q);
    }
    if (query.email) {
      const q = String(query.email).toLowerCase();
      suppliers = suppliers.filter(s => String(s.email || '').toLowerCase() === q);
    }
    if (query.hasBalance !== undefined && query.hasBalance !== '') {
      const want = String(query.hasBalance) === 'true';
      suppliers = suppliers.filter(s => want ? Number(s.balance || 0) !== 0 : Number(s.balance || 0) === 0);
    }

    const sortBy = query.sortBy || 'name';
    const sortOrder = query.sortOrder === 'desc' ? -1 : 1;
    suppliers.sort((a, b) => {
      let va = a[sortBy], vb = b[sortBy];
      if (sortBy === 'createdAt' || sortBy === 'updatedAt') {
        va = new Date(va || 0).getTime();
        vb = new Date(vb || 0).getTime();
      } else if (sortBy === 'balance' || sortBy === 'id') {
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
    const total = suppliers.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const paginated = suppliers.slice(start, start + limit);

    return { suppliers: paginated, total, page, limit, totalPages };
  }

  async stats(tenantContext) {
    const db = await this._load(tenantContext);
    let suppliers = this._visibleSuppliers(db.suppliers || [], tenantContext);
    suppliers = this._branchVisibleSuppliers(suppliers);
    let withPhone = 0, withEmail = 0, withBalance = 0;
    suppliers.forEach(s => {
      if (String(s.phone || '').trim() !== '') withPhone++;
      if (String(s.email || '').trim() !== '') withEmail++;
      if (Number(s.balance || 0) !== 0) withBalance++;
    });
    return { count: suppliers.length, withPhone, withEmail, withBalance };
  }

  async getById(id, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const found = await repo.findAsync('suppliers', this._normalizeId(id));
      if (found && this._branchBlocked(found)) return null;
      return found;
    }
    const db = await this._load(tenantContext);
    const normalized = this._normalizeId(id);
    const found = (db.suppliers || []).find(s => this._matchesId(s, normalized)) || null;
    if (found && this._branchBlocked(found)) return null;
    return found;
  }

  async create(data, tenantContext) {
    const branchError = this._applyBranchToCreate(data);
    if (branchError) return { error: branchError };
    const errors = this._validateRequired(data, true);
    if (errors.length) return { error: errors.join('; ') };

    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const supplier = {
        id: data.id !== undefined && data.id !== null ? data.id : uuidv4(),
        ...data,
        createdAt: data.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const tenantClaimError = this._rejectForeignTenantClaim(supplier, tenantContext);
      if (tenantClaimError) return { error: tenantClaimError };
      const created = await repo.createAsync('suppliers', supplier);
      if (!created) return { error: 'Failed to persist supplier' };
      try { eventBus.publish('supplier.created', created); } catch (_) {}
      return { supplier: created };
    }

    const db = await this._loadRaw(tenantContext);
    const supplier = {
      id: data.id !== undefined && data.id !== null ? data.id : uuidv4(),
      ...data,
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const normalized = this._normalizeId(supplier.id);
    if ((db.suppliers || []).some(s => this._normalizeId(s.id) === normalized)) {
      return { error: 'Duplicate supplier ID: ' + supplier.id };
    }

    // Client-supplied tenantId cannot override the server context: when a
    // tenant is carried, a claimed tenantId must match it. Foreign claims
    // are rejected before any persistence.
    if (supplier.tenantId !== undefined && supplier.tenantId !== null && supplier.tenantId !== '' && repository.hasTenant()) {
      const current = repository.getCurrentTenant();
      const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
      if (currentId != null && String(supplier.tenantId) !== String(currentId)) {
        return { error: 'Invalid tenant claim' };
      }
    }

    if (!Array.isArray(db.suppliers)) db.suppliers = [];
    db.suppliers.push(supplier);
    if (await this._save(db)) return { supplier };
    return { error: 'Failed to persist supplier' };
  }

  async update(id, data, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const existing = await repo.findAsync('suppliers', this._normalizeId(id));
      if (!existing) return { error: 'Supplier not found' };
      if (this._branchWriteBlocked(existing)) return { error: 'Supplier not found' };
      const tenantClaimError = this._rejectForeignTenantClaim(data, tenantContext);
      if (tenantClaimError) return { error: tenantClaimError };
      const errors = this._validateRequired(data, false);
      if (errors.length) return { error: errors.join('; ') };

      // Legacy records (no tenantId) are visible but read-only under isolation:
      // reject before persistence so they surface as 404, not 500.
      const existingTenantId = existing.tenantId;
      if (existingTenantId === undefined || existingTenantId === null || existingTenantId === '') {
        return { error: 'Supplier not found' };
      }

      const patch = { ...data, updatedAt: new Date().toISOString() };
      const merged = await repo.updateAsync('suppliers', this._normalizeId(id), patch);
      if (!merged) return { error: 'Failed to persist update' };
      return { supplier: merged };
    }

    const db = await this._loadRaw(tenantContext);
    const normalized = this._normalizeId(id);
    const idx = (db.suppliers || []).findIndex(s => this._matchesId(s, normalized));
    if (idx === -1) return { error: 'Supplier not found' };
    if (this._ownershipBlocked(db.suppliers[idx])) return { error: 'Supplier not found' };
    if (this._branchWriteBlocked(db.suppliers[idx])) return { error: 'Supplier not found' };

    const errors = this._validateRequired(data, false);
    if (errors.length) return { error: errors.join('; ') };

    // Reject a client-supplied tenantId that would transfer ownership.
    if (data.tenantId !== undefined && data.tenantId !== null && data.tenantId !== '' && repository.hasTenant()) {
      const current = repository.getCurrentTenant();
      const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
      if (currentId != null && String(data.tenantId) !== String(currentId)) {
        return { error: 'Invalid tenant claim' };
      }
      // Preserve original tenant ownership.
      data.tenantId = db.suppliers[idx].tenantId;
    }

    db.suppliers[idx] = { ...db.suppliers[idx], ...data, id: db.suppliers[idx].id, updatedAt: new Date().toISOString() };
    if (await this._save(db)) return { supplier: db.suppliers[idx] };
    return { error: 'Failed to persist update' };
  }

  async delete(id, tenantContext) {
    if (this._isIsolationActive(tenantContext)) {
      const repo = this._repoFor(tenantContext);
      const existing = await repo.findAsync('suppliers', this._normalizeId(id));
      if (!existing) return { error: 'Supplier not found' };
      if (this._branchWriteBlocked(existing)) return { error: 'Supplier not found' };

      // Legacy records (no tenantId) are visible but read-only under isolation:
      // reject before persistence so they surface as 404, not 500.
      const existingTenantId = existing.tenantId;
      if (existingTenantId === undefined || existingTenantId === null || existingTenantId === '') {
        return { error: 'Supplier not found' };
      }

      const ok = await repo.deleteAsync('suppliers', this._normalizeId(id));
      if (!ok) return { error: 'Failed to persist deletion' };
      return { success: true };
    }

    const db = await this._loadRaw(tenantContext);
    const normalized = this._normalizeId(id);
    const idx = (db.suppliers || []).findIndex(s => this._matchesId(s, normalized));
    if (idx === -1) return { error: 'Supplier not found' };
    if (this._ownershipBlocked(db.suppliers[idx])) return { error: 'Supplier not found' };
    if (this._branchWriteBlocked(db.suppliers[idx])) return { error: 'Supplier not found' };
    db.suppliers.splice(idx, 1);
    if (await this._save(db)) return { success: true };
    return { error: 'Failed to persist deletion' };
  }
}

module.exports = new SuppliersService();
