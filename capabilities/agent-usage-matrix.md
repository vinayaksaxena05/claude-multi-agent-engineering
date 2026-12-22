# Agent Usage Matrix

| Agent | Model | Use when | Default output |
|---|---|---|---|
| Researcher | Sonnet | Market, competitor, product or technical claims need current external evidence | `research-report.md` with dated citations |
| Product Analyst | Sonnet | Need to validate usefulness, users, MVP, feasibility or product fit | GO/PIVOT/NO-GO assessment |
| Backend Engineer | Sonnet | Server-side services, API, data or integration work | Implementation handoff |
| Frontend Engineer | Sonnet | UI, interaction, responsive behavior or accessibility work | UI implementation handoff |
| Testing Engineer | Sonnet | Automated tests, test fixtures or CI test design are required | Test plan and run evidence |
| Automation Engineer | Sonnet | Build scripts, CI/CD, developer workflow or safe task automation is required | Automation handoff |
| QA Engineer | Sonnet | User journeys, exploratory checks, browser/device or accessibility review | QA defect report |
| Verifier | Sonnet | Integrated changes need independent requirement/architecture audit | Verification report |
| Release Judge | Sonnet | Frozen candidate needs clean build/start and final application test run | PASS/FAIL/BLOCKED report |
| Documentation Engineer | Sonnet | Architecture, versions, setup and user guidance must match actual code | Updated documentation and audit |
| Security Auditor | Sonnet | Threat exposure, dependency, secret and application security review | Security findings and retest criteria |
| Memory Curator | Haiku | Lessons must be deduplicated and tiered | Memory-change proposal |

## Orchestrator

The Orchestrator is the primary Claude Code session started with `claude --model opus`. It is intentionally not represented as a subagent that could recursively spawn another Orchestrator.

## Parallelism

Typical concurrency is 3–5 workers. Set explicit file ownership and dependency edges before parallel implementation. Use fewer agents for small changes. Agent Teams are opt-in/experimental; standard subagents are the default.
