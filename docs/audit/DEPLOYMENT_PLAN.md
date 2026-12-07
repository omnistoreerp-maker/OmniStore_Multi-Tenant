# Production Deployment Plan — Visual Identity Update

**Project:** OmniStore Multi-Tenant  
**PR #127:** Unified Visual Identity — MERGED (SHA `b48d23a4df2088819e5eda8ed5367c0872ceb0ab`)  
**PR #128:** Security Remediation — OPEN (SHA `368bc398fdda5999b2a4a943abc84671e44a386b`)  
**Date:** 2026-12-07  
**Auditor:** Kilo (software engineer)

---

## 1. Current Production State

| Item | Value |
|------|-------|
| Production host | `192.168.1.64` |
| Production process | PID 679634, `node server.js` from Release Worktree |
| Release Worktree SHA | `a1637ffe0796814241b784edc13399d6bb3d5f46` (PR #126 merged) |
| Port | 3001 |
| AUTH_REQUIRED | true |
| Health check | 200 OK |
| Systemd | NOT managing app (no root access) |
| App management | nohup (PID 679634) |

---

## 2. Static Asset Verification Results

All 5 key production static assets match PR #127 merged versions byte-for-byte:

| File | Production SHA-256 | PR #127 SHA-256 | Match |
|------|-------------------|-----------------|-------|
| `index.html` | `b7bd53fa65460ebc160e156f78f3f4d662d02173610bb0c1946c412d27227d1e` | `b7bd53fa65460ebc160e156f78f3f4d662d02173610bb0c1946c412d27227d1e` | YES |
| `store.html` | `78408913f75fa40f54b93ae6e8c44df11736a8ef1ad15bc6e54321be25a84168` | `78408913f75fa40f54b93ae6e8c44df11736a8ef1ad15bc6e54321be25a84168` | YES |
| `media-reels.html` | `702188ae95284785bec1a2632edd52c304c356ff79e7cf125858872333ada144` | `702188ae95284785bec1a2632edd52c304c356ff79e7cf125858872333ada144` | YES |
| `master-control-center.html` | `d4182e60afad950fbd34b354e5a01940b95ecf2cbf55813816993fa09121ff5e` | `d4182e60afad950fbd34b354e5a01940b95ecf2cbf55813816993fa09121ff5e` | YES |
| `platform/omni-unified.css` | `14995701d654d09c7e7cd7aa709532764e8dd6cc2f29711ff38b41128c65ea18` | `14995701d654d09c7e7cd7aa709532764e8dd6cc2f29711ff38b41128c65ea18` | YES |

---

## 3. DigiTronics_v5.html — Fixed

**Issue:** `DigiTronics_v5.html` served by production (HTTP 200) but missing `data-omni-ui` and `platform/omni-unified.css` stylesheet link.

**Fix applied (commit `368bc398fd` on `feature/omni-release-app-remediation`):**
- Added `data-omni-ui` to `<html>` tag: `<html lang="ar" dir="rtl" data-omni-ui>`
- Added `<link rel="stylesheet" href="platform/omni-unified.css">` in `<head>`

**Status:** Fix committed to PR #128 branch, awaiting CI verification and production deployment.

---

## 4. Service Worker Findings

| Item | Finding |
|------|---------|
| `sw.js` exists | Yes, at Release Worktree root |
| Service Worker registered | Yes, in `index.html` (navigator.serviceWorker.register('sw.js')) |
| Cache name | `omnistore-erp-v48-freshness-v1` |
| Cache-Control header | `public, max-age=0` (revalidation required) |
| ETag | Present (`W/"5bb3-1a24dc0ca52"` for index.html) |
| Risk | Service Worker may serve cached stale content on repeat visits |

**Mitigation:** `max-age=0` ensures revalidation on each request. ETag supports conditional requests.

---

## 5. Desktop/Mobile Browser Verification

| Item | Status |
|------|--------|
| Desktop screenshots (1440×900) | NOT VERIFIED — no browser available in this environment |
| Mobile screenshots (390×844) | NOT VERIFIED — no browser available in this environment |
| Console errors | NOT VERIFIED |
| Network failures | NOT VERIFIED |
| RTL/Arabic rendering | NOT VERIFIED |
| Font loading | NOT VERIFIED |

**Requirement:** Production visual verification must be performed with a real browser before production release.

---

## 6. Deployment Steps

### Pre-deployment Checklist

1. [ ] CI run #449 (on SHA `368bc398fd`) passes all 8 checks
2. [ ] Independent backup created and verified (currently BLOCKED — no independent mount)
3. [ ] S5 symlink test verified on Linux/POSIX (currently NOT VERIFIED)
4. [ ] OFBiz baseline comparison executed (currently NOT VERIFIED)
5. [ ] Desktop/mobile production screenshots captured (currently NOT VERIFIED)

### Deployment Procedure

1. **Create backup:** Copy `/home/omnistore/OmniStore_Release_Worktree/` to independent storage
2. **Update static assets:** Copy fixed `DigiTronics_v5.html` to production Release Worktree
3. **Restart app:** Kill existing nohup process (PID 679634), restart via `nohup node scripts/start-production.js`
4. **Verify:** HTTP 200 on all key pages, `data-omni-ui` present in HTML
5. **Rollback:** Restore from backup if issues detected

### Rollback Plan

| Step | Action |
|------|--------|
| 1 | Stop production app (kill PID) |
| 2 | Restore static assets from backup |
| 3 | Restart production app |
| 4 | Verify HTTP 200 and visual identity |

---

## 7. Dependencies on Independent Backup

**Backup durability: BLOCKED**

No independent mount point or remote backup target available on production host. All storage is on the same filesystem mount (`/`, ext4, device `1ece3be99f47d006`). No backup tools (rclone, restic, borg, aws, gcloud, az) installed.

**Requirement:** Before production deployment, an independent backup target must be configured (separate mount, network storage, or remote target). The current backup at `/home/omnistore/OmniStore_Release_Worktree/backend/backups/backup-2026-12-07T02-22-01.124Z` is worktree-local and NOT independently durable.

---

## 8. Files Required for Deployment

| File | Source | Target SHA |
|------|--------|------------|
| `DigiTronics_v5.html` (fixed) | PR #128 branch, commit `368bc398fd` | `368bc398fd` |
| All other static assets | Already match PR #127 | `b48d23a4df2088819e5eda8ed5367c0872ceb0ab` |

---

## 9. Remaining Risks

1. **Backup not independently durable** — must be resolved before production deployment
2. **S5 symlink test not verified** — requires Linux/POSIX execution with Java 25
3. **OFBiz baseline comparison not executed** — requires baseline worktree setup
4. **No desktop/mobile production screenshots** — requires browser access
5. **CI run #449 pending** — must pass on SHA `368bc398fd`
6. **Service Worker may cache stale content** — mitigated by `max-age=0`
