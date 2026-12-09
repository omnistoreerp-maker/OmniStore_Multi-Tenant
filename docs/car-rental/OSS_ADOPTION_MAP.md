# Car Rental ERP — OSS Adoption Map (BookCars)

## Source
- Repo: https://github.com/aelassas/bookcars (MIT, v9.9.0)
- Clone: C:\Users\hp\AppData\Local\Temp\kilo\bookcars-review
- Upstream source commit SHA: efcd826785860ea5ca5daebaeddd8abe532bed1c
- Package version declared by upstream source: 9.9.0
- Latest published GitHub release tag: v9.8
- Audit date: 2026-12-09

## License
MIT — compatible with OmniStore commercial use. Attribution required in LICENSE/NOTICE.

## BookCars source files reviewed (commit efcd8267)

| Upstream path | Concepts adapted to OmniStore | Adaptation |
|---|---|---|
| `backend/src/models/Booking.ts` | Reservation status lifecycle (Void→Pending→Deposit→Paid→Reserved→Cancelled), additional driver flag, insurance options (theftProtection, collisionDamageWaiver, fullInsurance), date range (from/to) | OmniStore uses simpler statuses (pending/confirmed/cancelled/completed) scoped to tenant+branch in fileStore `car_rental/reservations` |
| `backend/src/models/Car.ts` | Vehicle fields: name, licensePlate, dailyPrice, dateBasedPrices, deposit, minimumAge, locations | OmniStore vehicle record: vin, licensePlate, make, model, category, dailyRate, depositAmount, status, branchId, tenantId |
| `backend/src/models/DateBasedPrice.ts` | Seasonal pricing: startDate/endDate/dailyPrice per vehicle | OmniStore rate record: vehicleId, baseRate, periodRates[{startDate,endDate,dailyRate}] scoped to tenant |
| `backend/src/models/AdditionalDriver.ts` | Additional driver: fullName, email, phone, birthDate | OmniStore reservation.additionalDrivers array |
| `backend/src/controllers/bookingController.ts` | `withCarLock` async mutex serializing concurrent booking per car | OmniStore: synchronous critical section in `createReservationIfAvailable` (single-process Node) |
| `backend/src/utils/bookingReservationHelper.ts` | `saveBookingWithAvailability`, `BookingConflictError` for overlap prevention | OmniStore: overlap check + atomic write in repository |

## Components NOT adopted (explicit rejection)
- MongoDB/Mongoose data layer → OmniStore keeps existing `fileStore` (JSON-based)
- JWT authentication → OmniStore uses existing auth/permissions
- Stripe/PayPal payment providers → OmniStore uses existing treasury/payments
- React/React Native frontend → OmniStore uses Vanilla JS/HTML workspace
- bookcars-types, bookcars-helper npm packages → Not imported; concepts implemented natively
- Redis/distributed lock → Not needed; single-process Node with synchronous critical section

## Domain mapping (corrected)
- Tenant = rental company operating its own Car Rental ERP
- Branch = physical rental location owned by that tenant
- Supplier = vehicle supplier/vendor (separate entity, NOT tenant or branch)
- Fleet vehicle = specialized rental asset, not retail product
- Customer and additional driver → existing OmniStore customer records
- Employees → existing OmniStore employee/HR records
- Payments/deposits/refunds → existing OmniStore treasury/accounting

## What was actually integrated into OmniStore (PR #135 branch)
- Backend routes: 28 legacy Car Rental endpoints restored + enhanced (vehicles, reservations, availability, quote, rates, contracts, customers, payments, deposits, maintenance, expenses, stats)
- fileStore persistence: tenant-scoped 3-arg writes with atomic replacement, cache invalidation on failure
- deleteVehicle/updateVehicle: persistence failure propagation (404 not-found vs 500 persistence failure)
- Pricing: server-side trusted prices, client-supplied prices ignored
- Workspace: car-rental-workspace.html with fleet CRUD, availability, reservations, pricing
- Dedicated tests: backend/tests/carRental.dedicated.test.js (36 checks)
- CI: dedicated Car Rental test step wired into backend job

## MIT Attribution
Add to LICENSE/NOTICE: "Car rental module domain concepts adapted from BookCars (MIT) by Akram El Assas. Source: https://github.com/aelassas/bookcars (commit efcd8267). No BookCars source code was copied; only domain models, status lifecycle, and concurrency patterns were adapted to OmniStore's fileStore architecture."
