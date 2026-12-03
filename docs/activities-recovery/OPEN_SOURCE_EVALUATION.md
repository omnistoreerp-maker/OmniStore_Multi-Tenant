# Open Source Evaluation — Gaming Cafe Management

**Workstream:** Activities Recovery (PlayStation Session & Inventory v2)  
**Date:** 2026-12-03  
**Evaluator:** Kilo (software engineering agent)  
**Decision:** PASS (see `FINAL_IMPLEMENTATION_REPORT.md`)

## Scope

Evaluate two open-source gaming/internet cafe management systems as potential
reference implementations or drop-in components for the ERP Operator PlayStation
Management API (`/api/v1/erp/playstation`), Workstream B.

Candidates:
1. **MAGNOS** — jrdpimentel/MAGNOS
2. **gaming-cafe-management** — krishkpatil/gaming-cafe

## Evaluation Criteria

| Criterion | Weight |
|---|---|
| License compatibility (MIT or equivalent) | High |
| Active maintenance / community health | High |
| Session lifecycle (start/pause/resume/extend/stop) | High |
| Server-side pricing / billing authority | High |
| Multi-tenant / branch isolation | Medium |
| Test coverage & CI | Medium |
| Cross-platform / integration fit with Node/Express ERP | Medium |
| Documentation & setup | Low |

## Candidate 1 — MAGNOS (jrdpimentel/MAGNOS)

**URL:** https://github.com/jrdpimentel/MAGNOS  
**License:** MIT  
**Stars/Forks:** 1 / 0  
**Created:** 2026-10-20 (very new)  
**Tech stack:** ASP.NET Core 8 (minimal APIs), Entity Framework Core, SQLite, SignalR (WebSockets), WPF customer client, plain HTML/JS dashboard, PowerShell installers, Windows service.  
**CI/Tests:** GitHub Actions, xUnit (~40 tests) covering pricing, pro-rata time, wallet limits, pause handling, double-billing protection.

### Strengths
- **Server is source of truth for time and money** — clients only display; they never decide session cost. Aligns with our server-priced payment requirement.
- **Full session lifecycle:** open time, set time, pause/resume, transfer to another PC; walk-in/member/VIP pricing; member wallets and top-ups.
- **Real-time monitoring** via SignalR seat map; remote lock/restart/shutdown/message.
- **POS + inventory** with low-stock alerts, suppliers, sales report.
- **Member portal** with balance, time left, history, optional Google sign-in.
- **Defense in depth** on customer PC (standard Windows account, read-only program folder, watchdog).
- **Schema auto-migration** and installer-backed upgrades with data preservation.
- **MIT license** — permissive, compatible with our ERP codebase.

### Weaknesses / Gaps
- **Windows-only** (WPF client, .NET 8, PowerShell installers). Our ERP is Node.js/Express on Linux — not a drop-in integration; would be a sidecar/reference only.
- **Plain HTTP on local network** — not internet-exposed; would need TLS termination if used alongside our ERP.
- **Single maintainer, very new project** (Oct 2026), ~1 star — limited community bus factor.
- **No multi-tenancy** evident — single-tenant cafe model; our ERP is multi-tenant (tenantId + branchId isolation).

### Relevance to Workstream B
Strong reference for server-priced billing, session lifecycle, and pause/resume semantics. Not directly integrable (different stack/OS), but useful as a design reference for the "server is source of truth" principle we already enforce.

## Candidate 2 — gaming-cafe-management (krishkpatil/gaming-cafe)

**URL:** https://github.com/krishkpatil/gaming-cafe  
**License:** MIT  
**Stars/Forks:** 1 / 0  
**Created:** 2025-02-27  
**Tech stack:** Flask (Python), SQLAlchemy ORM, SQLite, JWT auth, React + Chakra UI frontend, React Router, Fetch API.  
**CI/Tests:** None mentioned — no test files or CI configuration in README.

### Strengths
- **MIT license** — permissive.
- **Session management:** start/end sessions, real-time tracking, automatic billing based on machine usage, time remaining.
- **Machine management:** status tracking (Available/In Use/Maintenance), machine types with hourly rates.
- **User management:** registration, balance tracking, top-up system.
- **JWT authentication** with role-based access control.
- **Admin + user dashboards** with statistics.

### Weaknesses / Gaps
- **No test coverage** mentioned; no CI. Security-critical billing logic is unverified.
- **All users auto-assigned admin rights** on registration — a serious RBAC weakness; our ERP requires explicit `playstation.manage` permission grants.
- **No pause/resume/extend** lifecycle — only start/end. Missing core Workstream B requirements.
- **No multi-tenancy / branch isolation** — single-tenant model.
- **Single maintainer, low activity** (1 star, 0 forks).
- **Different stack** (Flask/React) — not directly integrable with Node/Express ERP.

### Relevance to Workstream B
Weak reference. Covers basic session + machine tracking but lacks pause/resume/extend, multi-tenancy, and test coverage. The auto-admin RBAC anti-pattern conflicts with our explicit permission model.

## Comparative Summary

| Criterion | MAGNOS | gaming-cafe-management |
|---|---|---|
| License (MIT) | Yes | Yes |
| Maintenance / community | Minimal (1 star, new) | Minimal (1 star, 2025) |
| Session lifecycle (pause/resume/extend) | Yes | No (start/end only) |
| Server-side billing authority | Yes (tested) | Yes (untested) |
| Multi-tenant / branch isolation | No | No |
| Test coverage & CI | xUnit ~40 + GitHub Actions | None |
| Stack fit with Node/Express ERP | No (.NET/Windows) | No (Flask/React) |
| RBAC model | Least-privilege staff accounts | Auto-admin on register (weak) |

## Recommendation

**Neither project is a drop-in component** for the OmniStore ERP (both are single-tenant, different stacks, minimal community). However, **MAGNOS is the stronger reference implementation** for Workstream B:

- It validates the "server is source of truth for time and money" principle already embedded in `playstationSessions.service.js` (charges computed server-side, never from client input).
- Its pause/resume/extend + wallet billing semantics match our session lifecycle exactly.
- Its xUnit test suite for billing edge cases (pro-rata time, double-billing protection) is a model for our own security test matrix.

**Decision:** Do not adopt either as a dependency. Implement the ERP Operator PlayStation API natively in Node/Express (already done), using MAGNOS as a design reference for server-priced billing and session lifecycle. Treat both open-source projects as reference only — no code imported.

## Files Referenced

- `backend/controllers/playstation.erp.controller.js` — ERP API layer
- `backend/services/playstationSessions.service.js` — session lifecycle + server-priced payment
- `backend/services/playstationPricing.service.js` — server-side pricing
- `backend/tests/playstation.erp.security.test.js` — security test matrix (27/27 passing)
- `backend/permissions/registry.js` — `playstation.manage` RBAC grant
