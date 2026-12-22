from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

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

    def test_corrupt_install_state_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "state.json"
            state.write_text("{not valid json", encoding="utf-8")
            with self.assertRaises(RuntimeError):
                INSTALLER.load_state(state)


if __name__ == "__main__":
    unittest.main()
