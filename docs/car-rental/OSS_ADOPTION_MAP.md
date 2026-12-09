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

## Architecture Summary
- Backend: Node/Express TypeScript, MongoDB (Mongoose), JWT auth, Stripe/PayPal
- Frontend: React (customer-facing)
- Admin: React (supplier/admin dashboard)
- Mobile: React Native (Expo)
- Packages: bookcars-types, currency-converter, bookcars-helper (shared)

## Booking Lifecycle (from Booking model)
Statuses: Void ? Pending ? Deposit ? Paid ? PaidInFull ? Reserved ? Cancelled
- Temporary bookings (expireAt TTL) created during Stripe checkout
- Payment: Stripe paymentIntentId, PayPal paypalOrderId, sessionId
- Insurance options: theftProtection, collisionDamageWaiver, fullInsurance
- Additional driver support
- Cancellation requests (cancelRequest flag)
- Amendments flag

## Key Models
- Booking: supplier, car, driver, pickup/dropOff locations, from/to dates, status, price, payment refs
- Car: name, supplier, locations, price, availability
- User: supplier/driver/admin roles, bank details
- Location: pickup/drop-off points
- DateBasedPrice: seasonal pricing
- AdditionalDriver, ParkingSpot, Country, Setting

## Availability Engine
- Date range filtering (from/to indexes)
- Location-based (pickup/dropOff)
- Car-level availability

## Pricing
- Base price per car
- DateBasedPrice for seasonal rates
- Insurance add-ons (theft, CDW, full)
- Additional driver fee

## Auth
- JWT tokens (Token model)
- Role-based: admin, supplier, driver/customer
- Middleware-based route protection

## Test Coverage
- Jest config present (__tests__ dir)
- Backend tests exist

## OmniStore Integration Plan (14 modules)
1. Car catalog & inventory (Car model ? OmniStore product)
2. Booking lifecycle (status machine ? OmniStore order state)
3. Availability search (date/location ? OmniStore search)
4. Pricing engine (base + seasonal + add-ons ? OmniStore pricing)
5. Location management (pickup/drop-off ? OmniStore locations)
6. Customer/driver profiles (User ? OmniStore contacts)
7. Supplier management (multi-supplier ? OmniStore tenants/branches)
8. Payment integration (Stripe/PayPal ? OmniStore payments)
9. Insurance options (add-ons ? OmniStore service options)
10. Additional drivers (? OmniStore add-ons)
11. Notifications (? OmniStore notification system)
12. Admin dashboard (? OmniStore admin workspace)
13. Customer frontend (? OmniStore store/portal)
14. Mobile app (? OmniStore mobile/PWA)

## Corrected Domain Mapping
- Tenant = rental company operating its own Car Rental ERP
- Branch = physical rental location, pickup point, return location, or operational branch owned by that tenant
- Supplier = vehicle supplier, leasing provider, workshop, or other vendor (NOT mapped to tenant or branch)
- Fleet vehicle = specialized rental fleet asset, NOT an ordinary retail product
- Customer and additional driver = map to existing OmniStore contacts/customer records
- Employees = reuse existing OmniStore employee/HR records
- Payments, invoices, deposits, refunds, revenue, expenses = use existing OmniStore financial infrastructure
- Never map a supplier directly to a tenant or branch
- Never trust tenant or branch identifiers sent by the browser

## Tenant/Branch Isolation Requirements
- Car inventory scoped to tenant + branch
- Booking scoped to tenant + branch + driver
- Location scoped to tenant + branch
- Supplier is a separate entity within tenant organization
- Financial reconciliation per tenant/branch using existing OmniStore ledger

## Concurrency Requirements
- Double-booking prevention (date range overlap check)
- Atomic booking creation with TTL
- Payment session expiry cleanup

## Database Migration
- OmniStore continues to use its existing fileStore (JSON-based). No new database introduced.
- BookCars MongoDB/Mongoose data layer is NOT adopted. Only domain logic concepts are reused.

## MIT Attribution
- Add to LICENSE/NOTICE: "Car rental module adapted from BookCars (MIT) by Akram El Assas"
