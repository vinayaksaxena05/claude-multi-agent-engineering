# Security review: agent dashboard

These reviews were made in the project where the dashboard was built. "The user" and "this computer" are the author and the author's computer.

## Third review: projects in a closed box

Date: 2026-12-23 to 2026-12-24. The `security-auditor` and `verifier` agents checked five frozen copies (candidates 1, 3, 4, 5 and 6), with four rounds of fixes in between; the author approved the third and fourth. Verdict of both on the last one: **PASS**, no open high or medium finding. Full reports: `security-report-1`, `-3` to `-6` and `verification-report-1`, `-3` to `-6` in `.agent-work/runs/sandbox-build-20261223/` (on the author's computer only, not in Git).

| Finding | Severity | State |
|---|---|---|
| The read-only `.claude` could be changed as `.CLAUDE` or `CLAUDE~1`, guard included | High, proven | Fixed: the box uses a copy from outside the project, and a changed original blocks the project |
| Starting a second dashboard, or the tests, ended the first one's box | High | Fixed: every box carries its owner |
| "Stop" could claim success while the box ran on | Medium | Fixed |
| A program in the box could crash the dashboard, use up its memory or slow it down | Medium | Fixed with type checks and limits. A rest is L2 below |
| A locked settings store blocked every later project | Medium | Fixed |
| Files with names that are not text survived the cleaning between projects | Medium | Fixed |
| A folder path with letters such as é ended the dashboard | Medium | Fixed |
| A program in the box could switch the guard off during a run | Suspected, then confirmed with real Claude Code | Fixed with `--setting-sources`, tried the same way |
| N4: about 900,000 files left in the settings store made cleaning run out of memory, which blocked every later project | Medium, proven | Fixed by deleting while reading, at every depth. **Not run at full size on the final version**; shown earlier for one folder with 900,000 files |
| L1: data hidden in the sign-in file could reach the next project | Low, proven | Reduced from about 29 KB to about 11 KB. It cannot be closed fully while the box may write its own sign-in |
| L2: records with odd fields could use up the dashboard's memory | Low | Fixed |
| N5: a project over the limits on records could not be shown at all any more | Low, proven | Fixed: what was read before stays readable |
| L3: the check of `.claude` limited the size of its files, not their number | Low | Fixed |
| N6, also reported as L4: a full Docker disk made cleaning fail, which blocked every later project. It came in with the fix for N4 | Medium (verifier), low (security auditor) | Fixed: cleaning needs no free space. Proven on small full stores, **not tried on the real disk**. The verifier suspects a contrived case that could still fail; the way out is in the user guide |
| In a project over the limits on records, a session that still grows becomes unreadable | Low | Open |
| A project could get no guard, without a word: on a fresh copy from Git, or when the scaffold's installer had written the hook entry. Found by the release review, not by this one | Medium | Fixed on 2026-12-24: the dashboard writes its own fixed entry, and makes no project without the guard script. A guard that breaks blocks commands instead of letting them through |
| The guard has 10 seconds per command, and according to the Claude Code documentation a command goes ahead when that time runs out. A padded command of 60,000 characters took it 8 to 9 seconds, so a slightly longer one could get past. Not tried with real Claude Code | Low | Fixed. In the box the guard is ended after 8 seconds with the code that blocks. Everywhere it asks about any command over 10,000 characters unread, and since 2026-12-25 no pattern takes longer than about 2 seconds below that. In a project where you use Claude Code yourself, a guard that still ran out of time would not block |
| That fix came with a new rule for agents that broke off, which let records written in the box multiply and overload the dashboard | Medium, proven | Fixed on 2026-12-24: each broken-off call counts once |
| Projects ordered before 2026-12-24 may have no guard, or one that lets commands through when it breaks | Low | Open. Order them again, under a new name |

The last three guard and record changes were checked by the `security-auditor` in two more rounds during the release review, on 2026-12-24. The first failed, the second passed with no open high or medium finding. Reports: `security-report-2.md` and `-3` in `.agent-work/runs/release-20261224/` (on the author's computer only).

**Remaining risk, accepted by design**

- Every program in the box can read the project and the box's own Claude sign-in, and can send both out through Anthropic's address. It could also swap in another account's sign-in.
- What the page shows about a run, including "tests passed", can be faked from inside the box.
- A finished project folder is untrusted on Windows: `.git`, `.vscode`, `.mcp.json`, `CLAUDE.md` and scripts can act once you use them.
- There is no limit on disk space or on how long a run takes. After a crash of the dashboard, its box goes on until the dashboard starts again.
- Protection against links made in the box relies on the kind of link Docker creates.
- The system packages added to the box image are not pinned to versions.
- Preparing a run removes the gate container by its name, whoever made it.
- No unit test covers that the server removes left-over boxes at its start. The release review saw it work after a forced end.

Checked by trying to break out of the real box: `node dashboard/box.live.mjs`, 47 of 47 blocked or working as intended, run by the author and again by the auditor. The author ran it once more with two new checks of the guard's time limit: 49 of 49. Not tested: other computers, other Docker versions, the known weaknesses of the packages in the image, Windows Developer Mode.

## Second review: file contents, statistics and running projects

Date: 2026-12-23. Three rounds by the `security-auditor` agent, each on a frozen copy. In the last round every security fix held. It still failed that copy, because the page stopped with an error on loading; that was fixed afterwards, with a test that runs the page's whole script. Full reports: `security-report.md`, `-2` and `-3` in `.agent-work/runs/dashboard-v2-20261223/` (on the author's computer only, not in Git).

| Finding | Severity | State |
|---|---|---|
| Any program here could read the key from the page and approve its own work | High | Fixed: the key is printed and never served |
| Windows could start a `claude.exe` that an agent put in the project | High, reproduced | Fixed: started by full path |
| Test commands run code the agents wrote; page fetching reached any site | High | Reduced: no commands before the plan is approved, no page fetching without permission. **The rest was not accepted**: since the third review, projects run in a closed box |
| "Allow" for an address with `*` allowed every site | Medium | Fixed |
| A run could change settings the next run obeys | Medium | Fixed for the project's top `.claude` folder and `.mcp.json` |
| An HTML preview could contact the internet | Medium | Fixed, measured in Chrome and Edge |
| Slow Markdown, more secret file names, linked folders, disguised links, long permission lists, stale "Allow", invisible characters, odd usage lines | Low | Fixed |
| The browser keeps the key in its history and session files until the next start of the dashboard makes it worthless | Low | Accepted, documented |
| A `.claude` folder deeper in the project is not checked | Low | Accepted, documented |
| Claude Code lets agents delete and move files inside the project in every stage; the user's own Claude Code settings apply too | Low | Accepted, documented |

**Remaining risk at that time.** Building a project ran programs the agents wrote with the rights of your Windows account. The closed box in the third review ended that.

Not tested: real Claude Code behaviour by the auditor, Firefox and Safari, a second user account.

## First review: the read-only dashboard

Date: 2026-12-23. Verdict after retest: **PASS**. No critical, high or medium findings. It covers the first version only. SEC-02 (no login) now applies to reading; acting needs the key.

| Finding | Current state |
|---|---|
| SEC-01 cross-site requests served | Fixed, retested |
| SEC-02 no authentication | Accepted |
| SEC-03 API responses cacheable | Fixed, retested |
| SEC-04 links followed | Accepted |
| SEC-05 copied paths not filtered | Fixed for control and invisible characters, retested |
| SEC-06 odd row loses rows | Fixed, retested |

The sections from "Scope and method" to "Resource use" and each finding's evidence describe the first review. Where a fix changed behaviour, the "State" line and the retest section below are current.

### Scope and method
- In scope: `dashboard/` and `.claude/launch.json`, this machine only. Reviewed files match `release-candidate.sha256` (7 of 7, first candidate).
- Threat model: Security section of `architecture-proposal.md` and `contract.md` in `.agent-work/runs/agent-dashboard-20261222/`.
- Code reading; `node --test dashboard/*.test.mjs` (Node 24.13.0, 69 passed, 0 failed); scratch probes against own servers on ephemeral ports with invented transcripts; pattern search for secrets.
- The user's server on port 4317 was not contacted or stopped. No file under `~/.claude` was written by the review probes, and no real transcript content was printed.

### Coverage results
| Area | Result |
|---|---|
| Bind address | `127.0.0.1` only. The existing test found it unreachable on `::1` and the machine's IPv4 interfaces |
| Host / DNS rebinding | 403 for foreign, rebound, `[::1]`, missing, empty and wrong-port Host; a duplicate Host (foreign first) is 403 |
| Absolute-form / odd request lines | Host is still enforced on absolute-form. `//` and `http://[` give 400, `*` gives 404, garbage and unknown methods give Node's bare 400, CONNECT is closed, oversized headers 431 |
| Methods | Non-GET gives 405 (TRACE too; others covered by tests). An Upgrade request is treated as a plain GET, with the Host check |
| Cross-origin reads | No CORS headers, so another origin cannot read responses. Requests are still processed (SEC-01) |
| Error output | Fixed strings; no paths, stack traces or echoed input. Server log gets only an error code or name |
| Headers | `Content-Type`, `nosniff`, `Cache-Control: no-cache` on responses the handler sends; CSP on `/` only |
| Session ids | Anchored UUID check, then matched against the directory listing; input never becomes a path. `%00` and `../` give 400 |
| Agent file names | Come from `readdir`, so cannot contain separators; meta path stays in the same folder. Links are followed (SEC-04) |
| `CLAUDE_CONFIG_DIR` | Set only by whoever starts the process; used as given. Acceptable |
| Writes to `~/.claude` | Only `open(..,'r')`, `readdir`, `readFile`, `stat`. A scratch config tree had identical names, sizes and mtimes after requests |

The project slug replaces every non-alphanumeric character, so two project paths differing only in punctuation share a folder. This follows Claude Code's own naming; informational.

### CSP and 'unsafe-inline'
Acceptable for this page. The page is one static file with no server templating. Its only `innerHTML` use (`art()`) takes fixed SVG constants keyed by a fixed room list. All outside text goes through `textContent`, `append(string)` or `setAttribute` with code-chosen attribute names, so there is no route for transcript text to become script. `default-src 'none'` and `connect-src 'self'` limit what injected code could load or fetch, but they do not stop navigation, so the CSP is a backstop, not the protection.

Optional hardening: serve `script-src 'sha256-...'` computed from the page at request time. `style-src 'unsafe-inline'` would have to stay because of style attributes.

### API fields
| Field(s) | Judgement |
|---|---|
| `/api/sessions`: `id`, `lastActivity`, `agentCount` | Low sensitivity |
| `session`, `generatedAt`, `quietAfterMs`, `lastActivity`, `parseErrors` | Low |
| `sourceError` | Fixed sentences, no paths |
| `orchestrator.model`, `.status`, `.lastActivity`, `.turns[]` | Low; reveals working hours |
| `orchestrator.calls[]`, `agents[].calls[]`: `at`, `tool`, `target` | Tool names are reasonable to show; MCP names include the server name (the page strips it, the API does not). `target` is a basename, and can name a file outside the project (tested: `private-name.env`). Names only, no content |
| `roles[].name`, `.group` | Project agent file names; low |
| `agents[].id`, `.role`, `.model`, `.status`, `.runs[]`, `.tokens` | Low |
| `agents[].description` | The one free-text field. Passed through unfiltered, so anything written into a task description is exposed. Reasonable by design on a loopback-only view |
| `deliverables[].path`, `.agentId`, `.role`, `.changes[]` | Project-relative paths only; outside-project files are excluded. Reasonable |

Prompts, commands, URLs, patterns, outputs and file contents are not returned; the canary test covers this and passed.

### Page: outside text to DOM, attributes, URLs, clipboard
- Text: task description, role, model, tool name, target, paths, session id prefix, error sentence. All inserted as text.
- Attributes: `data-k` (contains agent ids and paths; compared as strings, never used as a selector), `title` and `aria-label` (path, target), `data-room` (fixed list), option `value` (session id), `style` (computed numbers only).
- URLs: only `/api/state?session=` with `encodeURIComponent`, and `/api/sessions`. No links built from data.
- Clipboard: deliverable path on click (SEC-05).

### Resource use (measured)
100,000 tool calls plus one 100 MB line: first load 0.7 s, later polls about 0.12 s, response 6.6 MB, heap 47 MB. 50 parallel polls: 6 s, RSS up to about 390 MB (requests are serialised). 200 clients that never read, held 35 s: no process memory growth seen, and a normal poll still took 0.13 s. Node defaults apply for slow requests (headers 60 s, request 300 s); connections are not capped.

Heap grows with the number of transcript rows, deleted sessions stay cached until restart, and the response is uncapped and fetched every 2 s. Informational at single-user scale; restart clears it.

### Findings (all low)

#### SEC-01: cross-site requests are served (low, confidence high, `server.mjs`)
- **State: fixed. `/api/` and unknown paths give 403 for `same-site`, `cross-site` or unrecognised `Sec-Fetch-Site`, including `//x/api/state` and absolute-form; no header, `none` and `same-origin` work; `/` still opens. Clients that send no such header are unaffected, as intended.**
- Evidence: a request with `Origin: https://evil.example` and `Sec-Fetch-Site: cross-site` and a valid Host got 200.
- Preconditions: a visited page sends `no-cors` requests to `127.0.0.1:4317`, and the browser allows it.
- Impact: it cannot read the data. It may infer that the dashboard is running and can make it do work.
- Fix: for `/api/`, return 403 when `sec-fetch-site` is present and is neither `same-origin` nor `none`.
- Retest: cross-site and same-site give 403; the page and a request without the header give 200.

#### SEC-02: no authentication (low, confidence high, `server.mjs`)
- **State: accepted. The user guide and architecture page state that there is no login.**
- Evidence: any client that sends the right Host gets the data.
- Preconditions: another process or another account on this machine.
- Impact: it reads descriptions, paths and activity. A process running as the user can already read the transcripts.
- Fix: accept and document for a single-user machine. Add a startup token only if the machine is shared.
- Retest: documentation states the assumption.

#### SEC-03: API responses may be stored in the browser cache (low, confidence medium, `server.mjs`)
- **State: fixed. JSON responses (200, 400, 403, 404) carry `no-store`. The page and the data-free 405 body keep `no-cache`.**
- Evidence: `Cache-Control: no-cache` allows storage. The page fetches with `no-store`, so this applies to direct visits to `/api/...`.
- Impact: descriptions and paths could remain in the browser profile.
- Fix: `no-store` for JSON responses.
- Retest: API responses carry `no-store`.

#### SEC-04: links inside the transcript folder are followed (low, confidence high, `reader.mjs`)
- **State: accepted as is.**
- Evidence: a junction at `<session>/subagents` pointing outside the config folder was read, and its meta `description` appeared in the API.
- Preconditions: write access to `~/.claude/projects`, which already allows reading the transcripts and worse.
- Impact: derived fields of other files of this format or meta JSON could be shown. No file contents.
- Fix: accept; or skip entries that `lstat` reports as links.
- Retest: a junctioned folder is ignored (only if fixed).

#### SEC-05: copied paths are not filtered (low, confidence high for behaviour, `reader.mjs`, `index.html`)
- **State: fixed in the page: `prep` removes Unicode control and format characters from deliverable paths before display and copy. A name with U+202E and U+200B came out without them. The API still returns the raw path; call `target` names in the log and ticket are not filtered (displayed only, never copied); shell metacharacters remain. A path that had such characters no longer names the real file when pasted, which is acceptable.**
- Evidence: a file named `a & calc<U+202E>gnp.txt` reaches `deliverables` unchanged, and the crate copies `f.path` as is.
- Preconditions: an agent is induced to create a hostile file name, and the user pastes it into a terminal.
- Impact: misleading display, or shell interpretation of the pasted text. Windows names cannot contain newlines, so nothing runs without the user pressing Enter.
- Fix: leave out of `deliverables` any path containing control or bidi characters (`/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u`). Shell metacharacters are legal in names; leave them.
- Retest: such a name is not listed or copyable.

#### SEC-06: one odd transcript row loses rows silently (low, robustness, confidence high, `reader.mjs`)
- **State: fixed. Each row is parsed inside its own catch and counted in `parseErrors`, which the page shows. Five rows that throw or do not parse gave a count of 5, later rows were kept, no session error, stable on the next poll; a row split across polls was also counted and the following row read. File read errors are outside the catch. A code fault inside `ingest` would show as skipped lines and is not logged.**
- Evidence: a user row whose `content[0].text` is a number makes `endsTurn` throw. The first poll reported "This session could not be read"; the next reported no error, with the rest of that read chunk (up to 1 MB) skipped and not counted in `parseErrors`.
- Preconditions: a malformed row or a transcript format change.
- Impact: missing activity without notice. No exposure.
- Fix: in `ingest`, catch per row and count it in `parseErrors`.
- Retest: rows after the odd one appear and `parseErrors` is 1.

### Retest (2026-12-23)
- Candidate: all 7 files match `release-candidate.sha256`, checked before and after.
- `node --test dashboard/*.test.mjs`: 72 passed, 0 failed. Separate probes on ephemeral ports with invented transcripts gave the results in the "State" lines.
- Busy port: exit 1 with one message naming the port and the local address; no stack trace or file path.
- Old Node: exit 1 with the version message. Simulated by renaming `import.meta.main` in a scratch copy; no older Node was run.
- Page sinks are unchanged in kind: one `innerHTML` with constants, one clipboard write.
- `contract.md`, the architecture page and the user guide match the security behaviour. "Another site" also covers a page on another localhost port.
- Nothing new was found.

### Dependencies and secrets
- No third-party dependencies: no `package.json` or `node_modules`; imports are `node:` modules and local files.
- Secret patterns (cloud and API keys, private keys, JWTs, quoted passwords and tokens): no matches in `dashboard/`, `.claude/launch.json`, the run folder or `.gitignore`. No home-directory paths or email addresses matched either. Fixtures are generated from invented values. `.agent-work/runs/` is git-ignored.
- `launch.json` runs `node dashboard/server.mjs` on 4317; no secrets or extra arguments.

### Limitations
- Page behaviour was judged by reading the code; it was not run in a browser for this review.
- Secret search was pattern-based; no dedicated scanner was run.
- Git history was not examined. Nothing was tested from a second machine or a second user account.
- Findings and retest apply to the hashed release candidates named above only. The secret pattern search was not repeated on the retest.
