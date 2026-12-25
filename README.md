# Claude Multi-Agent Engineering Workflow

[![Validate scaffold](https://github.com/vinayaksaxena05/claude-multi-agent-engineering/actions/workflows/validate.yml/badge.svg)](https://github.com/vinayaksaxena05/claude-multi-agent-engineering/actions/workflows/validate.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A reusable **Claude Code** starter kit designed for the **Claude Desktop app’s Code tab (GUI)** and the terminal. Run a disciplined, token-aware engineering workflow with one Opus Orchestrator and 12 specialist subagents. It includes project discovery, implementation, independent verification, security review, release testing, documentation, and persistent engineering memory.

> **Status:** v1.2.0. Agent profiles, workflow skills, installer, capability registry and documentation are published. GitHub Actions validation is configured; confirm the latest run before treating the scaffold as CI-verified. Claude Code runtime behavior and marketplace plugin installation still need testing in the target environment.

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

The Orchestrator is the primary Claude Code session in the Desktop app’s Code tab (or the CLI), not a worker subagent. See [system overview](docs/architecture/system-overview.md) and [editable diagrams](docs/architecture/).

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

## Quick start (Claude Desktop GUI)

The recommended surface is **Claude Desktop → Code**. The Code tab runs Claude Code locally and understands this repository’s project-level `CLAUDE.md`, custom subagents, and skills. A paid Claude plan is required when signing in with a claude.ai account.

1. Install [Claude Desktop](https://claude.com/download), sign in, and open the **Code** tab.
2. Download this repository as a ZIP and extract it. Keep the extracted scaffold folder separate from the project where you want to install it.
3. In Claude Desktop’s **Code** tab, open the target project folder.
4. Ask Claude to install the scaffold from the extracted folder. Replace the example path with the actual path on your computer:

   ```text
   Install the Claude Multi-Agent Engineering scaffold from
   D:\Downloads\claude-multi-agent-engineering into the project folder
   currently open in this session. Inspect the installer first. Run it in
   dry-run mode and show me the planned changes and any conflicts. Do not
   install optional plugins. Wait for my approval before applying the install.
   After approval, run the installer normally and run
   scripts/validate_scaffold.py from the target project. Do not modify the
   extracted scaffold source folder.
   ```

5. Start a **new Code session** for the target project so the installed project instructions are loaded. Choose **Opus** in the model selector for the Orchestrator and use **Manual** permission mode while you review the first changes.
6. Enter `/project-kickoff`. The Orchestrator will use the relevant specialist subagents, create an approval-ready plan, and stop for your approval before implementation.

After approving the plan, continue with `/implement`, `/verify`, and `/release`. Use `/showcase` and `/memory-review` when relevant.

See the [Claude Desktop GUI guide](docs/desktop-app.md) for the full workflow, agent/skill discovery checks, and troubleshooting.

### Terminal alternative

The CLI remains supported. From the extracted scaffold folder:

**Windows**

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project" -DryRun
.\install.ps1 -TargetPath "D:\Projects\my-project"
```

**macOS / Linux**

```bash
python3 scripts/install_scaffold.py \
  --source "$PWD" \
  --target "/path/to/my-project" \
  --dry-run
```

Review the preview, then repeat without `--dry-run`. Validate the target with `python scripts/validate_scaffold.py`.

## What gets installed

- 12 specialist subagent definitions under `.claude/agents/`.
- Seven workflow skills under `.claude/skills/`.
- A detailed operating contract at `.claude/agent-workflow/CLAUDE.md`, imported by a clearly marked block in the project's root `CLAUDE.md`.
- Capability registry and optional plugin/skill guidance.
- Architecture, security, documentation, decision and memory templates.
- The [agent dashboard](#agent-dashboard) in `dashboard/`.
- A safe installer that preserves unknown and locally modified files.

The full inventory is documented in [the capability registry](capabilities/registry.json) and [agent usage matrix](capabilities/agent-usage-matrix.md).

## Agent dashboard

A page on your own computer that draws the agents as a factory floor: who is working, who failed, what they delivered and what it used. It can also run a whole project, from an idea to a release check, with your approval between the stages.

```powershell
node dashboard/server.mjs
```

- Watching needs only Node 24.2 or later. There are no packages to install.
- Running projects also needs Docker Desktop and a one-time setup, because projects run only in a closed Docker box. They use your own Claude plan.
- It was built and tried on Windows 11. Its automated tests also pass on Linux; the box has not been tried on macOS or Linux.

See the [dashboard guide](dashboard/README.md) for setup, limits and removal, and its [security review](dashboard/docs/security-review.md).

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
- A first install switches on a hook that asks before common destructive commands. See [the guard](docs/installation.md#destructive-command-guard) for its limits and how to turn it off.
- Do not invoke deployment, destructive, scheduling, permission, or computer-use capabilities implicitly.
- Security testing must stay within authorized repository and staging scope.
- Keep secrets, tokens, private keys, personal data, and private project memory out of commits.

Read [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## Development and validation

Requirements: Python 3.10+, and Node 24.2+ for the dashboard tests. No third-party Python package is required for validation or scaffold installation.

```bash
python -m unittest discover -s tests -v
python scripts/validate_scaffold.py
node --test "dashboard/*.test.mjs"
```

Pull requests run the same checks through GitHub Actions. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE). Third-party plugin repositories and their content remain subject to their own licenses and terms; they are not bundled here.