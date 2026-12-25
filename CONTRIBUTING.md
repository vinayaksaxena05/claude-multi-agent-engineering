# Contributing

Thanks for helping improve the Claude Multi-Agent Engineering Workflow.

## Before opening a change

1. Check existing issues and discussions for overlapping work.
2. Keep changes focused and explain which workflow, agent, installer, or documentation behavior they affect.
3. Do not add secrets, personal data, private project artifacts, generated run logs, or third-party plugin source code.
4. Do not silently change the model-routing policy, release gates, installer overwrite behavior, or plugin trust boundaries.

## Development setup

- Python 3.10 or newer
- Node 24.2 or newer when changing `dashboard/`
- Git
- Claude Code CLI only when testing Claude Code integration or optional plugin installation

No third-party Python packages are required for the scaffold validator or installer.

## Validate changes

From the repository root:

```bash
python -m unittest discover -s tests -v
python scripts/validate_scaffold.py
node --test "dashboard/*.test.mjs"
```

After changing `dashboard/box/`, `box.mjs`, `runner.mjs` or the guard, also run `node dashboard/box.live.mjs`. It needs Docker and a set-up box.

For installer changes, also run a dry-run against a temporary target:

```bash
python scripts/install_scaffold.py --source . --target ../scaffold-smoke-test --dry-run
```

Do not run the optional plugin installer in CI. It changes the local Claude Code environment and requires interactive review.

## Pull requests

Include:

- The problem being solved and the intended behavior.
- Files and agent roles affected.
- Validation commands and actual results.
- Any compatibility, security, token-cost, or migration implications.
- Documentation updates for changed user-facing behavior.

Never report tests as passing unless they were run.