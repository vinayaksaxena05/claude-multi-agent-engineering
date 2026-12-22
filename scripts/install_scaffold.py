#!/usr/bin/env python3
"""Safely install/update the Claude multi-agent scaffold into a project."""
from __future__ import annotations
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

VERSION = "1.2.0"
EXCLUDED_FILES = {
    "install.ps1", "install_scaffold.py", "install_capabilities.py",
    "scaffold-install-state.json", "IMPLEMENTATION_PLAN.md",
    "scaffold.json", "LICENSE", "SECURITY.md", "CONTRIBUTING.md",
    "CHANGELOG.md", ".gitattributes",
}
EXCLUDED_DIRS = {".git", ".github", ".bootstrap", ".venv", "venv", "node_modules", "__pycache__", ".pytest_cache", "tests"}
EXCLUDED_PATHS = {
    Path("docs/installation.md"),
    Path("docs/desktop-app.md"),
    Path("docs/capabilities-and-plugins.md"),
    Path("docs/troubleshooting.md"),
}
STATE_REL = Path(".agent-work/scaffold-install-state.json")
IMPORT_START = "<!-- BEGIN CLAUDE MULTI-AGENT SCAFFOLD -->"
IMPORT_END = "<!-- END CLAUDE MULTI-AGENT SCAFFOLD -->"
IMPORT_BLOCK = f"{IMPORT_START}\n@.claude/agent-workflow/CLAUDE.md\n{IMPORT_END}"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_state(path: Path) -> dict:
    if not path.exists():
        return {"version": None, "files": {}}
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(value, dict) or not isinstance(value.get("files"), dict):
            raise ValueError("unexpected state shape")
        return value
    except (json.JSONDecodeError, ValueError) as exc:
        raise RuntimeError(f"Installer state is invalid: {path}. Back it up or repair it before continuing. ({exc})")


def source_files(source: Path):
    for path in source.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(source)
        if any(part in EXCLUDED_DIRS for part in rel.parts):
            continue
        if (rel == Path("README.md") or path.name in EXCLUDED_FILES or path.suffix == ".zip" or rel in EXCLUDED_PATHS):
            continue
        # The main operating contract is installed to a dedicated path and imported from root CLAUDE.md.
        if rel == Path("CLAUDE.md"):
            yield path, Path(".claude/agent-workflow/CLAUDE.md")
        else:
            yield path, rel


def install_import(target: Path, dry_run: bool) -> str:
    claude_file = target / "CLAUDE.md"
    old = claude_file.read_text(encoding="utf-8") if claude_file.exists() else ""
    if IMPORT_START in old and IMPORT_END in old:
        before, rest = old.split(IMPORT_START, 1)
        _, after = rest.split(IMPORT_END, 1)
        prefix = before.rstrip() + "\n\n" if before.strip() else ""
        new = prefix + IMPORT_BLOCK + after
    elif old.strip():
        new = old.rstrip() + "\n\n" + IMPORT_BLOCK + "\n"
    else:
        new = IMPORT_BLOCK + "\n"
    if new != old and not dry_run:
        claude_file.write_text(new, encoding="utf-8")
    return "CLAUDE.md import updated" if new != old else "CLAUDE.md import already present"


def validate(target: Path) -> bool:
    validator = target / "scripts" / "validate_scaffold.py"
    if not validator.exists():
        print("WARN: validator was not copied; skipping structural validation.")
        return False
    result = subprocess.run([sys.executable, str(validator)], cwd=str(target), text=True)
    return result.returncode == 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--target", type=Path, default=Path.cwd())
    parser.add_argument("--install-plugins", action="store_true", help="Offer to install the optional plugins listed in the registry")
    parser.add_argument("--plugin-scope", choices=("project", "local", "user"), default="project")
    parser.add_argument("--yes", action="store_true", help="Install all missing plugins without prompts; use only after reviewing plugin sources")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    source = args.source.resolve()
    target = args.target.resolve()
    if not source.is_dir():
        print(f"ERROR: source scaffold directory does not exist: {source}", file=sys.stderr)
        return 2
    if source == target or source in target.parents or target in source.parents:
        print("ERROR: source and target directories must not overlap.", file=sys.stderr)
        return 2
    if not target.exists() and not args.dry_run:
        target.mkdir(parents=True, exist_ok=True)
    if not target.exists() and args.dry_run:
        print(f"DRY RUN: would create target directory {target}")

    state_path = target / STATE_REL
    state = load_state(state_path) if target.exists() else {"version": None, "files": {}}
    previous = state.get("files", {})
    next_files = dict(previous)
    copied, updated, skipped, unchanged = [], [], [], []

    for src, rel in source_files(source):
        dest = target / rel
        src_hash = sha256(src)
        if not dest.exists():
            if not args.dry_run:
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dest)
                next_files[rel.as_posix()] = src_hash
            copied.append(rel.as_posix())
            continue
        current_hash = sha256(dest)
        installed_hash = previous.get(rel.as_posix())
        if installed_hash and current_hash == installed_hash:
            if current_hash == src_hash:
                unchanged.append(rel.as_posix())
            else:
                if not args.dry_run:
                    shutil.copy2(src, dest)
                    next_files[rel.as_posix()] = src_hash
                updated.append(rel.as_posix())
        elif current_hash == src_hash:
            unchanged.append(rel.as_posix())
            next_files.setdefault(rel.as_posix(), src_hash)
        else:
            # Unknown or user-modified file: preserve it. It is deliberately not adopted as managed.
            skipped.append(rel.as_posix())

    import_message = install_import(target, args.dry_run)
    print(f"Claude Multi-Agent Scaffold v{VERSION}")
    print(f"Target: {target}")
    print(f"Copied: {len(copied)} | Updated managed: {len(updated)} | Unchanged: {len(unchanged)} | Preserved conflicts: {len(skipped)}")
    print(import_message)
    if copied:
        print("New files:")
        for name in copied:
            print(f"  + {name}")
    if updated:
        print("Updated previously managed files:")
        for name in updated:
            print(f"  * {name}")
    if skipped:
        print("Preserved existing/custom files (not overwritten):")
        for name in skipped:
            print(f"  ! {name}")

    if not args.dry_run:
        state_path.parent.mkdir(parents=True, exist_ok=True)
        state_data = {"version": VERSION, "files": next_files}
        state_path.write_text(json.dumps(state_data, indent=2) + "\n", encoding="utf-8")
        if validate(target):
            print("SCAFFOLD VALIDATION PASSED")
        else:
            print("WARN: validation did not pass; inspect output above and run scripts/validate_scaffold.py manually.")

    if args.install_plugins:
        if args.dry_run and not target.exists():
            print("\nDRY RUN: optional plugin status/install preview skipped because the target directory does not exist yet.")
            print("Re-run after creating the target directory to preview plugin status and install commands.")
        else:
            cmd = [sys.executable, str(source / "scripts" / "install_capabilities.py"), "--target", str(target), "--scope", args.plugin_scope]
            if args.yes:
                cmd.append("--yes")
            if args.dry_run:
                cmd.append("--dry-run")
            print("\nOptional plugin installation:", " ".join(cmd))
            if not args.dry_run:
                return subprocess.run(cmd, cwd=str(target)).returncode
            return subprocess.run(cmd, cwd=str(target)).returncode

    print("\nNext: open the target project in Claude Desktop > Code, start a fresh session, select Opus for the Orchestrator, and invoke /project-kickoff. The Claude Code CLI remains optional.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
