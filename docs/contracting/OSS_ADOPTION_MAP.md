# Contracting ERP — Open Source Adoption and Delivery Evidence

**State: PARTIALLY OPERATIONAL — NOT READY FOR PRODUCTION**

## Open-source decisions

| Project | License / stack | Decision |
|---|---|---|
| [Frappe Gantt](https://github.com/frappe/gantt) | MIT, browser-native JavaScript | Adopted and vendored for the read-only project-stage timeline. OmniStore remains the source of project, phase, access, and tenant data. |
| [OpenBuild](https://github.com/Hydrada/OpenBuild) | MIT; early 0.2.x; React/Fastify/PostgreSQL | Rejected as a runtime base: immature and incompatible with OmniStore Vanilla JS/Express and existing data/auth ownership. |
| [Headcount](https://github.com/bluewave-labs/Headcount) | AGPL, archived | Rejected: archived and unsuitable licence/stack fit. |
| [Horilla HRMS](https://github.com/horilla/horilla-hr) | Django-based standalone HRMS | Reviewed as process reference only; not embedded because its backend, identity and database would create another system of record. |

### Frappe Gantt pin and notice

- Package: frappe-gantt@1.2.2
- Upstream: https://github.com/frappe/gantt
- Reviewed upstream commit: 5c83708d300a99d9142edea0d4d52f421e3a2e68
- npm tarball SHA-256: 2E8C82DE7B5423466CF28E7E6F52C163F34F2E65DEDF2B0E2B5EA217529FC2C5
- Vendored source: services/contracting/vendor/frappe-gantt/frappe-gantt.umd.js
- MIT license and notice: services/contracting/vendor/frappe-gantt/LICENSE and THIRD_PARTY_NOTICES.md

BookCars MIT was separately reviewed for rental booking concepts; no BookCars source code was copied into contracting.

## Existing platform integrations retained

OmniStore remains the only system of record. This workspace uses the current Express backend, Vanilla JS, authenticated routes, requirePermission, server-derived tenant context, fileStore, existing voucher and treasury services, and audit/event infrastructure. No second authentication system, tenant resolver, backend or database was added.

The global product catalogue is explicitly not a safe place for private contracting materials: its existing product service is global and not tenant-isolated. Project material names, costs, quantities and movements therefore remain in tenant-scoped contracting/materials; do not write private project stock to the global product catalogue.

## Implemented

- Project, BOQ, work-order, stage, supplier, and material workflows from the existing contracting module.
- Frappe Gantt timeline built from the same tenant-scoped project stages.
- Tenant-local contracting materials with opening balances and movement history.
- Material issue and return endpoints, validated against the project and original issue movement. Return quantity cannot exceed the unreturned issued quantity.
- A file-wide fileLock protects the shared multi-tenant materials JSON document, including initial writes, issues and returns, so concurrent updates by different tenants cannot overwrite each other.
- Supplier synchronization passes the trusted req.tenantContext created by the existing tenantCarry middleware. Failed synchronization is visible and has a tenant-scoped retry endpoint; the middleware and its server-owned active-company check have not been weakened.
- Expense/payment posting states: pending, posting, failed, posted. A partially posted operation is explicitly returned as HTTP 202 and is not presented as completed.
- Retry-safe financial posting with stable voucher source references and deterministic treasury IDs; cross-process per-record lock; tenant ownership checks; recomputation of project/stage totals from posted records.
- Financial KPIs exclude unposted records.
- A tenant-scoped financial period report with optional project filter and expenses, receipts, refunds, and net cash.
- Workspace status badges and actions for reconciliation, material issue/return, supplier sync retry, and reporting.

## Automated verification

Last completed focused Node 24 run:
- contracting.workflow.integration.test.js + commercialERP.integration.test.js: 49/49 PASS (focused API suites); 67/67 PASS (real-browser acceptance).
- Coverage includes supplier sync outage/retry, treasury outage/retry, concurrent retries, one voucher and one treasury record per operation, material issue/return limits, tenant isolation, simultaneous updates to the shared materials document across tenants, and tenant-scoped period reports.

Latest real-browser commercial ERP acceptance on Node 24: **67/67 PASS, 0 FAIL**. It covers seven workspaces at desktop/mobile and RTL/LTR, CRUD persistence, car-rental trusted pricing, contracting project/BOQ/work-order/material issue/return/supplier sync/expense/payment/report workflows, ledger persistence, tenant isolation, zero failed API responses, zero page errors, and 28 screenshots.

## Remaining before production readiness

- Work-order and stage approvals, complete status transitions, progress history and audit UX.
- Subcontractor invoices and supplier bill matching against PO/BOQ and project expenses.
- Financial reversals/refunds linked to original entries, with balanced accounting reversals and treasury direction.
- Complete edit/delete lifecycle for contracting entities with dependency checks and audit history.
- Material valuation/cost-of-issue and accounting integration after the platform's tenant-scoped inventory ledger is available. Do not use global product quantities as a substitute.
- Full backend regression, security review, visual QA, CI on the final branch SHA, and production smoke tests.

No PR merge or production deployment is performed by this implementation.

