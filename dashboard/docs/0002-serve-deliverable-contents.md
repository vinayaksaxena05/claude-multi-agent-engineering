# ADR 0002: Let the dashboard serve the contents of deliverables
Status: Accepted, 2026-12-23. Approved with phases 1 and 2 of the roadmap.

**Context.** The first version sent file names but never file contents. Reading a deliverable meant leaving the dashboard.
**Decision.** Add one read-only endpoint that returns a deliverable of the chosen session. The server works out that session's list itself and refuses any path that is not on it, so a request can never name an arbitrary file. Names that suggest secrets, links that lead outside the project, binary files and files over 2 MB are refused. Contents travel as JSON, never as a page of their own, and HTML is previewed in a frame with scripts off.
**Consequences.** Anyone who can reach the port on this computer can read those files, as they already could read their names. A secret inside an ordinary file name is not detected. Prompts, commands and command output are still never sent.
