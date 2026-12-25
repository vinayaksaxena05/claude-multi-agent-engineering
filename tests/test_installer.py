from __future__ import annotations

import importlib.util
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "install_scaffold.py"
SPEC = importlib.util.spec_from_file_location("install_scaffold", SCRIPT)
INSTALLER = importlib.util.module_from_spec(SPEC)
assert SPEC and SPEC.loader
SPEC.loader.exec_module(INSTALLER)


class InstallerTests(unittest.TestCase):
    def test_source_files_maps_operating_contract_and_preserves_nested_readmes(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)
            (source / "CLAUDE.md").write_text("# Operating contract\n", encoding="utf-8")
            (source / "README.md").write_text("# Scaffold README\n", encoding="utf-8")
            (source / ".bootstrap").mkdir()
            (source / ".bootstrap" / "chunk").write_text("temporary", encoding="utf-8")
            (source / ".github" / "workflows").mkdir(parents=True)
            (source / ".github" / "workflows" / "ci.yml").write_text("name: ci", encoding="utf-8")
            (source / "docs" / "architecture").mkdir(parents=True)
            (source / "docs" / "architecture" / "README.md").write_text("# Architecture", encoding="utf-8")
            (source / "docs" / "desktop-app.md").write_text("# Desktop setup guide", encoding="utf-8")
            (source / ".claude" / "agents").mkdir(parents=True)
            (source / ".claude" / "agents" / "backend.md").write_text("---\nname: backend\n---\n", encoding="utf-8")

            found = {dest.as_posix(): src for src, dest in INSTALLER.source_files(source)}
            self.assertIn(".claude/agent-workflow/CLAUDE.md", found)
            self.assertIn("docs/architecture/README.md", found)
            self.assertIn(".claude/agents/backend.md", found)
            self.assertNotIn("README.md", found)
            self.assertNotIn("docs/desktop-app.md", found)
            self.assertFalse(any(".bootstrap" in name for name in found))
            self.assertFalse(any(".github" in name for name in found))

    def test_import_block_is_added_once_and_preserves_existing_instructions(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            claude_md = target / "CLAUDE.md"
            claude_md.write_text("# Local project rules\nKeep this section.\n", encoding="utf-8")

            first = INSTALLER.install_import(target, dry_run=False)
            second = INSTALLER.install_import(target, dry_run=False)
            text = claude_md.read_text(encoding="utf-8")

            self.assertEqual(first, "CLAUDE.md import updated")
            self.assertEqual(second, "CLAUDE.md import already present")
            self.assertIn("Keep this section.", text)
            self.assertEqual(text.count(INSTALLER.IMPORT_START), 1)
            self.assertEqual(text.count(INSTALLER.IMPORT_END), 1)
            self.assertIn("@.claude/agent-workflow/CLAUDE.md", text)

    def test_import_block_dry_run_does_not_modify_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            claude_md = target / "CLAUDE.md"
            original = "# Existing\n"
            claude_md.write_text(original, encoding="utf-8")

            INSTALLER.install_import(target, dry_run=True)

            self.assertEqual(claude_md.read_text(encoding="utf-8"), original)

    def test_guard_registration_keeps_existing_settings_and_runs_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp)
            local = target / ".claude" / "settings.local.json"
            local.parent.mkdir()
            own_hook = {"matcher": "Edit", "hooks": [{"type": "command", "command": "caf\u00e9"}]}
            local.write_text(json.dumps({"model": "opus", "hooks": {"PreToolUse": [own_hook]}}), encoding="utf-8")

            INSTALLER.register_guard(target, dry_run=False)
            first = local.read_text(encoding="utf-8")
            INSTALLER.register_guard(target, dry_run=False)

            self.assertEqual(local.read_text(encoding="utf-8"), first)
            settings = json.loads(first)
            self.assertEqual(settings["model"], "opus")
            self.assertEqual(settings["hooks"]["PreToolUse"][0], own_hook)
            hook = settings["hooks"]["PreToolUse"][1]["hooks"][0]
            self.assertEqual(hook["command"], sys.executable)
            self.assertEqual(hook["args"][-1], "${CLAUDE_PROJECT_DIR}/.claude/hooks/guard_destructive_commands.py")

    def test_guard_registration_leaves_unreadable_settings_alone(self):
        for broken in ("{not json", "[]", '{"hooks": null}', '{"hooks": {"PreToolUse": {}}}'):
            with self.subTest(broken=broken), tempfile.TemporaryDirectory() as tmp:
                local = Path(tmp) / ".claude" / "settings.local.json"
                local.parent.mkdir()
                local.write_text(broken, encoding="utf-8")
                self.assertIn("guard is OFF", INSTALLER.register_guard(Path(tmp), dry_run=False))
                self.assertEqual(local.read_text(encoding="utf-8"), broken)

    def test_guard_is_on_for_first_install_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            def install(name, *flags):
                argv = ["install_scaffold.py", "--target", str(Path(tmp) / name), *flags]
                with patch.object(sys, "argv", argv), patch.object(INSTALLER, "validate", return_value=True), \
                        redirect_stdout(io.StringIO()):
                    self.assertEqual(INSTALLER.main(), 0)
                return Path(tmp) / name / ".claude" / "settings.local.json"

            self.assertFalse(install("a", "--dry-run").exists())
            local = install("a")
            self.assertTrue(local.exists())
            local.unlink()
            self.assertFalse(install("a").exists(), "a later run must not switch it back on")
            self.assertTrue(install("a", "--guard").exists())
            self.assertFalse(install("b", "--no-guard").exists())

    def test_dashboard_comes_without_its_tests_and_never_mixes_with_another(self):
        with tempfile.TemporaryDirectory() as tmp:
            def install(name):
                out = io.StringIO()
                with patch.object(sys, "argv", ["install_scaffold.py", "--target", str(Path(tmp) / name)]), \
                        patch.object(INSTALLER, "validate", return_value=True), redirect_stdout(out):
                    self.assertEqual(INSTALLER.main(), 0)
                return Path(tmp) / name / "dashboard", out.getvalue()

            fresh, _ = install("fresh")
            for name in ("server.mjs", "box.live.mjs", "box/Dockerfile", "docs/architecture.md", "README.md"):
                self.assertTrue((fresh / name).is_file(), name)
            self.assertFalse(list(fresh.rglob("*.test.mjs")) or (fresh / "fixtures").exists())
            self.assertIn("Copied: 0 |", install("fresh")[1], "a second run must recognise its own dashboard")

            for name in ("box.live.mjs", "box.mjs", "docs/architecture.md"):
                (fresh / name).unlink()
            install("fresh")
            self.assertTrue((fresh / "box.live.mjs").is_file(), "an interrupted install must be completed")

            state = Path(tmp) / "fresh" / INSTALLER.STATE_REL
            saved = json.loads(state.read_text(encoding="utf-8"))
            saved["files"]["dashboard/server.mjs"] = "hash of an earlier version"
            state.write_text(json.dumps(saved), encoding="utf-8")
            install("fresh")
            self.assertEqual(json.loads(state.read_text(encoding="utf-8"))["files"]["dashboard/server.mjs"],
                             INSTALLER.sha256(fresh / "server.mjs"), "an interrupted upgrade must not block the next one")

            own = Path(tmp) / "own" / "dashboard"
            own.mkdir(parents=True)
            (own / "server.mjs").write_text("mine", encoding="utf-8")
            self.assertIn("dashboard not installed", install("own")[1])
            self.assertEqual([p.name for p in own.iterdir()], ["server.mjs"])
            self.assertEqual((own / "server.mjs").read_text(encoding="utf-8"), "mine")

    def test_corrupt_install_state_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "state.json"
            state.write_text("{not valid json", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                INSTALLER.load_state(state)


if __name__ == "__main__":
    unittest.main()
