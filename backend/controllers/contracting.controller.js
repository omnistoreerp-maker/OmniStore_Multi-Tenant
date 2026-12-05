const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');

const STORE = 'contracting';

async function listProjects(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/projects`, tenantId);
    success(res, { items, count: items.length }, 'Projects retrieved');
  } catch (err) {
    logger.error('contracting.listProjects error:', err.message);
    error(res, 'Failed to retrieve projects', 500);
  }
}

async function createProject(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'planning' };
    const result = await fileStore.write(`${STORE}/projects`, tenantId, payload);
    success(res, result, 'Project created', 201);
  } catch (err) {
    logger.error('contracting.createProject error:', err.message);
    error(res, 'Failed to create project', 500);
  }
}

async function updateProject(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const result = await fileStore.update(`${STORE}/projects`, tenantId, req.params.id, req.body);
    if (result.error === 'Not found') return error(res, 'Project not found', 404);
    success(res, result, 'Project updated');
  } catch (err) {
    logger.error('contracting.updateProject error:', err.message);
    error(res, 'Failed to update project', 500);
  }
}

async function deleteProject(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    await fileStore.delete(`${STORE}/projects`, tenantId, req.params.id);
    success(res, null, 'Project deleted');
  } catch (err) {
    logger.error('contracting.deleteProject error:', err.message);
    error(res, 'Failed to delete project', 500);
  }
}

async function listBoq(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/boq`, tenantId);
    success(res, { items, count: items.length }, 'BOQ items retrieved');
  } catch (err) {
    logger.error('contracting.listBoq error:', err.message);
    error(res, 'Failed to retrieve BOQ', 500);
  }
}

async function createBoq(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString() };
    const result = await fileStore.write(`${STORE}/boq`, tenantId, payload);
    success(res, result, 'BOQ item created', 201);
  } catch (err) {
    logger.error('contracting.createBoq error:', err.message);
    error(res, 'Failed to create BOQ item', 500);
  }
}

async function listMaterials(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/materials`, tenantId);
    success(res, { items, count: items.length }, 'Materials retrieved');
  } catch (err) {
    logger.error('contracting.listMaterials error:', err.message);
    error(res, 'Failed to retrieve materials', 500);
  }
}

async function createMaterial(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString() };
    const result = await fileStore.write(`${STORE}/materials`, tenantId, payload);
    success(res, result, 'Material created', 201);
  } catch (err) {
    logger.error('contracting.createMaterial error:', err.message);
    error(res, 'Failed to create material', 500);
  }
}

async function listSuppliers(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/suppliers`, tenantId);
    success(res, { items, count: items.length }, 'Suppliers retrieved');
  } catch (err) {
    logger.error('contracting.listSuppliers error:', err.message);
    error(res, 'Failed to retrieve suppliers', 500);
  }
}

async function createSupplier(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString() };
    const result = await fileStore.write(`${STORE}/suppliers`, tenantId, payload);
    success(res, result, 'Supplier created', 201);
  } catch (err) {
    logger.error('contracting.createSupplier error:', err.message);
    error(res, 'Failed to create supplier', 500);
  }
}

async function listStages(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/stages`, tenantId);
    success(res, { items, count: items.length }, 'Stages retrieved');
  } catch (err) {
    logger.error('contracting.listStages error:', err.message);
    error(res, 'Failed to retrieve stages', 500);
  }
}

async function createStage(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'pending' };
    const result = await fileStore.write(`${STORE}/stages`, tenantId, payload);
    success(res, result, 'Stage created', 201);
  } catch (err) {
    logger.error('contracting.createStage error:', err.message);
    error(res, 'Failed to create stage', 500);
  }
}

async function listExpenses(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/expenses`, tenantId);
    success(res, { items, count: items.length }, 'Expenses retrieved');
  } catch (err) {
    logger.error('contracting.listExpenses error:', err.message);
    error(res, 'Failed to retrieve expenses', 500);
  }
}

async function createExpense(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'approved' };
    const result = await fileStore.write(`${STORE}/expenses`, tenantId, payload);
    success(res, result, 'Expense created', 201);
  } catch (err) {
    logger.error('contracting.createExpense error:', err.message);
    error(res, 'Failed to create expense', 500);
  }
}

async function listPayments(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const items = await fileStore.list(`${STORE}/payments`, tenantId);
    success(res, { items, count: items.length }, 'Payments retrieved');
  } catch (err) {
    logger.error('contracting.listPayments error:', err.message);
    error(res, 'Failed to retrieve payments', 500);
  }
}

async function createPayment(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const payload = { ...req.body, tenantId, createdAt: new Date().toISOString(), status: 'paid' };
    const result = await fileStore.write(`${STORE}/payments`, tenantId, payload);
    success(res, result, 'Payment created', 201);
  } catch (err) {
    logger.error('contracting.createPayment error:', err.message);
    error(res, 'Failed to create payment', 500);
  }
}

async function stats(req, res) {
  try {
    const tenantId = req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
    const [projects, boq, materials, expenses, payments] = await Promise.all([
      fileStore.list(`${STORE}/projects`, tenantId),
      fileStore.list(`${STORE}/boq`, tenantId),
      fileStore.list(`${STORE}/materials`, tenantId),
      fileStore.list(`${STORE}/expenses`, tenantId),
      fileStore.list(`${STORE}/payments`, tenantId)
    ]);
    const revenue = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const activeProjects = projects.filter(p => p.status === 'active').length;
    success(res, {
      projects: projects.length,
      activeProjects,
      boqItems: boq.length,
      materials: materials.length,
      expenses: expenses.length,
      revenue,
      scope: 'tenant'
    }, 'Contracting stats retrieved');
  } catch (err) {
    logger.error('contracting.stats error:', err.message);
    error(res, 'Failed to retrieve stats', 500);
  }
}

module.exports = {
  listProjects, createProject, updateProject, deleteProject,
  listBoq, createBoq,
  listMaterials, createMaterial,
  listSuppliers, createSupplier,
  listStages, createStage,
  listExpenses, createExpense,
  listPayments, createPayment,
  stats
};
