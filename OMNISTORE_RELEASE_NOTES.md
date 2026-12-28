# OmniStore Multi-Tenant — Release Notes

**Version:** Release Candidate (based on remote `main` `6b7c2f34`)
**Date:** 2026-12-06
**Baseline:** Merge PR #124 feature/my-services-ui-completion

## What's included in this release

**Public destinations (guest, no login):**
- Home / Application shell (`index.html`)
- Landing page (`landing.html`)
- Online Games (`online-games/index.html`)
- Public Reels (`media-reels.html`)
- Online Store (`store.html`)
- Marketplace (`marketplace/index.html`)
- Terms of Service & Privacy Policy

**Authenticated / tenant:**
- Login shell (`index.html` inline form → `/api/v1/auth/login`)
- My Services (`services.html`), Services public (`services-public.html`)
- Business solutions (`business.html`), Student services (`student.html`)
- Manager workspace (`manager-workspace.html`), Branch manager workspace (`branchmanager-workspace.html`)

**Master:**
- Master Control Center (`master-control-center.html`) — master users routed here, never to tenant ERP

**Education:**
- Education hub (`education/index.html`) with persona-based routing

**Backend APIs (live):**
- `/api/v1/health` (200 OK)
- `/api/v1/auth/login` (live route)
- `/api/v1/platform-public/reels`
- `/api/v1/tenant/online-store/store/public/`

## What was fixed for this release
- Backend startup failure caused by a stale token-store initialization flag with a missing SQLite DB. Removed the stale flag (gitignored runtime artifact); backend now starts cleanly and serves all API routes.

## What's deferred (post-launch)
- Visual consistency: `store.html` and `marketplace/index.html` do not yet reference the shared design system CSS/brand icon (P1).
- Seeded demo user for end-to-end browser login flow (provisioning step).

## Known limitations
- Successful browser login requires a provisioned user account; `admin`/`admin123` is not seeded in this baseline.
- No production deployment performed in this release cycle.
