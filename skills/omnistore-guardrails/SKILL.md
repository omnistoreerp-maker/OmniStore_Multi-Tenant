---
name: omnistore-guardrails
description: Use when changing, reviewing, merging or deploying anything in the OmniStore ERP repository - backend auth, tenant isolation, feature flags, CI, dependencies, deployment config, or the vanilla-JS frontend. Encodes this project's non-negotiable rules and the checks that already caught real bugs.
---

# OmniStore guardrails

`AGENTS.md` at the repo root is the source of truth. This skill is the short
version plus lessons learned. If anything here conflicts with `AGENTS.md` or an
explicit instruction from the owner, those win.

## Hard rules
1. **No merge, deploy or flag flip without the owner's explicit OK.** PRs stay open until told.
2. **Never touch** `.env`, secrets, OAuth settings, tenant rules or schema without approval. Never print or commit a secret; mask values in reports.
3. **`tenantId` comes from the server (signed token), never from the browser/body/query.**
4. **Frontend stays vanilla JS.** No framework migration of `index.html` / `DigiTronics_v5.html`.
5. **New security behaviour is opt-in and defaults OFF** (feature flag), with a `report` or dry-run mode when it can lock people out, and a documented rollback (remove the env var).
6. Fail closed on lookup errors; never widen access on error.

## Before you say "done"
- Run the relevant jest suites locally (`cd backend && npx jest --runInBand <files>`); do not claim a pass you did not see.
- Tenant/auth changes: also run `tests/hardenedPosture.isolation.test.js`, `tenantCarry`, `loginTenantContext`, `tenantMembershipRequired`, `crossDomainTenantIsolation`.
- Open a PR, wait for **CI green on the PR**, merge only with approval, then **check CI on `main` after the merge** (a merge can break `main` even when the PR was green).

## Traps that already bit us
- `ENABLE_TENANT_HIDE_LEGACY` once hid the `users` store (no `tenantId` by design) and made every company login fail. Identity/platform stores (`users`, `auditLog`, ...) must never be hidden; only business stores listed in `BaseRepository.LEGACY_HIDE_STORES`.
- `backend/tests/xss.escapeHtml.regression.test.js` pins 30 sinks in `DigiTronics_v5.html` **by line number**. Any edit that inserts lines above them fails the suite. Re-map the numbers from a real diff and confirm each line still calls `escapeHtml(`; never loosen the assertion.
- Tests that boot the server must pass tenant flags through `process.env` (they are not in `testServer`'s `INSTANCE_ENV_KEYS`), and `ENABLE_MULTI_COMPANY_LOGIN` is needed for company selection.
- A user with exactly one membership is auto-bound to that company on login; use a two-membership user to get a tenant-less token in tests.
- `trust proxy` is `TRUST_PROXY` (default `loopback`). `true` is refused (spoofable).
- Dependabot majors can break installs (vite 8 needs `@vitejs/plugin-react` 6). Always run `npm ci` + build + tests on the branch before merging.

## Tenant-isolation flags (all opt-in, default off)
`ENABLE_TENANT_FILTERING`, `..._METADATA`, `..._ENTITY_ISOLATION`, `..._SALES_ISOLATION`, `..._PURCHASES_ISOLATION`, `..._SUPPLIERS_ISOLATION`, `ENABLE_TENANT_HIDE_LEGACY`, `ENABLE_TENANT_STRICT`, `ENABLE_TENANT_USER_MEMBERSHIP`, `ENABLE_TENANT_MEMBERSHIP_REQUIRED`, `ENABLE_TENANT_REQUIRE_CONTEXT` (`report` then `true`).
Rollout order, back-ups and rollback: `docs/security/TENANT_ISOLATION_ROLLOUT.md` and `docs/security/MEMBERSHIP_REQUIRED_ROLLOUT.md`. Pre-flight tools (read-only): `backend/scripts/list-membershipless-users.js`, `backend/scripts/assign-legacy-tenant.js` (dry-run by default; `--apply` needs the server stopped).

## Reporting
Short, evidence-based: what changed, what was run and its result, what is NOT verified, what the owner must do on the server.
