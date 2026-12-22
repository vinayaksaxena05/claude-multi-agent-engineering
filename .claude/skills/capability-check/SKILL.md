---
name: capability-check
description: Compare the scaffold capability registry with the Claude Code environment and report which plugins and skills are actually available.
disable-model-invocation: true
---

# Capability Check

Use this skill to verify plugin and skill availability before relying on an optional capability. This is an inspection-only workflow.

1. Read `capabilities/registry.json`, `capabilities/README.md`, and `capabilities/agent-usage-matrix.md`.
2. Run `claude --version` and `claude plugin list` from the project root when the Claude Code CLI is available. Record the exact outputs or state that the commands could not run.
3. Inspect project-level `.claude/skills/` and the current user's `~/.claude/skills/` (on Windows, `%USERPROFILE%\.claude\skills`) for the user-reported custom skill directories. Do not inspect or print secret files.
4. Treat plugin-provided skills, built-in commands, synced account plugins, and desktop/browser capabilities as separate availability sources. If a skill is not directly discoverable, mark it `UNKNOWN`, not `MISSING`. Use `/` and `/plugin` in an interactive Claude Code session for final command/plugin confirmation.
5. Produce `docs/capabilities/capability-audit.md` with columns: capability, expected source, observed evidence, status (`AVAILABLE`, `MISSING`, `UNKNOWN`, `VERSION/PLAN CONDITIONAL`), and notes.
6. Identify duplicate local copies that may shadow plugin skills, but do not delete or modify them.
7. Do not install, enable, disable, update, uninstall, or configure plugins. Do not change Claude Code settings. Installation requires a separate explicit user instruction and the installer.

Return a concise handoff with the exact commands run, evidence, uncertainties, and recommended next action.
