const router = require('express').Router();
const ctrl = require('../controllers/carRental.controller');
const asyncHandler = require('../utils/asyncHandler');
const { requirePermission } = require('../middleware/authorize');

// Vehicles
router.get('/vehicles', requirePermission('car_rental.vehicles.view'), asyncHandler(ctrl.listVehicles));
router.post('/vehicles', requirePermission('car_rental.vehicles.create'), asyncHandler(ctrl.createVehicle));
router.put('/vehicles/:id', requirePermission('car_rental.vehicles.edit'), asyncHandler(ctrl.updateVehicle));
router.delete('/vehicles/:id', requirePermission('car_rental.vehicles.delete'), asyncHandler(ctrl.deleteVehicle));

// Reservations
router.get('/reservations', requirePermission('car_rental.reservations.view'), asyncHandler(ctrl.listReservations));
router.post('/reservations', requirePermission('car_rental.reservations.create'), asyncHandler(ctrl.createReservation));
router.put('/reservations/:id', requirePermission('car_rental.reservations.edit'), asyncHandler(ctrl.updateReservation));

// Contracts
router.get('/contracts', requirePermission('car_rental.contracts.view'), asyncHandler(ctrl.listContracts));
router.post('/contracts', requirePermission('car_rental.contracts.create'), asyncHandler(ctrl.createContract));

// Customers
router.get('/customers', requirePermission('car_rental.customers.view'), asyncHandler(ctrl.listCustomers));
router.post('/customers', requirePermission('car_rental.customers.create'), asyncHandler(ctrl.createCustomer));

// Payments
router.get('/payments', requirePermission('car_rental.payments.view'), asyncHandler(ctrl.listPayments));
router.post('/payments', requirePermission('car_rental.payments.create'), asyncHandler(ctrl.createPayment));

// Stats
router.get('/stats', requirePermission('car_rental.reports.view'), asyncHandler(ctrl.stats));

module.exports = router;
