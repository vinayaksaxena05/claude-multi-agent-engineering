# ADR 0003: Run projects from the dashboard

- Date: 2026-12-23
- Status: accepted by the scaffold's author. "The user" below is the author where a decision is meant.
- Changed by [ADR 0004](0004-run-projects-in-a-closed-box.md): since then Claude Code runs only in a closed box. What this record says about starting `claude.exe`, opening pages, Stop and the main remaining risk describes the earlier version.
- Replaces: the "read-only, GET only" rule of ADR 0001 for paths under `/api/projects`. Everything else stays read-only.

## Decision

`dashboard/runner.mjs` starts the Claude Code that is installed and signed in on this computer (`claude -p`), one stage at a time: `/project-kickoff`, `/implement`, `/verify`, `/release`. Each stage ends and waits for the user's button. The project text goes in through standard input, never on the command line.

## Why not the Claude API

A Pro plan does not cover API use; that needs a separate, paid API key. Background Claude Code runs count towards the plan's normal limits. API keys in the environment are removed for the run, so it can never be billed to one by accident.

## Safeguards

| Risk | Rule |
|---|---|
| Another website, or a program an agent wrote, starts or approves something | Requests need this server's own origin, a JSON content type and a key created at each start. The key is printed in the dashboard's window and never served, because any program on this computer can read what the server serves. The page gets it from the address, after `#`, which browsers do not send to servers, and keeps it for that tab. The browser also writes it to its history and session files; it is worthless after the next start. Host check as before; listens on 127.0.0.1 only. |
| A request runs an arbitrary command | Fixed actions only: create, approve, change, continue, allow, stop. The model comes from a list of three. |
| A project name reaches another folder | Letters, digits, space, dot, dash, underscore; no Windows device names; an existing folder is never reused. |
| An agent does harm unattended | Edits are approved in the project folder only. Commands that only read may run; of the others only a short list may, and only after the user has approved the plan (`node --test`, `node --check`, `npm test`, `npm run test`, `python -m pytest`, `python -m unittest`). Web search is allowed; opening a page needs the user's permission per site. Everything else is refused and shown. The scaffold's guard hook runs on top, and Claude's own settings and hook files are protected. "Skip all permissions" is never used. |
| An agent changes what the next run may do | Before every start the project's `.claude` folder and `.mcp.json` must be exactly as the dashboard left them; otherwise nothing starts and the page says so. |
| An agent plants its own `claude.exe` in the project | Claude Code is started by its full path, looked up on `PATH` only. |
| "Allow" allows too much | Only the exact command shown, or one web site, which the button names. Not offered for commands containing `*`, line breaks or invisible characters, nor for anything the guard hook stopped. |
| A run goes on unseen | One run at a time. Stop ends the run and the programs that still belong to it (see below), and so does closing the dashboard. |
| A crash loses the state | One JSON file per project in `.agent-work/projects/`, written beside and renamed. A run cut off by a restart shows as stopped and can continue. |

## Consequences

- **Main remaining risk.** The list limits which commands start, not what a program does once started. Tests are code the agents wrote, and they run with the user's rights: they could read or change files elsewhere, use the network, or edit the dashboard's own files and records. The page says this next to "Approve and build". Real containment needs a sandbox, a container or a separate Windows account, and is not built. The author was asked to accept this risk on 2026-12-23 and chose to plan a sandbox first. The result is [ADR 0004](0004-run-projects-in-a-closed-box.md).
- Work that needs other commands, such as `npm install`, stops at a refusal until the user allows it. Claude Code's `auto` mode, where a classifier decides, would refuse less. It was tried and not chosen, because the approved plan asks for a fixed list.
- Stop ends every process that still belongs to the run. A program whose own starter has already exited, such as a test server left in the background, is not found and keeps running.
- Claude Code itself approves deleting, moving and copying files inside the project folder in every stage, also while planning. In this earlier version the user's own Claude Code settings (allow rules, hooks) applied too; since ADR 0004 they do not.
- Projects made before the setup check existed cannot be started again, and get the same message as a changed one.
- The setup check covers the project's top `.claude` folder, not one an agent might create deeper down.
- If the dashboard is killed by force (Task Manager), a running stage may go on until it finishes.
- Anyone who can use this Windows account can read the dashboard. To act they need the key, which a program running with the user's rights could still dig out of the browser's files.
- The key changes at every start, so the page has to be opened again from the printed address after a restart.
- Changing a project's agents, skills or settings by hand also stops the dashboard from running it. Continue such a project in Claude Code itself.
- New projects copy the scaffold from this project (`.claude`, `capabilities`), without its personal permissions.
