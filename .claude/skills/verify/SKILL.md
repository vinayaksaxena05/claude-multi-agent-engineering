---
name: verify
description: Run an independent implementation and requirements audit, then route bounded defect fixes and retest them.
disable-model-invocation: true
---

# Independent Verification

1. Freeze the integrated candidate for review and record its Git commit/hash or working-tree state.
2. Give `verifier` the approved brief, architecture, ADRs, task plan, acceptance criteria, implementation diff, and test evidence.
3. Require the Verifier to inspect actual code and run safe relevant checks. It must not edit product source.
4. Triage every finding by severity and route it to a named engineer with exact reproduction/evidence and acceptance criteria.
5. Allow at most two autonomous correction cycles. After each cycle, re-run the specific failed check and ask the Verifier to confirm closure.
6. Do not silently downgrade unresolved findings. Escalate unresolved blockers to the user.
7. Save the verification report and closure matrix in the run folder.

A passing verification does not replace final application testing or security review. Proceed to `/release` only with a clear status and known residual risks.
