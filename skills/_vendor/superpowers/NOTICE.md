# Third-party notice: Superpowers

The skills in this folder that are listed below were copied from
**obra/superpowers** (https://github.com/obra/superpowers), release **v7.1.0**,
commit `522986dabe61efd8bee711a6ffe30df679cf6195`, licensed under the MIT
License (see `LICENSE` in this directory). Copyright (c) 2025 Jesse Vincent.

Copied: brainstorming, dispatching-parallel-agents, executing-plans,
finishing-a-development-branch, receiving-code-review, requesting-code-review,
subagent-driven-development, systematic-debugging, test-driven-development,
using-git-worktrees, using-superpowers, verification-before-completion,
writing-plans, writing-skills.

## Reviewed before vendoring (2026-12-21)
Every file was read or scanned for network access, telemetry, destructive
commands and data collection. The copied shell helpers
(`executing-plans/scripts/*`, `subagent-driven-development/scripts/*`,
`systematic-debugging/find-polluter.sh`) are local-only: no network calls, no
`rm -rf`, no `git push`, no `sudo`.

## NOT copied, on purpose
- `diagnosing-superpowers`: reads session transcripts from disk and can file
  GitHub issues. Privacy risk for a repo with customer data nearby.
- `brainstorming/scripts/*` and `brainstorming/visual-companion.md`: a local web
  server whose code contains telemetry switches. The section that offered it was
  replaced with a note.
- `writing-skills/render-graphs.js`: needs extra tooling; the sentence that
  referenced it was replaced with a note.
- Upstream hooks, plugin manifests and `package.json` (not needed for skills).

## Local modifications (marked `OMNISTORE MODIFICATION`)
- `brainstorming/SKILL.md`: "Visual Companion" section replaced by a short note.
- `writing-skills/references/flowcharts.md`: `render-graphs.js` sentence replaced.

## Updating
Do not auto-update. To refresh: diff a newer upstream release against this
folder, review the diff the same way, then change the commit above.
