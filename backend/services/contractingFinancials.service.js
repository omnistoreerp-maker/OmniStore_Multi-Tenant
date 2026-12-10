'use strict';

const fileStore = require('../utils/fileStore');
const voucherService = require('./voucher.service');
const treasuryService = require('./treasury.service');
const logger = require('../utils/logger');
const fileLock = require('../utils/fileLock');

const EXPENSES = 'contracting/expenses';
const PAYMENTS = 'contracting/payments';
const PROJECTS = 'contracting/projects';
const STAGES = 'contracting/stages';

class FinancialPostingError extends Error {
  constructor(kind, recordId, cause) {
    super('Contracting financial posting is incomplete and requires reconciliation');
    this.name = 'FinancialPostingError';
    this.kind = kind;
    this.recordId = recordId;
    this.cause = cause;
  }
}

function _round(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function _sourceRef(kind, record) {
  return kind === 'expense'
    ? 'contracting_expense:' + record.id
    : 'contracting_payment:' + record.id;
}

function _treasuryId(kind, record) {
  return 'con-treasury-' + kind + '-' + record.id;
}

function _financialRecordsArePosted(record) {
  // Existing records predate postingStatus and are retained as posted history.
  return !record.postingStatus || record.postingStatus === 'posted';
}

async function _syncProjectTotals(tenantId, record, kind) {
  if (!record.projectId) return;

  if (kind === 'expense') {
    const [expenses, stages] = await Promise.all([
      fileStore.list(EXPENSES, tenantId),
      record.stageId ? fileStore.list(STAGES, tenantId) : Promise.resolve([])
    ]);
    const projectExpenses = expenses.filter(item =>
      item.projectId === record.projectId && _financialRecordsArePosted(item)
    );
    const actualCost = _round(projectExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
    const projectUpdate = await fileStore.update(PROJECTS, tenantId, record.projectId, {
      actualCost,
      updatedAt: new Date().toISOString()
    });
    if (projectUpdate && projectUpdate.error) throw new Error(projectUpdate.error);

    if (record.stageId) {
      const stage = stages.find(item => String(item.id) === String(record.stageId));
      if (stage) {
        const stageCost = _round(projectExpenses
          .filter(item => String(item.stageId || '') === String(record.stageId))
          .reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
        const stageUpdate = await fileStore.update(STAGES, tenantId, record.stageId, {
          actualCost: stageCost,
          updatedAt: new Date().toISOString()
        });
        if (stageUpdate && stageUpdate.error) throw new Error(stageUpdate.error);
      }
    }
    return;
  }

  const payments = await fileStore.list(PAYMENTS, tenantId);
  const projectPayments = payments.filter(item =>
    item.projectId === record.projectId && _financialRecordsArePosted(item)
  );
  const invoicedAmount = _round(projectPayments
    .filter(item => ['advance', 'progress', 'final'].includes(item.type))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
  const receivedAmount = _round(projectPayments.reduce((sum, item) =>
    sum + (item.type === 'refund' ? -1 : 1) * (Number(item.amount) || 0), 0));
  const projectUpdate = await fileStore.update(PROJECTS, tenantId, record.projectId, {
    invoicedAmount,
    receivedAmount,
    updatedAt: new Date().toISOString()
  });
  if (projectUpdate && projectUpdate.error) throw new Error(projectUpdate.error);
}

async function _ensureVoucher(kind, tenantId, record, actorId) {
  const sourceRef = _sourceRef(kind, record);
  const existing = voucherService.getBySourceRef(sourceRef);
  if (existing) {
    if (existing.tenantId != null && String(existing.tenantId) !== String(tenantId)) {
      throw new Error('Existing voucher belongs to a different tenant');
    }
    return existing;
  }

  const isRefund = kind === 'payment' && record.type === 'refund';
  const result = voucherService.create({
    type: kind === 'expense' || isRefund ? 'payment' : 'receipt',
    partyName: kind === 'expense'
      ? (record.supplierId ? 'Supplier:' + record.supplierId : 'Vendor')
      : (record.customerId ? 'Customer:' + record.customerId : 'Client'),
    partyType: kind === 'expense' ? 'supplier' : 'customer',
    method: kind === 'expense' ? 'bank' : record.method,
    date: record.date || record.createdAt || new Date().toISOString(),
    user: actorId || 'system',
    amount: Number(record.amount),
    desc: kind === 'expense'
      ? 'Contracting expense: ' + (record.description || record.type || '')
      : 'Contracting ' + record.type + ': ' + (record.description || record.reference || ''),
    refId: record.id,
    refType: kind === 'expense' ? 'contracting_expense' : 'contracting_payment',
    sourceRef,
    tenantId
  });

  if (!result || result.error || !result.voucher) {
    throw new Error(result && result.error ? result.error : 'Voucher creation did not return a posted voucher');
  }
  if (result.voucher.tenantId != null && String(result.voucher.tenantId) !== String(tenantId)) {
    throw new Error('Created voucher tenant mismatch');
  }
  return result.voucher;
}

async function _ensureTreasuryEntry(kind, tenantId, record) {
  const id = _treasuryId(kind, record);
  const existing = await treasuryService.getById(id);
  if (existing) {
    if (existing.tenantId != null && String(existing.tenantId) !== String(tenantId)) {
      throw new Error('Existing treasury entry belongs to a different tenant');
    }
    return existing;
  }

  const isOut = kind === 'expense' || record.type === 'refund';
  const result = await treasuryService.create({
    id,
    type: isOut ? 'out' : 'in',
    amount: Number(record.amount),
    method: kind === 'expense' ? 'bank' : record.method,
    description: kind === 'expense'
      ? 'Contracting expense: ' + record.type
      : 'Contracting ' + record.type,
    reference: record.id,
    date: record.date || record.createdAt || new Date().toISOString(),
    tenantId
  });

  if (!result || result.error || !result.entry) {
    // A deterministic ID makes concurrent retries safe. Verify the winning
    // record rather than treating a duplicate as a successful posting.
    const raced = await treasuryService.getById(id);
    if (raced && (raced.tenantId == null || String(raced.tenantId) === String(tenantId))) {
      return raced;
    }
    throw new Error(result && result.error ? result.error : 'Treasury entry creation failed');
  }
  if (result.entry.tenantId != null && String(result.entry.tenantId) !== String(tenantId)) {
    throw new Error('Created treasury entry tenant mismatch');
  }
  return result.entry;
}

async function _postLocked(kind, tenantId, record, actorId) {
  if (!['expense', 'payment'].includes(kind)) throw new Error('Unsupported contracting financial record kind');
  if (!tenantId || !record || !record.id) throw new Error('Tenant and record are required');
  if (_financialRecordsArePosted(record)) return record;

  const store = kind === 'expense' ? EXPENSES : PAYMENTS;
  const now = new Date().toISOString();
  const attempts = (Number(record.postingAttempts) || 0) + 1;
  const started = await fileStore.update(store, tenantId, record.id, {
    postingStatus: 'posting',
    postingAttempts: attempts,
    postingLastAttemptAt: now,
    postingError: null,
    updatedAt: now
  });
  if (!started || started.error) throw new Error(started && started.error ? started.error : 'Failed to mark posting attempt');

  try {
    await _ensureVoucher(kind, tenantId, record, actorId);
    await _ensureTreasuryEntry(kind, tenantId, record);

    const ready = await fileStore.update(store, tenantId, record.id, {
      postingStatus: 'posted',
      updatedAt: new Date().toISOString()
    });
    if (!ready || ready.error) throw new Error(ready && ready.error ? ready.error : 'Failed to mark financial record posted');
    await _syncProjectTotals(tenantId, record, kind);

    const posted = await fileStore.update(store, tenantId, record.id, {
      postingStatus: 'posted',
      postingError: null,
      postingCompletedAt: new Date().toISOString(),
      status: kind === 'expense' ? 'approved' : (record.type === 'refund' ? 'refunded' : 'paid'),
      updatedAt: new Date().toISOString()
    });
    if (!posted || posted.error) throw new Error(posted && posted.error ? posted.error : 'Failed to finalize financial posting');
    return posted;
  } catch (err) {
    logger.error('contracting.' + kind + '.posting failed for ' + record.id + ':', err.message);
    try {
      await fileStore.update(store, tenantId, record.id, {
        postingStatus: 'failed',
        postingError: 'Accounting or treasury posting needs reconciliation',
        postingLastAttemptAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    } catch (persistErr) {
      logger.error('contracting.' + kind + '.posting failure status could not be persisted for ' + record.id + ':', persistErr.message);
    }
    throw new FinancialPostingError(kind, record.id, err);
  }
}

async function post(kind, tenantId, record, actorId) {
  if (!['expense', 'payment'].includes(kind)) throw new Error('Unsupported contracting financial record kind');
  if (!tenantId || !record || !record.id) throw new Error('Tenant and record are required');
  const store = kind === 'expense' ? EXPENSES : PAYMENTS;
  // Serialise every posting/retry for the same tenant-scoped record across Node processes.
  // The lock lives beside the existing JSON store and uses OmniStore's shared fileLock.
  const lockPath = fileStore._path(store) + '.' + encodeURIComponent(String(record.id)) + '.posting.lock';
  return fileLock.withLock(lockPath, () => _postLocked(kind, tenantId, record, actorId), {
    timeout: 10000, stale: 10000, retry: 20
  });
}

module.exports = {
  postExpense: (tenantId, record, actorId) => post('expense', tenantId, record, actorId),
  postPayment: (tenantId, record, actorId) => post('payment', tenantId, record, actorId),
  FinancialPostingError
};
