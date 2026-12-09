'use strict';

const fileStore = require('../utils/fileStore');

const SERVICE_PRICE_STORE = 'car_rental/service_prices';

/**
 * Look up a trusted server-side price for a service/add-on.
 * Client-supplied prices are never trusted.
 */
function _trustedServicePrice(serviceId, tenantId) {
  const items = fileStore.list(SERVICE_PRICE_STORE, tenantId);
  const match = items.find(function(s) { return s.serviceId === serviceId && s.tenantId === tenantId; });
  if (!match) return null;
  const price = Number(match.price);
  if (isNaN(price) || price < 0) return null;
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

  const baseRate = (rate && rate.baseRate) || vehicle.dailyRate || 0;
  const currency = (rate && rate.currency) || 'SAR';

  // Date-based rate precedence - handle multiple periods
  let dailyRate = baseRate;
  const dateBasedRates = (rate && rate.dateBasedRates) || [];
  for (let i = 0; i < dateBasedRates.length; i++) {
    const dbr = dateBasedRates[i];
    const dbrFrom = new Date(dbr.from);
    const dbrTo = new Date(dbr.to);
    if (!isNaN(dbrFrom.getTime()) && !isNaN(dbrTo.getTime()) && fromD >= dbrFrom && toD <= dbrTo) {
      dailyRate = dbr.rate;
      break;
    }
  }

  // Trusted server-side service/add-on pricing.
  // Client-supplied prices are ignored to prevent price tampering.
  // Unknown service IDs are rejected.
  const serviceList = (services || []).map(function(svc) {
    const sid = svc && svc.serviceId ? String(svc.serviceId) : null;
    const qty = svc && svc.quantity ? Math.max(1, Math.floor(Number(svc.quantity))) : 1;
    if (!sid) throw new Error('service without serviceId');
    const price = _trustedServicePrice(sid, tenantId);
    if (price === null) throw new Error('unknown service: ' + sid);
    return { serviceId: sid, quantity: qty, price: price, lineTotal: price * qty };
  });

  const serviceCost = serviceList.reduce(function(sum, svc) { return sum + svc.lineTotal; }, 0);

  const rentalCost = dailyRate * days;
  const total = rentalCost + serviceCost;
  const deposit = vehicle.depositAmount || 0;

  return {
    vehicleId: vehicle.id,
    currency: currency,
    days: days,
    dailyRate: dailyRate,
    rentalCost: rentalCost,
    services: serviceList,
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