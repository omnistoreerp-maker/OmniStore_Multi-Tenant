'use strict';

const fileStore = require('../utils/fileStore');

const SERVICE_STORE = 'car_rental/services';

function _trustedServicePrice(tenantId, serviceId) {
  if (!tenantId) throw new Error('tenant context required for service pricing');
  if (!serviceId) throw new Error('service id required');

  const service = fileStore.get(SERVICE_STORE, tenantId, String(serviceId));
  if (!service || service.active === false || service.enabled === false) {
    throw new Error('unknown or inactive service: ' + serviceId);
  }

  const rawPrice = service.unitPrice !== undefined
    ? service.unitPrice
    : (service.price !== undefined ? service.price : service.amount);
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price < 0) {
    throw new Error('invalid trusted price for service: ' + serviceId);
  }
  return price;
}

function quote(vehicle, rate, from, to, services, tenantId) {
  if (!vehicle) throw new Error('vehicle not found');

  const fromD = new Date(from);
  const toD = new Date(to);
  if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) throw new Error('invalid date range');

  const msPerDay = 1000 * 60 * 60 * 24;
  const days = Math.ceil((toD - fromD) / msPerDay);
  if (days < 1) throw new Error('rental must be at least 1 day');

  const baseRate = Number((rate && rate.baseRate) || vehicle.dailyRate || 0);
  if (!Number.isFinite(baseRate) || baseRate < 0) throw new Error('invalid vehicle rate');
  const currency = (rate && rate.currency) || 'SAR';

  let dailyRate = baseRate;
  const dateBasedRates = (rate && rate.dateBasedRates) || (rate && rate.periodRates) || [];
  for (let i = 0; i < dateBasedRates.length; i++) {
    const dbr = dateBasedRates[i];
    const dbrFrom = new Date(dbr.from || dbr.startDate);
    const dbrTo = new Date(dbr.to || dbr.endDate);
    const candidate = Number(dbr.rate !== undefined ? dbr.rate : dbr.dailyRate);
    if (!isNaN(dbrFrom.getTime()) && !isNaN(dbrTo.getTime()) &&
        Number.isFinite(candidate) && candidate >= 0 &&
        fromD >= dbrFrom && toD <= dbrTo) {
      dailyRate = candidate;
      break;
    }
  }

  const resolvedServices = (services || []).map(function(input) {
    const serviceId = typeof input === 'string'
      ? input
      : (input && (input.serviceId || input.id));
    const quantity = input && typeof input === 'object' && input.quantity !== undefined
      ? Number(input.quantity)
      : 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      throw new Error('invalid service quantity: ' + serviceId);
    }

    const unitPrice = _trustedServicePrice(tenantId, serviceId);
    return {
      serviceId: String(serviceId),
      quantity: quantity,
      unitPrice: unitPrice,
      lineTotal: unitPrice * quantity
    };
  });

  const serviceCost = resolvedServices.reduce(function(sum, service) {
    return sum + service.lineTotal;
  }, 0);

  const rentalCost = dailyRate * days;
  const total = rentalCost + serviceCost;
  const deposit = Number(vehicle.depositAmount || 0);
  if (!Number.isFinite(deposit) || deposit < 0) throw new Error('invalid vehicle deposit');

  return {
    vehicleId: vehicle.id,
    currency: currency,
    days: days,
    dailyRate: dailyRate,
    rentalCost: rentalCost,
    services: resolvedServices,
    serviceCost: serviceCost,
    deposit: deposit,
    total: total,
    breakdown: {
      baseRate: baseRate,
      dateBasedRateApplied: dailyRate !== baseRate,
      days: days,
      rentalCost: rentalCost,
      serviceCost: serviceCost,
      total: total
    }
  };
}

module.exports = { quote };
