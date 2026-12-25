# ADR 0001: Read transcripts instead of installing hooks
Status: Accepted, 2026-12-22

**Context.** The dashboard needs live subagent activity. Claude Code offers documented hooks and an undocumented transcript format.
**Decision.** Read the transcript files, with all format knowledge in `dashboard/reader.mjs`.
**Consequences.** No settings changes, and past sessions work. A Claude Code update can break parsing, and permission waits cannot be detected. Add hooks if either becomes a real problem.
