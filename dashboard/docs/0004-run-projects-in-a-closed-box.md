# ADR 0004: Run projects only in a closed box

- Date: 2026-12-23
- Status: accepted by the scaffold's author, who did not accept the main remaining risk of [ADR 0003](0003-run-projects-from-the-dashboard.md), asked for a sandbox plan and approved building it.
- Replaces in ADR 0003: how Claude Code is started, found and signed in, page fetching, and what Stop ends. The key, the approvals, the short command list, the guard and the setup check stay.

## Decision

Every stage runs in a Docker container, "the box". Claude Code, its file tools, its hooks and the programs the agents write are all inside. `dashboard/box.mjs` is the only code that talks to Docker. There is no way to run a project outside the box: without Docker, the built image or the sign-in, nothing is created or started, and the page says what to do.

| The box can reach | How |
|---|---|
| The project's folder | Read and write |
| A copy of that project's `.claude`, kept outside the project | Read only |
| The project's own session records, `.agent-work/box-records/<name>/` | Read and write; the dashboard reads them for the floor and statistics |
| The box's Claude sign-in | A Docker volume, `agent-floor-signin` |
| `api.anthropic.com` and `platform.claude.com`, port 443 | Through the gate, the only other program on the box's network |

Nothing else from Windows is handed over. The box runs as an ordinary user without extra Linux rights, on a read-only system, with at most 4 GB of memory, 4 processors and 512 processes.

## Rules that are easy to break later

- **`.claude` is a copy.** Mounting the project's own folder read-only does not work: Windows also finds it as `.CLAUDE` or `CLAUDE~1`, and by those names a program in the box could rewrite the guard. The box now uses a copy made before each run in `.agent-work/box-records/<name>/setup`. If the project's own `.claude` or `.mcp.json` has changed when a run ends, the project is blocked and the page warns, because Claude Code on Windows would still obey it.
- **Before each stage** the settings store is wiped except for the sign-in, which is rewritten first, in one step, so that little else can hide in it and an interrupted cleaning cannot lose it, and the gate and both networks are made anew. Wiping happens in a container that has the same name as the run, so it cannot happen below a box that is still working.
- **Owner label.** Each container says which dashboard port it belongs to. At its start a dashboard removes only boxes of its own port, because having the port proves that the earlier dashboard is gone. Without this, a second dashboard, or the test suite, ended a running box. That happened once during the trial.
- **The guard hook entry is fixed in `runner.mjs`** and written into every project. Until 2026-12-24 it was taken from this computer's `.claude/settings.local.json` and its Python path translated. That failed silently for a fresh copy from Git, which has no such file, and for the form the scaffold's installer writes. Claude Code lets a command through when a hook fails in any way but exit code 2, or when it runs out of its 10 seconds, so the entry ends the guard after 8 seconds and turns every failure into that code. Without the guard script no project is made.
- **The box's output and records are not trusted.** A program in the box can write to both, so the dashboard limits line length, total size, number of files and entries, and what it keeps, and never follows a path out of the project.
- **Claude Code gets `--setting-sources project,local`.** Its user settings lie in the store, where a program in the box can write. Tried on 2026-12-24: without the option, a planted `disableAllHooks` switched the guard off in the middle of a run.
- **The guard is a brake for agents, not a wall.** A program that already runs in the box needs no permission to delete files in the project. The wall is the box.
- **Stop is only called a stop** once Docker confirms that the box is gone.
- **The image is named after its files.** Changing the gate or the Dockerfile means running setup again; an old image is never used by mistake.
- **Docker Engine 28 or later.** Older versions silently ignore the option that closes the box's network towards this computer.

## Alternatives

Claude Code's own sandbox, the existing Ubuntu, a second Windows account and Windows Sandbox were compared and not chosen.

## Consequences

- Docker Desktop has to be open. The dashboard does not start it: started from another program it once failed, and its error window offered to reset everything.
- Packages cannot be installed, web pages cannot be opened, and there is no browser in the box. Web search works. Opening more addresses would be a new decision.
- Your personal Claude Code settings and instructions do not apply in the box. Only the project's own do.
- Stop ends everything in the box, including programs left in the background.
- One box at a time on this computer, also with several dashboards.

## Remaining risks

- **Using the result.** Once you open or start what was built, it runs on Windows with your rights. The same goes for running `git`, an editor's workspace settings or Claude Code in that folder: files such as `.git`, `.vscode`, `.mcp.json` and `CLAUDE.md` can steer them.
- **The box's sign-in and the project can be taken.** Every program in the box can read both and send them out through Anthropic's own address, which has to stay open. It could also swap in another account's sign-in. You can end the box's sign-in without touching your Windows one (user guide, "Remove it again").
- **What the page shows about a run can be faked** by a program in the box: the report, "tests passed", refused actions, files and statistics. An approval is a decision, not a proof.
- **No disk limit.** A program in the box can fill the drive through the project folder or the records.
- **No time limit.** After a crash of the dashboard, the box goes on, and uses your plan, until it finishes or the dashboard starts again.
- Links made in the box cannot be followed from Windows. With Windows Developer Mode on this has not been tried.
- Docker shares one Linux system between containers. That is strong, but weaker than a separate computer.
