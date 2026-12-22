# Capability Registry

The canonical list is [registry.json](registry.json). It distinguishes marketplace-installable plugins, first-party/runtime-gated capabilities, and user-reported skill names that must be discovered at runtime.

## Registry rules

- A catalogue entry is not proof that an item is installed or available.
- Only entries marked `install_strategy: marketplace` may be offered to the optional plugin installer.
- `detect_only` entries must never be sent to `claude plugin install`.
- A capability that is unknown in the target environment is reported as unknown, not silently treated as missing or installed.
- Review third-party plugin source, commands, hooks, MCP servers and permissions before installing.

## Current verified plugin sources

| Plugin | Marketplace source | Plugin ID | Notes |
|---|---|---|---|
| Ponytail | `DietrichGebert/ponytail` | `ponytail@ponytail` | Lifecycle hooks require Node.js on PATH. Review hook permissions. |
| Unslop | `heydamir/unslop` | `unslop@heydamir` | Keep scoped to deliberate UI polish. |
| EGM | `google/elephant-goldfish-model` | `egm@egm` | Optional design/review workflow. |
| Document Skills | `anthropics/skills` | `document-skills@anthropic-agent-skills` | Anthropic skill bundle. |
| Example Skills | `anthropics/skills` | `example-skills@anthropic-agent-skills` | Anthropic reference/example bundle. |

The Claude Platform capability is runtime/account dependent and is detection-only.

## Custom and user-reported skills

The registry records `data-quality`, `etl-review`, `pipeline-debug`, `sql-review`, and `claude-api` as names to check, not as plugins this project can install. Their availability may depend on the user's private environment, plugin list, account, or local skill folders.

Run `/capability-check` in Claude Code to inspect what is actually discoverable. The audit must not print credentials or change plugin settings.
