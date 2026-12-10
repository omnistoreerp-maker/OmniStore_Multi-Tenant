# OmniStore — Agent Instructions

## Agent Skills Workflow
Load the relevant Kilo Skill's `SKILL.md` from the global skills directory when its task requires it. Installed skills are not automatically active merely because they are installed.

- `find-skills`: Search for mature Open Source projects/components before implementing a new module. Prefer compatible code reuse; record the upstream URL, license, pinned commit/version, reused source paths, and adaptations.
- `frontend-design`: Load before UI implementation; preserve the current HTML/CSS/Vanilla JS architecture.
- `ui-taste`: Load after UI work and convert actionable findings into fixes.
- `agent-browser`: Test real browser journeys, interactions, and responsive layouts; save evidence.
- `webapp-testing`: Use existing Playwright tests and CI; never weaken existing assertions to make tests pass.
- `grill-me`: Use for consequential architectural/security decisions, not to re-ask resolved questions.
- `skill-creator`: Do not use until the Socket CRITICAL security warning is investigated and resolved.

## OmniStore Guardrails
- Preserve HTML/CSS/Vanilla JS. No React/Next.js migration without explicit approval.
- Reuse existing auth, RBAC, permissions, tenant and branch context; do not introduce parallel systems or sources of truth.
- Do not modify `.env`, secrets, protected databases, OAuth, or tenancy rules outside explicitly authorized scope.
- Never trust tenantId/branchId from the browser; derive them from trusted server context.
- Do not use destructive Git commands, rewrite history, force-push, or discard user changes.
- No merge or production deployment without explicit user approval. Keep PRs open.
- Do not mark an activity READY based only on a page, placeholder, route, or backend endpoint. Require a real user journey, persisted results, isolation tests, and passing acceptance tests.

## Brand Assets
- Official original: `E:\LOGO\files\omnistore-logo.svg` (preserve source unchanged).
- Canonical logo assets and variants: `brand/logo/`; use the matching mark or horizontal wordmark for its background.
- Do not redraw, distort, crop, rotate, or recolor the official mark.
- Treat `brand/design-system/tokens.json` and `brand/guidelines/usage.md` as the current brand references.

## Required Evidence
For each task, report:
1. Skills whose instructions were actually loaded and how they were applied.
2. OSS candidates and licenses reviewed, and exact source paths actually reused (or rejection reasons).
3. Repo, branch, base/head SHA, and changed files.
4. Tests and CI actually run with PASS/FAIL/NOT VERIFIED.
5. Real browser screenshots when UI is in scope.
6. Remaining gaps and risks. Distinguish code implementation from proposals/documentation.

