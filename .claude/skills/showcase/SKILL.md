---
name: showcase
description: Generate a polished system architecture showcase and editable diagrams from the verified implementation and accepted release documentation.
disable-model-invocation: true
---

# Architecture Showcase

Generate the showcase only after verification and release assessment. Base it on the implementation, not merely the initial proposal.

1. Inspect the final source tree, manifests/lockfiles, API/schema definitions, deployment files, verified architecture, ADRs, test report, and release decision.
2. Create `docs/architecture/system-architecture.mmd` with the real components and data flows. Keep it renderable Mermaid syntax.
3. Create `docs/architecture/architecture-showcase.html` as a self-contained, accessible visual page with:
   - project purpose and status;
   - system context and high-level architecture;
   - frontend/backend/data/integration flows;
   - deployment topology (only what is verified);
   - technology stack with exact verified versions;
   - security controls and trust boundaries;
   - test/release evidence and known limitations;
   - links to ADRs and user documentation.
4. Also create/update `docs/architecture/system-architecture.md` for technical readers and `docs/architecture/README.md` as the entry point.
5. Do not claim a security certification, coverage percentage, availability level, or deployment state without evidence.
6. Check the HTML for semantic structure, keyboard navigation, contrast-conscious styling, responsive behavior, and useful text alternatives. Do not rely solely on color to communicate status.

Return the paths and a concise description of what is verified versus proposed.
