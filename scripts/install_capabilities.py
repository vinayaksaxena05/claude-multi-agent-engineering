#!/usr/bin/env python3
"""Install the optional Claude Code plugins recorded in capabilities/registry.json."""
from __future__ import annotations
import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "capabilities" / "registry.json"


def run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=str(cwd), text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, check=False)


def version_tuple(text: str) -> tuple[int, ...] | None:
    match = re.search(r"\b(\d+)\.(\d+)\.(\d+)\b", text)
    return tuple(map(int, match.groups())) if match else None


def plugin_scopes(listing: str, plugin_id: str) -> set[str]:
    """Return reported install scopes for an exact plugin identity."""
    lines = listing.splitlines()
    scopes: set[str] = set()
    target = plugin_id.casefold()
    found_without_scope = False
    for index, line in enumerate(lines):
        normalized = re.sub(r"\s+", "", line).casefold()
        if target not in normalized:
            continue
        # CLI output shows a plugin row followed by Version/Scope/Status details.
        block = "\n".join(lines[index:index + 7])
        match = re.search(r"\bScope\s*:\s*(project|local|user)\b", block, flags=re.IGNORECASE)
        if match:
            scopes.add(match.group(1).casefold())
        else:
            found_without_scope = True
    if found_without_scope and not scopes:
        scopes.add("unknown")
    return scopes


def confirm(prompt: str, assume_yes: bool) -> bool:
    if assume_yes:
        return True
    if not sys.stdin.isatth():
        print(f"SKIP (non-interactive; use --yes to opt in): {prompt}")
        return False
    try:
        answer = input(prompt + " [y/N] ").strip().casefold()
    except EOFError:
        return False
    return answer in {"y", "yes"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path, default=Path.cwd(), help="Target project root (default: current directory)")
    parser.add_argument("--scope", choices=("project", "local", "user"), default="project")
    parser.add_argument("--yes", action="store_true", help="Install all missing plugins without interactive prompts; use only after reviewing sources")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    target = args.target.resolve()
    if not REGISTRY.is_file():
        print(f"ERROR: plugin registry not found: {REGISTRY}", file=sys.stderr)
        return 2
    if not shutil.which("claude"):
        print("ERROR: Claude Code CLI ('claude') is not on PATH. Install/enable the CLI, then rerun.", file=sys.stderr)
        return 2

    version_result = run(["claude", "--version"], target)
    cli_version_text = version_result.stdout.strip()
    cli_version = version_tuple(cli_version_text)
    print(f"Claude Code: {cli_version_text or 'version could not be read'}")

    min_supported = (2, 1, 292)
    if cli_version is None or cli_version < min_supported:
        print("ERROR: plugin installation from a marketplace source requires Claude Code v2.1.292 or newer.", file=sys.stderr)
        print("Update Claude Code, then rerun this installer. No plugin changes were made.", file=sys.stderr)
        return 2

    list_result = run(["claude", "plugin", "list"], target)
    if list_result.returncode != 0:
        print("ERROR: could not read `claude plugin list`; refusing to install because existing plugins cannot be checked safely.", file=sys.stderr)
        print(list_result.stdout.strip(), file=sys.stderr)
        return 2
    installed_text = list_result.stdout

    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    plugins = registry["plugins"]
    missing: list[dict] = []
    for item in plugins:
        if item.get("install_strategy") == "detect_only":
            minimum = version_tuple(item.get("minimum_claude_code_version", ""))
            if cli_version and minimum and cli_version >= minimum:
                print(f"BUILT-IN / VERSION OK: {item['display_name']} (check account eligibility and /plugin panel)")
            else:
                print(f"BUILT-IN / NEEDS CHECK: {item['display_name']} (requires Claude Code {item.get('minimum_claude_code_version')}+; never marketplace-install)")
            continue
        plugin_id = item["id"]
        scopes = plugin_scopes(installed_text, plugin_id)
        if args.scope in scopes:
            print(f"ALREADY LISTED AT {args.scope.upper()} SCOPE: {plugin_id} (confirm enabled/loaded status in /plugin)")
        elif "unknown" in scopes:
            print(f"SCOPE UNKNOWN: {plugin_id} is listed, but the CLI output did not expose its scope; skipping to avoid an accidental duplicate. Check `claude plugin list` and /plugin.")
        else:
            if scopes:
                print(f"FOUND AT OTHER SCOPE(S) {sorted(scopes)}: {plugin_id}; will offer install at requested {args.scope} scope.")
            missing.append(item)

    if not missing:
        print("All installable plugins are already listed. Start/reload Claude Code to apply any newly installed changes.")
        return 0

    failed = []
    for item in missing:
        plugin_id = item["id"]
        source = item["marketplace_source"]
        plugin_name = item["plugin_name"]
        prompt = f"Install {item['display_name']} from {source} at {args.scope} scope? Review: {item.get('trust', 'third-party')}."
        cmd = ["claude", "plugin", "install", plugin_name, "--marketplace", source, "--scope", args.scope]
        if args.dry_run:
            print("DRY RUN:", " ".join(cmd))
            continue
        if not confirm(prompt, args.yes):
            print(f"NOT INSTALLED: {plugin_id}")
            continue
        print("RUNNING:", " ".join(cmd))
        result = run(cmd, target)
        print(result.stdout.strip())
        if result.returncode != 0:
            failed.append(plugin_id)
            print(f"FAILED: {plugin_id} (exit {result.returncode})")
        else:
            print(f"INSTALLED: {plugin_id}")

    if failed:
        print("\nSome plugin installations failed:")
        for name in failed:
            print(f"- {name}")
        return 1
    print("\nPlugin setup finished. Run `claude plugin list` and inspect `claude plugin details <name>` for always-on token cost. Then restart Claude Code or use `/reload-plugins`.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
