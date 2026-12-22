# Claude Multi-Agent Engineering Workflow

[![Validate scaffold](https://github.com/vinayaksaxena05/claude-multi-agent-engineering/actions/workflows/validate.yml/badge.svg)](https://github.com/vinayaksaxena05/claude-multi-agent-engineering/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A reusable **Claude Code** starter kit for running a disciplined, token-aware engineering workflow with one Opus Orchestrator and 12 specialist subagents. It includes project discovery, implementation, independent verification, security review, release testing, documentation, and persistent engineering memory.

> **Status:** v1.1.1. Agent profiles, workflow skills, installer, capability registry and documentation are published. GitHub Actions validation is configured; confirm the latest run before treating the scaffold as CI-verified. Claude Code runtime behavior and marketplace plugin installation still need testing in the target environment.

## Why this exists

A collection of agents is not automatically a good engineering team. This project provides role boundaries, approval gates, concise handoffs, selective activation, and independent release checks so agents have clear responsibilities without multiplying coordination cost.

## Architecture at a glance

```mermaid
flowchart TD
    U[Project request] --> O[Orchestrator · Opus]
    O --> R[Researcher · Sonnet]
    O --> A[Product Analyst · Sonnet]
    R --> O
    A --> O
    O --> D[Approved architecture and task plan]
    D --> B[Backend]
    D --> F[Frontend]
    D --> T[Testing]
    D --> AU[Automation]
    D --> Q[QA]
    B --> I[Integration]
    F --> I
    T --> I
    AU --> I
    Q --> I
    I --> V[Independent Verifier]
    V --> J[Release Judge]
    V --> S[Security Auditor]
    V --> DOC[Documentation Engineer]
    J --> O2[Orchestrator sign-off]
    S --> O2
    DOC --> O2
    O2 --> M[Memory Curator · Haiku]
    O2 --> X[Architecture showcase]
```

The Orchestrator is the primary Claude Code session, not a worker subagent. See [system overview](docs/architecture/system-overview.md) and [editable diagrams](docs/architecture/).

## Team and model routing

| Role | Model alias | Responsibility |
|---|---|---|
| Orchestrator | `opus` | Architecture, task decomposition, integration, final sign-off |
| Researcher | `sonnet` | Source-backed market, competitor, and technical research |
| Product Analyst | `sonnet` | User need, use cases, feasibility, MVP and GO/PIVOT/NO-GO |
| Backend Engineer | `sonnet` | APIs, business logic, data and services |
| Frontend Engineer | `sonnet` | UI, state, accessibility and API integration |
| Testing Engineer | `sonnet` | Unit, integration, API and end-to-end test infrastructure |
| Automation Engineer | `sonnet` | CI/CD, scripts, build and developer automation |
| QA Engineer | `sonnet` | Exploratory, user-journey and compatibility testing |
| Verifier | `sonnet` | Independent architecture and requirement conformance audit |
| Release Judge | `sonnet` | Clean startup, runtime checks and release acceptance |
| Documentation Engineer | `sonnet` | Technical and user documentation based on actual code |
| Security Auditor | `sonnet` | Threat review, vulnerability analysis and security controls |
| Memory Curator | `haiku` | Mistake classification and memory proposals |

Claude Code model aliases are used instead of hard-coded dated model identifiers. Actual model availability depends on the installed Claude Code version and account.

## Quick start

### Windows

1. Clone this repository or use GitHub **Code → Download ZIP**, then extract it.
2. Open PowerShell in the extracted folder.
3. Preview the installation:

   ```powershell
   .\install.ps1 -TargetPath "D:\Projects\my-project" -DryRun
   ```

4. Install the scaffold:

   ```powershell
   .\install.ps1 -TargetPath "D:\Projects\my-project"
   ```

### macOS / Linux

From the extracted folder or cloned repository:

```bash
python3 scripts/install_scaffold.py \
  --source "$PWD" \
  --target "/path/to/my-project" \
  --dry-run
```

Review the preview, then run again without `--dry-run`.

### Validate and start Claude Code

```bash
python scripts/validate_scaffold.py
cd /path/to/my-project
claude --model opus
```

In Claude Code, run `/doctor`, inspect `/agents`, and check workflow skill discovery. Start with `/project-kickoff`.

See the full [installation guide](docs/installation.md) for prerequisites, upgrade behavior, optional plugins, and troubleshooting.

## What gets installed

- 12 specialist subagent definitions under `.claude/agents/`.
- Seven workflow skills under `.claude/skills/`.
- A detailed operating contract at `.claude/agent-workflow/CLAUDE.md`, imported by a clearly marked block in the project's root `CLAUDE.md`.
- Capability registry and optional plugin/skill guidance.
- Architecture, security, documentation, decision and memory templates.
- A safe installer that preserves unknown and locally modified files.

The full inventory is documented in [the capability registry](capabilities/registry.json) and [agent usage matrix](capabilities/agent-usage-matrix.md).

## Workflow

1. `/project-kickoff` - intake, research, product analysis, architecture and an approval-ready plan.
2. `/implement` - bounded tasks, selective parallelism and explicit file ownership.
3. `/verify` - independent review and up to two targeted correction cycles.
4. `/release` - final testing, security assessment and documentation review.
5. `/showcase` - generate an architecture showcase from the verified implementation.
6. `/memory-review` - classify lessons and propose memory updates.

The Orchestrator stops for user approval before implementation. Critical unresolved security findings, failed critical user journeys, or missing required release evidence block sign-off.

## Plugins and skills

Third-party plugins are optional. The registry covers Ponytail, Unslop, EGM, the Anthropic document/example skills plugins, and detection of the built-in Claude Platform capability. User-reported custom and environment-specific skills are catalogued but are not fabricated as empty local skills.

To install optional plugins after reviewing their sources:

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project" -InstallPlugins -PluginScope project
```

The installer prompts for each missing installable plugin. Do not use `-Yes` until you have reviewed all plugin sources and permissions. See [plugins and skills](docs/capabilities-and-plugins.md).

## Token and coordination policy

- Activate only the agents needed for the current stage.
- Keep typical concurrency around 3–5 active workers, not the entire team.
- Give each worker a compact context package, file ownership, and acceptance criteria.
- Save detailed reports to `.agent-work/runs/<run-id>/`; return concise handoffs.
- Use subagents by default. Agent Teams remain opt-in/experimental.
- Use Opus for hard orchestration decisions, Sonnet for engineering, and Haiku for routine classification.

## Safety and trust

- Third-party plugins can add commands, skills, hooks, or MCP servers. Inspect source and permissions before installation.
- The installer never installs plugins unless explicitly requested.
- Do not invoke deployment, destructive, scheduling, permission, or computer-use capabilities implicitly.
- Security testing must stay within authorized repository and staging scope.
- Keep secrets, tokens, private keys, personal data, and private project memory out of commits.

Read [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## Development and validation

Requirements: Python 3.10+. No third-party Python package is required for validation or scaffold installation.

```bash
python -m unittest discover -s tests -v
python scripts/validate_scaffold.py
```

Pull requests run the same checks through GitHub Actions. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE). Third-party plugin repositories and their content remain subject to their own licenses and terms; they are not bundled here.