const { success, error } = require('../utils/apiResponse');
const fileStore = require('../utils/fileStore');
const logger = require('../utils/logger');
const voucherService = require('../services/voucher.service');
const customersService = require('../services/customers.service');
const treasuryService = require('../services/treasury.service');
const inventoryService = require('../services/inventory.service');
const { eventBus } = require('../services/eventBus');

const STORE = 'car_rental';

const VEHICLE_STATUSES = ['available', 'rented', 'maintenance', 'off_road', 'sold'];
const RESERVATION_STATUSES = ['pending', 'confirmed', 'active', 'completed', 'cancelled', 'no_show'];
const CONTRACT_STATUSES = ['draft', 'active', 'completed', 'cancelled', 'disputed'];
const PAYMENT_TYPES = ['deposit', 'rental', 'fuel', 'damage', 'late_fee', 'refund'];

async function ensureStore() {
  return fileStore._ensureDir();
}

function _tenantId(req) {
  return req.tenantContext ? req.tenantContext.tenantId : (req.user && req.user.tenantId);
}

function _now() {
  return new Date().toISOString();
}

// ---------- Vehicles ----------

async function listVehicles(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/vehicles`, tenantId);
    success(res, { items, count: items.length }, 'Vehicles retrieved');
  } catch (err) {
    logger.error('car_rental.listVehicles error:', err.message);
    error(res, 'Failed to retrieve vehicles', 500);
  }
}

async function createVehicle(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { vin, licensePlate, make, model, year, category, dailyRate, depositAmount, color, mileage } = req.body;
    if (!vin || !licensePlate || !make || !model || !category) {
      return error(res, 'vin, licensePlate, make, model, and category are required', 400);
    }
    const existing = await fileStore.list(`${STORE}/vehicles`, tenantId);
    if (existing.some(v => v.vin === vin || v.licensePlate === licensePlate)) {
      return error(res, 'Vehicle with this VIN or license plate already exists', 409);
    }
    const payload = {
      id: `veh-${Date.now()}`,
      vin,
      licensePlate,
      make,
      model,
      year: year || new Date().getFullYear(),
      category,
      dailyRate: Number(dailyRate) || 0,
      depositAmount: Number(depositAmount) || 0,
      color: color || '',
      mileage: Number(mileage) || 0,
      status: 'available',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/vehicles`, tenantId, payload);
    // Register as inventory product
    try {
      await inventoryService.create({
        name: `${year} ${make} ${model}`,
        sku: vin,
        categoryId: 'car_rental_vehicle',
        buyPrice: 0,
        sellPrice: Number(dailyRate) || 0,
        stockQty: 1,
        hasSerial: true,
        serialNumber: vin,
        tenantId,
        source: 'car_rental',
        sourceId: payload.id
      });
    } catch (_) {}
    success(res, result, 'Vehicle created', 201);
  } catch (err) {
    logger.error('car_rental.createVehicle error:', err.message);
    error(res, 'Failed to create vehicle', 500);
  }
}

async function updateVehicle(req, res) {
  try {
    const tenantId = _tenantId(req);
    const allowedFields = [
      'make', 'model', 'year', 'category', 'dailyRate', 'depositAmount',
      'color', 'mileage', 'description'
    ];
    const changes = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) changes[field] = req.body[field];
    }
    const result = await fileStore.update(`${STORE}/vehicles`, tenantId, req.params.id, changes);
    if (result.error === 'Not found') return error(res, 'Vehicle not found', 404);
    success(res, result, 'Vehicle updated');
  } catch (err) {
    logger.error('car_rental.updateVehicle error:', err.message);
    error(res, 'Failed to update vehicle', 500);
  }
}

async function deleteVehicle(req, res) {
  try {
    const tenantId = _tenantId(req);
    const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, req.params.id);
    if (!vehicle) return error(res, 'Vehicle not found', 404);
    if (vehicle.status === 'rented') {
      return error(res, 'Cannot delete a rented vehicle', 400);
    }
    await fileStore.delete(`${STORE}/vehicles`, tenantId, req.params.id);
    success(res, null, 'Vehicle deleted');
  } catch (err) {
    logger.error('car_rental.deleteVehicle error:', err.message);
    error(res, 'Failed to delete vehicle', 500);
  }
}

async function getVehicle(req, res) {
  try {
    const tenantId = _tenantId(req);
    const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, req.params.id);
    if (!vehicle) return error(res, 'Vehicle not found', 404);
    success(res, vehicle, 'Vehicle retrieved');
  } catch (err) {
    logger.error('car_rental.getVehicle error:', err.message);
    error(res, 'Failed to retrieve vehicle', 500);
  }
}

// ---------- Reservations ----------

async function listReservations(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/reservations`, tenantId);
    success(res, { items, count: items.length }, 'Reservations retrieved');
  } catch (err) {
    logger.error('car_rental.listReservations error:', err.message);
    error(res, 'Failed to retrieve reservations', 500);
  }
}

async function createReservation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { customerId, vehicleId, pickupDate, returnDate, pickupLocation, returnLocation, dailyRate, notes } = req.body;
    if (!customerId || !vehicleId || !pickupDate || !returnDate) {
      return error(res, 'customerId, vehicleId, pickupDate, and returnDate are required', 400);
    }
    // Verify customer exists
    try {
      await customersService.getById(customerId);
    } catch (_) {
      return error(res, 'Customer not found', 404);
    }
    // Verify vehicle exists and is available
    const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, vehicleId);
    if (!vehicle) return error(res, 'Vehicle not found', 404);
    if (vehicle.status !== 'available') {
      return error(res, 'Vehicle is not available for rental', 409);
    }
    // Check date overlap with existing reservations
    const reservations = await fileStore.list(`${STORE}/reservations`, tenantId);
    const newStart = new Date(pickupDate).getTime();
    const newEnd = new Date(returnDate).getTime();
    const conflict = reservations.find(r => {
      if (r.vehicleId !== vehicleId) return false;
      if (['cancelled', 'no_show'].includes(r.status)) return false;
      const rStart = new Date(r.pickupDate).getTime();
      const rEnd = new Date(r.returnDate).getTime();
      return newStart < rEnd && newEnd > rStart;
    });
    if (conflict) {
      return error(res, 'Vehicle already reserved for the selected dates', 409);
    }
    const rate = Number(dailyRate) || Number(vehicle.dailyRate) || 0;
    const days = Math.max(1, Math.ceil((newEnd - newStart) / (1000 * 60 * 60 * 24)));
    const estimatedTotal = rate * days;
    const depositAmount = Number(vehicle.depositAmount) || 0;
    const payload = {
      id: `res-${Date.now()}`,
      customerId,
      vehicleId,
      pickupDate,
      returnDate,
      pickupLocation: pickupLocation || '',
      returnLocation: returnLocation || '',
      dailyRate: rate,
      rentalDays: days,
      estimatedTotal,
      depositAmount,
      status: 'pending',
      notes: notes || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/reservations`, tenantId, payload);
    try { eventBus.publish('car_rental.reservation.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Reservation created', 201);
  } catch (err) {
    logger.error('car_rental.createReservation error:', err.message);
    error(res, 'Failed to create reservation', 500);
  }
}

async function confirmReservation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, req.params.id);
    if (!reservation) return error(res, 'Reservation not found', 404);
    if (reservation.status !== 'pending') {
      return error(res, 'Only pending reservations can be confirmed', 400);
    }
    const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, reservation.vehicleId);
    if (!vehicle || vehicle.status !== 'available') {
      return error(res, 'Vehicle is no longer available', 409);
    }
    // Mark vehicle as rented
    await fileStore.update(`${STORE}/vehicles`, tenantId, reservation.vehicleId, { status: 'rented' });
    const updated = await fileStore.update(`${STORE}/reservations`, tenantId, req.params.id, {
      status: 'confirmed',
      updatedAt: _now()
    });
    try { eventBus.publish('car_rental.reservation.confirmed', { ...updated, tenantId, vehicleId: reservation.vehicleId }); } catch (_) {}
    success(res, updated, 'Reservation confirmed');
  } catch (err) {
    logger.error('car_rental.confirmReservation error:', err.message);
    error(res, 'Failed to confirm reservation', 500);
  }
}

async function updateReservation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const allowedFields = [
      'pickupDate', 'returnDate', 'pickupLocation', 'returnLocation',
      'dailyRate', 'notes', 'status'
    ];
    const changes = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) changes[field] = req.body[field];
    }
    const result = await fileStore.update(`${STORE}/reservations`, tenantId, req.params.id, changes);
    if (result.error === 'Not found') return error(res, 'Reservation not found', 404);
    success(res, result, 'Reservation updated');
  } catch (err) {
    logger.error('car_rental.updateReservation error:', err.message);
    error(res, 'Failed to update reservation', 500);
  }
}

async function cancelReservation(req, res) {
  try {
    const tenantId = _tenantId(req);
    const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, req.params.id);
    if (!reservation) return error(res, 'Reservation not found', 404);
    if (!['pending', 'confirmed'].includes(reservation.status)) {
      return error(res, 'Reservation cannot be cancelled in current status', 400);
    }
    // Release vehicle if confirmed
    if (reservation.status === 'confirmed') {
      const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, reservation.vehicleId);
      if (vehicle && vehicle.status === 'rented') {
        await fileStore.update(`${STORE}/vehicles`, tenantId, reservation.vehicleId, { status: 'available' });
      }
    }
    const updated = await fileStore.update(`${STORE}/reservations`, tenantId, req.params.id, {
      status: 'cancelled',
      updatedAt: _now()
    });
    try { eventBus.publish('car_rental.reservation.cancelled', { ...updated, tenantId }); } catch (_) {}
    success(res, updated, 'Reservation cancelled');
  } catch (err) {
    logger.error('car_rental.cancelReservation error:', err.message);
    error(res, 'Failed to cancel reservation', 500);
  }
}

// ---------- Contracts ----------

async function listContracts(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/contracts`, tenantId);
    success(res, { items, count: items.length }, 'Contracts retrieved');
  } catch (err) {
    logger.error('car_rental.listContracts error:', err.message);
    error(res, 'Failed to retrieve contracts', 500);
  }
}

async function createContract(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { reservationId, customerId, vehicleId, startDate, endDate, totalAmount, depositAmount, terms } = req.body;
    if (!reservationId || !customerId || !vehicleId || !startDate || !endDate) {
      return error(res, 'reservationId, customerId, vehicleId, startDate, and endDate are required', 400);
    }
    // Verify reservation exists and is confirmed
    const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, reservationId);
    if (!reservation) return error(res, 'Reservation not found', 404);
    if (reservation.status !== 'confirmed') {
      return error(res, 'Only confirmed reservations can generate contracts', 400);
    }
    const payload = {
      id: `ctr-${Date.now()}`,
      reservationId,
      customerId,
      vehicleId,
      startDate,
      endDate,
      totalAmount: Number(totalAmount) || 0,
      depositAmount: Number(depositAmount) || 0,
      terms: terms || '',
      status: 'active',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/contracts`, tenantId, payload);
    // Update reservation status to active
    await fileStore.update(`${STORE}/reservations`, tenantId, reservationId, { status: 'active', updatedAt: _now() });
    success(res, result, 'Contract created', 201);
  } catch (err) {
    logger.error('car_rental.createContract error:', err.message);
    error(res, 'Failed to create contract', 500);
  }
}

// ---------- Customers ----------

async function listCustomers(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/customers`, tenantId);
    success(res, { items, count: items.length }, 'Customers retrieved');
  } catch (err) {
    logger.error('car_rental.listCustomers error:', err.message);
    error(res, 'Failed to retrieve customers', 500);
  }
}

async function createCustomer(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { name, email, phone, driverLicense, idNumber, address } = req.body;
    if (!name || !phone || !driverLicense) {
      return error(res, 'name, phone, and driverLicense are required', 400);
    }
    // Check for existing customer with same driver license
    const existing = await fileStore.list(`${STORE}/customers`, tenantId);
    if (existing.some(c => c.driverLicense === driverLicense)) {
      return error(res, 'Customer with this driver license already exists', 409);
    }
    const payload = {
      id: `cust-${Date.now()}`,
      name,
      email: email || '',
      phone,
      driverLicense,
      idNumber: idNumber || '',
      address: address || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/customers`, tenantId, payload);
    success(res, result, 'Customer created', 201);
  } catch (err) {
    logger.error('car_rental.createCustomer error:', err.message);
    error(res, 'Failed to create customer', 500);
  }
}

// ---------- Payments ----------

async function listPayments(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/payments`, tenantId);
    success(res, { items, count: items.length }, 'Payments retrieved');
  } catch (err) {
    logger.error('car_rental.listPayments error:', err.message);
    error(res, 'Failed to retrieve payments', 500);
  }
}

async function createPayment(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { contractId, reservationId, customerId, amount, type, method, description, reference } = req.body;
    if (!amount || !type || !method) {
      return error(res, 'amount, type, and method are required', 400);
    }
    if (!PAYMENT_TYPES.includes(type)) {
      return error(res, `Invalid payment type. Must be one of: ${PAYMENT_TYPES.join(', ')}`, 400);
    }
    // Verify contract or reservation exists
    if (contractId) {
      const contract = await fileStore.get(`${STORE}/contracts`, tenantId, contractId);
      if (!contract) return error(res, 'Contract not found', 404);
    }
    if (reservationId) {
      const reservation = await fileStore.get(`${STORE}/reservations`, tenantId, reservationId);
      if (!reservation) return error(res, 'Reservation not found', 404);
    }
    const payload = {
      id: `pay-${Date.now()}`,
      contractId: contractId || null,
      reservationId: reservationId || null,
      customerId: customerId || null,
      amount: Number(amount),
      type,
      method,
      status: 'paid',
      description: description || '',
      reference: reference || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/payments`, tenantId, payload);
    // Create accounting voucher (idempotent via sourceRef)
    try {
      const partyName = customerId ? `Customer:${customerId}` : 'Walk-in Customer';
      await voucherService.create({
        type: type === 'deposit' ? 'receipt' : type === 'refund' ? 'payment' : 'receipt',
        partyName,
        partyType: 'customer',
        method,
        date: _now(),
        user: req.user ? req.user.id : 'system',
        amount: Number(amount),
        desc: `Car rental ${type}: ${description || reference || ''}`,
        refId: result.id,
        refType: 'car_rental_payment',
        sourceRef: `car_rental_payment:${result.id}`,
        tenantId
      });
    } catch (_) {}
    // Record in treasury for cash/bank tracking
    try {
      await treasuryService.create({
        type: type === 'refund' ? 'out' : 'in',
        amount: Number(amount),
        method,
        description: `Car rental ${type}`,
        reference: result.id,
        date: _now(),
        tenantId
      });
    } catch (_) {}
    try { eventBus.publish('car_rental.payment.created', { ...result, tenantId }); } catch (_) {}
    success(res, result, 'Payment recorded', 201);
  } catch (err) {
    logger.error('car_rental.createPayment error:', err.message);
    error(res, 'Failed to record payment', 500);
  }
}

// ---------- Deposits ----------

async function listDeposits(req, res) {
  try {
    const tenantId = _tenantId(req);
    const deposits = await fileStore.list(`${STORE}/payments`, tenantId);
    const filtered = deposits.filter(p => p.type === 'deposit');
    success(res, { items: filtered, count: filtered.length }, 'Deposits retrieved');
  } catch (err) {
    logger.error('car_rental.listDeposits error:', err.message);
    error(res, 'Failed to retrieve deposits', 500);
  }
}

async function refundDeposit(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { contractId, amount, method, description } = req.body;
    if (!contractId || !amount) {
      return error(res, 'contractId and amount are required', 400);
    }
    const contract = await fileStore.get(`${STORE}/contracts`, tenantId, contractId);
    if (!contract) return error(res, 'Contract not found', 404);
    const payload = {
      id: `dep-ref-${Date.now()}`,
      contractId,
      amount: Number(amount),
      type: 'refund',
      method,
      status: 'paid',
      description: description || 'Security deposit refund',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/payments`, tenantId, payload);
    // Accounting voucher for refund (idempotent via sourceRef)
    try {
      await voucherService.create({
        type: 'payment',
        partyName: `Customer:${contract.customerId}`,
        partyType: 'customer',
        method,
        date: _now(),
        user: req.user ? req.user.id : 'system',
        amount: Number(amount),
        desc: `Security deposit refund: Contract ${contractId}`,
        refId: result.id,
        refType: 'car_rental_deposit_refund',
        sourceRef: `car_rental_deposit_refund:${result.id}`,
        tenantId
      });
    } catch (_) {}
    success(res, result, 'Deposit refunded', 201);
  } catch (err) {
    logger.error('car_rental.refundDeposit error:', err.message);
    error(res, 'Failed to refund deposit', 500);
  }
}

// ---------- Maintenance ----------

async function listMaintenance(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/maintenance`, tenantId);
    success(res, { items, count: items.length }, 'Maintenance records retrieved');
  } catch (err) {
    logger.error('car_rental.listMaintenance error:', err.message);
    error(res, 'Failed to retrieve maintenance records', 500);
  }
}

async function createMaintenance(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { vehicleId, type, description, cost, scheduledDate, completedDate, notes } = req.body;
    if (!vehicleId || !type || !description) {
      return error(res, 'vehicleId, type, and description are required', 400);
    }
    const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, vehicleId);
    if (!vehicle) return error(res, 'Vehicle not found', 404);
    const payload = {
      id: `maint-${Date.now()}`,
      vehicleId,
      type,
      description,
      cost: Number(cost) || 0,
      scheduledDate: scheduledDate || null,
      completedDate: completedDate || null,
      status: completedDate ? 'completed' : 'scheduled',
      notes: notes || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/maintenance`, tenantId, payload);
    if (payload.status === 'completed') {
      await fileStore.update(`${STORE}/vehicles`, tenantId, vehicleId, { status: 'available' });
    } else {
      await fileStore.update(`${STORE}/vehicles`, tenantId, vehicleId, { status: 'maintenance' });
    }
    success(res, result, 'Maintenance record created', 201);
  } catch (err) {
    logger.error('car_rental.createMaintenance error:', err.message);
    error(res, 'Failed to create maintenance record', 500);
  }
}

// ---------- Expenses ----------

async function listExpenses(req, res) {
  try {
    const tenantId = _tenantId(req);
    const items = await fileStore.list(`${STORE}/expenses`, tenantId);
    success(res, { items, count: items.length }, 'Expenses retrieved');
  } catch (err) {
    logger.error('car_rental.listExpenses error:', err.message);
    error(res, 'Failed to retrieve expenses', 500);
  }
}

async function createExpense(req, res) {
  try {
    const tenantId = _tenantId(req);
    const { vehicleId, type, amount, description, date, receiptRef } = req.body;
    if (!vehicleId || !type || !amount) {
      return error(res, 'vehicleId, type, and amount are required', 400);
    }
    const vehicle = await fileStore.get(`${STORE}/vehicles`, tenantId, vehicleId);
    if (!vehicle) return error(res, 'Vehicle not found', 404);
    const payload = {
      id: `exp-${Date.now()}`,
      vehicleId,
      type,
      amount: Number(amount),
      description: description || '',
      date: date || _now(),
      receiptRef: receiptRef || '',
      tenantId,
      createdAt: _now(),
      updatedAt: _now()
    };
    const result = await fileStore.write(`${STORE}/expenses`, tenantId, payload);
    success(res, result, 'Expense recorded', 201);
  } catch (err) {
    logger.error('car_rental.createExpense error:', err.message);
    error(res, 'Failed to record expense', 500);
  }
}

// ---------- Stats ----------

async function stats(req, res) {
  try {
    const tenantId = _tenantId(req);
    const [vehicles, reservations, contracts, payments, expenses, maintenance] = await Promise.all([
      fileStore.list(`${STORE}/vehicles`, tenantId),
      fileStore.list(`${STORE}/reservations`, tenantId),
      fileStore.list(`${STORE}/contracts`, tenantId),
      fileStore.list(`${STORE}/payments`, tenantId),
      fileStore.list(`${STORE}/expenses`, tenantId),
      fileStore.list(`${STORE}/maintenance`, tenantId)
    ]);
    const revenue = payments
      .filter(p => p.type !== 'refund')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const refunds = payments
      .filter(p => p.type === 'refund')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalExpense = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const byStatus = {};
    vehicles.forEach(v => { byStatus[v.status] = (byStatus[v.status] || 0) + 1; });
    const resByStatus = {};
    reservations.forEach(r => { resByStatus[r.status] = (resByStatus[r.status] || 0) + 1; });
    success(res, {
      fleet: {
        total: vehicles.length,
        available: byStatus.available || 0,
        rented: byStatus.rented || 0,
        maintenance: byStatus.maintenance || 0,
        off_road: byStatus.off_road || 0,
        sold: byStatus.sold || 0
      },
      reservations: {
        total: reservations.length,
        byStatus: resByStatus
      },
      contracts: {
        total: contracts.length,
        active: contracts.filter(c => c.status === 'active').length,
        completed: contracts.filter(c => c.status === 'completed').length
      },
      financial: {
        revenue: Math.round(revenue * 100) / 100,
        refunds: Math.round(refunds * 100) / 100,
        netRevenue: Math.round((revenue - refunds) * 100) / 100,
        totalExpense: Math.round(totalExpense * 100) / 100
      },
      scope: 'tenant'
    }, 'Car rental stats retrieved');
  } catch (err) {
    logger.error('car_rental.stats error:', err.message);
    error(res, 'Failed to retrieve stats', 500);
  }
}

module.exports = {
  listVehicles, createVehicle, updateVehicle, deleteVehicle, getVehicle,
  listReservations, createReservation, confirmReservation, updateReservation, cancelReservation,
  listContracts, createContract,
  listCustomers, createCustomer,
  listPayments, createPayment,
  listDeposits, refundDeposit,
  listMaintenance, createMaintenance,
  listExpenses, createExpense,
  stats
};
