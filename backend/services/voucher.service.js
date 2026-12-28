const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const repository = require('../repositories').vouchers;
const chartOfAccounts = require('./chartOfAccounts');

class VoucherService {
  _load() {
    const db = repository.read();
    if (!db || typeof db !== 'object') return { vouchers: [] };
    if (!Array.isArray(db.vouchers)) db.vouchers = [];
    return db;
  }
  _save(db) { return repository.write(db); }

  // FULL, unfiltered store document for WRITES. Persisting must never be
  // derived from the tenant-filtered view (BaseRepository._rawStore rule):
  // otherwise one tenant's create/update/delete would write back only its
  // own records and silently DROP every other tenant's records from the
  // shared document. Ownership is gated explicitly in the write methods.
  _loadRaw() {
    const db = repository._rawStore();
    if (!db || typeof db !== 'object') return { vouchers: [] };
    if (!Array.isArray(db.vouchers)) db.vouchers = [];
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

  _normalizeId(id) {
    return String(id).trim();
  }

  _matchesId(voucher, normalized) {
    return this._normalizeId(voucher.id) === normalized || this._normalizeId(voucher._backendId || '') === normalized;
  }

  // Default account mapping for single-amount vouchers (backward
  // compatibility when `lines` is not provided).
  _defaultLines(type, amount) {
    const amt = Math.abs(Number(amount) || 0);
    switch (String(type).toLowerCase()) {
      case 'receipt':
        // Debit Cash, Credit Revenue
        return [
          { account: '1000', debit: amt, credit: 0, description: 'Cash receipt' },
          { account: '4000', debit: 0, credit: amt, description: 'Sales revenue' }
        ];
      case 'payment':
        // Debit Expense, Credit Cash
        return [
          { account: '5000', debit: amt, credit: 0, description: 'Expense payment' },
          { account: '1000', debit: 0, credit: amt, description: 'Cash payment' }
        ];
      default:
        return [
          { account: '1000', debit: amt, credit: 0, description: 'Cash' },
          { account: '4000', debit: 0, credit: amt, description: 'Revenue' }
        ];
    }
  }

  // Build journal lines from either explicit `lines` or single `amount`+`type`.
  // Returns { lines, totalDebit, totalCredit } or { error }.
  _buildLines(data) {
    if (data.lines && Array.isArray(data.lines) && data.lines.length > 0) {
      const validation = chartOfAccounts.validateBalance(data.lines);
      if (!validation.ok) return { error: validation.error };
      return {
        lines: data.lines.map(l => ({
          account: l.account,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          description: l.description || ''
        })),
        totalDebit: validation.totalDebit,
        totalCredit: validation.totalCredit
      };
    }

    // Backward compatibility: single amount + type
    if (data.amount === undefined || data.amount === null) {
      return { error: 'Either lines[] or amount is required' };
    }
    const amt = Number(data.amount);
    if (!amt || amt < 0) return { error: 'Amount must be a positive number' };
    const lines = this._defaultLines(data.type, amt);
    return {
      lines,
      totalDebit: amt,
      totalCredit: amt
    };
  }

  list(query = {}) {
    const db = this._load();
    let vouchers = db.vouchers || [];

    if (query.search) {
      const q = String(query.search).toLowerCase();
      vouchers = vouchers.filter(v =>
        String(v.type || '').toLowerCase().includes(q) ||
        String(v.partyName || '').toLowerCase().includes(q) ||
        String(v.partyType || '').toLowerCase().includes(q) ||
        String(v.desc || '').toLowerCase().includes(q) ||
        String(v.user || '').toLowerCase().includes(q) ||
        String(v.sourceRef || '').toLowerCase().includes(q)
      );
    }
    if (query.type) {
      const q = String(query.type).toLowerCase();
      vouchers = vouchers.filter(v => String(v.type || '').toLowerCase() === q);
    }
    if (query.partyType) {
      const q = String(query.partyType).toLowerCase();
      vouchers = vouchers.filter(v => String(v.partyType || '').toLowerCase() === q);
    }
    if (query.method) {
      const q = String(query.method).toLowerCase();
      vouchers = vouchers.filter(v => String(v.method || '').toLowerCase() === q);
    }
    if (query.sourceRef) {
      vouchers = vouchers.filter(v => String(v.sourceRef || '') === String(query.sourceRef));
    }
    if (query.from) {
      vouchers = vouchers.filter(v => String(v.date || '') >= String(query.from));
    }
    if (query.to) {
      vouchers = vouchers.filter(v => String(v.date || '') <= String(query.to));
    }

    const sortBy = query.sortBy || 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
    vouchers.sort((a, b) => {
      let va = a[sortBy], vb = b[sortBy];
      if (sortBy === 'createdAt' || sortBy === 'updatedAt') {
        va = new Date(va || 0).getTime();
        vb = new Date(vb || 0).getTime();
      } else if (sortBy === 'amount' || sortBy === 'totalDebit' || sortBy === 'totalCredit') {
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
    const total = vouchers.length;
    const totalPages = Math.ceil(total / limit);
    const start = (page - 1) * limit;
    const paginated = vouchers.slice(start, start + limit);

    return { vouchers: paginated, total, page, limit, totalPages };
  }

  getById(id) {
    const db = this._load();
    const normalized = this._normalizeId(id);
    return (db.vouchers || []).find(v => this._matchesId(v, normalized)) || null;
  }

  // Find a voucher by stable source transaction reference (idempotency key).
  getBySourceRef(sourceRef) {
    if (!sourceRef) return null;
    const db = this._load();
    return (db.vouchers || []).find(v => String(v.sourceRef || '') === String(sourceRef)) || null;
  }

  stats() {
    const db = this._load();
    const vouchers = db.vouchers || [];
    const types = {};
    let totalDebit = 0, totalCredit = 0;
    vouchers.forEach(v => {
      const t = String(v.type || '').toLowerCase();
      if (t) types[t] = (types[t] || 0) + 1;
      totalDebit += Number(v.totalDebit || 0);
      totalCredit += Number(v.totalCredit || 0);
    });
    return {
      count: vouchers.length,
      types,
      totalDebit: Math.round(totalDebit * 100) / 100,
      totalCredit: Math.round(totalCredit * 100) / 100,
      balanced: Math.abs(totalDebit - totalCredit) < 0.01
    };
  }

  // Reconciliation: verify total debits = total credits across all posted vouchers.
  reconcile() {
    const db = this._load();
    const vouchers = db.vouchers || [];
    let totalDebit = 0, totalCredit = 0;
    const outOfBalance = [];
    vouchers.forEach(v => {
      totalDebit += Number(v.totalDebit || 0);
      totalCredit += Number(v.totalCredit || 0);
      if (Math.abs(Number(v.totalDebit || 0) - Number(v.totalCredit || 0)) >= 0.01) {
        outOfBalance.push(v.id);
      }
    });
    return {
      totalDebit: Math.round(totalDebit * 100) / 100,
      totalCredit: Math.round(totalCredit * 100) / 100,
      balanced: Math.abs(totalDebit - totalCredit) < 0.01,
      outOfBalanceVouchers: outOfBalance,
      voucherCount: vouchers.length
    };
  }

  // Customer balance: sum of receipts (credit to customer) minus payments (debit from customer).
  customerBalance(customerId) {
    const db = this._load();
    const vouchers = db.vouchers || [];
    let balance = 0;
    vouchers.forEach(v => {
      if (String(v.partyType || '') !== 'customer' || String(v.partyName || '') !== `Customer:${customerId}`) return;
      if (String(v.type || '').toLowerCase() === 'receipt') balance += Number(v.totalCredit || 0);
      if (String(v.type || '').toLowerCase() === 'payment') balance -= Number(v.totalDebit || 0);
    });
    return Math.round(balance * 100) / 100;
  }

  // Supplier balance: sum of payments to supplier minus receipts from supplier.
  supplierBalance(supplierId) {
    const db = this._load();
    const vouchers = db.vouchers || [];
    let balance = 0;
    vouchers.forEach(v => {
      if (String(v.partyType || '') !== 'supplier' || String(v.partyName || '') !== `Supplier:${supplierId}`) return;
      if (String(v.type || '').toLowerCase() === 'payment') balance -= Number(v.totalCredit || 0);
      if (String(v.type || '').toLowerCase() === 'receipt') balance += Number(v.totalDebit || 0);
    });
    return Math.round(balance * 100) / 100;
  }

  create(data) {
    const errors = [];
    if (data.type === undefined || data.type === null || String(data.type).trim() === '') errors.push('type is required');
    if (data.type !== undefined && typeof data.type !== 'string') errors.push('type must be a string');
    if (data.partyName !== undefined && typeof data.partyName !== 'string') errors.push('partyName must be a string');
    if (data.partyType !== undefined && typeof data.partyType !== 'string') errors.push('partyType must be a string');
    if (data.method !== undefined && typeof data.method !== 'string') errors.push('method must be a string');
    if (data.date !== undefined && typeof data.date !== 'string') errors.push('date must be a string');
    if (data.user !== undefined && typeof data.user !== 'string') errors.push('user must be a string');
    if (errors.length) return { error: errors.join('; ') };

    // Build and validate journal lines (double-entry).
    const linesResult = this._buildLines(data);
    if (linesResult.error) return { error: linesResult.error };

    const db = this._loadRaw();

    // Idempotency: if sourceRef is provided, check for an existing posted voucher.
    if (data.sourceRef && data.sourceRef !== '') {
      const existing = this.getBySourceRef(data.sourceRef);
      if (existing) return { voucher: existing, idempotent: true };
    }

    // Client-supplied tenantId cannot override the server context.
    let tenantId = data.tenantId;
    if (tenantId !== undefined && tenantId !== null && tenantId !== '' && repository.hasTenant()) {
      const current = repository.getCurrentTenant();
      const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
      if (currentId != null && String(tenantId) !== String(currentId)) {
        return { error: 'Invalid tenant claim' };
      }
    } else if (repository.hasTenant()) {
      const current = repository.getCurrentTenant();
      const currentId = current && (current.tenantId != null ? current.tenantId : current.id);
      tenantId = currentId;
    }

    const voucher = {
      id: data.id !== undefined && data.id !== null ? data.id : uuidv4(),
      sourceRef: data.sourceRef || null,
      type: data.type,
      partyName: data.partyName || '',
      partyType: data.partyType || '',
      method: data.method || '',
      date: data.date || new Date().toISOString(),
      user: data.user || 'system',
      desc: data.desc || '',
      refId: data.refId || null,
      refType: data.refType || null,
      tenantId,
      lines: linesResult.lines,
      totalDebit: linesResult.totalDebit,
      totalCredit: linesResult.totalCredit,
      ...(data.amount !== undefined ? { amount: Number(data.amount) } : {}),
      status: 'posted',
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const normalized = this._normalizeId(voucher.id);
    if ((db.vouchers || []).some(v => this._normalizeId(v.id) === normalized)) {
      return { error: 'Duplicate voucher ID: ' + voucher.id };
    }

    if (!Array.isArray(db.vouchers)) db.vouchers = [];
    db.vouchers.push(voucher);
    if (this._save(db)) return { voucher, idempotent: false };
    return { error: 'Failed to persist voucher' };
  }

  // Reverse a posted voucher by creating offsetting journal lines.
  reverse(id, reason, user) {
    const db = this._loadRaw();
    const normalized = this._normalizeId(id);
    const idx = (db.vouchers || []).findIndex(v => this._matchesId(v, normalized));
    if (idx === -1) return { error: 'Voucher not found' };
    if (this._ownershipBlocked(db.vouchers[idx])) return { error: 'Voucher not found' };

    const original = db.vouchers[idx];
    if (original.status === 'reversed') return { error: 'Voucher already reversed' };

    // Build offsetting lines: swap debit/credit of each original line.
    const reversalLines = (original.lines || []).map(l => ({
      account: l.account,
      debit: l.credit,
      credit: l.debit,
      description: `Reversal: ${l.description || ''}`
    }));

    const validation = chartOfAccounts.validateBalance(reversalLines);
    if (!validation.ok) return { error: validation.error };

    const reversal = {
      id: uuidv4(),
      sourceRef: `REV-${original.id}`,
      type: original.type === 'receipt' ? 'payment' : 'receipt',
      partyName: original.partyName,
      partyType: original.partyType,
      method: original.method,
      date: new Date().toISOString(),
      user: user || 'system',
      desc: reason || `Reversal of voucher ${original.id}`,
      refId: original.id,
      refType: 'voucher_reversal',
      tenantId: original.tenantId,
      lines: reversalLines,
      totalDebit: validation.totalDebit,
      totalCredit: validation.totalCredit,
      status: 'posted',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      reverses: original.id
    };

    if (!Array.isArray(db.vouchers)) db.vouchers = [];
    db.vouchers.push(reversal);

    // Mark original as reversed.
    db.vouchers[idx] = { ...original, status: 'reversed', updatedAt: new Date().toISOString() };

    if (this._save(db)) return { voucher: reversal, reversed: original };
    return { error: 'Failed to persist reversal' };
  }

  update(id, data) {
    const db = this._loadRaw();
    const normalized = this._normalizeId(id);
    const idx = (db.vouchers || []).findIndex(v => this._matchesId(v, normalized));
    if (idx === -1) return { error: 'Voucher not found' };
    if (this._ownershipBlocked(db.vouchers[idx])) return { error: 'Voucher not found' };

    const errors = [];
    if (data.type !== undefined && typeof data.type !== 'string') errors.push('type must be a string');
    if (data.partyName !== undefined && typeof data.partyName !== 'string') errors.push('partyName must be a string');
    if (data.partyType !== undefined && typeof data.partyType !== 'string') errors.push('partyType must be a string');
    if (data.method !== undefined && typeof data.method !== 'string') errors.push('method must be a string');
    if (data.date !== undefined && typeof data.date !== 'string') errors.push('date must be a string');
    if (data.user !== undefined && typeof data.user !== 'string') errors.push('user must be a string');
    if (errors.length) return { error: errors.join('; ') };

    const merged = { ...db.vouchers[idx], ...data, id: db.vouchers[idx].id, updatedAt: new Date().toISOString() };

    // If lines are being updated, re-validate balance.
    if (data.lines) {
      const validation = chartOfAccounts.validateBalance(data.lines);
      if (!validation.ok) return { error: validation.error };
      merged.lines = data.lines.map(l => ({
        account: l.account,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        description: l.description || ''
      }));
      merged.totalDebit = validation.totalDebit;
      merged.totalCredit = validation.totalCredit;
    }

    db.vouchers[idx] = merged;
    if (this._save(db)) return { voucher: db.vouchers[idx] };
    return { error: 'Failed to persist update' };
  }

  delete(id) {
    const db = this._loadRaw();
    const normalized = this._normalizeId(id);
    const idx = (db.vouchers || []).findIndex(v => this._matchesId(v, normalized));
    if (idx === -1) return { error: 'Voucher not found' };
    if (this._ownershipBlocked(db.vouchers[idx])) return { error: 'Voucher not found' };
    db.vouchers.splice(idx, 1);
    if (this._save(db)) return { success: true };
    return { error: 'Failed to persist deletion' };
  }
}

module.exports = new VoucherService();
