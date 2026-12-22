# Installation Guide

## Requirements

- Claude Code CLI installed and authenticated.
- Python 3.10 or later.
- Git recommended.
- For Ponytail's lifecycle hooks, Node.js must be available on PATH.
- Marketplace installation from a shell requires Claude Code v2.1.292 or later.

Check your environment:

```powershell
claude --version
python --version
git --version
node --version
```

Node is only required for the Ponytail hook integration; the scaffold and local workflows do not require Node by themselves.

## Install on Windows

1. Clone this repository or download and extract its ZIP.
2. Open PowerShell in the scaffold directory.
3. Preview the change:

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project" -DryRun
```

4. Apply it:

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project"
```

5. Validate and open the target project:

```powershell
python "D:\Projects\my-project\scripts\validate_scaffold.py"
Set-Location "D:\Projects\my-project"
claude --model opus
```

## Install on macOS / Linux

From the downloaded/cloned scaffold repository:

```bash
python3 scripts/install_scaffold.py \
  --source "$PWD" \
  --target "/path/to/my-project" \
  --dry-run
```

Review the preview, then apply:

```bash
python3 scripts/install_scaffold.py \
  --source "$PWD" \
  --target "/path/to/my-project"
```

Validate and start the main Orchestrator session:

```bash
python3 /path/to/my-project/scripts/validate_scaffold.py
cd /path/to/my-project
claude --model opus
```

## What the installer changes

- Copies the agent and skill files into `.claude/`.
- Installs the operating contract to `.claude/agent-workflow/CLAUDE.md`.
- Adds a clearly marked import block to the root `CLAUDE.md`.
- Copies the scaffold's project docs, templates and capability registry.
- Tracks files it manages in `.agent-work/scaffold-install-state.json`.

It preserves files it does not recognize and files that differ from the previously installed scaffold version. It does not replace a conflicting local file. Review the printed conflict list and merge manually.

The installer does not copy the scaffold's own `README.md`, `install.ps1`, `.github/`, tests, or temporary bootstrap assets into the target project.

## Optional plugin installation

Plugins are opt-in and third-party code can add skills, agents, hooks and MCP servers. Review each plugin source and the capabilities registry before installing.

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project" -InstallPlugins -PluginScope project
```

The installer prompts separately for each missing plugin. Do not use `-Yes` until you have reviewed every source and permission. Install only what the project needs; you do not need every plugin for every project.

To check plugin status:

```bash
claude plugin list
```

Then open Claude Code and inspect `/plugin`, `/agents`, `/doctor`, and skill discovery. Use `/reload-plugins` or restart the session if the installation summary requests it.

## Verify the installed agent and skill inventory

Run:

```bash
python scripts/validate_scaffold.py
```

In Claude Code, verify the agent profiles using `/agents`. Try `/project-kickoff` to start the workflow. The Orchestrator must stop at the approval gate before coding begins.

## Upgrade an existing scaffold

Run the new installer against the same target. Previously managed files that remain unchanged since the last install can be updated. Locally modified or unknown files are preserved and reported as conflicts. Back up the target repository before a major upgrade.

## Removal

There is no automatic destructive uninstaller. Remove the scaffold-managed files listed in `.agent-work/scaffold-install-state.json` only after inspecting them. Remove the marked import block from root `CLAUDE.md` manually. Keep your own agents, skills and project documentation.

## Scope limitations

The scaffold does not automatically configure MCP servers, grant permissions, enable third-party hooks, deploy applications, or change production infrastructure. Those actions require separate review and explicit authorization.
