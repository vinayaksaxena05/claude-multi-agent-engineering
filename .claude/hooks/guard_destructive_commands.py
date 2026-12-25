#!/usr/bin/env python3
"""Optional Claude Code PreToolUse hook: ask before common risky shell operations."""
from __future__ import annotations
import json
import re
import sys

PATTERNS = [
    (r"\bgit\s+reset\s+--hard\b", "hard Git reset"),
    (r"\bgit\s+clean\s+-[a-zA-Z]*f", "Git clean with force"),
    (r"\bgit\s+push\b[^\n]*\s(?:-f|--force)(?:\s|$)", "force Git push"),
    (r"\brm\s+-[^\nr]*r[^\n]*f\b", "recursive forced delete"),
    # Any recursive rm, forced or not, whatever the flag order or spelling. Plain `git rm -r` is recoverable.
    (r"(?<![-\w.])(?<!git )rm\b[^\n;|&]*\s-(?:[a-z]*r|-recursive\b)", "recursive delete"),
    (r"\bfind\b[^\n]*\s-(?:delete\b|(?:exec|ok)(?:dir)?\s+(?:\S*/)?rm\b)|\bxargs\b[^\n;|&]*\srm\b",
     "bulk delete of found files"),
    # Code passed on the command line. shortcut: script files are not opened, so `python cleanup.py` is not seen.
    (r"\brmtree\s*\(|\brm(?:dir)?(?:Sync)?\s*\([^\n]*\brecursive\b|\bDirectory\]::Delete\b",
     "recursive delete in inline code"),
    (r"\bRemove-Item\b[^\n]*-(?:Recurse|Force)\b", "PowerShell recursive/forced delete"),
    # Aliases, and shortened flags such as -r and -fo.
    (r"(?<![-\w.])(?:Remove-Item|ri|rd|rmdir|del|erase)\b[^\n;|&]*\s-(?:r|fo)[a-z]*\b",
     "PowerShell recursive/forced delete"),
    (r"\brmdir\s+/s\b|\bdel\s+/[a-z]*s\b", "recursive Windows delete"),
    # The same with /s anywhere among the switches: rd /s/q, del /q /s, del build /s, cmd //c rd //s.
    (r"(?<![-\w.])(?:rd|rmdir|del|erase)\b(?:[^\n;|&]*\s)?(?://?[a-z])*//?s(?=[/\s\"']|$)",
     "recursive Windows delete"),
    (r"\bDROP\s+(?:DATABASE|SCHEMA|TABLE)\b|\bTRUNCATE\s+TABLE\b", "destructive database command"),
    (r"\bterraform\s+destroy\b", "infrastructure destroy"),
    (r"\bkubectl\s+delete\b", "Kubernetes resource deletion"),
    (r"\baws\s+s3\s+rm\b[^\n]*--recursive", "recursive S3 deletion"),
    (r"\bdocker\s+system\s+prune\b[^\n]*-a", "Docker system prune"),
    (r"\bnpm\s+publish\b|\btwine\s+upload\b", "package publication"),
]

# Checking time grows with the square of the length (keep it so: no pattern with three open-ended parts), and Claude Code
# runs the command anyway once the hook's time is up.
MAX_LENGTH = 10_000

def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        # Fail open: the normal Claude Code permission system remains in force.
        return 0
    tool_input = payload.get("tool_input") or {}
    command = tool_input.get("command") or tool_input.get("script") or ""
    if not isinstance(command, str) or not command:
        return 0
    checks = [("", "command too long to check")] if len(command) > MAX_LENGTH else PATTERNS
    for pattern, label in checks:
        if re.search(pattern, command, flags=re.IGNORECASE):
            print(json.dumps({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "ask",
                    "permissionDecisionReason": (
                        f"Potentially irreversible operation detected ({label}). "
                        "Review the target, environment, backups, and authorization before proceeding."
                    ),
                }
            }))
            return 0
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
