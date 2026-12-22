---
name: release
description: Run final application acceptance, security review, and documentation validation on one frozen release candidate.
disable-model-invocation: true
---

# Release Gate

1. Freeze a release candidate and record the exact Git commit/hash, environment, and configuration used.
2. In parallel, delegate independent tasks to `release-judge`, `security-auditor`, and `documentation-engineer`. Provide identical release-candidate identifiers and clearly bounded scopes.
3. Release Judge must build/start the app in a clean or documented environment where feasible, run the critical test suite and user journeys, and record exact evidence.
4. Security Auditor must inspect repository and dependencies; any active testing must remain inside explicitly authorized local/staging scope.
5. Documentation Engineer must inspect actual manifests, lockfiles, source, APIs, setup scripts, and deployment configuration. Verify versions and commands rather than infer them.
6. Review all three reports. Release is blocked by failed critical journeys, unresolved critical/high security findings, missing required deliverables, or claims unsupported by evidence.
7. If changes are needed, send targeted fixes back through implementation and verification, then rerun the affected release checks against a new candidate identifier.
8. Produce `release-decision.md`: PASS/FAIL/BLOCKED, candidate ID, evidence, accepted risks, unresolved issues, rollback/recovery notes if relevant, and sign-off owner.

This skill does not deploy or publish. Production release requires explicit user authorization and a separate deployment procedure.
