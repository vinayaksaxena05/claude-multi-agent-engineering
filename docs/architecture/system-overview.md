# System Overview

The scaffold uses a hierarchical orchestrator-worker model. The primary Claude Code session is the Orchestrator; it is not a thirteenth subagent. Twelve specialist subagents provide focused work in isolated contexts.

## Roles

- **Orchestrator (Opus alias):** owns scope, architecture, task decomposition, integration decisions, and final sign-off.
- **Researcher and Product Analyst (Sonnet):** gather evidence and evaluate user need, feasibility, and product fit.
- **Backend, Frontend, Testing, Automation, and QA Engineers (Sonnet):** implement bounded work with explicit file ownership and acceptance criteria.
- **Verifier (Sonnet):** independently audits the integrated implementation against the approved design and requirements.
- **Release Judge (Sonnet):** performs final runtime and acceptance validation against the release candidate.
- **Documentation Engineer (Sonnet):** produces accurate technical and user documentation from the implementation.
- **Security Auditor (Sonnet):** evaluates threat exposure and security controls within the authorized scope.
- **Memory Curator (Haiku):** classifies lessons; critical cross-project promotion requires Orchestrator/user approval.

## Lifecycle

1. Intake and project brief.
2. Parallel research and product analysis.
3. Orchestrator design decision, architecture, ADRs, contracts, and approved plan.
4. Bounded engineering tasks, with selected parallel work only where dependencies permit.
5. Integration and independent verification, with at most two autonomous correction cycles.
6. Release Judge, Security Auditor, and Documentation Engineer review the same release candidate.
7. Orchestrator final sign-off and architecture showcase.
8. Memory review and approved lesson promotion.

## Model routing

Claude Code model aliases are used rather than hard-coded dated model IDs: `opus` for orchestration, `sonnet` for specialist work, and `haiku` for routine classification and extraction. Check current model availability and plan limits in the installed Claude Code environment.

## Coordination and token controls

- Activate only the roles needed for the current stage.
- Typical concurrency is 3–5 active workers; do not spawn the entire team by default.
- Provide a compact context package and explicit acceptance criteria to each worker.
- Store detailed reports in `.agent-work/runs/<run-id>/` and return concise handoffs.
- Assign file ownership before parallel coding.
- Treat Agent Teams as opt-in/experimental; use ordinary subagents by default.

## Architecture diagrams

- [Agent topology](agent-topology.mmd)
- [Workflow lifecycle](workflow-lifecycle.mmd)
