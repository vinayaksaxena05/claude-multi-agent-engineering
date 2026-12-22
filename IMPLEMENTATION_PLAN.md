# Implementation Plan: Claude Multi-Agent Workflow v1.1.0

## Status

Architecture approved. This file defines the scaffold and rollout plan; it does not install anything into a user's existing repository.

## Phase 0 - Safe installation

- Copy starter-kit contents into one target repository.
- Merge with existing Claude Code files carefully; preserve user/project configuration.
- Run `python scripts/validate_scaffold.py`.
- Start `claude --model opus`; run `/doctor` and `/agents`.
- Confirm model aliases are available in the selected account/provider.

**Exit criteria:** custom subagents and skills are discovered; no settings conflicts; project instructions are loaded.

## Phase 1 - Dry-run discovery

- Run `/project-kickoff` on a small but realistic project/feature.
- Confirm Researcher and Product Analyst receive disjoint tasks and return source-backed reports.
- Confirm Orchestrator produces a task graph, acceptance criteria, ADRs, and a clear human approval point.

**Exit criteria:** no implementation starts before the user approves the project plan.

## Phase 2 - Controlled implementation

- Run `/implement` with 2-3 relevant workers first.
- Enforce exact file ownership and written contracts.
- Keep the worktree cleanly separated; inspect diffs before integration.
- Add CI and testing tasks only when relevant to the stack.

**Exit criteria:** implementation integrated; tests executed; no unresolved file conflicts; status report complete.

## Phase 3 - Independent verification

- Run `/verify` and validate findings against source and actual test evidence.
- Permit a maximum of two targeted correction loops.
- Record unresolved issues and escalate rather than looping indefinitely.

**Exit criteria:** verifier status PASS, or explicit user acceptance of non-blocking limitations.

## Phase 4 - Release governance

- Run `/release` against one frozen candidate.
- Judge executes clean build/start and critical user journeys.
- Security Auditor reviews authorized scope and reports evidence.
- Documentation Engineer verifies current code, manifests, and user instructions.

**Exit criteria:** no unresolved release blockers; exact candidate and evidence recorded.

## Phase 5 - Showcase and memory

- Run `/showcase` to generate implementation-derived architecture artifacts.
- Run `/memory-review` to classify lessons and propose preventive controls.
- Obtain user approval before promoting global critical memory.

**Exit criteria:** editable diagrams, HTML showcase, current docs, and deduplicated memory records exist.

## Rollout metrics

Track per run: tokens/cost where available, agent count, completion time, first-pass acceptance, verification cycles, escaped defects, security findings, documentation gaps, and user intervention points. Compare subagent-only runs with selective Agent Teams runs before changing the default.

## v1.0 baseline constraints (retained in v1.1)

- No autonomous production deployment.
- No autonomous infrastructure mutation.
- No external vulnerability scanning without explicit scope.
- No always-on swarm of all specialists.
- No automatic mutation of user-level Claude Code instructions.
- No custom orchestration server or external agent framework.


## v1.1.0 plugin and capability integration

- Keep installable third-party/official plugins separate from user-reported local skills and Claude Code environment capabilities.
- Default plugin installation scope is project scope, but plugin installation remains opt-in and prompts per missing plugin.
- Detect Claude Platform as a built-in plugin by Claude Code version; never install it from a marketplace.
- Add a capability registry and agent-to-capability usage matrix.
- Update the installer to be idempotent, safe around existing project files, and capable of installing plugins when explicitly requested.
- Do not create empty duplicates for the user's custom data-engineering skills or unknown-source skills.

**Exit criteria:** scaffold structural validation passes; installer dry run reports predictable actions; plugin installer skips already installed items, asks before uninstalled third-party plugins, and does not bypass prompts.


- Add `/capability-check` for inspection-only plugin/skill availability audits.