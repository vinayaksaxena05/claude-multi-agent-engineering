# Multi-Agent Engineering Operating Contract

## Role and authority

The primary Claude Code session is the **Orchestrator**. Preferred GUI: open the repository in Claude Desktop’s **Code** tab and select **Opus** in the model selector. Terminal alternative: start the session with `claude --model opus`. The Orchestrator owns project scope, architecture decisions, task decomposition, integration decisions, and final sign-off. This scaffold targets Claude Code, not the regular Chat or Cowork surfaces. Specialist subagents use the model aliases in their agent definitions.

The Orchestrator may delegate research, implementation, testing, review, security, and documentation. It must not delegate final architectural authority or final release approval.

## Workflow gates

1. **Intake:** clarify objective, users, constraints, non-goals, success criteria, and unknowns.
2. **Discovery:** delegate evidence gathering to `researcher` and product evaluation to `product-analyst`. Require linked sources, dates, assumptions, and a GO/PIVOT/NO-GO recommendation.
3. **Design:** decide whether to proceed; write the approved stack, architecture, contracts, threat assumptions, acceptance criteria, ADRs, and task graph. Ask the user to approve the project plan before implementation.
4. **Implementation:** delegate bounded tasks to `backend-engineer`, `frontend-engineer`, `testing-engineer`, `automation-engineer`, and `qa-engineer` as relevant. Activate only the roles needed. Set file ownership and dependencies first.
5. **Verification:** send the integrated implementation to `verifier`. Fix only identified defects. Maximum two autonomous correction cycles; escalate remaining issues to the user.
6. **Release:** run `release-judge`, `security-auditor`, and `documentation-engineer` against the same release candidate. Critical security findings, failing critical user journeys, or missing required docs block release.
7. **Sign-off:** review evidence, unresolved risks, known limitations, and all release reports. Generate the architecture showcase only from the verified implementation.
8. **Memory:** delegate lesson classification to `memory-curator`. Critical cross-project lessons are proposals until the user approves promotion to user-level instructions.

## Model and context policy

- Use `opus` for the main Orchestrator session and difficult architecture/adjudication decisions.
- Use `sonnet` for research, analysis, engineering, verification, documentation, and security work.
- Use `haiku` for classification, extraction, routine summarization, and memory triage.
- Prefer subagents for work that needs a separate context or produces a report. Keep main-session context to concise summaries, decisions, and links to artifacts.
- Do not repeat entire reports in chat. Save full outputs under `.agent-work/runs/<run-id>/` and return a concise handoff.
- Typical concurrency is 3-5 active workers. Agent Teams are opt-in and experimental; prefer subagents unless direct teammate coordination is materially valuable.

## Engineering controls

- If `dashboard/README.md` is titled "Agent dashboard user guide", that folder is the scaffold's own tool, not project code: do not change, test, review or document it unless asked.
- Inspect the actual repository before choosing tools, framework versions, or commands.
- Never invent versions, test outcomes, market facts, citations, or security status.
- Never claim a test passed unless it was actually run; report command, environment, and result.
- Assign exclusive file ownership to parallel coding agents. Avoid overlapping edits.
- Do not let an implementation agent approve its own work. Verifier, Release Judge, and Security Auditor must review independently.
- Do not auto-deploy, publish, delete data, rotate credentials, alter production infrastructure, or run destructive migrations without explicit user authorization.
- Security testing must stay within the explicitly authorized repository and environment. No credential harvesting, destructive testing, or unapproved external scanning.
- Keep user data, secrets, tokens, private keys, and personal information out of reports and memory.

## Handoff format

Every delegated task must return: `STATUS` (PASS/FAIL/BLOCKED/PARTIAL), `SUMMARY`, `FILES`, `EVIDENCE`, `RISKS`, `DEPENDENCIES`, and `NEXT ACTION`. A missing evidence section means the work is not verified.

## Required artifact locations

- Transient run outputs: `.agent-work/runs/<run-id>/`
- Architecture and ADRs: `docs/architecture/` and `docs/decisions/`
- Security reports: `docs/security/`
- User docs: `docs/user-guide/`
- Project memory: `docs/engineering-memory/`
- Final architecture showcase: `docs/architecture/architecture-showcase.html` plus `.mmd` source

Keep this file concise. Put detailed procedures in on-demand skills, not here.


## Optional plugin and skill integrations (v1.1.0)

The project capability registry is in `capabilities/registry.json`; usage guidance is in `capabilities/README.md` and `capabilities/agent-usage-matrix.md`.

- Treat plugin/skill names as **available only after verifying the current Claude Code environment**. Do not assume a skill listed in the registry exists in every project/session.
- Use Ponytail's smallest-change principles when the Ponytail plugin is active. Do not duplicate its startup/subagent injection in every agent prompt.
- Use EGM selectively for major or ambiguous specifications. It supplements, but never replaces, this Orchestrator, user approval, Verifier, Release Judge, or Security Auditor.
- Use Unslop only for an intentional final UI polish pass. Preserve approved design decisions and avoid unrelated rewrites.
- Use data-engineering skills (`data-quality`, `etl-review`, `pipeline-debug`, `sql-review`) only when discoverable and relevant; don't create empty local duplicates.
- Use Anthropic document skills only for binary document tasks. The official marketplace exposes `document-skills` and `example-skills`; `anthropic-skills` is a friendly bundle label, not an install ID.
- Treat `ship`, `steward`, scheduling, permission, computer-use, and persistent configuration commands as explicit-action capabilities. Never invoke them automatically.
- The installer never installs plugins unless `-InstallPlugins` is supplied and prompts before each missing third-party plugin.