# Plugins and Skills

## Included locally

Seven workflow skills are included in this scaffold:

| Skill | Purpose |
|---|---|
| `/project-kickoff` | Intake, research, product analysis, architecture and user approval |
| `/implement` | Bounded multi-agent implementation and integration |
| `/verify` | Independent implementation audit and bounded correction loop |
| `/release` | Final application, security and documentation gates |
| `/showcase` | Architecture showcase from the verified implementation |
| `/memory-review` | Classify lessons and propose memory updates |
| `/capability-check` | Check installed/discoverable optional capabilities |

## Using the scaffold in Claude Desktop

Open the target repository in Claude Desktop's **Code** tab. The Code tab uses the Claude Code engine, so the project-local `.claude/agents/`, `.claude/skills/`, and root `CLAUDE.md` configuration are shared with the CLI. Type `/` in the prompt box to discover the workflow skills. The Orchestrator delegates to custom subagents as needed; do not open one Desktop session per agent.

The regular Chat and Cowork surfaces are not the target runtime for this repository's Claude Code subagents. Use Code for the project workflow. See [the Desktop GUI guide](desktop-app.md).

## Optional plugins

The registry records current install identities and sources. The optional CLI installer only handles marketplace entries, checks Claude Code version and existing plugin scopes, then prompts before each install. The core scaffold does not depend on third-party plugins. Where the Desktop app exposes Plugins/Customize controls, manage optional extensions there; otherwise use the CLI helper.

| Plugin | Install ID | Marketplace source | Recommended use |
|---|---|---|---|
| Ponytail | `ponytail@ponytail` | `DietrichGebert/ponytail` | Compact, restrained implementation and review guidance |
| Unslop | `unslop@heydamir` | `heydamir/unslop` | A final, explicitly scoped UI polish pass |
| EGM | `egm@egm` | `google/elephant-goldfish-model` | Substantial or ambiguous design and specification review |
| Document Skills | `document-skills@anthropic-agent-skills` | `anthropics/skills` | Document-format workflows |
| Example Skills | `example-skills@anthropic-agent-skills` | `anthropics/skills` | Reference and example workflows |

Add and install through the optional installer after reviewing the source:

```bash
python scripts/install_capabilities.py --target . --scope project
```

The installer checks for Claude Code v2.1.292 or later. This version floor is for shell-based marketplace installation, not for the agent/skill scaffold itself.

## Runtime discovery matters

A skill name in the registry is not proof that the skill is installed. Items such as `data-quality`, `etl-review`, `pipeline-debug`, `sql-review`, and `claude-api` are catalogued as user-reported/custom capabilities only. They may be supplied by local files, a private marketplace, or another environment. The scaffold does not fabricate empty copies or assume they exist.

Use `/capability-check` and Claude Code's `/plugin` and `/agents` commands to inspect the actual environment.

## Safety

A plugin may contain executable hooks, agents, skills, commands or MCP servers. Review its source and permissions before install. Keep plugins disabled unless needed, and do not automatically invoke deployment, scheduling, permission-management, computer-use or other consequential capabilities.
