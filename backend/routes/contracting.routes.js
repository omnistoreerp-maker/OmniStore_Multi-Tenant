const router = require('express').Router();
const ctrl = require('../controllers/contracting.controller');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');

// Projects
router.get('/projects', requirePermission('contracting.projects.view'), asyncHandler(ctrl.listProjects));
router.post('/projects', requirePermission('contracting.projects.create'), asyncHandler(ctrl.createProject));
router.put('/projects/:id', requirePermission('contracting.projects.edit'), asyncHandler(ctrl.updateProject));
router.delete('/projects/:id', requirePermission('contracting.projects.delete'), asyncHandler(ctrl.deleteProject));
router.post('/projects/:id/activate', requirePermission('contracting.projects.edit'), asyncHandler(ctrl.activateProject));

// BOQ
router.get('/boq', requirePermission('contracting.boq.view'), asyncHandler(ctrl.listBoq));
router.post('/boq', requirePermission('contracting.boq.create'), asyncHandler(ctrl.createBoq));

// Work Orders
router.get('/work_orders', requirePermission('contracting.projects.view'), asyncHandler(ctrl.listWorkOrders));
router.post('/work_orders', requirePermission('contracting.projects.edit'), asyncHandler(ctrl.createWorkOrder));

// Materials
router.get('/materials', requirePermission('contracting.materials.view'), asyncHandler(ctrl.listMaterials));
router.post('/materials', requirePermission('contracting.materials.create'), asyncHandler(ctrl.createMaterial));
router.post('/materials/:id/issue', requirePermission('contracting.materials.edit'), asyncHandler(ctrl.issueMaterial));
router.post('/materials/:id/return', requirePermission('contracting.materials.edit'), asyncHandler(ctrl.returnMaterial));

// Suppliers
router.get('/suppliers', requirePermission('contracting.suppliers.view'), asyncHandler(ctrl.listSuppliers));
router.post('/suppliers', requirePermission('contracting.suppliers.create'), asyncHandler(ctrl.createSupplier));
router.post('/suppliers/:id/reconcile', requirePermission('contracting.suppliers.edit'), asyncHandler(ctrl.reconcileSupplier));

// Stages
router.get('/stages', requirePermission('contracting.stages.view'), asyncHandler(ctrl.listStages));
router.post('/stages', requirePermission('contracting.stages.create'), asyncHandler(ctrl.createStage));

// Expenses
router.get('/expenses', requirePermission('contracting.expenses.view'), asyncHandler(ctrl.listExpenses));
router.post('/expenses', requirePermission('contracting.expenses.create'), asyncHandler(ctrl.createExpense));

// Payments
router.get('/payments', requirePermission('contracting.payments.view'), asyncHandler(ctrl.listPayments));
router.post('/payments', requirePermission('contracting.payments.create'), asyncHandler(ctrl.createPayment));

router.post('/expenses/:id/reconcile', requirePermission('contracting.expenses.edit'), asyncHandler(ctrl.reconcileExpense));
router.post('/payments/:id/reconcile', requirePermission('contracting.payments.edit'), asyncHandler(ctrl.reconcilePayment));
router.get('/reports/period', requirePermission('contracting.reports.view'), asyncHandler(ctrl.periodReport));

// Stats
router.get('/stats', requirePermission('contracting.reports.view'), asyncHandler(ctrl.stats));

module.exports = router;

