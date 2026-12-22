---
name: project-kickoff
description: Start a new project through intake, source-backed research, product analysis, architecture decisions, and an approval-ready implementation plan.
disable-model-invocation: true
---

# Project Kickoff

Run the discovery and planining phase. Do not implement application code during this skill.

1. Inspect the repository before assuming its language, framework, status, or existing conventions. If this is an empty repository, record that.
2. Create a run folder under `.agent-work/runs/<short-project-slug>-<YYYMMDD>/`. Do not overwrite an existing run; add a numeric suffix if needed.
3. Write `project-brief.md`: objective, target users, problem, constraints, non-goals, current state, success metrics, open questions, and assumptions.
4. Delegate evidence gathering to `researcher` and product/usefulness evaluation to `product-analyst`. Give them the same brief but distinct tasks. Ask both to save full reports in the run folder and return concise handoffs.
5. Review their evidence. Resolve contradictions, identify weak claims, and make a GO/PIVOT/NO-GO recommendation. Cite and date external sources.
5a. For a substantial, ambiguous, security-sensitive, or cross-cutting proposal, check whether EGM is available. If it is, use its fresh-context design review as an optional challenge pass and record its findings. Do not invoke a review swarm for a small feature or routine bug fix. EGM findings are inputs, not decisions.
5b. Consult `capabilities/agent-usage-matrix.md` and activate only relevant optional skills. Never assume the names in the registry are installed in this environment.
6. If GO, create `architecture-proposal.md`, `task-plan.md`, `acceptance-criteria.md`, and initial ADRs. Include stack choices and alternatives, system context, component responsibilities, data flow, API/data contracts, security assumptions, tests, deployment constraints, risks, and dependencies. Inspect current project manifests before choosing versions.
7. Assign implementation workstreams with explicit file/component ownership and dependency edges. Label parallelizable and sequential tasks.
8. Present the evidence, proposed architecture, estimate of risk (not an invented time estimate), and task plan to the user for approval.

Stop after the plan. Do not begin coding until the user approves this project's plan. If the recommendation is PIVOT or NO-GO, explain why and offer the smallest useful validation experiment.
