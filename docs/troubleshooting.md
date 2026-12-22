# Troubleshooting

## Agents or skills do not appear in Claude Desktop

- Confirm you opened the project in the **Code** tab, not regular Chat or Cowork.
- Confirm the selected folder is the project root that contains `CLAUDE.md` and `.claude/`.
- Start a new Code session after installing or changing project instructions, agents, or skills.
- Confirm `.claude/agents/` contains the 12 agent Markdown files and `.claude/skills/` contains the seven skill folders with `SKILL.md` files.
- Type `/` in the prompt box to discover skills. The Orchestrator delegates to subagents when required; you do not need to create 12 parallel sessions.
- If the files exist but discovery is stale, close and reopen the project or start another fresh Code session.

## PowerShell cannot find Python

Install Python 3.10+ and ensure `python` or `py` is available on PATH. The PowerShell wrapper checks both.

## Installer preserved a conflicting file

This is intentional. The installer preserves unknown files and scaffold-managed files whose contents have changed since installation. Compare the new scaffold copy with the target and merge the change manually.

## Root CLAUDE.md already contains instructions

The installer adds a marked import block and preserves the existing text. Review the merged file after installation.

## Validation reports missing agents or skills

Run the installer again, check the copy summary, then run:

```bash
python scripts/validate_scaffold.py
```

The validator expects the complete scaffold, including `capabilities/registry.json`.

## Plugin installation skipped or failed

- For the CLI marketplace installer, confirm `claude --version` is v2.1.292 or later. The core GUI workflow does not require the standalone CLI.
- Confirm `claude plugin list` runs successfully.
- Review the exact marketplace source and account permissions.
- In the Desktop app, inspect the Plugins/Customize area when available; in the CLI, use `/plugin` for marketplace and plugin status.
- Install only the specific plugin needed.
- Restart Claude Code or use `/reload-plugins` when requested.

Ponytail's hook integration also requires Node.js on PATH. If Node is unavailable, its prompt/skill content may still work but its hooks may not.

## An optional skill is not found

The registry includes custom/user-reported names as discovery hints, not guaranteed installations. Inspect the project and user skill directories and the current plugin inventory. Do not create a placeholder skill with the same name.

## Agent Teams are unavailable

Agent Teams are opt-in/experimental. The workflow uses standard Claude Code subagents by default and does not depend on Agent Teams.
