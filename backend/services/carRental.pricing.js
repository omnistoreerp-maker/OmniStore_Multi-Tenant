'use strict';

function quote(vehicle, rate, from, to, services) {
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

  // Service prices must come from server-side trusted source
  // Services array contains { id, price } where price is server-validated
  const serviceCost = (services || []).reduce(function(sum, svc) {
    return sum + (typeof svc.price === 'number' && svc.price >= 0 ? svc.price : 0);
  }, 0);

  const rentalCost = dailyRate * days;
  const total = rentalCost + serviceCost;
  const deposit = vehicle.depositAmount || 0;

  return {
    vehicleId: vehicle.id,
    currency: currency,
    days: days,
    dailyRate: dailyRate,
    rentalCost: rentalCost,
    services: services || [],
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
CRPRICING2