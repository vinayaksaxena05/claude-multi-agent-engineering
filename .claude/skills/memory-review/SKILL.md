---
name: memory-review
description: Review project mistakes and retrospectives, classify lessons into critical/intermediate/basic tiers, and propose preventive controls.
disable-model-invocation: true
---

# Engineering Memory Review

1. Collect verified findings from QA, Verifier, Release Judge, Security Auditor, and implementation handoffs.
2. Delegate classification and deduplication to `memory-curator` (Haiku).
3. Maintain the project-level files:
   - `docs/engineering-memory/critical.md`
   - `docs/engineering-memory/intermediate.md`
   - `docs/engineering-memory/basic/`
4. Keep basic one-off errors out of always-loaded instructions. Link long history instead of pasting it into `CLAUDE.md`.
5. For critical lessons that should apply across future projects, ask the Curator to create a proposal under `docs/engineering-memory/global-promotion-proposals/`. Review the root cause and preventive control with the user before promotion to user-level Claude Code instructions.
6. Prefer enforceable mechanisms (tests, static checks, hooks, scripts, CI rules) over prose reminders when practical.
7. Never store credentials, personal information, user secrets, private keys, or raw sensitive logs.

Return added/changed entries, duplicate entries skipped, preventive controls created or proposed, and approvals still required.
