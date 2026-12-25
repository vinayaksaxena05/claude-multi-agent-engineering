# Changelog

Notable changes to the scaffold are recorded here.

## [Unreleased]

- Added the agent dashboard in `dashboard/`: a local page that shows the agents at work, their files and usage, and runs whole projects in a closed Docker box. Installs copy it without its tests, and leave a project's own `dashboard/` folder alone. It needs Node 24.2 or later, and Docker Desktop for running projects.
- The dashboard repeats the start of a stage by itself, up to ten times, when an antivirus or network has replaced the certificate of `api.anthropic.com`. The box still refuses that certificate.
- The destructive-command guard now asks about any command over 10,000 characters, and no longer takes many seconds on shorter ones made to be hard to check. Claude Code runs a command anyway when the guard runs out of time.
- A first install now switches on the destructive-command guard in `.claude/settings.local.json`. Opt out with `--no-guard`; existing installs are unchanged unless `--guard` is given.
- The destructive-command guard now recognises recursive deletes in any flag order or spelling, PowerShell and Windows command prompt variants, bulk deletes of found files, and recursive deletes in inline code.
- Added unit tests for the guard and its registration.

## [1.2.0] - 2026-12-22

- Made Claude Desktop's Code tab the recommended GUI runtime while retaining CLI compatibility.
- Added GUI-first installation, project selection, model selection, permission-mode, and workflow instructions.
- Clarified that the scaffold's `.claude/agents`, `.claude/skills`, and `CLAUDE.md` are Claude Code project configuration.
- Updated installer messaging and metadata to identify the Desktop Code tab as the recommended surface.
- Documented GUI discovery and troubleshooting for project agents and skills.

## [1.1.1] - 2026-12-22

- Fixed idempotency of the root `CLAUDE.md` import block during repeated installs.
- Added public-repository documentation, security policy, contribution guide, MIT license, and troubleshooting guide.
- Added installer unit tests and GitHub Actions validation across supported Python versions.
- Expanded installation instructions for Windows, macOS, and Linux.

## [1.1.0] - 2026-12-22

- Added a capability registry for the supplied plugins and skills.
- Added optional plugin installation with scope detection and confirmation.
- Added a repeatable Windows and Python-based project installer.
- Added capability discovery guidance and an on-demand `/capability-check` skill.
- Preserved project files during installation and avoided overwriting locally modified managed files.
- Kept Agent Teams opt-in and third-party plugin installation optional.

## [1.0.0]

- Initial hierarchical multi-agent engineering scaffold.
- Added 12 specialist subagent profiles and seven workflow skills.
- Added architecture, verification, security, release, and three-tier memory workflows.