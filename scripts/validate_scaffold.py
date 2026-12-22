#!/usr/bin/env python3
"""Validate the Claude multi-agent starter kit structure, frontmatter and capability registry."""
from __future__ import annotations
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_AGENTS = {
    "researcher.md", "product-analyst.md", "backend-engineer.md",
    "frontend-engineer.md", "testing-engineer.md", "automation-engineer.md",
    "qa-engineer.md", "verifier.md", "release-judge.md",
    "documentation-engineer.md", "security-auditor.md", "memory-curator.md",
}
EXPECTED_SKILLS = {
    "project-kickoff", "implement", "verify", "release", "showcase", "memory-review", "capability-check"
}
EXPECTED_PLUGINS = {"ponytail@ponytail", "unslop@heydamir", "egm@egm", "document-skills@anthropic-agent-skills", "example-skills@anthropic-agent-skills", "claude-platform"}
errors: list[str] = []
warnings: list[str] = []
state_path = ROOT / ".agent-work" / "scaffold-install-state.json"
managed_paths: set[str] | None = None
if state_path.exists():
    try:
        managed_paths = set(json.loads(state_path.read_text(encoding="utf-8")).get("files", {}).keys())
    except (OSError, json.JSONDecodeError, AttributeError):
        warnings.append("Could not read scaffold install state; validating available files as-is")

agent_dir = ROOT / ".claude" / "agents"
actual_agents = {p.name for p in agent_dir.glob("*.md")}
missing_agents = EXPECTED_AGENTS - actual_agents
if missing_agents:
    errors.append(f"Missing required agent files: {sorted(missing_agents)}")
extra_agents = actual_agents - EXPECTED_AGENTS
if extra_agents:
    warnings.append(f"Additional project agents preserved: {sorted(extra_agents)}")

for p in agent_dir.glob("*.md"):
    content = p.read_text(encoding="utf-8")
    parts = content.split("---", 2)
    valid_frontmatter = content.startswith("---\n") and len(parts) == 3
    if not valid_frontmatter:
        rel = p.relative_to(ROOT).as_posix()
        if managed_paths is not None and rel not in managed_paths:
            warnings.append(f"Preserved unmanaged agent file has no scaffold frontmatter: {rel}")
            continue
        errors.append(f"Missing/invalid YAML frontmatter: {rel}")
        continue
    for required in ("name:", "description:", "model:"):
        if required not in parts[1]:
            errors.append(f"Missing {required} in {p.relative_to(ROOT)}")

skill_dir = ROOT / ".claude" / "skills"
actual_skills = {p.name for p in skill_dir.iterdir() if p.is_dir()} if skill_dir.exists() else set()
missing_skills = EXPECTED_SKILLS - actual_skills
if missing_skills:
    errors.append(f"Missing required workflow skill directories: {sorted(missing_skills)}")
extra_skills = actual_skills - EXPECTED_SKILLS
if extra_skills:
    warnings.append(f"Additional local skills preserved: {sorted(extra_skills)}")

for name in EXPECTED_SKILLS:
    p = skill_dir / name / "SKILL.md"
    rel = p.relative_to(ROOT).as_posix()
    if not p.exists():
        errors.append(f"Missing skill file: {rel}")
    elif not p.read_text(encoding="utf-8").startswith("---\n"):
        if managed_paths is not None and rel not in managed_paths:
            warnings.append(f"Preserved unmanaged skill has no scaffold frontmatter: {rel}")
        else:
            errors.append(f"Missing skill frontmatter: {rel}")

for p in (ROOT / "examples").glob("*.json"):
    try:
        json.loads(p.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append(f"Invalid JSON in {p.relative_to(ROOT)}: {exc}")

registry_path = ROOT / "capabilities" / "registry.json"
try:
    registry = json.loads(registry_path.read_text(encoding="utf-8"))
    actual_plugins = {p["id"] for p in registry["plugins"]}
    if actual_plugins != EXPECTED_PLUGINS:
        errors.append(f"Capability plugin registry mismatch. Missing={sorted(EXPECTED_PLUGINS-actual_plugins)}, extra={sorted(actual_plugins-EXPECTED_PLUGINS)}")
    if not registry.get("skill_inventory"):
        errors.append("Capability registry contains no skill inventory")
    for plugin in registry["plugins"]:
        if plugin.get("install_strategy") == "detect_only" and plugin.get("installable"):
            errors.append(f"Detect-only capability marked installable: {plugin['id']}")
except (OSError, json.JSONDecodeError, KeyError, TypeError) as exc:
    errors.append(f"Invalid/missing capabilities/registry.json: {exc}")

for script in (ROOT / "scripts" / "install_scaffold.py", ROOT / "scripts" / "install_capabilities.py"):
    if script.exists():
        try:
            compile(script.read_text(encoding="utf-8"), str(script), "exec")
        except SyntaxError as exc:
            errors.append(f"Python syntax error in {script.relative_to(ROOT)}: {exc}")

if errors:
    print("SCAFFOLD VALIDATION FAILED")
    for error in errors:
        print(f"- {error}")
    for warning in warnings:
        print(f"WARN: {warning}")
    sys.exit(1)

print("SCAFFOLD VALIDATION PASSED")
for warning in warnings:
    print(f"WARN: {warning}")
print(f"- {len(actual_agents)} specialist agent profiles")
print(f"- {len(actual_skills)} core workflow skills")
print(f"- {len(actual_plugins)} plugin/capability entries")
print(f"- {sum(len(item['skills']) for item in registry['skill_inventory'])} user-reported skill/command names catalogued")
print("- JSON examples, capability registry, and installer script syntax valid")
