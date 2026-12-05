const router = require('express').Router();
const ctrl = require('../controllers/tourism.controller');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');

// Customers
router.get('/customers', requirePermission('tourism.customers.view'), asyncHandler(ctrl.listCustomers));
router.post('/customers', requirePermission('tourism.customers.create'), asyncHandler(ctrl.createCustomer));

// Requests
router.get('/requests', requirePermission('tourism.requests.view'), asyncHandler(ctrl.listRequests));
router.post('/requests', requirePermission('tourism.requests.create'), asyncHandler(ctrl.createRequest));
router.put('/requests/:id', requirePermission('tourism.requests.edit'), asyncHandler(ctrl.updateRequest));

// Reservations
router.get('/reservations', requirePermission('tourism.reservations.view'), asyncHandler(ctrl.listReservations));
router.post('/reservations', requirePermission('tourism.reservations.create'), asyncHandler(ctrl.createReservation));

// Quotations
router.get('/quotations', requirePermission('tourism.quotations.view'), asyncHandler(ctrl.listQuotations));
router.post('/quotations', requirePermission('tourism.quotations.create'), asyncHandler(ctrl.createQuotation));

// Payments
router.get('/payments', requirePermission('tourism.payments.view'), asyncHandler(ctrl.listPayments));
router.post('/payments', requirePermission('tourism.payments.create'), asyncHandler(ctrl.createPayment));

// Stats
router.get('/stats', requirePermission('tourism.reports.view'), asyncHandler(ctrl.stats));

module.exports = router;
