# Agent dashboard architecture

A local view of this project's Claude Code sessions, and a way to run new projects through the scaffold's stages. Node 24.2 or later, ES modules, no dependencies. User instructions are in the [user guide](../README.md).

## Pieces

| File | Job |
|---|---|
| `dashboard/reader.mjs` | The only code that knows the transcript format. Builds session lists and snapshots |
| `dashboard/files.mjs` | Reads one deliverable, with the refusal rules of [ADR 0002](0002-serve-deliverable-contents.md) |
| `dashboard/prices.mjs` | API list prices and the cost of one reply. Update the table and its date when prices change |
| `dashboard/runner.mjs` | Runs a project stage by stage and keeps its record ([ADR 0003](0003-run-projects-from-the-dashboard.md)) |
| `dashboard/box.mjs` | The only code that talks to Docker: prepares, starts and stops the closed box every stage runs in ([ADR 0004](0004-run-projects-in-a-closed-box.md)). By hand: `setup`, `signin` |
| `dashboard/box/` | The box's image, the gate that is its only way out, and the cleaning before each run |
| `dashboard/box.live.mjs` | Tries to break out of the real box. Needs Docker |
| `dashboard/server.mjs` | HTTP server, and the checks on every request |
| `dashboard/index.html` | The whole page: styles, drawings and script |
| `dashboard/fixtures/` | Fake transcripts and stand-ins for Claude Code and the box, for tests |

## Data flow

```mermaid
flowchart LR
  T[Claude Code transcripts] -->|read only| R[reader.mjs]
  A[.claude/agents file names] --> R
  R --> S[server.mjs on 127.0.0.1]
  S -->|JSON| P[index.html in the browser]
  P -->|GET every 2 s| S
  P -->|POST with key| S
  S --> J[runner.mjs]
  J -->|one stage at a time| C[claude -p in the box]
  C -->|only way out| G[gate] --> N[Anthropic]
  C --> B[.agent-work/box-records]
  B -->|read only| R
  J <--> K[.agent-work/projects]
```

The diagram source is [architecture.mmd](architecture.mmd).

The reader keeps a byte offset per file, reads only new bytes and keeps only the fields it needs. It reads all sessions on each request, one request at a time. The page fetches the session list on every fifth poll.

## Status rules in brief

- A run starts at the agent's launch record, or at its first activity.
- A task notification ends it: `completed`, `failed`, `stopped` or `unknown`. An agent that broke off is `failed`, taken from the launching call's error. Activity more than 1 s later starts a new run.
- An open run is `ended` if its metadata says finished and it has been silent for 10 s. Otherwise it is `running`, or `quiet` after 5 minutes.
- The main session is `running` while a turn is open. A turn ends on a final reply, an interrupt or 5 minutes of silence.

The full rules and the API shape are in the [contract](contract.md). The choice to read transcripts is recorded in [ADR 0001](0001-read-transcripts-not-hooks.md).

## Security boundaries

- Listens on `127.0.0.1` only. `GET` only, except `POST` under `/api/projects`, which also needs the server's own origin, a JSON body and the start-up key, which is printed and never served.
- Project text reaches Claude Code through standard input, never the command line. Runs may edit, delete, move and copy files in the project folder and start a short list of test commands once the plan is approved; everything else is refused. A project whose agent setup changed is not started. The guard hook runs on top: the dashboard writes its entry into every project itself and does not take it from this computer's settings.
- All of that happens in a Docker container that can reach the project folder, its own records, its own sign-in and two Anthropic addresses. There is no other way to run a project.
- Rejects any `Host` other than `localhost` or `127.0.0.1` with the listening port, to block DNS rebinding.
- Sends a restrictive Content-Security-Policy with the page, no CORS headers, and errors without paths.
- Refuses API requests that a browser marks as coming from another site. API responses are not cached.
- Session IDs must be UUIDs.
- The reader opens transcripts for reading only.
- Prompts, commands, URLs and outputs are not sent by the state and statistics endpoints. Task descriptions, file names, project-relative paths and the contents of listed deliverables are. `/api/projects` also sends the user's idea, final reports and refused commands.
- There is no authentication.

## Tests

The tests and `dashboard/fixtures/` are kept in the scaffold's repository and are not installed into projects. From the repository's folder:

```powershell
node --test "dashboard/*.test.mjs"
```

All 149 passed on 2026-12-25 with Node 24.13.0 on Windows 11. On Linux 148 passed and one, about Windows paths, is skipped. The scaffold's CI workflow runs them on Linux. `node dashboard/box.live.mjs` checks the real box; it needs Docker and a set-up box, and works in every project.

`page.test.mjs` runs only the script between `//<pure>` and `//</pure>` in `index.html`. It also runs the whole page script against a stand-in browser, which finds errors at load. What the page looks like and what its buttons do has no automated test.

## If the transcript format changes

The format was observed on Claude Code 2.1.355. Change `dashboard/reader.mjs`:

| What changed | Where |
|---|---|
| Row types, launch records, notifications, tool calls, token usage | `ingest` |
| When a turn ends | `endsTurn`, `turnsOf` |
| Run status | `runsOf` |
| Folder layout, agent files, metadata | `createReader` (project folder), `load`, `loadAll` |
| Which tools count as writing files | `WRITERS`, `deliverablesOf` |

Then update `fixtures/build.mjs` and the tests. A new agent role also needs `GROUPS` in the reader, and `FLOORS` and its drawing in `M` in the page.
