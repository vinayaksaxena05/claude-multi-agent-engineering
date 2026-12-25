# Agent dashboard contract

The API and the rules behind it, as built and tested against Claude Code 2.1.355 on 2026-12-23. The [overview](architecture.md) explains the pieces.

## API

Reading is `GET`:

| Path | Returns |
|---|---|
| `/` | The page |
| `/api/sessions` | `[{ id, lastActivity, agentCount }]`, newest first |
| `/api/state[?session=<uuid>]` | A snapshot. Without a session: the most recently active one that has agents, else the most recently active one |
| `/api/stats` | Usage per role for every session |
| `/api/file?session=<uuid>&path=<path>` | One deliverable. The path must be on that session's own list |
| `/api/projects` | Projects started from the dashboard, and the Claude plan's limits |

Add `project=<name>` to state, sessions, stats or file to read a project started from the dashboard. There the default session is simply the newest one.

Acting is `POST` with JSON and the header `X-Dashboard-Key`, and only from the dashboard's own page (see [ADR 0003](0003-run-projects-from-the-dashboard.md)):

| Path | Body |
|---|---|
| `/api/projects` | `{ name, idea, model: "sonnet"\|"opus"\|"haiku" }` |
| `/api/projects/<name>/approve` | `{ seen, text? }` |
| `/api/projects/<name>/change` | `{ text }` |
| `/api/projects/<name>/continue`, `/stop` | `{}` |
| `/api/projects/<name>/allow` | `{ seen, index }`, an index into the last run's refused actions |

`seen` is the number of runs the page showed. If the project has moved on, the answer is 409.

| Code | When |
|---|---|
| 400 | Session id is not a UUID, the URL is malformed, something in a request is missing or too long, or a project name is not allowed |
| 403 | A file is refused (secret-looking name, link out of the project); a POST does not come from the page or lacks the key; `Host` is not `localhost` or `127.0.0.1` with the listening port, or a browser marks an API request as coming from another site |
| 404, 405 | Unknown session, project, file or path; other methods |
| 409 | The name is taken, another project is running, or the project has moved on |
| 413, 415 | A file over 2 MB or a request over 64 KB; a binary file |
| 500 | Unexpected failure, a project folder could not be created or filled, or this project has no guard to pass on. The body never contains paths of this computer |
| 503 | `index.html` is missing, or the box cannot be used (Docker missing, off or too old; not built, not signed in, busy, being cleaned or not ended, or Docker could not set it up). The body says what to do |

Snapshot:

    { session, generatedAt, quietAfterMs, lastActivity, sourceError, parseErrors,
      orchestrator: { model, status: "running"|"idle", lastActivity, calls: [Call], turns: [{ startedAt, endedAt|null }] },
      roles: [{ name, group }],
      agents: [{ id, role, description, model, status, runs: [Run], calls: [Call], tokens }],
      deliverables: [{ path, agentId, role, changes: [time] }], unlisted }
    Call = { at, tool, target }      Run = { startedAt, endedAt|null, status }

- Times are ISO strings in UTC. `sourceError` is null or a short sentence; then the lists are empty and the code is still 200.
- `target` is a file's base name or null. Prompts, commands, URLs, patterns and outputs are never sent.
- `tokens` is the agent's last message: input, cache read, cache creation and output. It matches the total Claude Code reports for one run. It is not usage or cost, and must not be added up across agents.
- `deliverables` are files inside the project from successful Write, Edit, MultiEdit and NotebookEdit calls, by agents and by the main session (`agentId: "main"`), plus everything else in the `.agent-work/runs/<run>/` folders the session wrote to (`agentId: null`, time = file time, at most 500 per folder, reports first; `unlisted` counts the rest). Other files written by shell commands are not included. For a project started from the dashboard, files from its other stages are listed too, with `role: "earlier"`.

Statistics: `{ generatedAt, pricesAsOf, skipped: { sessions, lines }, sessions: [{ id, lastActivity, agentCount, rows }] }`. A row is one role: agents, runs, activeMs, models, input, cacheWrite, cacheRead, output, costUsd, replies, unpriced, calls, errors, files, tools. Replies and calls are counted once by id, across sessions too: a forked session's copies belong to the original. `costUsd` uses the API list prices in `dashboard/prices.mjs`; replies without a known price are counted in `unpriced`.

Projects: `{ parent, limits, busy, stages, projects: [{ name, idea, model, createdAt, stage, status, note, resetsAt, session, runs }] }`. Stage is `plan`, `build`, `check` or `release`. Status is `running`, `waiting` (for the user), `paused` (plan limit), `stopped`, `failed` or `done`. A run is `{ stage, kind, startedAt, endedAt, began, reply, denied: [{ tool, detail, rule }] }`. A start cut off by a replaced certificate before the first reply is repeated up to ten times as the same run; meanwhile the status stays `running` and `note` says so. Unlike the other endpoints, this one contains the user's idea, the final reports and refused commands.

## Agent status

`running`, `quiet`, `completed`, `failed`, `stopped`, `ended` (outcome unknown) or `unknown`. An agent has the status of its last run.

1. A run starts at the main transcript's `async_launched` row for the agent. Without one, at the agent's first activity.
2. It ends at the launching call's own result with `status: "completed"` (an agent that ran in the foreground), at that call's error starting with `Error: Agent terminated early` (`failed`; matched by the `toolUseId` in the agent's metadata), or at a main-transcript row with `type: "queue-operation"`, `operation: "enqueue"` and content starting `<task-notification>`. `killed` becomes `stopped`; an unrecognised word becomes `unknown`. The same text anywhere else is ignored.
3. Activity is only `assistant` and `user` rows in the agent's file, judged by timestamp and never by position. Rows older than the launch are inherited from the parent.
4. Activity more than one second after an end starts a new run: the agent was resumed.
5. An open run is `ended` if `meta.json` says `finished` and nothing has happened for 10 seconds, `running` if there was activity in the last 5 minutes, otherwise `quiet`.

`agent-acompact-*` files are not agents.

## Main session

It is `running` while its last turn is open. A turn ends at an assistant row whose `stop_reason` is set and is not `tool_use` or `pause_turn`, at a `[Request interrupted by user` row, or after 5 minutes of silence. Injected context, compaction summaries and local commands such as `/model` neither start nor end a turn.

## What was observed

| Case | Observed |
|---|---|
| Completed, stopped, resumed after a stop, resumed after completing | Yes. While a resumed agent runs, `finished` is absent from `meta.json` |
| Silence while working | Up to 112 seconds in 379 gaps between rows |
| Foreground agent | Yes, in background runs (`claude -p`) |
| Failed | Yes, twice: agents that broke off on an API error. A task notification with `failed` was not observed and is tested with invented data only |
| Turn limit reached, waiting for permission | No. These follow the rules above and are tested with invented data only |
