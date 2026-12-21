# skills/ - Claude skills for OmniStore

Skills are folders with a `SKILL.md` that Claude loads when the task matches.

## What is here
| Skill | Source | Use it for |
|---|---|---|
| `omnistore-guardrails` | this repo | The project's hard rules and the checks that already caught real bugs. **Read first.** |
| `using-superpowers` | superpowers | How skills are chosen and used |
| `brainstorming`, `writing-plans`, `executing-plans` | superpowers | Design -> plan -> execute for a feature |
| `test-driven-development`, `systematic-debugging`, `verification-before-completion` | superpowers | Quality discipline |
| `requesting-code-review`, `receiving-code-review`, `finishing-a-development-branch` | superpowers | Review and branch wrap-up |
| `subagent-driven-development`, `dispatching-parallel-agents`, `using-git-worktrees` | superpowers | Parallel / isolated work |
| `writing-skills` | superpowers | Writing new skills for this repo |

Third-party skills come from **obra/superpowers v7.1.0 (MIT)**, reviewed and trimmed.
See `_vendor/superpowers/NOTICE.md` for the exact commit, what was removed and why.

## Precedence
`AGENTS.md` and the owner's explicit instructions **override every skill here**,
including the "always use a skill" wording inside the vendored ones.

## How to use
- **Claude Code (laptop):** from the repo root run
  `mkdir -p .claude/skills && cp -r skills/* .claude/skills/` and make the helper scripts executable:
  `find .claude/skills -path '*/scripts/*' -type f -exec chmod +x {} +; chmod +x .claude/skills/systematic-debugging/find-polluter.sh`
- **Claude.ai / desktop app:** Settings -> Capabilities -> Skills -> upload one skill folder as a `.zip`
  (the folder with its `SKILL.md`, e.g. `omnistore-guardrails`). Start with `omnistore-guardrails`.
- GitHub does not keep the executable bit when files are added through the API; `chmod +x` as above.

## Tools from the shortlist that are NOT vendored (and why)
Skills are plain text, so they are safe to keep in the repo after review. The rest are programs that
run with your permissions, so they are installed per machine, after reading their source:
- Plannotator (plan/diff review UI), context-mode (context saver), awesome-design-md (design
  references): possibly useful; **not reviewed yet**. Ask for a source review before installing.
- ffmpeg-skill, blender-skills, last30days-skill, CLI-Anything, Orca, T3 Code: not relevant to an
  ERP backend/frontend right now, skipped.

## Rules for adding more
1. Read every file. No network calls, telemetry, data collection or destructive commands.
2. Pin the upstream commit and keep its LICENSE in `_vendor/<name>/`.
3. Mark any edit with `OMNISTORE MODIFICATION` and list it in the NOTICE.
4. Open a PR; do not install anything on the production server.
