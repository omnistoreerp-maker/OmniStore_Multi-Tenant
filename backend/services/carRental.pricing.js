'use strict';

const fileStore = require('../utils/fileStore');

const SERVICE_PRICE_STORE = 'car_rental/service_prices';

function _trustedServicePrice(serviceId, tenantId) {
  if (!tenantId) throw new Error('tenant context required for service pricing');
  const id = String(serviceId || '').trim();
  if (!id) throw new Error('serviceId is required');

  const items = fileStore.list(SERVICE_PRICE_STORE, tenantId);
  const match = items.find(function(service) {
    return String(service.serviceId || service.id) === id &&
      service.active !== false &&
      service.enabled !== false;
  });

  if (!match) return null;

  const rawPrice = match.unitPrice !== undefined ? match.unitPrice : match.price;
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price < 0) return null;
  return price;
}

function quote(vehicle, rate, from, to, services, tenantId) {
  if (!vehicle) throw new Error('vehicle not found');
  if (!tenantId) throw new Error('tenant context required for pricing');

  const fromD = new Date(from);
  const toD = new Date(to);
  if (isNaN(fromD.getTime()) || isNaN(toD.getTime()) || fromD >= toD) {
    throw new Error('invalid date range');
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const days = Math.ceil((toD - fromD) / msPerDay);
  if (days < 1) throw new Error('rental must be at least 1 day');

  const baseRate = Number((rate && rate.baseRate) || vehicle.dailyRate || 0);
  if (!Number.isFinite(baseRate) || baseRate < 0) throw new Error('invalid vehicle rate');
  const currency = (rate && rate.currency) || 'SAR';

  let dailyRate = baseRate;
  const dateBasedRates = (rate && rate.dateBasedRates) || [];
  for (let i = 0; i < dateBasedRates.length; i++) {
    const period = dateBasedRates[i];
    const periodFrom = new Date(period.from || period.startDate);
    const periodTo = new Date(period.to || period.endDate);
    const candidate = Number(period.rate !== undefined ? period.rate : period.dailyRate);
    if (!isNaN(periodFrom.getTime()) && !isNaN(periodTo.getTime()) &&
        Number.isFinite(candidate) && candidate >= 0 &&
        fromD >= periodFrom && toD <= periodTo) {
      dailyRate = candidate;
      break;
    }
  }

  const resolvedServices = (services || []).map(function(input) {
    const serviceId = typeof input === 'string'
      ? input
      : (input && (input.serviceId || input.id));
    if (!serviceId) throw new Error('service without serviceId');

    const rawQuantity = input && typeof input === 'object' && input.quantity !== undefined
      ? Number(input.quantity)
      : 1;
    if (!Number.isInteger(rawQuantity) || rawQuantity < 1 || rawQuantity > 100) {
      throw new Error('invalid service quantity: ' + serviceId);
    }

    const unitPrice = _trustedServicePrice(serviceId, tenantId);
    if (unitPrice === null) throw new Error('unknown service: ' + serviceId);

    return {
      serviceId: String(serviceId),
      quantity: rawQuantity,
      unitPrice: unitPrice,
      price: unitPrice,
      lineTotal: unitPrice * rawQuantity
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

module.exports = { quote, _trustedServicePrice };
