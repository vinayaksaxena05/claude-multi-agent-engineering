# Installation Guide

This scaffold supports **Claude Desktop’s Code tab** and the Claude Code CLI. The GUI path is recommended; you do not need to install or launch the standalone CLI when using Claude Desktop’s Code tab.

## Requirements

- Claude Desktop installed and signed in, with access to the **Code** tab. When signing in with a claude.ai account, Claude Code requires an eligible paid plan.
- Python 3.10+ on the computer where the installer will run.
- Git recommended for the target project.
- Node.js only if you choose to install Ponytail’s lifecycle hooks, or use the agent dashboard (24.2 or later). Running projects from the dashboard also needs Docker Desktop.
- The standalone Claude Code CLI is optional.

Claude Desktop includes Claude Code. Start the desktop app, sign in, and select **Code**. Do not use the regular **Chat** tab or Cowork for this scaffold: its project agents and workflow skills are Claude Code project configuration.

## Recommended: install through Claude Desktop (GUI)

1. Download this repository as a ZIP from GitHub and extract it. Keep the extracted scaffold folder separate from the project that will receive it.
2. Open Claude Desktop and select **Code**.
3. Start a new local Code session and choose the target project folder.
4. Paste a prompt like the following, replacing the path with the location where you extracted the scaffold:

```text
Install the Claude Multi-Agent Engineering scaffold from
D:\Downloads\claude-multi-agent-engineering into the project folder
currently open in this session.

First inspect scripts/install_scaffold.py and the source/target paths.
Run the installer with --dry-run and show me the planned changes and
preserved conflicts. Do not install optional plugins. Do not modify the
scaffold source folder. Wait for my approval.
After I approve, run the same installer without --dry-run, then run
python scripts/validate_scaffold.py from this project. Report the actual
validation output and any conflicts.
```

5. Review the proposed changes in the app. Approve only the expected file operations. The installer preserves unknown and locally modified files.
6. After installation, start a **fresh Code session** for the target project. Select **Opus** in the model selector for the Orchestrator and choose **Manual** permission mode while getting familiar with the workflow.
7. Invoke `/project-kickoff` from the prompt box. Review the discovery and architecture plan. The workflow must stop for your approval before implementation.

After approving the plan, invoke `/implement`, then `/verify`, and finally `/release`. Use `/showcase` and `/memory-review` when appropriate. Skills with `disable-model-invocation: true` are intentionally user-invoked, so select them from slash commands or type their names.

## Discover agents and skills in the GUI

- Open the repository itself as the working folder, not its parent or a different project.
- Start a new Code session after installing or changing project-level configuration.
- Type `/` in the prompt box to find the seven workflow skills. You can invoke `/project-kickoff`, `/implement`, `/verify`, `/release`, `/showcase`, `/memory-review`, and `/capability-check`.
- The 12 files in `.claude/agents/` are custom subagents. The Orchestrator delegates to them when a workflow step calls for their role; they are not 12 separate sessions that must all be opened manually.
- Keep the main session on Opus. The specialist agents use the model aliases declared in their frontmatter.
- Review file changes through the Desktop diff view. Keep permission mode on Manual until you are comfortable with each action.

## Optional: Windows installer from PowerShell

The GUI route can ask Claude Code to run the same installer for you. To run it yourself instead:

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project" -DryRun
.\install.ps1 -TargetPath "D:\Projects\my-project"
```

## Optional: macOS / Linux installer from a terminal

```bash
python3 scripts/install_scaffold.py \
  --source "$PWD" \
  --target "/path/to/my-project" \
  --dry-run
```

Review the preview, then apply without `--dry-run`:

```bash
python3 scripts/install_scaffold.py \
  --source "$PWD" \
  --target "/path/to/my-project"
```

Validate and start the CLI session only when you prefer the terminal:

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
- Copies the agent dashboard to `dashboard/`. If the project already has a folder of that name, it is left alone and the dashboard is not installed.
- Tracks files it manages in `.agent-work/scaffold-install-state.json`.
- On a first install, switches on the destructive-command guard in `.claude/settings.local.json`.

It preserves files it does not recognize and files that differ from the previously installed scaffold version. It does not replace a conflicting local file. Review the printed conflict list and merge manually.

The installer does not copy the scaffold's own `README.md`, `install.ps1`, `.github/`, tests, setup guides, or temporary bootstrap assets into the target project.

## Destructive-command guard

The guard is a hook that asks for confirmation before common risky shell commands, such as recursive deletes, force pushes and `terraform destroy`. It needs Claude Code 2.1.139 or later.

- It asks about any command over 10,000 characters without reading it.
- It is a safety net, not a boundary: it asks rather than blocks, and it cannot see what a script file does when a command runs it.
- The entry holds the path of the Python that ran the installer, so it goes in `.claude/settings.local.json`. Keep that file out of Git. If that Python moves, commands run without the guard and Claude Code reports a hook error; delete the guard's entry and rerun the installer with the option below.
- Existing settings are kept. If they cannot be read, the installer leaves them alone and says the guard is off.
- Install without it: `--no-guard`, or `-NoGuard` with `install.ps1`.
- Switch it off later: delete its entry under `hooks` in `.claude/settings.local.json`. Later installer runs leave it off.
- Switch it on in an existing project: rerun the installer with `--guard`, or `-Guard` with `install.ps1`.

## Agent dashboard

Run `node dashboard/server.mjs` in the project folder and open the printed address. Setting up the Docker box, use and removal are described in the [dashboard guide](../dashboard/README.md). If you do not want it, delete the `dashboard` folder. Running the installer again puts it back.

## Optional plugin installation

Third-party plugins are **not required** for the core agents or skills. You can manage available plugins through Claude Code's Plugins/Customize interface when your Desktop build exposes it. The repository's `scripts/install_capabilities.py` helper is a CLI-based alternative for the listed marketplace entries; it checks Claude Code version and existing plugin scopes, then prompts before each install.

```powershell
.\install.ps1 -TargetPath "D:\Projects\my-project" -InstallPlugins -PluginScope project
```

Review every plugin source and permission before installing. Do not use `-Yes` until you have reviewed all sources. See [plugins and skills](capabilities-and-plugins.md).

## Upgrade an existing scaffold

Run the installer against the same target. Previously managed files that remain unchanged since the last install can be updated. Locally modified or unknown files are preserved and reported as conflicts. Back up the target repository before a major upgrade.

## Removal

There is no automatic destructive uninstaller. Remove the scaffold-managed files listed in `.agent-work/scaffold-install-state.json` only after inspecting them. Remove the marked import block from root `CLAUDE.md` manually. Keep your own agents, skills and project documentation.

## Scope limitations

The scaffold does not automatically configure MCP servers, grant permissions, enable third-party hooks, deploy applications, or change production infrastructure. Those actions require separate review and explicit authorization.
