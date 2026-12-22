---
name: implement
description: Execute the approved implementation plan with bounded parallel coding agents, file ownership, integration, and evidence-based handoffs.
disable-model-invocation: true
---

# Implement Approved Plan

Only run after the user has approved the project's architecture and task plan.

1. Read the approved project brief, architecture proposal, ADRs, task graph, acceptance criteria, and latest Git status.
2. Confirm there are no uncommitted user changes that would be overwritten. Never reset or clean the repository to make a task easier.
3. Break work into small tasks with explicit inputs, outputs, acceptance criteria, dependencies, and exclusive file ownership.
4. Activate only relevant agents. Default to subagents. Typical concurrency is 3-5 active workers. Use Agent Teams only when the work is substantial, independent, and the user has enabled the experimental feature.
5. Start frontend/backend in parallel only after contracts are frozen. Testing Engineer may build tests against the contracts; Automation Engineer may prepare CI setup locally independently; QA may prepare acceptance charters while implementation is in progress.
6. Each worker must save its details in the run folder and return the standard handoff. Reject vague completion claims without file paths and test evidence.
7. Integrate changes in dependency order. Inspect diffs, resolve merge conflicts deliberately, and run the relevant tests after integration.
8. If an agent discovers a necessary architecture/contract change, pause the affected workstream and ask the Orchestrator to approve an ADR update.
9. Update `implementation-status.md` with completed, blocked, and outstanding tasks.

Do not deploy, publish, or perform destructive operations. Do not begin release sign-off here; use `/verify` next.
