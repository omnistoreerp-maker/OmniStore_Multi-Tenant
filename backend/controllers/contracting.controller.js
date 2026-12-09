const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');
const voucherService = require('../services/voucher.service');
const customersService = require('../services/customers.service');
const suppliersService = require('../services/suppliers.service');
const employeesService = require('../services/employees.service');
const treasuryService = require('../services/treasury.service');
const inventoryService = require('../services/inventory.service');
const { eventBus } = require('../services/eventBus');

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
    if (!name || !unit) {
      return error(res, 'name and unit are required', 400);
    }
    const payload = {
      id: `con-mat-${Date.now()}`,
      name,
      sku: sku || '',
      unit,
      unitPrice: Number(unitPrice) || 0,
      stockQty: Number(stockQty) || 0,
      projectId: projectId || null,
      boqItemId: boqItemId || null,
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/materials`, tenantId, payload);
    // Register as inventory product
    try {
      await inventoryService.create({
        name,
        sku: sku || `MAT-${Date.now()}`,
        categoryId: 'contracting_material',
        buyPrice: Number(unitPrice) || 0,
        sellPrice: Number(unitPrice) || 0,
        stockQty: Number(stockQty) || 0,
        hasSerial: false,
        tenantId,
        source: 'contracting',
        sourceId: payload.id
      });
    } catch (_) {}
    success(res, result, 'Material created', 201);
  } catch (err) {
    logger.error('contracting.createMaterial error:', err.message);
    error(res, 'Failed to create material', 500);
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

async function createSupplier(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { name, contactPerson, phone, email, trade, taxId, address } = req.body;
    if (!name || !phone) {
      return error(res, 'name and phone are required', 400);
    }
    const payload = {
      id: `con-supp-${Date.now()}`,
      name,
      contactPerson: contactPerson || '',
      phone,
      email: email || '',
      trade: trade || '',
      taxId: taxId || '',
      address: address || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/suppliers`, tenantId, payload);
    // Also register in shared suppliers
    try {
      await suppliersService.create({
        name,
        contactPerson: contactPerson || '',
        phone,
        email: email || '',
        address: address || '',
        taxId: taxId || '',
        category: trade || 'subcontractor',
        tenantId
      });
    } catch (_) {}
    success(res, result, 'Supplier created', 201);
  } catch (err) {
    logger.error('contracting.createSupplier error:', err.message);
    error(res, 'Failed to create supplier', 500);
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
    if (!type || amount === undefined || amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      return error(res, 'type and amount are required', 400);
    }
    if (projectId) {
      const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
      if (!project) return error(res, 'Project not found', 404);
    }
    if (stageId) {
      const stage = await fileStore.get(STORE + '/stages', tenantId, stageId);
      if (!stage || !projectId || stage.projectId !== projectId) return error(res, 'Stage not found for this project', 404);
    }    if (supplierId) {
      // Contracting owns its supplier records in this tenant-scoped store.
      // Do not resolve a contracting ID against the separate supplier service.
      const supplier = await fileStore.get('contracting/suppliers', tenantId, supplierId);
      if (!supplier) return error(res, 'Supplier not found', 404);
    }
    const payload = {
      id: `con-exp-${Date.now()}`,
      projectId: projectId || null,
      stageId: stageId || null,
      supplierId: supplierId || null,
      type,
      amount: Number(amount),
      description: description || '',
      date: date || _now(),
      receiptRef: receiptRef || '',
      status: 'approved',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/expenses`, tenantId, payload);
    // Accounting voucher (idempotent via sourceRef)
    try {
      const partyName = supplierId ? `Supplier:${supplierId}` : 'Vendor';
      await voucherService.create({
        type: 'payment',
        partyName,
        partyType: 'supplier',
        method: 'bank',
        date: _now(),
        user: req.user ? req.user.id : 'system',
        amount: Number(amount),
        desc: `Contracting expense: ${description || type}`,
        refId: result.id,
        refType: 'contracting_expense',
        sourceRef: `contracting_expense:${result.id}`,
        tenantId
      });
    } catch (_) {}
    // Treasury entry
    try {
      await treasuryService.create({
        type: 'out',
        amount: Number(amount),
        method: 'bank',
        description: `Contracting expense: ${type}`,
        reference: result.id,
        date: _now(),
        tenantId
      });
    } catch (_) {}
    // Update project/stage actual cost
    if (projectId) {
      const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
      if (project) {
        await fileStore.update(`${STORE}/projects`, tenantId, projectId, {
          actualCost: (Number(project.actualCost) || 0) + Number(amount),
          updatedAt: _now()
        });
      }
    }
    if (stageId) {
      const stage = await fileStore.get(`${STORE}/stages`, tenantId, stageId);
      if (stage) {
        await fileStore.update(`${STORE}/stages`, tenantId, stageId, {
          actualCost: (Number(stage.actualCost) || 0) + Number(amount),
          updatedAt: _now()
        });
      }
    }
    try { eventBus.publish('contracting.expense.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Expense created', 201);
  } catch (err) {
    logger.error('contracting.createExpense error:', err.message);
    error(res, 'Failed to create expense', 500);
  }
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
    if (amount === undefined || amount === null || !Number.isFinite(Number(amount)) || Number(amount) <= 0 || !type || !method) {
      return error(res, 'amount, type, and method are required', 400);
    }
    if (!PAYMENT_TYPES.includes(type)) {
      return error(res, `Invalid payment type. Must be one of: ${PAYMENT_TYPES.join(', ')}`, 400);
    }
    if (projectId) {
      const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
      if (!project) return error(res, 'Project not found', 404);
    }
    if (customerId) {
      try {
        const customer = await customersService.getById(customerId);
        if (!customer) return error(res, 'Customer not found', 404);
      } catch (_) {
        return error(res, 'Customer not found', 404);
      }
    }    const payload = {
      id: `con-pay-${Date.now()}`,
      projectId: projectId || null,
      customerId: customerId || null,
      amount: Number(amount),
      type,
      method,
      status: 'paid',
      description: description || '',
      reference: reference || '',
      invoiceNumber: invoiceNumber || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/payments`, tenantId, payload);
    // Accounting voucher (idempotent via sourceRef)
    try {
      const partyName = customerId ? `Customer:${customerId}` : 'Client';
      await voucherService.create({
        type: type === 'refund' ? 'payment' : 'receipt',
        partyName,
        partyType: 'customer',
        method,
        date: _now(),
        user: req.user ? req.user.id : 'system',
        amount: Number(amount),
        desc: `Contracting ${type}: ${description || reference || ''}`,
        refId: result.id,
        refType: 'contracting_payment',
        sourceRef: `contracting_payment:${result.id}`,
        tenantId
      });
    } catch (_) {}
    // Treasury entry
    try {
      await treasuryService.create({
        type: type === 'refund' ? 'out' : 'in',
        amount: Number(amount),
        method,
        description: `Contracting ${type}`,
        reference: result.id,
        date: _now(),
        tenantId
      });
    } catch (_) {}
    // Update project invoiced/received amounts
    if (projectId) {
      const project = await fileStore.get(`${STORE}/projects`, tenantId, projectId);
      if (project) {
        const updates = { updatedAt: _now() };
        if (type === 'advance' || type === 'progress' || type === 'final') {
          updates.invoicedAmount = (Number(project.invoicedAmount) || 0) + Number(amount);
        }
        if (type !== 'refund') {
          updates.receivedAmount = (Number(project.receivedAmount) || 0) + Number(amount);
        }
        await fileStore.update(`${STORE}/projects`, tenantId, projectId, updates);
      }
    }
    try { eventBus.publish('contracting.payment.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Payment recorded', 201);
  } catch (err) {
    logger.error('contracting.createPayment error:', err.message);
    error(res, 'Failed to record payment', 500);
  }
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
    const revenue = payments
      .filter(p => p.type !== 'refund')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalExpense = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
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
  listMaterials, createMaterial,
  listSuppliers, createSupplier,
  listStages, createStage,
  listExpenses, createExpense,
  listPayments, createPayment,
  stats
};
