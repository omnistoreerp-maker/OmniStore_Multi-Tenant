const router = require('express').Router();
const ctrl = require('../controllers/carRental.controller');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');

// Vehicles
router.get('/vehicles', requirePermission('car_rental.vehicles.view'), asyncHandler(ctrl.listVehicles));
router.post('/vehicles', requirePermission('car_rental.vehicles.create'), asyncHandler(ctrl.createVehicle));
router.get('/vehicles/:id', requirePermission('car_rental.vehicles.view'), asyncHandler(ctrl.getVehicle));
router.put('/vehicles/:id', requirePermission('car_rental.vehicles.edit'), asyncHandler(ctrl.updateVehicle));
router.delete('/vehicles/:id', requirePermission('car_rental.vehicles.delete'), asyncHandler(ctrl.deleteVehicle));

// Reservations
router.get('/reservations', requirePermission('car_rental.reservations.view'), asyncHandler(ctrl.listReservations));
router.post('/reservations', requirePermission('car_rental.reservations.create'), asyncHandler(ctrl.createReservation));
router.post('/reservations/:id/confirm', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.confirmReservation));
router.put('/reservations/:id', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.updateReservation));
router.post('/reservations/:id/cancel', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.cancelReservation));

// Contracts
router.get('/contracts', requirePermission('car_rental.contracts.view'), asyncHandler(ctrl.listContracts));
router.post('/contracts', requirePermission('car_rental.contracts.create'), asyncHandler(ctrl.createContract));

// Customers
router.get('/customers', requirePermission('car_rental.customers.view'), asyncHandler(ctrl.listCustomers));
router.post('/customers', requirePermission('car_rental.customers.create'), asyncHandler(ctrl.createCustomer));

// Payments
router.get('/payments', requirePermission('car_rental.payments.view'), asyncHandler(ctrl.listPayments));
router.post('/payments', requirePermission('car_rental.payments.create'), asyncHandler(ctrl.createPayment));

// Deposits
router.get('/deposits', requirePermission('car_rental.payments.view'), asyncHandler(ctrl.listDeposits));
router.post('/deposits/refund', requirePermission('car_rental.payments.create'), asyncHandler(ctrl.refundDeposit));

// Maintenance
router.get('/maintenance', requirePermission('car_rental.vehicles.view'), asyncHandler(ctrl.listMaintenance));
router.post('/maintenance', requirePermission('car_rental.vehicles.edit'), asyncHandler(ctrl.createMaintenance));

// Expenses
router.get('/expenses', requirePermission('car_rental.expenses.view'), asyncHandler(ctrl.listExpenses));
router.post('/expenses', requirePermission('car_rental.expenses.create'), asyncHandler(ctrl.createExpense));

// Stats
router.get('/stats', requirePermission('car_rental.reports.view'), asyncHandler(ctrl.stats));

module.exports = router;
