# Claude Desktop GUI Guide

This scaffold is built for **Claude Code**. In Claude Desktop, use the **Code** tab. The Code tab runs the same Claude Code engine used by the terminal, so repository-level instructions, custom subagents, and skills work across both surfaces.

> Do not use regular Chat or Cowork as the runtime for this scaffold's project-local Claude Code agents. Open the repository in Code.

## 1. Prepare the folders

Download this repository as a ZIP and extract it. Keep these folders separate:

- **Scaffold source:** the extracted `claude-multi-agent-engineering` folder.
- **Target project:** the repository where you want the agents and workflow skills installed.

The installer intentionally rejects overlapping source and target paths.

## 2. Open the target project

1. Install [Claude Desktop](https://claude.com/download) and sign in.
2. Select **Code**.
3. Start a new local Code session and choose the target project folder.
4. Use **Manual** permission mode for the initial setup so file and command actions are presented for review.

Claude Code in Desktop uses the project folder you selected. It does not require you to upload the repository as chat attachments.

## 3. Ask Claude to install the scaffold

Paste this prompt into the Code session. Replace the sample path with your extracted scaffold location:

```text
Install the Claude Multi-Agent Engineering scaffold from
D:\\Downloads\\claude-multi-agent-engineering into the project folder
currently open in this session.

Inspect the installer and confirm that the source and target paths do not
overlap. First run scripts/install_scaffold.py with --dry-run. Show me the
files that would be copied or updated and every preserved conflict. Do not
install optional plugins. Do not change the scaffold source folder. Wait
for my explicit approval before applying changes.

After I approve, run the same installer without --dry-run. Then run
python scripts/validate_scaffold.py from the target project and report
the actual output. Do not claim validation passed unless the command
returns success.
```

Claude may ask you to approve shell commands and file changes. Review the dry-run summary before approving the actual installation. The installer preserves unrecognized and locally modified files.

## 4. Start a fresh Code session

After installation:

1. Start a new Code session with the target project selected. This ensures the new root `CLAUDE.md` import and local configuration are loaded.
2. Choose **Opus** in the model selector for the main Orchestrator session.
3. Keep the permission mode on **Manual** until you understand the commands and changes being proposed.
4. Type `/` in the prompt box and confirm that the workflow skills are discoverable.

## 5. Run the workflow

Use the skills in this order:

| Skill | What it does |
|---|---|
| `/project-kickoff` | Inspects the project, performs research and product analysis, and creates an approval-ready architecture and task plan. |
| `/implement` | Runs the approved implementation using bounded specialist delegation. |
| `/verify` | Performs an independent implementation audit and targeted correction loop. |
| `/release` | Runs release, security, testing, and documentation gates. |
| `/showcase` | Produces an architecture showcase from the verified implementation. |
| `/memory-review` | Reviews lessons and proposes memory updates. |
| `/capability-check` | Checks which optional integrations are actually available. |

The Orchestrator is the main Code session. The 12 Markdown files in `.claude/agents/` define specialist **subagents** that it can delegate to. They are not 12 independent Desktop sessions, and you do not need to open all of them manually. The workflow activates only the relevant roles and keeps the final architecture and release decisions in the Orchestrator session.

The kickoff skill must stop after presenting its plan. Approve the plan in the conversation before invoking `/implement`.

## 6. Review changes visually

Use the Desktop app's diff and file views to inspect proposed edits. Keep file ownership and acceptance criteria explicit when parallel subagents work on the same project. If the app asks for permission to run a command, inspect the command and its target before approving it.

The scaffold does not automatically authorize deployment, production changes, destructive migrations, credential changes, or third-party plugin installation.

## 7. Optional plugins

The core workflow works without third-party plugins. Optional plugin entries are listed in `capabilities/registry.json`.

Where your Desktop build exposes Plugins/Customize controls, review and install optional extensions through that interface. The repository's `scripts/install_capabilities.py` is a separate CLI-based helper for marketplace entries; it is not required for GUI use.

## 8. Troubleshooting

- **No Code tab:** confirm that your Claude account and plan include Claude Code access.
- **No agents or skills:** confirm the selected folder is the target project root, then start a fresh Code session.
- **Skills are not in the slash menu:** confirm each skill folder contains `SKILL.md` and that you are in Code, not Chat.
- **An agent is not used:** describe the required role in your prompt or use the workflow skill that delegates to it. The Orchestrator activates specialists selectively.
- **Installer conflicts:** read the preserved conflict report. Merge changes manually rather than forcing an overwrite.
- **Python not found:** install Python 3.10+ or use an environment where Python is available. The GUI is the runtime; Python is only needed to execute this scaffold installer and validator.

## References

- [Claude Code overview and Desktop app](https://code.claude.com/docs/en/overview)
- [Claude Code extension model: CLAUDE.md, skills, subagents, hooks, MCP, and plugins](https://code.claude.com/docs/en/features-overview)
- [Claude Help Center: Your first day in Claude Code](https://support.claude.com/en/articles/14552382-your-first-day-in-claude-code)
