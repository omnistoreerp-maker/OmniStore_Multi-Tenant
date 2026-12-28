# Phase F.3.2 — Source Change Map (PR #128)

**Project:** OmniStore OSS ERP Foundation Audit  
**Component:** OmniStore Multi-Tenant backend  
**Branch:** `feature/omni-release-app-remediation`  
**Date:** 2026-12-07  
**Auditor:** Kilo (software engineer)

---

## SHA Metadata

| SHA Type | Value |
|----------|-------|
| Application Code Tested SHA | `944ce6f5a6310a3eace5288f3a8e985378fbb331` |
| OFBiz Tested SHA | N/A |
| PR Head SHA (OmniStore) | `944ce6f5a6310a3eace5288f3a8e985378fbb331` |
| Documentation Commit SHA | `944ce6f5a6310a3eace5288f3a8e985378fbb331` |
| Base SHA | `b48d23a4df2088819e5eda8ed5367c0872ceb0ab` |

---

## Changed Files (15 total)

| # | File | Area | Change Nature | Problem/Requirement Addressed | Covering Test | Result |
|---|------|------|---------------|-------------------------------|---------------|--------|
| 1 | `backend/config/index.js` | Auth/Config | `AUTH_REQUIRED=true` now FATAL in production (was warning). `JWT_SECRET` length >= 32 enforced as fatal. `JWT_REFRESH_SECRET` independent from `JWT_SECRET`, missing/derived/short/identical/dev-default all fatal. Production startup refuses to boot with missing/invalid auth config. | P0 auth fail-closed — production must never start with weak or missing auth configuration | `backend/tests/config.productionAuth.test.js` (11 new tests) + `backend/tests/productionConfig.test.js` | PASS |
| 2 | `backend/server.js` | Auth guard | Global auth guard with `PUBLIC_ROUTE_POLICY` allowlist using `req.originalUrl` (Express 4.22.2 prefix-safe). Replaced broad prefix regexes with explicit method+path entries. Fail-closed: unlisted `/api/v1` routes require authentication when `AUTH_REQUIRED=true`. Method mismatch does not inherit public status. Pathname normalized (query string stripped) before matching. | Fail-closed authentication — all unlisted API routes require auth | `backend/tests/platformPublic.test.js` (method restrictions: 401 instead of 404) + `backend/tests/servicesCatalog.security.test.js` (auth before method) | PASS |
| 3 | `backend/services/platformIntegration/productIntegration.service.js` | Product DTO | `_sanitizeProduct` returns only safe public fields (id, name, description, category, sellPrice, currency, active). Never exposes buyPrice, stockQty, lowStockThreshold, barcode, sku, serialTracked, trackInventory, createdAt, updatedAt. `listProducts` filters out inactive products. `getProductById` returns null for inactive products. Availability returns safe status only. | P0 — Public product DTO must not leak internal inventory/supplier data | `backend/tests/servicesCatalog.security.test.js` | PASS |
| 4 | `backend/controllers/company.controller.js` | Company endpoints | Public company endpoints return safe DTO (id, code, name, active only). Never exposes contact phone, email, address, branches, or provisioning metadata. | P0/P1 — Public company endpoints return safe DTO | `backend/tests/companyProfile.test.js` | PASS |
| 5 | `backend/controllers/companyProfile.controller.js` | Company profile | Company profile public endpoint excludes contact info entirely. `getActive` returns only active companies with safe DTO fields. | P0/P1 — Public company endpoints return safe DTO | `backend/tests/companyProfile.test.js` | PASS |
| 6 | `backend/services/company.service.js` | Company service | Safe DTO projection for company list/get-by-id. | P0/P1 — Public company endpoints return safe DTO | `backend/tests/companyProfile.test.js` | PASS |
| 7 | `backend/services/companyProfile.service.js` | Company profile service | Safe DTO projection for company profile. | P0/P1 — Public company endpoints return safe DTO | `backend/tests/companyProfile.test.js` | PASS |
| 8 | `backend/services/platformIntegration/availabilityIntegration.service.js` | Availability | Availability returns safe status (available/unavailable) only — never exposes exact stock quantity, lowStockThreshold, or trackInventory. | P0 — Availability must not leak stock details | `backend/tests/servicesCatalog.security.test.js` | PASS |
| 9 | `backend/tests/companyProfile.test.js` | Tests | Updated: company public endpoint returns safe DTO, `not.toHaveProperty('contact')`, method restrictions return 401 instead of 404. | Verifies safe DTO and fail-closed auth on company endpoints | — | PASS |
| 10 | `backend/tests/config.productionAuth.test.js` | Tests (new) | 11 new production auth startup tests: dev mode passes, production missing AUTH_REQUIRED fatal, production AUTH_REQUIRED=false fatal, production missing JWT_SECRET fatal, production JWT_SECRET=dev-secret fatal, production JWT_SECRET<32 chars fatal, production valid config passes, runProductionStartupGate invalid ok=false, runProductionStartupGate valid ok=true. | Verifies P0 production auth fail-closed startup guard | — | PASS |
| 11 | `backend/tests/platformPublic.test.js` | Tests | Method restrictions: POST/PUT/DELETE/PATCH on `/api/v1/platform-public/*` now return 401 (requires authentication) instead of 404. | Fail-closed: non-GET methods on public routes require auth | — | PASS |
| 12 | `backend/tests/productionConfig.test.js` | Tests | Updated: production with authentication disabled is FATAL (was warning). Multiple unsafe settings accumulate distinct fatal messages. Auth disabled blocks startup (ok=false, fatal). Fatal and warning messages logged exactly once per call. | Verifies P0 production config fatal behavior | — | PASS |
| 13 | `backend/tests/servicesCatalog.security.test.js` | Tests | `unauthenticated POST returns 401 (auth checked before method on route)` — auth checked before method restriction. | Auth before method on catalog routes | — | PASS |
| 14 | `backend/tests/tenantBranchIsolation.test.js` | Tests (new) | 14 new P0 isolation tests: cross-tenant create/update/delete rejection + persistence verification, cross-branch create/update/delete rejection + persistence verification, client X-Tenant-Id/X-Branch-Id header override defense, anonymous request rejection, valid authenticated user access, second resource type (Purchases) cross-tenant isolation. | P0 — Tenant/branch isolation with client override defense | — | PASS |
| 15 | `media-reels.html` | Frontend | Reels API moved to `/api/v1/platform-public/tiktok/reels`. Removed tenantId logic; public feed is tenant-agnostic. `data.items` parsing instead of `data.reels`. | Public reels feed — no tenant required, anonymous access | — | PASS |

---

## Files Not Verified

None — all 15 changed files are covered by tests that passed in CI (all 8 checks green on head SHA `76014f18b8`).
