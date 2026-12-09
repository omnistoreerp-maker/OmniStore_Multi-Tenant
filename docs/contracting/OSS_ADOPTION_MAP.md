# Contracting Workspace — OSS Adoption and Verification

## Goal

Repair the existing OmniStore contracting workspace in place. Keep OmniStore's Express backend, Vanilla JS frontend, authentication, permissions, tenant/branch context, file-store persistence and accounting/inventory services as the only system of record.

## Open-source assessment

| Project | License / stack | Decision |
|---|---|---|
| [Frappe Gantt](https://github.com/frappe/gantt) | MIT; browser-native JavaScript | Adopted for the read-only project-stage timeline. Vendored assets only; project/stage dates and progress still come from OmniStore APIs. |
| [Horilla HRMS](https://github.com/horilla/horilla-hr) | LGPL-2.1; Django | Reviewed as an HR process reference. Not embedded because it would introduce a second backend/auth/data model into this Node/Express platform. |
| [Hydrada/OpenBuild](https://github.com/Hydrada/OpenBuild) | MIT; pre-release 0.2.x; React/Fastify/PostgreSQL | Rejected as a runtime base: immature release and incompatible stack/auth/data ownership. |
| [bluewave-labs/Headcount](https://github.com/bluewave-labs/Headcount) | AGPL; archived | Rejected: archived and unsuitable license/stack fit. |

### Frappe Gantt pin and notice

- npm package: `frappe-gantt@1.2.2`
- Upstream: https://github.com/frappe/gantt
- Reviewed upstream commit: `5c83708d300a99d9142edea0d4d52f421e3a2e68`
- npm tarball SHA-256: `2E8C82DE7B5423466CF28E7E6F52C163F34F2E65DEDF2B0E2B5EA217529FC2C5`
- Full MIT license text: `services/contracting/vendor/frappe-gantt/LICENSE`.
- Vendor and attribution details: `services/contracting/vendor/frappe-gantt/THIRD_PARTY_NOTICES.md`.
- The integration is a read-only visualization. It does not add a project database, edit dates, or replace OmniStore permissions.

## Repairs in this change

- Unwrap the standard OmniStore API `data` response envelope and surface API errors.
- Correct tab-to-panel IDs and keep the selected workspace panel visible.
- Associate the modal submit button with the modal form and prevent duplicate submissions.
- Use real customer/project/supplier selections instead of manually typed foreign IDs.
- Send the field names and enum values accepted by the current contracting controllers.
- Escape server-derived table values before inserting them into HTML.
- Render project/customer relationships by their actual record names.
- Add a weekly, read-only Gantt timeline for project stages.
- Reject missing customers, suppliers, invalid financial amounts, and stage references that cross project/tenant boundaries.
- Keep existing shared stock, supplier, accounting voucher and treasury services as the source of truth.

## Evidence

### Automated API tests

`backend/tests/contracting.workflow.integration.test.js` covers customer-linked project creation and server-derived tenant identity; BOQ totals, stages and scheduled work orders; materials and suppliers; expenses and payments; shared product/supplier stores, balanced vouchers and treasury entries; cross-tenant customer/supplier/stage/project reference rejection; and the response envelope expected by each workspace table.

Latest focused run:
- New contracting suite: 11/11 passed.
- Existing `tests/commercialERP.integration.test.js` plus the new contracting suite: 45/45 passed.

### Real-browser verification

A local temporary file-store and test Owner account (not production) were used with the agent-browser skill. The UI created and reloaded a project, BOQ item, work order, material, supplier, stage, expense and payment. The BOQ line total was 10,800 for 12 × 900. The timeline rendered from the created stage. Expense and payment produced balanced posted vouchers and corresponding treasury out/in entries. The RTL 390px mobile viewport had no horizontal document overflow and produced no page errors.

Test data, JWT and screenshots are local QA artifacts only; they are not production data and are not part of the product.

## Explicit remaining scope — do not mark this workspace READY yet

The current contracting API still exposes create/list operations for several entities only. Before calling this an operationally complete contracting ERP, implement and test the remaining lifecycle actions (edit/delete with audit and safe dependency rules, approvals/status transitions, work-order/stage progress updates, material issue/return, supplier bill reconciliation, payment/refund reversal and period reports). Financial posting currently has best-effort downstream side effects; it needs idempotent retry/reconciliation and tests for partial failure before production financial use.

No existing authentication, permissions, tenant isolation, protected databases, or deployment settings were changed. No production deployment or merge was performed.
