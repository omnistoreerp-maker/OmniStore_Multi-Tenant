# Activities Catalog & Open Source Evaluation — OmniStore ERP

**Workstream:** B — Activities Recovery (plus cross-module inventory)  
**Repository:** omnistoreerp-maker/OmniStore_Multi-Tenant  
**Branch:** `feature/activities-recovery-inventory-v2`  
**Head commit:** `a225bdff0e0ad56e141b6180fff015f3589ba031`  
**Date:** 2026-12-04  
**Scope:** All business activities/modules in the OmniStore ERP — PlayStation ERP API, HR/Employees, Car Rental, Construction/Contracting, and all other domains.  
**Method:** Static code inspection only (routes, controllers, services, frontend pages, feature flags, RBAC, tests). No functional rebuild or rewrite.

---

## 1. Activities Catalog

Every activity/domain found in the codebase, with its implementation status.

### Status Definitions

| Status | Meaning |
|--------|---------|
| WORKING | Backend routes + controllers + services implemented, RBAC-gated, tests prove the workflow, frontend page present |
| COMPLETE_BUT_HIDDEN | Feature complete but hidden behind a flag/UI gate; not visible by default |
| PARTIAL | Some routes/services exist but workflow is incomplete (stubs, missing backend, "coming soon") |
| DISABLED | Deliberately disabled (feature flag off, engineEnabled=false) |
| UNDER_CONSTRUCTION | Actively being built; not yet usable |
| NOT_IMPLEMENTED | No routes, services, controllers, or pages exist |
| NOT_VERIFIED | Code present but no test evidence to confirm workflow |

---

### PlayStation (Market Customer API)

| Field | Value |
|-------|-------|
| Activity | PlayStation device/pricing/session management (market customer-facing) |
| Module | `backend/routes/playstation.routes.js`, `backend/controllers/playstation.controller.js`, `backend/services/playstation*.service.js` |
| Base path | `/api/v1/playstation` |
| Frontend | `index.html` (PlayStation IIFE, device/pricing/session modals) |
| Completeness | Full CRUD + session lifecycle (create/start/pause/resume/extend/stop/finalize-payment) |
| Feature flag | None |
| RBAC | Customer-token auth (`requireMarketTenant`) |
| Tests | `tests/e2e/playstation-erp-e2e.js` (API), `tests/e2e/playstation-erp-ui-e2e.js` (UI) |
| **Status** | **WORKING** |

---

### PlayStation (ERP Operator API)

| Field | Value |
|-------|-------|
| Activity | ERP Operator PlayStation Management (Workstream B) |
| Module | `backend/routes/playstation.erp.routes.js`, `backend/controllers/playstation.erp.controller.js`, `backend/services/playstationDevices/service/sessions/pricing` |
| Base path | `/api/v1/erp/playstation` (disjoint from `/api/v1/playstation`) |
| Frontend | `index.html` (ERP operator modals, session filter, `window.psState`) |
| Completeness | 21 handlers: 6 devices, 5 pricing, 10 sessions; full lifecycle; server-priced idempotent payment; tenant/branch context enforcement |
| Feature flag | `ENABLE_BRANCH_ISOLATION` (opt-in branch context) |
| RBAC | `requireAuth` + `requirePermission('playstation.manage')`; NOT auto-granted to Manager/BranchManager |
| Tests | `backend/tests/playstation.erp.security.test.js` (32/32), API E2E 19/19, UI E2E 22/22 |
| CI | GitHub Actions Run #385 **success** on head `a225bdff0e` (7/7 jobs) |
| **Status** | **WORKING** |

---

### HR / Employees

| Field | Value |
|-------|-------|
| Activity | Human Resources — employee management |
| Module | `backend/services/employees.service.js`, `backend/controllers/employees.controller.js`, `backend/routes/employees.routes.js` |
| Base path | `/api/v1/employees` |
| Routes | `GET /` (list), `POST /` (create), `GET /stats`, `GET /:id`, `PUT /:id` (edit), `DELETE /:id` |
| Frontend | `employee-workspace.html`, employee pages in `index.html` |
| Completeness | Full CRUD + stats; RBAC-gated (employees.view/create/edit/delete) |
| Feature flag | None observed |
| RBAC | Yes (`requirePermission`) |
| Tests | `backend/tests/frontendEmployeesSync.test.js`, employees tests |
| Payroll/leave/HR-attendance | No dedicated payroll or leave module; attendance service exists only for education (`backend/services/attendance.service.js`) |
| **Status** | **WORKING** (employee CRUD only; no payroll/leave module) |

---

### Car Rental / Fleet Management

| Field | Value |
|-------|-------|
| Activity | Car rental and fleet management |
| Module | Catalog metadata only: `backend/services/catalogMetadata.service.js:409-421` (id `car_rental`, state PARTIAL); module registry `services/modulePlatform/moduleRegistry.js:257-261` |
| Backend routes | **NONE** — no car/rental routes found |
| Frontend | `index.html` nav item (line ~2220), page `#page-car-rental` (line ~6201) |
| Completeness | Frontend stub only; page shows "coming soon"; no backend API |
| Feature flag | Disabled by default — `defaultSettings: { engineEnabled: false }`; businessTypes restricted to `['car_rental','generic_store']` |
| RBAC | Nav gating via `canAccessPage('car-rental')` (frontendNavigation tests) |
| Tests | `frontendNavigation.test.js`, `frontendNavScope` tests; `platformPublic/servicesCatalog` security tests exclude car_rental by default |
| Gap | No backend routes, no controllers, no services, no database model |
| **Status** | **DISABLED** (frontend stub, engine disabled, no backend) |

---

### Construction / Contracting / Project Management

| Field | Value |
|-------|-------|
| Activity | Construction, contracting, project management |
| Module | **NONE** — no routes, services, controllers, pages |
| Backend routes | None |
| Frontend | No dedicated page; only "under-construction"/"coming-soon" status strings in translation files and platform status enum |
| Completeness | Not implemented |
| Feature flag | N/A |
| RBAC | N/A |
| Tests | None proving workflow |
| **Status** | **NOT_IMPLEMENTED** |

---

### Other Major Domains (Summary)

| Domain | Status | Notes |
|--------|--------|-------|
| Education (academic years, centers, classes, courses, enrollments, groups, programs, students, teachers, subjects, terms, assignments, grading, attendance, booking) | WORKING | Full backend + frontend (`education/*`); multiple merged PRs (#20, #31-#35, #38, #41, #43, #45, #61-#67, #70, #73-#75, #77) |
| Game Hosting | WORKING | `gameHosting` routes/controllers/services + provider registry; E2E tests |
| Online Games Catalog | WORKING | 46-game roster (PR #23, #25) |
| Marketplace / Business Marketplace | WORKING | `market` routes/services, `onlineStore`; Amazon/Noon-style UX (PR #3, #7-#9) |
| Inventory / Products | WORKING | `inventory-backend-integration` feature branch; m6/m7 purchase workflows |
| Purchases / Goods Receiving | PARTIAL (open PRs) | PR #112 open (purchase orders + goods receiving); PR #111/#110 merged (isolation hardening) |
| Sales / POS | WORKING | Part of marketplace/business market |
| Customers | WORKING | Customer management in marketplace |
| Treasury / Reports / Audit | WORKING | Per existing report D.1 |
| Users / Permissions / RBAC | WORKING | `backend/permissions/registry.js`, 18 groups |
| Platform Master / SaaS | WORKING | Multi-tenant provisioning, control center |
| Customer Provisioning | WORKING | Gist sync, tenant onboarding |
| Deployment / Recovery / Backup | WORKING | SQLite backup/restore, WAL, POSIX permissions |
| Media / Reels | PARTIAL / UNDER_CONSTRUCTION | "coming soon"/"under construction" status; no full backend |
| ~60 preview/UAT/config pages | COMPLETE_BUT_HIDDEN | Frontend-only stubs, no backend |

---

## 2. Open Source Evaluation — Gap Areas

### Gap 1: Car Rental / Fleet Management (currently DISABLED)

OmniStore has a frontend stub for car rental with no backend. Evaluated open-source candidates for potential integration or reference.

#### Candidate: BookCars (aelassas/bookcars)

| Criterion | Assessment |
|-----------|------------|
| Repository | https://github.com/aelassas/bookcars |
| License | **MIT** (commercially permissive, confirmed in LICENSE and wiki FAQ) |
| Stars / Forks | 646 / 283 (healthy community) |
| Maintenance | Active — wiki updated Nov 4, 2026; regular commits |
| Tech stack | Node.js, TypeScript, MongoDB, Docker; web frontend + admin panel + native mobile app (Android/iOS) |
| Multi-tenant / branch | Multi-supplier mode: suppliers manage own fleets/bookings; admin manages suppliers, cars, locations, customers, bookings, payments. Not strictly tenant/branch isolated like OmniStore, but supplier-scoped. |
| RBAC | JWT auth, HttpOnly cookies, admin/supplier/customer roles |
| Session/booking lifecycle | Car availability blocking, booking management, dynamic pricing (hourly/daily/weekly/monthly), date-based rates, payment gateways (Stripe, PayPal) |
| Tests/CI | Build, test, codecov badges present |
| Commercial use | Explicitly allowed per MIT + wiki FAQ ("you can absolutely use it for commercial purposes") |
| Integration fit | Different stack (Node/TypeScript/MongoDB vs OmniStore Node/Express/SQLite) and different data model; not a drop-in. Could be integrated as a separate service or used as reference for car rental API design. |
| Gaps vs OmniStore | Not multi-tenant in the OmniStore sense (tenantId/branchId isolation); different database (MongoDB) |
| **Decision** | **INTEGRATE OPEN SOURCE (reference)** — Use BookCars as a design reference for car rental API (fleet, bookings, pricing, payments). Do not replace the frontend stub directly; build the OmniStore backend natively to match the tenant/branch isolation model. BookCars is a reference, not a dependency. |

---

### Gap 2: Construction / Contracting / Project Management (currently NOT_IMPLEMENTED)

OmniStore has no construction module at all. Evaluated open-source candidates.

#### Candidate: OpenBuild (Hydrada/OpenBuild)

| Criterion | Assessment |
|-----------|------------|
| Repository | https://github.com/Hydrada/OpenBuild |
| License | **MIT** |
| Stars / Forks | 1 / 0 (minimal community) |
| Maintenance | Very new (created Oct 22, 2026); pre-release 0.2.0 |
| Tech stack | Node.js, Fastify, TypeScript, PostgreSQL (embedded or shared), Playwright |
| Features | Project management, documents/drawings/RFIs/submittals, field logs, financials (budgets, change orders, pay apps), collaboration, SSO (OIDC/SAML), audit log |
| Tests | 156 API tests, 52 Playwright E2E, smoke/load tests |
| Commercial use | MIT licensed |
| Integration fit | Different stack (Fastify/TypeScript/PostgreSQL vs OmniStore Node/Express/SQLite); different domain model; not a drop-in |
| Maturity | Pre-release; some features verified only against simulated services; rate limiting assumes single instance |
| **Decision** | **BUILD ONLY THE GAP** — OpenBuild is too immature (1 star, pre-release, new) and different stack to integrate or replace. If OmniStore needs construction features, build them natively using OpenBuild as a feature reference only. |

#### Candidate: BuildSuite Core (BuildSuite-io/buildsuite_core)

| Criterion | Assessment |
|-----------|------------|
| Repository | https://github.com/BuildSuite-io/buildsuite_core |
| License | **MIT** |
| Stars / Forks | 32 / 33 |
| Maintenance | Actively maintained (last commit Nov 30, 2026) |
| Tech stack | **Frappe Framework v16 / ERPNext (Python)** — completely different stack from OmniStore (Node/Express) |
| Features | Accounting/project finance, estimation/BOQ, site execution, procurement/stock, workforce/payroll, client reporting |
| Multi-tenant / branch | Multi-company support; 12 roles; row-level permissions per project/site/company |
| Tests | CI with GitHub Actions; backend test suite |
| Commercial use | MIT licensed |
| Integration fit | **Poor** — requires Frappe/ERPNext bench (Python), not Node/Express. Cannot be integrated into OmniStore without a completely separate deployment. |
| **Decision** | **BUILD ONLY THE GAP** — BuildSuite Core is a Frappe/ERPNext app, not integrable with OmniStore's Node/Express stack. Use as a feature reference for construction domain modeling (BOQ, site execution, procurement, workforce) only. |

---

### Gap 3: HR / Payroll / Leave (employees WORKING, but no payroll/leave)

OmniStore has employee CRUD (WORKING) but no payroll, leave, or HR-attendance module.

#### Candidate: BuildSuite-io/hrms

| Criterion | Assessment |
|-----------|------------|
| Repository | https://github.com/BuildSuite-io/hrms |
| License | MIT (BuildSuite org, MIT-licensed platform) |
| Stars / Forks | 0 / 0 |
| Tech stack | Frappe/ERPNext (Python) |
| Integration fit | Poor — different stack (Frappe/Python vs Node/Express) |
| **Decision** | **BUILD ONLY THE GAP** — Not integrable with OmniStore stack. If payroll/leave is needed, build natively in Node/Express. |

---

## 3. Summary of Open Source Decisions

| Gap Area | Current Status | OSS Candidate | Decision | Rationale |
|----------|---------------|---------------|----------|-----------|
| Car Rental / Fleet | DISABLED (frontend stub) | BookCars (MIT, Node/TS/MongoDB) | **INTEGRATE OPEN SOURCE (reference)** | Healthy MIT project; use as API design reference. Not a drop-in (different stack/data model, not OmniStore multi-tenant). Build OmniStore backend natively with tenant/branch isolation. |
| Construction / Contracting | NOT_IMPLEMENTED | OpenBuild (MIT, Node/Fastify/Postgres) | **BUILD ONLY THE GAP** | Pre-release 0.2.0, 1 star, new project, different stack. Feature reference only. |
| Construction / Contracting | NOT_IMPLEMENTED | BuildSuite Core (MIT, Frappe/Python) | **BUILD ONLY THE GAP** | Different stack entirely (Frappe/ERPNext). Cannot integrate with Node/Express OmniStore. Feature reference only. |
| HR Payroll / Leave | NOT_IMPLEMENTED (employees only) | BuildSuite-io/hrms (MIT, Frappe/Python) | **BUILD ONLY THE GAP** | Different stack. Not integrable. |

**Guiding principle:** Do not replace working OmniStore functionality. Do not rebuild working features without a documented technical reason. Open-source projects are evaluated as references; none are adopted as dependencies due to stack mismatch (Node/Express/SQLite vs Python/Frappe or TypeScript/MongoDB) and lack of OmniStore-style tenant/branch isolation.
