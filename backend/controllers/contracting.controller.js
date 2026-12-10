const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');
const fileLock = require('../utils/fileLock');
const voucherService = require('../services/voucher.service');
const customersService = require('../services/customers.service');
const suppliersService = require('../services/suppliers.service');
const employeesService = require('../services/employees.service');
const treasuryService = require('../services/treasury.service');
const inventoryService = require('../services/inventory.service');
const { eventBus } = require('../services/eventBus');
const contractingFinancials = require('../services/contractingFinancials.service');

const STORE = 'contracting';

const PROJECT_STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled', 'archived'];
const STAGE_STATUSES = ['pending', 'in_progress', 'completed', 'blocked', 'cancelled'];
const BOQ_ITEM_TYPES = ['material', 'labor', 'equipment', 'subcontract'];
const PAYMENT_TYPES = ['advance', 'progress', 'retention', 'final', 'refund'];

function _tenantId(req) {
  return req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
}

function _now() {
  return new Date().toISOString();
}

// ---------- Projects ----------

async function listProjects(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/projects`, tenantId);
    success(res, { items, count: items.length }, 'Projects retrieved');
  } catch (err) {
    logger.error('contracting.listProjects error:', err.message);
    error(res, 'Failed to retrieve projects', 500);
  }
}

async function createProject(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { name, customerId, description, startDate, endDate, budgetAmount, location, siteWarehouseId } = req.body;
    if (!name || !customerId || !startDate) {
      return error(res, 'name, customerId, and startDate are required', 400);
    }
    try {
      const customer = await customersService.getById(customerId);
      if (!customer) return error(res, 'Customer not found', 404);
    } catch (_) {
      return error(res, 'Customer not found', 404);
    }
    const payload = {
      id: `con-proj-${Date.now()}`,
      name,
      customerId,
      description: description || '',
      startDate,
      endDate: endDate || null,
      budgetAmount: Number(budgetAmount) || 0,
      location: location || '',
      siteWarehouseId: siteWarehouseId || null,
      status: 'planning',
      progressPercent: 0,
      actualCost: 0,
      invoicedAmount: 0,
      receivedAmount: 0,
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/projects`, tenantId, payload);
    try { eventBus.publish('contracting.project.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Project created', 201);
  } catch (err) {
    logger.error('contracting.createProject error:', err.message);
    error(res, 'Failed to create project', 500);
  }
}

async function updateProject(req, res) {
  try {
    const tenantId = _tenantId(req);
    const allowedFields = [
      'name', 'description', 'endDate', 'budgetAmount', 'location', 'siteWarehouseId'
    ];
    const changes = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) changes[field] = req.body[field];
    }
    const result = await fileStore.update(`${STORE}/projects`, tenantId, req.params.id, changes);
    if (result.error === 'Not found') return error(res, 'Project not found', 404);
    try { eventBus.publish('contracting.project.updated', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Project updated');
  } catch (err) {
    logger.error('contracting.updateProject error:', err.message);
    error(res, 'Failed to update project', 500);
  }
}

async function deleteProject(req, res) {
  try {
    const tenantId = _tenantId(req);
    const project = await fileStore.get(`${STORE}/projects`, tenantId, req.params.id);
    if (!project) return error(res, 'Project not found', 404);
    if (project.status === 'active') {
      return error(res, 'Cannot delete an active project', 400);
    }
    await fileStore.delete(`${STORE}/projects`, tenantId, req.params.id);
    success(res, null, 'Project deleted');
  } catch (err) {
    logger.error('contracting.deleteProject error:', err.message);
    error(res, 'Failed to delete project', 500);
  }
}

async function activateProject(req, res) {
  try {
    const tenantId = _tenantId(req);
    const project = await fileStore.get(`${STORE}/projects`, tenantId, req.params.id);
    if (!project) return error(res, 'Project not found', 404);
    if (project.status !== 'planning') {
      return error(res, 'Only planning projects can be activated', 400);
    }
    const updated = await fileStore.update(`${STORE}/projects`, tenantId, req.params.id, {
      status: 'active',
      updatedAt: _now()
    });
    try { eventBus.publish('contracting.project.activated', { ...updated, tenantId }); } catch (_) {}
    success(res, updated, 'Project activated');
  } catch (err) {
    logger.error('contracting.activateProject error:', err.message);
    error(res, 'Failed to activate project', 500);
  }
}

// ---------- BOQ (Bill of Quantities) ----------

async function listBoq(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId } = req.query;
    let items = await fileStore.list(`${STORE}/boq`, tenantId);
    if (projectId) items = items.filter(i => i.projectId === projectId);
    success(res, { items, count: items.length }, 'BOQ items retrieved');
  } catch (err) {
    logger.error('contracting.listBoq error:', err.message);
    error(res, 'Failed to retrieve BOQ', 500);
  }
}

async function createBoq(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, section, itemCode, description, unit, quantity, unitPrice, itemType, parentId } = req.body;
    if (!projectId || !description || !unit) {
      return error(res, 'projectId, description, and unit are required', 400);
    }
    const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
    if (!project) return error(res, 'Project not found', 404);
    if (itemType && !BOQ_ITEM_TYPES.includes(itemType)) {
      return error(res, `Invalid itemType. Must be one of: ${BOQ_ITEM_TYPES.join(', ')}`, 400);
    }
    const lineTotal = (Number(quantity) || 0) * (Number(unitPrice) || 0);
    const payload = {
      id: `con-boq-${Date.now()}`,
      projectId,
      section: section || '',
      itemCode: itemCode || '',
      description,
      unit,
      quantity: Number(quantity) || 0,
      unitPrice: Number(unitPrice) || 0,
      lineTotal,
      itemType: itemType || 'material',
      parentId: parentId || null,
      status: 'pending',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/boq`, tenantId, payload);
    // Recalculate project budget from BOQ
    await _recalculateProjectBudget(tenantId, projectId);
    try { eventBus.publish('contracting.boq.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'BOQ item created', 201);
  } catch (err) {
    logger.error('contracting.createBoq error:', err.message);
    error(res, 'Failed to create BOQ item', 500);
  }
}

async function _recalculateProjectBudget(tenantId, projectId) {
  const boqItems = await fileStore.list(`${STORE}/boq`, tenantId);
  const projectItems = boqItems.filter(i => i.projectId === projectId);
  const total = projectItems.reduce((sum, i) => sum + (Number(i.lineTotal) || 0), 0);
  await fileStore.update(`${STORE}/projects`, tenantId, projectId, {
    budgetAmount: total,
    updatedAt: _now()
  });
}

// ---------- Work Orders ----------

async function listWorkOrders(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, stageId } = req.query;
    let items = await fileStore.list(`${STORE}/work_orders`, tenantId);
    if (projectId) items = items.filter(i => i.projectId === projectId);
    if (stageId) items = items.filter(i => i.stageId === stageId);
    success(res, { items, count: items.length }, 'Work orders retrieved');
  } catch (err) {
    logger.error('contracting.listWorkOrders error:', err.message);
    error(res, 'Failed to retrieve work orders', 500);
  }
}

async function createWorkOrder(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, stageId, title, description, assignedTo, scheduledStart, scheduledEnd, estimatedCost } = req.body;
    if (!projectId || !title) {
      return error(res, 'projectId and title are required', 400);
    }
    const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
    if (!project) return error(res, 'Project not found', 404);
    if (stageId) {
      const stage = await fileStore.get(STORE + '/stages', tenantId, stageId);
      if (!stage || stage.projectId !== projectId) return error(res, 'Stage not found for this project', 404);
    }
    const payload = {
      id: `con-wo-${Date.now()}`,
      projectId,
      stageId: stageId || null,
      title,
      description: description || '',
      assignedTo: assignedTo || null,
      scheduledStart: scheduledStart || null,
      scheduledEnd: scheduledEnd || null,
      actualStart: null,
      actualEnd: null,
      estimatedCost: Number(estimatedCost) || 0,
      actualCost: 0,
      status: 'pending',
      progressPercent: 0,
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/work_orders`, tenantId, payload);
    try { eventBus.publish('contracting.work_order.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Work order created', 201);
  } catch (err) {
    logger.error('contracting.createWorkOrder error:', err.message);
    error(res, 'Failed to create work order', 500);
  }
}

// ---------- Materials ----------

async function listMaterials(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/materials`, tenantId);
    success(res, { items, count: items.length }, 'Materials retrieved');
  } catch (err) {
    logger.error('contracting.listMaterials error:', err.message);
    error(res, 'Failed to retrieve materials', 500);
  }
}

async function createMaterial(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { name, sku, unit, unitPrice, stockQty, projectId, boqItemId } = req.body;
    const openingQty = stockQty === undefined ? 0 : Number(stockQty);
    const price = unitPrice === undefined ? 0 : Number(unitPrice);
    if (!name || !unit || !Number.isFinite(openingQty) || openingQty < 0 || !Number.isFinite(price) || price < 0) {
      return error(res, 'A material name, unit, non-negative stock quantity and valid unit price are required', 400);
    }
    if (projectId && !(await fileStore.get(STORE + '/projects', tenantId, projectId))) return error(res, 'Project not found', 404);
    const payload = {
      id: 'con-mat-' + Date.now() + '-' + require('crypto').randomBytes(4).toString('hex'),
      name: String(name).trim(), sku: sku || '', unit, unitPrice: price, stockQty: openingQty,
      issuedQty: 0, movements: [], projectId: projectId || null, boqItemId: boqItemId || null,
      tenantId, createdAt: _now(), updatedAt: _now()
    };
    const result = await _withMaterialLock(tenantId, payload.id, () => fileStore.write(STORE + '/materials', tenantId, payload));
    if (!result || !result.id) return error(res, 'Failed to persist tenant material', 500);
    // Contracting materials intentionally remain tenant-local. The existing
    // product catalog is global and is not a safe destination for private
    // project material names, costs or quantities.
    try { eventBus.publish('contracting.material.created', { id: result.id, projectId: result.projectId, tenantId }); } catch (_) {}
    success(res, result, 'Tenant material created', 201);
  } catch (err) {
    logger.error('contracting.createMaterial error:', err.message);
    error(res, 'Failed to create material', 500);
  }
}

async function _withMaterialLock(tenantId, materialId, callback) {
  // fileStore keeps all tenants in one JSON document; a store-wide lock prevents cross-tenant lost updates.
  const lockPath = fileStore._path(STORE + '/materials') + '.lock';
  return fileLock.withLock(lockPath, callback, { timeout: 10000, stale: 10000, retry: 20 });
}

async function _validateMaterialDestination(tenantId, material, body) {
  const projectId = body.projectId || material.projectId || null;
  if (!projectId) return { error: 'projectId is required for material issue or return', status: 400 };
  const project = await fileStore.get(STORE + '/projects', tenantId, projectId);
  if (!project) return { error: 'Project not found', status: 404 };
  if (material.projectId && String(material.projectId) !== String(projectId)) return { error: 'Material is assigned to another project', status: 404 };
  if (body.stageId) {
    const stage = await fileStore.get(STORE + '/stages', tenantId, body.stageId);
    if (!stage || String(stage.projectId) !== String(projectId)) return { error: 'Stage not found for this project', status: 404 };
  }
  if (body.workOrderId) {
    const workOrder = await fileStore.get(STORE + '/work_orders', tenantId, body.workOrderId);
    if (!workOrder || String(workOrder.projectId) !== String(projectId) || (body.stageId && workOrder.stageId && String(workOrder.stageId) !== String(body.stageId))) {
      return { error: 'Work order not found for this project or stage', status: 404 };
    }
  }
  return { projectId };
}

async function issueMaterial(req, res) {
  try {
    const tenantId = _tenantId(req), materialId = req.params.id;
    const quantity = Number(req.body.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) return error(res, 'A positive material quantity is required', 400);
    const result = await _withMaterialLock(tenantId, materialId, async () => {
      const material = await fileStore.get(STORE + '/materials', tenantId, materialId);
      if (!material) return { status: 404, error: 'Material not found' };
      const destination = await _validateMaterialDestination(tenantId, material, req.body);
      if (destination.error) return { status: destination.status, error: destination.error };
      const available = Number(material.stockQty) || 0;
      if (quantity > available) return { status: 409, error: 'Insufficient available material stock' };
      const movement = {
        id: 'con-move-' + Date.now() + '-' + require('crypto').randomBytes(6).toString('hex'),
        type: 'issue', quantity, projectId: destination.projectId, stageId: req.body.stageId || null,
        workOrderId: req.body.workOrderId || null, reference: req.body.reference || '',
        actorId: req.user ? req.user.id : null, createdAt: _now()
      };
      const updated = await fileStore.update(STORE + '/materials', tenantId, materialId, {
        stockQty: available - quantity, issuedQty: (Number(material.issuedQty) || 0) + quantity,
        movements: [...(Array.isArray(material.movements) ? material.movements : []), movement], updatedAt: _now()
      });
      if (!updated || updated.error) return { status: 500, error: 'Failed to persist material issue' };
      try { eventBus.publish('contracting.material.issued', { materialId, movementId: movement.id, projectId: movement.projectId, quantity, tenantId }); } catch (_) {}
      return { status: 201, data: updated, movement };
    });
    if (result.error) return error(res, result.error, result.status);
    return success(res, { material: result.data, movement: result.movement }, 'Material issued to project', result.status);
  } catch (err) {
    logger.error('contracting.issueMaterial error:', err.message);
    error(res, 'Failed to issue material', 500);
  }
}

async function returnMaterial(req, res) {
  try {
    const tenantId = _tenantId(req), materialId = req.params.id;
    const quantity = Number(req.body.quantity), issueMovementId = String(req.body.issueMovementId || '');
    if (!Number.isFinite(quantity) || quantity <= 0 || !issueMovementId) return error(res, 'A positive quantity and original issueMovementId are required', 400);
    const result = await _withMaterialLock(tenantId, materialId, async () => {
      const material = await fileStore.get(STORE + '/materials', tenantId, materialId);
      if (!material) return { status: 404, error: 'Material not found' };
      const destination = await _validateMaterialDestination(tenantId, material, req.body);
      if (destination.error) return { status: destination.status, error: destination.error };
      const movements = Array.isArray(material.movements) ? material.movements : [];
      const originalIssue = movements.find(item => item.id === issueMovementId && item.type === 'issue');
      if (!originalIssue || String(originalIssue.projectId) !== String(destination.projectId)) return { status: 404, error: 'Original material issue not found for this project' };
      const alreadyReturned = movements.filter(item => item.type === 'return' && item.issueMovementId === issueMovementId).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      const outstanding = Math.max(0, (Number(originalIssue.quantity) || 0) - alreadyReturned);
      if (quantity > outstanding) return { status: 409, error: 'Return quantity exceeds the outstanding issued quantity' };
      const movement = {
        id: 'con-move-' + Date.now() + '-' + require('crypto').randomBytes(6).toString('hex'),
        type: 'return', quantity, issueMovementId, projectId: destination.projectId, stageId: req.body.stageId || originalIssue.stageId || null,
        workOrderId: req.body.workOrderId || originalIssue.workOrderId || null, reference: req.body.reference || '',
        actorId: req.user ? req.user.id : null, createdAt: _now()
      };
      const updated = await fileStore.update(STORE + '/materials', tenantId, materialId, {
        stockQty: (Number(material.stockQty) || 0) + quantity, issuedQty: Math.max(0, (Number(material.issuedQty) || 0) - quantity),
        movements: [...movements, movement], updatedAt: _now()
      });
      if (!updated || updated.error) return { status: 500, error: 'Failed to persist material return' };
      try { eventBus.publish('contracting.material.returned', { materialId, movementId: movement.id, issueMovementId, projectId: destination.projectId, quantity, tenantId }); } catch (_) {}
      return { status: 201, data: updated, movement };
    });
    if (result.error) return error(res, result.error, result.status);
    return success(res, { material: result.data, movement: result.movement }, 'Material returned to tenant stock', result.status);
  } catch (err) {
    logger.error('contracting.returnMaterial error:', err.message);
    error(res, 'Failed to return material', 500);
  }
}

// ---------- Suppliers (Subcontractors) ----------

async function listSuppliers(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/suppliers`, tenantId);
    success(res, { items, count: items.length }, 'Suppliers retrieved');
  } catch (err) {
    logger.error('contracting.listSuppliers error:', err.message);
    error(res, 'Failed to retrieve suppliers', 500);
  }
}

async function _syncContractingSupplier(tenantId, record, tenantContext) {
  if (!tenantContext || String(tenantContext.tenantId) !== String(tenantId)) throw new Error('Trusted tenant context is required for supplier synchronization');
  // Contracting suppliers share one tenant-filtered JSON document; lock the document, not one tenant row.
  const lockPath = fileStore._path(STORE + '/suppliers') + '.lock';
  return fileLock.withLock(lockPath, async () => {
    let shared = await suppliersService.getById(record.id, tenantContext);
    if (!shared) {
      const result = await suppliersService.create({
        id: record.id, name: record.name, contactPerson: record.contactPerson || '', phone: record.phone,
        email: record.email || '', address: record.address || '', taxId: record.taxId || '',
        category: record.trade || 'subcontractor', tenantId
      }, tenantContext);
      if (!result || result.error || !result.supplier) throw new Error(result && result.error ? result.error : 'Shared supplier persistence failed');
      shared = result.supplier;
    }
    if (shared.tenantId != null && String(shared.tenantId) !== String(tenantId)) throw new Error('Supplier tenant ownership mismatch');
    const updated = await fileStore.update(STORE + '/suppliers', tenantId, record.id, {
      integrationStatus: 'synced', sharedSupplierId: shared.id, integrationError: null, integrationUpdatedAt: _now()
    });
    if (!updated || updated.error) throw new Error('Contracting supplier integration status persistence failed');
    return updated;
  }, { timeout: 10000, stale: 10000, retry: 20 });
}

async function createSupplier(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { name, contactPerson, phone, email, trade, taxId, address } = req.body;
    if (!name || !phone) return error(res, 'name and phone are required', 400);
    if (!req.tenantContext || String(req.tenantContext.tenantId) !== String(tenantId)) return error(res, 'Tenant context is required', 403);
    const now = _now();
    const payload = {
      id: 'con-supp-' + Date.now() + '-' + require('crypto').randomBytes(4).toString('hex'),
      name: String(name).trim(), contactPerson: contactPerson || '', phone, email: email || '',
      trade: trade || '', taxId: taxId || '', address: address || '', tenantId,
      integrationStatus: 'pending', integrationError: null, createdAt: now, updatedAt: now
    };
    const result = await fileLock.withLock(fileStore._path(STORE + '/suppliers') + '.lock', () => fileStore.write(STORE + '/suppliers', tenantId, payload), { timeout: 10000, stale: 10000, retry: 20 });
    if (!result || !result.id) return error(res, 'Failed to persist contracting supplier', 500);
    try {
      const synced = await _syncContractingSupplier(tenantId, result, req.tenantContext);
      return success(res, synced, 'Supplier created and synchronized', 201);
    } catch (syncErr) {
      logger.error('contracting.createSupplier sync failed:', syncErr.message);
      const failed = await fileStore.update(STORE + '/suppliers', tenantId, result.id, {
        integrationStatus: 'failed', integrationError: 'Supplier synchronization requires retry', updatedAt: _now()
      });
      return success(res, failed && !failed.error ? failed : result, 'Supplier saved; shared supplier synchronization requires retry', 202);
    }
  } catch (err) {
    logger.error('contracting.createSupplier error:', err.message);
    error(res, 'Failed to create supplier', 500);
  }
}

async function reconcileSupplier(req, res) {
  try {
    const tenantId = _tenantId(req);
    const record = await fileStore.get(STORE + '/suppliers', tenantId, req.params.id);
    if (!record) return error(res, 'Supplier not found', 404);
    try {
      const synced = await _syncContractingSupplier(tenantId, record, req.tenantContext);
      return success(res, synced, 'Supplier synchronization completed');
    } catch (syncErr) {
      logger.error('contracting.reconcileSupplier sync failed:', syncErr.message);
      const failed = await fileStore.update(STORE + '/suppliers', tenantId, record.id, { integrationStatus: 'failed', integrationError: 'Supplier synchronization requires retry', updatedAt: _now() });
      return success(res, failed && !failed.error ? failed : record, 'Supplier still requires synchronization', 202);
    }
  } catch (err) {
    logger.error('contracting.reconcileSupplier error:', err.message);
    error(res, 'Failed to reconcile supplier', 500);
  }
}

// ---------- Stages ----------

async function listStages(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId } = req.query;
    let items = await fileStore.list(`${STORE}/stages`, tenantId);
    if (projectId) items = items.filter(i => i.projectId === projectId);
    success(res, { items, count: items.length }, 'Stages retrieved');
  } catch (err) {
    logger.error('contracting.listStages error:', err.message);
    error(res, 'Failed to retrieve stages', 500);
  }
}

async function createStage(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, name, description, startDate, endDate, order, budgetAmount } = req.body;
    if (!projectId || !name) {
      return error(res, 'projectId and name are required', 400);
    }
    const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
    if (!project) return error(res, 'Project not found', 404);
    const payload = {
      id: `con-stage-${Date.now()}`,
      projectId,
      name,
      description: description || '',
      startDate: startDate || null,
      endDate: endDate || null,
      order: Number(order) || 0,
      budgetAmount: Number(budgetAmount) || 0,
      actualCost: 0,
      status: 'pending',
      progressPercent: 0,
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/stages`, tenantId, payload);
    try { eventBus.publish('contracting.stage.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Stage created', 201);
  } catch (err) {
    logger.error('contracting.createStage error:', err.message);
    error(res, 'Failed to create stage', 500);
  }
}

// ---------- Expenses ----------

async function listExpenses(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, stageId } = req.query;
    let items = await fileStore.list(`${STORE}/expenses`, tenantId);
    if (projectId) items = items.filter(i => i.projectId === projectId);
    if (stageId) items = items.filter(i => i.stageId === stageId);
    success(res, { items, count: items.length }, 'Expenses retrieved');
  } catch (err) {
    logger.error('contracting.listExpenses error:', err.message);
    error(res, 'Failed to retrieve expenses', 500);
  }
}

async function createExpense(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, stageId, supplierId, type, amount, description, date, receiptRef } = req.body;
    if (!type || amount === undefined || amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return error(res, 'type and amount are required', 400);
    if (projectId && !(await fileStore.get(STORE + '/projects', tenantId, projectId))) return error(res, 'Project not found', 404);
    if (stageId) { const stage = await fileStore.get(STORE + '/stages', tenantId, stageId); if (!stage || !projectId || stage.projectId !== projectId) return error(res, 'Stage not found for this project', 404); }
    if (supplierId && !(await fileStore.get(STORE + '/suppliers', tenantId, supplierId))) return error(res, 'Supplier not found', 404);
    const now = _now();
    const payload = { id: 'con-exp-' + Date.now() + '-' + require('crypto').randomBytes(4).toString('hex'), projectId: projectId || null, stageId: stageId || null, supplierId: supplierId || null, type, amount: Number(amount), description: description || '', date: date || now, receiptRef: receiptRef || '', status: 'pending_posting', postingStatus: 'pending', postingAttempts: 0, tenantId, createdAt: now, updatedAt: now };
    const result = await fileStore.write(STORE + '/expenses', tenantId, payload);
    if (!result || !result.id) return error(res, 'Failed to persist expense', 500);
    try {
      const posted = await contractingFinancials.postExpense(tenantId, result, req.user ? req.user.id : 'system');
      try { eventBus.publish('contracting.expense.created', { ...posted, tenantId }); } catch (_) {}
      return success(res, posted, 'Expense created and posted', 201);
    } catch (_) {
      const current = await fileStore.get(STORE + '/expenses', tenantId, result.id);
      return success(res, current || result, 'Expense saved; accounting or treasury posting requires reconciliation', 202);
    }
  } catch (err) { logger.error('contracting.createExpense error:', err.message); error(res, 'Failed to create expense', 500); }
}

// ---------- Payments ----------

async function listPayments(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/payments`, tenantId);
    success(res, { items, count: items.length }, 'Payments retrieved');
  } catch (err) {
    logger.error('contracting.listPayments error:', err.message);
    error(res, 'Failed to retrieve payments', 500);
  }
}

async function createPayment(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { projectId, customerId, amount, type, method, description, reference, invoiceNumber } = req.body;
    if (amount === undefined || amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || !type || !method) return error(res, 'amount, type, and method are required', 400);
    if (!PAYMENT_TYPES.includes(type)) return error(res, 'Invalid payment type. Must be one of: ' + PAYMENT_TYPES.join(', '), 400);
    if (projectId && !(await fileStore.get(STORE + '/projects', tenantId, projectId))) return error(res, 'Project not found', 404);
    if (customerId && !(await customersService.getById(customerId))) return error(res, 'Customer not found', 404);
    const now = _now();
    const payload = { id: 'con-pay-' + Date.now() + '-' + require('crypto').randomBytes(4).toString('hex'), projectId: projectId || null, customerId: customerId || null, amount: Number(amount), type, method, status: 'pending_posting', postingStatus: 'pending', postingAttempts: 0, description: description || '', reference: reference || '', invoiceNumber: invoiceNumber || '', tenantId, createdAt: now, updatedAt: now };
    const result = await fileStore.write(STORE + '/payments', tenantId, payload);
    if (!result || !result.id) return error(res, 'Failed to persist payment', 500);
    try {
      const posted = await contractingFinancials.postPayment(tenantId, result, req.user ? req.user.id : 'system');
      try { eventBus.publish('contracting.payment.created', { ...posted, tenantId }); } catch (_) {}
      return success(res, posted, 'Payment recorded and posted', 201);
    } catch (_) {
      const current = await fileStore.get(STORE + '/payments', tenantId, result.id);
      return success(res, current || result, 'Payment saved; accounting or treasury posting requires reconciliation', 202);
    }
  } catch (err) { logger.error('contracting.createPayment error:', err.message); error(res, 'Failed to record payment', 500); }
}

async function reconcileExpense(req, res) {
  try {
    const tenantId = _tenantId(req); const record = await fileStore.get(STORE + '/expenses', tenantId, req.params.id);
    if (!record) return error(res, 'Expense not found', 404);
    try { return success(res, await contractingFinancials.postExpense(tenantId, record, req.user ? req.user.id : 'system'), 'Expense financial posting reconciled'); }
    catch (_) { const current = await fileStore.get(STORE + '/expenses', tenantId, record.id); return success(res, current || record, 'Expense is still awaiting accounting or treasury reconciliation', 202); }
  } catch (err) { logger.error('contracting.reconcileExpense error:', err.message); error(res, 'Failed to reconcile expense', 500); }
}

async function reconcilePayment(req, res) {
  try {
    const tenantId = _tenantId(req); const record = await fileStore.get(STORE + '/payments', tenantId, req.params.id);
    if (!record) return error(res, 'Payment not found', 404);
    try { return success(res, await contractingFinancials.postPayment(tenantId, record, req.user ? req.user.id : 'system'), 'Payment financial posting reconciled'); }
    catch (_) { const current = await fileStore.get(STORE + '/payments', tenantId, record.id); return success(res, current || record, 'Payment is still awaiting accounting or treasury reconciliation', 202); }
  } catch (err) { logger.error('contracting.reconcilePayment error:', err.message); error(res, 'Failed to reconcile payment', 500); }
}

async function periodReport(req, res) {
  try {
    const tenantId = _tenantId(req), from = String(req.query.from || ''), to = String(req.query.to || '');
    const pattern = /^\d{4}-\d{2}-\d{2}$/;
    if (!pattern.test(from) || !pattern.test(to)) return error(res, 'from and to must be YYYY-MM-DD dates', 400);
    const start = new Date(from + 'T00:00:00.000Z'), end = new Date(to + 'T23:59:59.999Z');
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start > end || start.toISOString().slice(0,10) !== from || end.toISOString().slice(0,10) !== to) return error(res, 'Invalid reporting date range', 400);
    const projectId = req.query.projectId ? String(req.query.projectId) : null;
    if (projectId && !(await fileStore.get(STORE + '/projects', tenantId, projectId))) return error(res, 'Project not found', 404);
    const [allExpenses, allPayments, projects] = await Promise.all([fileStore.list(STORE + '/expenses', tenantId), fileStore.list(STORE + '/payments', tenantId), fileStore.list(STORE + '/projects', tenantId)]);
    const inRange = item => { if (item.postingStatus && item.postingStatus !== 'posted') return false; const ts = new Date(item.date || item.createdAt || 0).getTime(); return Number.isFinite(ts) && ts >= start.getTime() && ts <= end.getTime() && (!projectId || String(item.projectId || '') === projectId); };
    const expenses = allExpenses.filter(inRange), payments = allPayments.filter(inRange);
    const expenseTotal = expenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const receipts = payments.filter(item => item.type !== 'refund').reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const refunds = payments.filter(item => item.type === 'refund').reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const groups = {};
    for (const item of expenses) { const id = item.projectId || 'unassigned'; groups[id] = groups[id] || { expenses: 0, receipts: 0, refunds: 0, expenseCount: 0, paymentCount: 0 }; groups[id].expenses += Number(item.amount) || 0; groups[id].expenseCount++; }
    for (const item of payments) { const id = item.projectId || 'unassigned'; groups[id] = groups[id] || { expenses: 0, receipts: 0, refunds: 0, expenseCount: 0, paymentCount: 0 }; if (item.type === 'refund') groups[id].refunds += Number(item.amount) || 0; else groups[id].receipts += Number(item.amount) || 0; groups[id].paymentCount++; }
    const byProject = Object.fromEntries(Object.entries(groups).map(([id, value]) => { const project = projects.find(p => String(p.id) === String(id)); return [id, { projectName: project ? project.name : (id === 'unassigned' ? 'Unassigned' : 'Unknown'), expenses: Math.round(value.expenses * 100) / 100, receipts: Math.round(value.receipts * 100) / 100, refunds: Math.round(value.refunds * 100) / 100, netCash: Math.round((value.receipts - value.refunds - value.expenses) * 100) / 100, expenseCount: value.expenseCount, paymentCount: value.paymentCount }]; }));
    return success(res, { scope: 'tenant', period: { from, to }, totals: { expenseAmount: Math.round(expenseTotal * 100) / 100, receipts: Math.round(receipts * 100) / 100, refunds: Math.round(refunds * 100) / 100, netReceipts: Math.round((receipts - refunds) * 100) / 100, netCash: Math.round((receipts - refunds - expenseTotal) * 100) / 100, expenseCount: expenses.length, paymentCount: payments.length }, byProject }, 'Contracting period report retrieved');
  } catch (err) { logger.error('contracting.periodReport error:', err.message); error(res, 'Failed to retrieve contracting period report', 500); }
}

// ---------- Stats ----------

async function stats(req, res) {
  try {
    const tenantId = _tenantId(req);
    const [projects, boq, materials, expenses, payments, stages, workOrders] = await Promise.all([
      fileStore.list(`${STORE}/projects`, tenantId),
      fileStore.list(`${STORE}/boq`, tenantId),
      fileStore.list(`${STORE}/materials`, tenantId),
      fileStore.list(`${STORE}/expenses`, tenantId),
      fileStore.list(`${STORE}/payments`, tenantId),
      fileStore.list(`${STORE}/stages`, tenantId),
      fileStore.list(`${STORE}/work_orders`, tenantId)
    ]);
    const postedPayments = payments.filter(p => !p.postingStatus || p.postingStatus === 'posted');
    const postedExpenses = expenses.filter(e => !e.postingStatus || e.postingStatus === 'posted');
    const revenue = postedPayments.filter(p => p.type !== 'refund').reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalExpense = postedExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalBoqValue = boq.reduce((sum, b) => sum + (Number(b.lineTotal) || 0), 0);
    const byStatus = {};
    projects.forEach(p => { byStatus[p.status] = (byStatus[p.status] || 0) + 1; });
    const totalActualCost = projects.reduce((sum, p) => sum + (Number(p.actualCost) || 0), 0);
    const totalInvoiced = projects.reduce((sum, p) => sum + (Number(p.invoicedAmount) || 0), 0);
    const totalReceived = projects.reduce((sum, p) => sum + (Number(p.receivedAmount) || 0), 0);
    success(res, {
      projects: {
        total: projects.length,
        byStatus,
        active: byStatus.active || 0,
        completed: byStatus.completed || 0
      },
      boq: {
        totalItems: boq.length,
        totalValue: Math.round(totalBoqValue * 100) / 100
      },
      materials: materials.length,
      stages: stages.length,
      workOrders: workOrders.length,
      financial: {
        revenue: Math.round(revenue * 100) / 100,
        totalExpense: Math.round(totalExpense * 100) / 100,
        totalActualCost: Math.round(totalActualCost * 100) / 100,
        totalInvoiced: Math.round(totalInvoiced * 100) / 100,
        totalReceived: Math.round(totalReceived * 100) / 100,
        profitability: Math.round((totalInvoiced - totalActualCost) * 100) / 100
      },
      scope: 'tenant'
    }, 'Contracting stats retrieved');
  } catch (err) {
    logger.error('contracting.stats error:', err.message);
    error(res, 'Failed to retrieve stats', 500);
  }
}

module.exports = {
  listProjects, createProject, updateProject, deleteProject, activateProject,
  listBoq, createBoq,
  listWorkOrders, createWorkOrder,
  listMaterials, createMaterial, issueMaterial, returnMaterial,
  listSuppliers, createSupplier, reconcileSupplier,
  listStages, createStage,
  listExpenses, createExpense, reconcileExpense,
  listPayments, createPayment, reconcilePayment,
  periodReport, stats
};

