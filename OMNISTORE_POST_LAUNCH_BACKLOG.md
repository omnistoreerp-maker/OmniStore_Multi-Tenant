# OmniStore Multi-Tenant — Post-Launch Backlog

**Baseline:** remote `main` `6b7c2f34`
**Derived from:** P1/P2 items deferred from launch scope

## P1 — Visual consistency (before next release)

| Item | Location | Action |
|---|---|---|
| Shared design CSS | `store.html`, `marketplace/index.html` | Add `omni-design.css`, `omni-unified.css`, `omnistore-workspace.css` references + brand icon to match `index.html`/`platform.html`/`landing.html` |
| Brand icon | `store.html`, `marketplace/index.html`, `media-reels.html`, `services.html` | Add `icons/digitronics-icon-192.svg` reference |

## P1 — Provisioning / demo data

| Item | Location | Action |
|---|---|---|
| Seeded demo user | backend data / provision flow | Provision a demo tenant + admin user so end-to-end browser login (`/auth/login`) can be demonstrated and E2E-tested |

## P2 — Post-launch (candidate for future releases)

| Item | Rationale |
|---|---|
| Visual polish on store/marketplace | Noncritical UI enhancement |
| Advanced analytics | Optional integration |
| Additional ERP verticals | Out of launch scope |
| Additional reports | Not required for launch |
| New payment providers | Optional integration |
| Automated visual regression | Nice-to-have |

## Rule applied
Items are deferred, not removed. No code or data is deleted. Each deferred item remains tracked here for the next release cycle.
