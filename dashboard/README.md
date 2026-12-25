# Agent dashboard user guide

The dashboard is a web page, titled "Agent floor", that draws this project's Claude Code sessions as a factory. It shows which agents are working, which have finished and which need a look. You can open the files they deliver, see what each agent used, and run a whole project from a plan to a release check without opening Claude.

The Floor and Statistics pages do not show prompts, replies, commands or command output, and cannot tell that Claude Code is waiting for your permission.

## What you need

- Node 24.2 or later. No packages to install.
- The `dashboard` folder inside a project that has the agent scaffold (`.claude` and `capabilities`). Run every command here from that project folder.
- For the Floor and Statistics: at least one Claude Code session run in this project.
- For Projects: a Claude plan you can sign in to (for example Pro), an internet connection, Docker Desktop with Docker Engine 28 or later, and the box set up once (below). If you install Docker while the dashboard is running, start the dashboard again. Your own Claude Code on Windows is not used for this.

## Start, open and stop

In PowerShell, from the project folder:

```powershell
node --version                      # must be 24.2 or later
node dashboard/server.mjs           # prints two addresses
```

Open one of the printed addresses in a browser:

- The short one, `http://127.0.0.1:4317`, shows everything but cannot start or approve anything.
- The long one, ending in `#key=...`, can also order and approve projects. Keep it to yourself. It changes at every start. The browser keeps it in its history until then, where a program running on this computer could read it.

If the page is already open without the key, paste the long address into the box on the Projects page.

To stop, press Ctrl+C in the window where the server runs.

To use another port, set it before you start, then open the address that is printed:

```powershell
$env:PORT = 5000
node dashboard/server.mjs
Remove-Item Env:PORT                # after stopping, to return to 4317
```

## Set up the box for projects

Projects run in a closed box in Docker, never directly on your computer. Set it up once, from the project folder:

1. Open Docker Desktop from the Start menu and wait until it is running. If it ever reports an error, choose "Quit", not "Reset to factory defaults".
2. Run:

   ```powershell
   node dashboard/box.mjs setup
   ```

   The first time this downloads about 1 GB. If the box is not signed in to Claude yet, your browser opens. Sign in, copy the code and paste it into the terminal window.

The sign-in is kept in Docker, separate from your Windows one, and lasts about four weeks. To sign in again:

```powershell
node dashboard/box.mjs signin
```

## Reading the page

**The top.** On the right, pick a session, or leave "Latest session". This is the most recently active session that has agents. "Night shift" and "Day shift" change the colours. On the left, the headline sums up what is happening. The numbers below it count agents by status; select one to highlight those rooms.

**The building.** The main session and each project agent role have a room. Other agents share the "Other agents" room. A lit room with a moving machine is working. A room shows its latest tool call, or a call count when finished. A mark such as "×2" means several agents share the room; the room shows the one that most needs attention. The smoke and the falling blocks are decoration for new calls and new files.

| Status | Meaning |
|---|---|
| Not used | No agent has used this room |
| Running | Working now |
| Quiet | Nothing new for more than 5 minutes. It may be stuck, or busy with something long |
| Completed | Claude Code reported that it finished |
| Failed | Claude Code reported that it failed |
| Stopped | It was stopped before finishing |
| Ended, outcome unknown | Marked finished, but no result was reported |
| Unknown | A result was reported that the dashboard does not recognise |

The main session room reads "Directing the shift" or "Idle". "No reading" means the data could not be read.

**Rooftop signs.** A red sign is a failed agent. A yellow sign is a quiet one. Up to five show at once. "Take sign down" hides a sign and drops that agent from the headline, on this page only; "Put signs back" restores them. Reloading or changing session also restores them.

**Recorder and replay.** The strip is the session's timeline. Drag the slider to see an earlier moment. "Replay the shift" plays it at 30 times speed. "Live" returns to now. The past view is rebuilt mainly from tool calls, so it is less exact than the live view. It does not show models or token counts.

**Ticket.** Select a room, a sign or a log line to open an agent's ticket. It shows the task description, status, time, tool calls, delivered files and latest calls. While live it also shows the model and tokens. The token figure comes from the agent's last message (input, cache and output). It is not a bill or a running total. Close with "Close", Escape or a click outside. A ticket stops updating while you have text in it selected.

**Log.** The 50 newest tool calls. Filter by Edits, Reads, Commands or Web. Other tools appear only under All.

**Loading dock.** Each crate is a file that an agent or the main session saved with Claude Code's editing tools, or any other file in the run's report folder. Select a crate to open it.

## Files

Select a crate, or a file in a ticket, to open it. Markdown is shown formatted, pictures as pictures, and HTML as a preview with its scripts turned off. "Show source" shows the text as written. Files whose names suggest secrets, files over 2 MB and other binary files stay closed.

## Statistics

Shows who used what: estimated cost, tokens, working time, tool calls and tool errors, for this session or all of them. Select an agent to see only its tools. The cost is what the usage would come to at Claude API list prices on the date shown. It is not a bill; a Claude plan is not charged this way.

## Projects

1. **Order.** Give a name, say what should be built and for whom, and choose the lead model. "Write the plan" creates a folder with that name next to this project, puts the agent team in it and starts planning. To use another parent folder, which must already exist, run `$env:PROJECTS_DIR = 'D:\my-projects'` before starting the server. Use the same folder each time, or earlier projects show as missing.
2. **Read the plan.** When the headline says "The plan is ready", read the report and open the files below it. Type answers or changes in the box. "Send changes" gets you a new plan. "Approve and build" starts the build; anything in the box goes along.

   **Before you approve:** building runs programs the agents write, such as tests. They run in the box: they can change this project's folder, but cannot see your other files or your network, and of the internet reach only Anthropic. They could read the box's own Claude sign-in, use up your plan, or send the project out through Anthropic's address, so put nothing secret in a project.
3. **Build, Check, Release.** Each stage ends with a report and waits for you. The buttons to go on are "Accept and check", "Accept and release" and "Finish the project". Release is a local review. Nothing is published, deployed or pushed.
4. **Open the result.** The build report says how. The project's folder is shown under its name. From here on it runs on your computer with your rights, outside the box. Look at the files first, and treat the folder like a download: do not run `git` or Claude Code in it, or trust it in an editor, before you have. The reports help, but a program in the box could have faked them.

One project runs at a time. "Watch the floor" shows its agents at work; the project list at the top right switches the Floor and Statistics between projects.

| Status | What to do |
|---|---|
| Running | Wait, watch the floor, or select "Stop" |
| Your turn | Read the report, then approve or send changes |
| Paused | Your Claude plan reached its limit. The page says when it resets. Select "Continue" after that |
| Stopped | You stopped it, or the dashboard was closed. "Continue" goes on where it left off |
| Failed | The reason is shown. "Continue" tries again |
| Finished | Open the result. "Send changes" runs the release stage again |

**Refused actions.** Agents may edit files in the project folder, search the web, and run commands that only read. Claude Code also lets them delete, move and copy files inside the project folder in every stage, also while planning. After you approve the plan they may also run tests. Anything else is refused and listed. "Allow and continue" allows exactly the command shown, for this project from then on. Allow only what you understand. Installing packages and opening web pages does not work even when allowed, because the box has no internet connection. Every new project gets a safety guard that stops common risky commands, such as `rm -rf`, when an agent types them. It does not see what the agents' programs do. What it stopped cannot be allowed here.

**Cost.** Runs count towards your Claude plan like normal Claude Code use. The page shows how much of the 5-hour and weekly limits is used.

**Stop** ends the whole box, including anything left running in the background.

**Closing the dashboard stops the run.** Your project is kept, and you can continue it next time. If the dashboard crashes or is ended by force, the box goes on, and uses your plan, until it finishes or you start the dashboard again on the same port.

## Keyboard and accessibility

- Tab and Shift+Tab move between controls. Enter or Space selects one.
- On the recorder, arrow keys move one second. Home and End jump to the start and to now.
- Signs and rooms come before the recorder, log and dock in Tab order. Unused rooms still take focus but do not open.
- Failed and quiet agents are announced to screen readers. Screen reader use has not been tested.
- If your system asks for reduced motion, animation is turned off. This has not been checked in a browser.

## Common problems

**"Port 4317 is in use".** Often a copy is still running, perhaps from another project: each project has its own dashboard, and they all start on this port. Open the existing page, stop the other copy, or use another port. To find the process:

```powershell
Get-NetTCPConnection -LocalPort 4317 -State Listen | Select-Object OwningProcess
```

**"The dashboard needs Node 24.2 or later".** Upgrade Node, then start again.

**"No Claude Code transcripts were found for this project."** Run a Claude Code session in this project. The dashboard looks for the project that contains its `dashboard` folder, wherever you start it from. If you moved your Claude Code settings folder, set `CLAUDE_CONFIG_DIR` in the same window before starting.

**"The Claude Code transcripts could not be read" or "This session could not be read".** Check that your account can open the files, or pick another session. For a project built in the box it can also mean that its records are larger than the dashboard reads: 128 MB, 2,000 files or 100,000 entries, far more than real projects here have needed.

**"Connection lost".** The server has not answered for 8 seconds. The greyed page shows the last reading, not the present. Check that the server is still running. The page recovers by itself when the server answers.

**An agent is quiet during a long command.** This can be normal. The transcript records nothing until the command returns. A permission prompt can look the same, so check Claude Code. An agent that was cut off when a project was stopped or the dashboard closed also stays "Quiet". The time shown counts from the agent's last tool call. The main session room can read "Idle" during a command longer than 5 minutes.

**A file is missing from the dock.** Outside the run's report folder, the dock does not list files written by shell commands. It never lists failed writes or files outside the project.

**"Transcript lines could not be read and were skipped".** Some data was damaged or unreadable. The rest is shown.

**"Copy failed".** The browser refused clipboard access. Select the path under the file's name and copy it.

**"This page has no valid key."** The dashboard was restarted, or the page was opened without the key. Paste the long address from the dashboard's window into the box on the Projects page.

**"Nothing was started: the settings, hooks, agents or skills ... are not as the dashboard left them."** Something changed the project's `.claude` folder or added `.mcp.json`. If it was not you, do not run the project. If it was you, continue the project in Claude Code itself.

**"This project has no safety guard to give to a new project ..."** The file `.claude/hooks/guard_destructive_commands.py` in the project folder that contains `dashboard` is missing or empty. If it is there but empty, delete it first, because the installer keeps files that exist. Then install the scaffold in that project again.

**"Docker is not running."** Open Docker Desktop, wait until it is running, and try again. Your project is unchanged.

**"During this run something changed the project's .claude folder ..."** A program in the box tried to change the agents' own rules. The box did not use the changes. Do not start Claude Code in that folder before you have looked at `.claude` and `.mcp.json`. The dashboard will not run this project again.

**"The box is still being cleaned ..."** The last project left very much behind. Wait a few minutes.

**"Docker could not set up the box", again and again.** Docker's disk may be full, or the box's settings store damaged. Free some space first. With no project running, `docker volume rm agent-floor-signin` deletes it, together with the box's sign-in. Then run `node dashboard/box.mjs setup` and sign in again. Your projects and your Windows sign-in are not affected.

**"The box could not be ended ..."** Quit Docker Desktop. That ends every box.

**"The box has not been built, or its files have changed."** Run `node dashboard/box.mjs setup`.

**"The box is not signed in to Claude."** Run `node dashboard/box.mjs signin`.

**"Another box is still running."** Only one project runs at a time on this computer. Stop the other dashboard's project, or finish the sign-in in its window. If nothing else is open, a crash left it behind: start the dashboard once on the port it used, or restart Docker Desktop.

**"Docker Desktop was not found."** Install Docker Desktop, start the dashboard again, then run `node dashboard/box.mjs setup`.

**"This version of Docker cannot close the box ..."** Update Docker Desktop to one with Docker Engine 28 or later.

**`node dashboard/box.mjs setup` prints nothing at all.** Your Node is too old. Upgrade to 24.2 or later.

**"... replaced the certificate of api.anthropic.com", or an error with `SELF_SIGNED_CERT_IN_CHAIN`.** An antivirus or a company network opens encrypted connections to scan them, and the box refuses that. When this cuts off the start of a stage, the dashboard repeats the start by itself, up to ten times, and says so. After that, or when it happens later in a stage, select "Continue". If it keeps happening, add `api.anthropic.com` and `platform.claude.com` to the exceptions for scanning encrypted connections in your antivirus. It then no longer checks that traffic, for any program on this computer. A reviewer agent can also break off this way in the middle of a stage; it shows as "Failed" on the floor. Advice to set `NODE_EXTRA_CA_CERTS` does not apply to the box.

**"The box could not be started."** Check that Docker Desktop is running, look at the dashboard's window for the reason, then select "Continue".

**"The project folder is missing."** It was moved, renamed or deleted, or `PROJECTS_DIR` is different from before. Put it back and select "Continue".

**"The project folder could not be created."** The parent folder must already exist, and your account must be able to write in it.

**"The folder was created, but the agent team could not be copied into it."** The dashboard's window shows an error code. Fix that cause, remove the new folder and order again.

**"The box was ended from outside, or used more than its 4 GB of memory."** If you did not close Docker, ask for a lighter way to build or test, then select "Continue".

**"The box sent more than the dashboard can read, so it was stopped."** Select "Continue". If it happens again, do not go on with the project, and look at its files before you use them.

**"Claude Code ended without an answer."** Select "Continue".

## Remove it again

**One project.** Stop the dashboard. Delete the project's folder, `.agent-work/projects/<name>.json` and `.agent-work/box-records/<name>`.

**Everything.** Stop the dashboard, keep Docker Desktop open, and run in PowerShell:

```powershell
docker rm --force agent-floor-run agent-floor-gate
docker network rm agent-floor-inside agent-floor-outside
docker volume rm agent-floor-signin                       # the box's sign-in on this computer
docker image rm (docker image ls --quiet agent-floor-box)
```

A message that something does not exist is fine. Then delete the project folders you ordered, `.agent-work/projects`, `.agent-work/box-records` and, if you no longer want the dashboard, the `dashboard` folder.

**End the box's sign-in at Anthropic too,** for example if a project did something suspicious. On claude.ai, open Settings, Account, "Where you're logged in", and log out the Claude Code entry that belongs to the box. If it is not listed, look under Settings, Claude Code ([help page](https://support.claude.com/en/articles/10310342-how-do-i-log-out-of-all-active-sessions)).

## Privacy

- The server listens only on this computer (`127.0.0.1`). The page loads nothing from the internet.
- It reads Claude Code's files and never changes them. Starting a project does run Claude Code, which sends your idea and the project's files to Anthropic like any Claude Code session.
- Project records, with your idea and the final reports, are kept in `.agent-work/projects/`. The full transcripts of these projects are in `.agent-work/box-records/`.
- The page shows session times and short session IDs, agent roles, task descriptions, models, tool names, file names, project file paths and token counts. Task descriptions and file names can be sensitive, so check before sharing your screen.
- There is no login. Other programs on this computer could request the same data while the server runs, including delivered files, your project ideas, the reports and refused commands. Starting or approving anything needs the key. Other websites can do neither.

## Limits

- Claude Code's transcript format is internal. An update can change it and break the dashboard. It was built against version 2.1.355.
- Only two real failed agents were ever observed, both after a broken connection. Other ways to fail are tested with made-up data only.
- Visual checks used only the built-in browser of the Claude app. Firefox and Safari were not checked.
